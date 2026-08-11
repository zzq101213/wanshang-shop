import { readFileSync } from 'node:fs'
import { createPrivateKey, sign } from 'node:crypto'
import { encodeLicenseV2Signature } from './base29.js'
import { createLicenseV2Payload, normalizeV2DeviceCode } from './protocol.js'

const PRIVATE_KEY_PATH_ENV = 'WRIST_SHOP_LICENSE_PRIVATE_KEY_PATH'

function failure(code, message) {
  return { ok: false, code, message }
}

export function loadSellerPrivateKey(options = {}) {
  const environment = options.environment || process.env
  const path = options.privateKeyPath || environment[PRIVATE_KEY_PATH_ENV]
  if (!path) {
    return failure('PRIVATE_KEY_PATH_REQUIRED', `${PRIVATE_KEY_PATH_ENV} is required`)
  }

  let pem
  try {
    pem = readFileSync(path, 'utf8')
  } catch {
    return failure('PRIVATE_KEY_READ_FAILED', 'Unable to read seller private key')
  }

  try {
    const key = createPrivateKey(pem)
    if (key.asymmetricKeyType !== 'ed25519') {
      return failure('INVALID_PRIVATE_KEY_TYPE', 'Seller private key must be Ed25519')
    }
    return { ok: true, value: key }
  } catch {
    return failure('INVALID_PRIVATE_KEY', 'Seller private key is invalid')
  }
}

export function generateLicenseV2Code(deviceCode, options = {}) {
  const normalized = normalizeV2DeviceCode(deviceCode)
  if (!normalized.ok) return normalized
  const loaded = loadSellerPrivateKey(options)
  if (!loaded.ok) return loaded
  const payload = createLicenseV2Payload(normalized.value)
  if (!payload.ok) return payload
  const signature = new Uint8Array(sign(null, Buffer.from(payload.value, 'utf8'), loaded.value))
  const encoded = encodeLicenseV2Signature(signature)
  if (!encoded.ok) return encoded
  return {
    ok: true,
    value: {
      deviceCode: normalized.value,
      activationCode: encoded.value,
      compactActivationCode: encoded.compact,
      payload: payload.value
    }
  }
}
