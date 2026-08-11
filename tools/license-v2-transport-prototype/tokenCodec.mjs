const MAGIC = Buffer.from('WSL2', 'ascii')
const FORMAT_VERSION = 1
const ALGORITHM_ED25519 = 1
const KEY_ID_PROTOTYPE = 1
const PRODUCT_WRIST_SHOP_FULL_V1 = 1
const LICENSE_PERMANENT_FULL = 1
const SIGNATURE_BYTES = 64
const HEADER_BYTES = 9
const TEXT_PREFIX = 'WSL2.'

function error(code, message) {
  return { ok: false, code, message }
}

export function encodeTransportToken(signature) {
  const signatureBytes = Buffer.isBuffer(signature)
    ? signature
    : Buffer.from(signature || [])
  if (signatureBytes.length !== SIGNATURE_BYTES) {
    return error('INVALID_SIGNATURE_LENGTH', 'A complete 64-byte Ed25519 signature is required')
  }

  const binary = Buffer.alloc(HEADER_BYTES + SIGNATURE_BYTES)
  MAGIC.copy(binary, 0)
  binary[4] = FORMAT_VERSION
  binary[5] = ALGORITHM_ED25519
  binary[6] = KEY_ID_PROTOTYPE
  binary[7] = PRODUCT_WRIST_SHOP_FULL_V1
  binary[8] = LICENSE_PERMANENT_FULL
  signatureBytes.copy(binary, HEADER_BYTES)

  return {
    ok: true,
    binary,
    text: TEXT_PREFIX + binary.toString('base64url')
  }
}

export function decodeTransportToken(token) {
  if (typeof token !== 'string' || !token.startsWith(TEXT_PREFIX)) {
    return error('INVALID_TOKEN_PREFIX', 'License token prefix is invalid')
  }

  let binary
  try {
    binary = Buffer.from(token.slice(TEXT_PREFIX.length), 'base64url')
  } catch (cause) {
    return error('INVALID_TOKEN_ENCODING', 'License token encoding is invalid')
  }

  if (binary.length !== HEADER_BYTES + SIGNATURE_BYTES) {
    return error('INVALID_TOKEN_LENGTH', 'License token length is invalid')
  }
  if (!binary.subarray(0, 4).equals(MAGIC)) return error('INVALID_TOKEN_MAGIC', 'License token magic is invalid')
  if (binary[4] !== FORMAT_VERSION) return error('UNSUPPORTED_TOKEN_VERSION', 'License token version is unsupported')
  if (binary[5] !== ALGORITHM_ED25519) return error('UNSUPPORTED_TOKEN_ALGORITHM', 'License token algorithm is unsupported')
  if (binary[6] !== KEY_ID_PROTOTYPE) return error('UNKNOWN_TOKEN_KEY', 'License token key ID is unknown')
  if (binary[7] !== PRODUCT_WRIST_SHOP_FULL_V1) return error('WRONG_TOKEN_PRODUCT', 'License token product is invalid')
  if (binary[8] !== LICENSE_PERMANENT_FULL) return error('WRONG_LICENSE_TYPE', 'License token type is invalid')

  return {
    ok: true,
    value: {
      formatVersion: binary[4],
      algorithmId: binary[5],
      keyId: binary[6],
      productId: binary[7],
      licenseTypeId: binary[8],
      signature: binary.subarray(HEADER_BYTES)
    }
  }
}

export const transportTokenContract = Object.freeze({
  binaryBytes: HEADER_BYTES + SIGNATURE_BYTES,
  textPrefix: TEXT_PREFIX,
  canonicalPayload(deviceCode) {
    return `WRIST_SHOP_LICENSE_V2|WRIST_SHOP_FULL_V1|PERMANENT_FULL|${deviceCode}`
  }
})

