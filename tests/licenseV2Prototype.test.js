import assert from 'node:assert/strict'
import { generateKeyPairSync, sign as signPayload } from 'node:crypto'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  compactLicenseV2Code,
  decodeLicenseV2Signature,
  encodeLicenseV2Signature
} from '../tools/license-v2-prototype/base29.js'
import { createLicenseV2Verifier } from '../tools/license-v2-prototype/deviceVerifier.js'
import {
  LICENSE_V2_ALPHABET,
  LICENSE_V2_CODE_SYMBOLS,
  createLicenseV2Payload,
  normalizeV2DeviceCode
} from '../tools/license-v2-prototype/protocol.js'
import {
  generateLicenseV2Code,
  loadSellerPrivateKey
} from '../tools/license-v2-prototype/sellerSigner.js'

const vectors = JSON.parse(readFileSync(
  new URL('../tools/license-v2-prototype/fixed-vectors.json', import.meta.url),
  'utf8'
))

function bytes(hex) {
  return new Uint8Array(Buffer.from(hex, 'hex'))
}

function mutateCode(code) {
  const compact = compactLicenseV2Code(code)
  const replacement = compact[0] === LICENSE_V2_ALPHABET[0]
    ? LICENSE_V2_ALPHABET[1]
    : LICENSE_V2_ALPHABET[0]
  return replacement + compact.slice(1)
}

function signCustomPayload(payload, privateKey) {
  return encodeLicenseV2Signature(new Uint8Array(
    signPayload(null, Buffer.from(payload, 'utf8'), privateKey)
  )).value
}

test('V2 canonical payload is exact, ASCII, versioned, and device-bound', () => {
  for (const vector of vectors.vectors) {
    const result = createLicenseV2Payload(vector.deviceCode)
    assert.deepEqual(result, { ok: true, value: vector.payload })
    assert.equal(Buffer.byteLength(result.value, 'utf8'), result.value.length)
  }
  assert.equal(normalizeV2DeviceCode(' ws re33 bvfd ').value, 'WS-RE33-BVFD')
  assert.equal(createLicenseV2Payload('WS-JV7G-WE2D').value.includes('WRIST_SHOP_FULL_V1'), true)
})

test('base-29 codec preserves all 64 signature bytes without BigInt', () => {
  for (const vector of vectors.vectors) {
    const signature = bytes(vector.signatureHex)
    const encoded = encodeLicenseV2Signature(signature)
    assert.equal(encoded.ok, true)
    assert.equal(encoded.value, vector.activationCode)
    assert.equal(encoded.compact.length, LICENSE_V2_CODE_SYMBOLS)
    assert.equal(encoded.value.length, 132)
    const decoded = decodeLicenseV2Signature(encoded.value)
    assert.equal(decoded.ok, true)
    assert.deepEqual(decoded.value, signature)
  }
})

test('fixed Ed25519 vectors verify and tampering fails closed', () => {
  const verifier = createLicenseV2Verifier(bytes(vectors.publicKeyHex))
  for (const vector of vectors.vectors) {
    const valid = verifier.verifyActivationCode(vector.deviceCode, vector.activationCode)
    assert.equal(valid.ok, true)
    assert.equal(valid.value.backendId, 'PUBLIC-KEY-ED25519-V2')
    assert.equal(valid.value.deviceCode, vector.deviceCode)
    assert.equal(verifier.verifyActivationCode(vector.deviceCode, mutateCode(vector.activationCode)).ok, false)
  }
  assert.equal(
    verifier.verifyActivationCode(vectors.vectors[1].deviceCode, vectors.vectors[0].activationCode).ok,
    false
  )
  const wrongKey = bytes(vectors.publicKeyHex)
  wrongKey[0] ^= 1
  assert.equal(
    createLicenseV2Verifier(wrongKey).verifyActivationCode(
      vectors.vectors[0].deviceCode,
      vectors.vectors[0].activationCode
    ).ok,
    false
  )
})

test('seller signer loads only an external Ed25519 private PEM and interoperates', () => {
  const directory = mkdtempSync(join(tmpdir(), 'wrist-shop-license-v2-'))
  try {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519')
    const privatePath = join(directory, 'seller-private.pem')
    writeFileSync(privatePath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
    chmodSync(privatePath, 0o600)

    const generated = generateLicenseV2Code('WS-RE33-BVFD', { privateKeyPath: privatePath })
    assert.equal(generated.ok, true)
    assert.equal(compactLicenseV2Code(generated.value.activationCode).length, LICENSE_V2_CODE_SYMBOLS)

    const publicRaw = new Uint8Array(
      publicKey.export({ type: 'spki', format: 'der' }).subarray(-32)
    )
    const verified = createLicenseV2Verifier(publicRaw).verifyActivationCode(
      generated.value.deviceCode,
      generated.value.activationCode
    )
    assert.equal(verified.ok, true)

    const verifier = createLicenseV2Verifier(publicRaw)
    const wrongDomain = signCustomPayload(
      'WRIST_SHOP_LICENSE_V3|WRIST_SHOP_FULL_V1|PERMANENT_FULL|WS-RE33-BVFD',
      privateKey
    )
    const wrongType = signCustomPayload(
      'WRIST_SHOP_LICENSE_V2|WRIST_SHOP_FULL_V1|TRIAL|WS-RE33-BVFD',
      privateKey
    )
    assert.equal(verifier.verifyActivationCode('WS-RE33-BVFD', wrongDomain).ok, false)
    assert.equal(verifier.verifyActivationCode('WS-RE33-BVFD', wrongType).ok, false)
    assert.equal(verifier.verifyActivationCode('WS-RE33-BVFD', generated.value.activationCode.slice(0, -1)).ok, false)
    assert.equal(verifier.verifyActivationCode('WS-RE33-BVFD', `!${generated.value.activationCode}`).ok, false)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('seller signer never falls back when private-key loading fails', () => {
  assert.equal(loadSellerPrivateKey({ environment: {} }).code, 'PRIVATE_KEY_PATH_REQUIRED')
  assert.equal(loadSellerPrivateKey({ privateKeyPath: 'missing.pem' }).code, 'PRIVATE_KEY_READ_FAILED')

  const directory = mkdtempSync(join(tmpdir(), 'wrist-shop-license-v2-invalid-'))
  try {
    const invalidPath = join(directory, 'invalid.pem')
    writeFileSync(invalidPath, 'not a private key', 'utf8')
    assert.equal(loadSellerPrivateKey({ privateKeyPath: invalidPath }).code, 'INVALID_PRIVATE_KEY')

    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
    const wrongTypePath = join(directory, 'wrong-type.pem')
    writeFileSync(wrongTypePath, privateKey.export({ type: 'pkcs8', format: 'pem' }), 'utf8')
    assert.equal(loadSellerPrivateKey({ privateKeyPath: wrongTypePath }).code, 'INVALID_PRIVATE_KEY_TYPE')
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('12 existing base-29 symbols cannot carry a complete public-key signature', () => {
  const oldCapacityBits = 12 * Math.log2(LICENSE_V2_ALPHABET.length)
  const signatureSymbols = Math.ceil(512 / Math.log2(LICENSE_V2_ALPHABET.length))
  assert.ok(oldCapacityBits > 58 && oldCapacityBits < 59)
  assert.equal(signatureSymbols, LICENSE_V2_CODE_SYMBOLS)
  assert.ok(oldCapacityBits < 64)
})

test('prototype contains no private PEM and production source does not import V2-A', () => {
  const vectorSource = readFileSync(
    new URL('../tools/license-v2-prototype/fixed-vectors.json', import.meta.url),
    'utf8'
  )
  const productionManager = readFileSync(
    new URL('../src/common/license/licenseManager.js', import.meta.url),
    'utf8'
  )
  const activeManager = readFileSync(
    new URL('../src/common/license/activeLicenseManager.js', import.meta.url),
    'utf8'
  )
  assert.doesNotMatch(vectorSource, /BEGIN (?:ED25519 )?PRIVATE KEY/)
  assert.doesNotMatch(productionManager, /license-v2-prototype|PUBLIC-KEY-ED25519-V2/)
  assert.doesNotMatch(activeManager, /license-v2-prototype|PUBLIC-KEY-ED25519-V2/)
})
