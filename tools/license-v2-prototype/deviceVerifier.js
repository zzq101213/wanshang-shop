import { hashes, verify } from '@noble/ed25519'
import { sha512 } from '@noble/hashes/sha2.js'
import { decodeLicenseV2Signature } from './base29.js'
import {
  LICENSE_V2_BACKEND_ID,
  LICENSE_V2_TYPE,
  LICENSE_V2_VERSION_DOMAIN,
  createLicenseV2Payload,
  normalizeV2DeviceCode,
  utf8Bytes
} from './protocol.js'

hashes.sha512 = sha512

function failure(code, message) {
  return { ok: false, code, message }
}

export function createLicenseV2Verifier(publicKey) {
  const key = publicKey instanceof Uint8Array ? new Uint8Array(publicKey) : null
  if (!key || key.length !== 32) {
    throw new Error('Ed25519 public key must be 32 bytes')
  }

  return Object.freeze({
    id: LICENSE_V2_BACKEND_ID,
    licenseType: LICENSE_V2_TYPE,
    versionDomain: LICENSE_V2_VERSION_DOMAIN,

    verifyActivationCode(deviceCode, activationCode) {
      const normalizedDevice = normalizeV2DeviceCode(deviceCode)
      if (!normalizedDevice.ok) return normalizedDevice
      const signature = decodeLicenseV2Signature(activationCode)
      if (!signature.ok) return signature
      const payload = createLicenseV2Payload(normalizedDevice.value)
      if (!payload.ok) return payload

      if (!verify(signature.value, utf8Bytes(payload.value), key, { zip215: false })) {
        return failure('ACTIVATION_CODE_MISMATCH', '激活码与当前设备不匹配')
      }
      return {
        ok: true,
        value: {
          valid: true,
          deviceCode: normalizedDevice.value,
          activationCode: signature.compact,
          licenseType: LICENSE_V2_TYPE,
          versionDomain: LICENSE_V2_VERSION_DOMAIN,
          backendId: LICENSE_V2_BACKEND_ID
        }
      }
    }
  })
}
