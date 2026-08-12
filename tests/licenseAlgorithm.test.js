import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import {
  DEVICE_CODE_HMAC_DOMAIN,
  LICENSE_HMAC_DOMAIN,
  LICENSE_VERSION_DOMAIN,
  createSeedLicenseBackend,
  generateActivationCode,
  generateDeviceCode,
  normalizeActivationCode,
  normalizeDeviceCode,
  verifyActivationCode
} from '../src/common/license/seedLicenseBackend.js'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const RAW_DEVICE_A = 'BAND10PRO-DEVICE-A-2026'
const vectors = JSON.parse(readFileSync(
  resolve(projectRoot, 'tools', 'license-generator', 'test-vectors.json'),
  'utf8'
))

function mutateOneCharacter(code) {
  const compact = code.replace(/-/g, '')
  const replacement = compact[0] === 'A' ? 'B' : 'A'
  return replacement + compact.slice(1)
}

test('fixed device and activation test vectors remain stable', () => {
  for (const vector of vectors) {
    assert.deepEqual(generateDeviceCode(vector.rawDeviceId), { ok: true, value: vector.deviceCode })
    assert.deepEqual(generateActivationCode(vector.deviceCode), { ok: true, value: vector.activationCode })
    assert.equal(verifyActivationCode(vector.deviceCode, vector.activationCode).ok, true)
  }
})

test('device code generation is stable and hides raw identifier', () => {
  const first = generateDeviceCode('  band10pro-device-a-2026  ')
  const second = generateDeviceCode('BAND10PRO-DEVICE-A-2026')
  assert.deepEqual(first, second)
  assert.equal(first.value.includes('BAND10PRO'), false)
  assert.match(first.value, /^WS-[2346789A-HJKMNPQRTUVWXYZ]{4}-[2346789A-HJKMNPQRTUVWXYZ]{4}$/)
})

test('code normalization ignores spaces, hyphens, and letter case', () => {
  const vector = vectors[0]
  const looseDeviceCode = ` ${vector.deviceCode.toLowerCase().replace(/-/g, ' ')} `
  const looseActivationCode = ` ${vector.activationCode.toLowerCase().replace(/-/g, ' ')} `
  assert.equal(normalizeDeviceCode(looseDeviceCode).value, vector.deviceCode)
  assert.equal(normalizeActivationCode(looseActivationCode).value, vector.activationCode)
  assert.equal(verifyActivationCode(looseDeviceCode, looseActivationCode).ok, true)
})

test('different device code cannot verify another device activation', () => {
  const result = verifyActivationCode(vectors[1].deviceCode, vectors[0].activationCode)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'ACTIVATION_CODE_MISMATCH')
})

test('single-character mutation, empty input, and ambiguous characters fail', () => {
  assert.equal(verifyActivationCode(vectors[0].deviceCode, mutateOneCharacter(vectors[0].activationCode)).ok, false)
  assert.equal(verifyActivationCode(vectors[0].deviceCode, '').ok, false)
  assert.equal(verifyActivationCode(vectors[0].deviceCode, 'OOOO-OOOO-OOOO').ok, false)
  assert.equal(generateDeviceCode('').ok, false)
})

test('device and activation checksums reject malformed codes', () => {
  assert.equal(normalizeDeviceCode('WS-WEWD-WQG2').ok, false)
  assert.equal(normalizeActivationCode('CACY-3Q96-F9N2').ok, false)
})

test('permanent full license domain is independent from game versions', () => {
  assert.equal(LICENSE_VERSION_DOMAIN, 'WRIST_SHOP_FULL_V1')
  assert.equal(DEVICE_CODE_HMAC_DOMAIN, 'DEVICE_CODE_V1')
  assert.equal(LICENSE_HMAC_DOMAIN, 'LICENSE_PERMANENT_FULL_V1')
  assert.notEqual(DEVICE_CODE_HMAC_DOMAIN, LICENSE_HMAC_DOMAIN)

  const device = generateDeviceCode(RAW_DEVICE_A)
  assert.equal(device.ok, true)
  const activation = generateActivationCode(device.value)
  assert.equal(activation.ok, true)
  for (const gameVersion of ['1.3.20', '1.4.0', '2.0.0']) {
    assert.equal(
      verifyActivationCode(device.value, activation.value, { gameVersion }).ok,
      true
    )
  }
})

test('license secret rotation never changes DEVICE_CODE_V1 output', () => {
  const originalDevice = generateDeviceCode(RAW_DEVICE_A)
  const productionBackend = createSeedLicenseBackend([
    0x10203040, 0x50607080, 0x90a0b0c0, 0xd0e0f001,
    0x12345678, 0x9abcdef0, 0x0fedcba9, 0x87654321
  ], 'PRODUCTION_LICENSE_SECRET_V1')
  const productionDevice = productionBackend.generateDeviceCode(RAW_DEVICE_A)
  assert.deepEqual(productionDevice, originalDevice)

  const developmentActivation = generateActivationCode(originalDevice.value)
  const productionActivation = productionBackend.generateActivationCode(originalDevice.value)
  assert.equal(developmentActivation.ok, true)
  assert.equal(productionActivation.ok, true)
  assert.notEqual(productionActivation.value, developmentActivation.value)
  assert.equal(
    productionBackend.verifyActivationCode(originalDevice.value, productionActivation.value).ok,
    true
  )
  assert.equal(verifyActivationCode(originalDevice.value, productionActivation.value).ok, false)
})

test('seller CLI output matches shared test vectors', () => {
  for (const vector of vectors) {
    const result = spawnSync(
      process.execPath,
      ['tools/license-generator/generate-license.mjs', vector.deviceCode],
      { cwd: projectRoot, encoding: 'utf8' }
    )
    assert.equal(result.status, 0, result.stderr)
    assert.equal(result.stdout.trim(), `Activation Code: ${vector.activationCode}`)
  }
})

test('seller CLI rejects missing or invalid device codes', () => {
  const missing = spawnSync(process.execPath, ['tools/license-generator/generate-license.mjs'], {
    cwd: projectRoot,
    encoding: 'utf8'
  })
  assert.equal(missing.status, 2)
  const invalid = spawnSync(
    process.execPath,
    ['tools/license-generator/generate-license.mjs', 'WS-OOOO-OOOO'],
    { cwd: projectRoot, encoding: 'utf8' }
  )
  assert.equal(invalid.status, 1)
})
