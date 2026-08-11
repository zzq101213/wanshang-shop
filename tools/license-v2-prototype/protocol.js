export const LICENSE_V2_BACKEND_ID = 'PUBLIC-KEY-ED25519-V2'
export const LICENSE_V2_PAYLOAD_DOMAIN = 'WRIST_SHOP_LICENSE_V2'
export const LICENSE_V2_VERSION_DOMAIN = 'WRIST_SHOP_FULL_V1'
export const LICENSE_V2_TYPE = 'PERMANENT_FULL'
export const LICENSE_V2_ALPHABET = '2346789ABCDEFGHJKMNPQRTUVWXYZ'
export const LICENSE_V2_SIGNATURE_BYTES = 64
export const LICENSE_V2_CODE_SYMBOLS = 106

const DEVICE_CODE_PREFIX = 'WS'

function failure(code, message) {
  return { ok: false, code, message }
}

function compactDeviceCode(value) {
  return typeof value === 'string'
    ? value.trim().toUpperCase().replace(/[\s-]+/g, '')
    : ''
}

function checksumSymbol(payload) {
  let sum = 11 % LICENSE_V2_ALPHABET.length
  for (let index = 0; index < payload.length; index += 1) {
    const alphabetIndex = LICENSE_V2_ALPHABET.indexOf(payload[index])
    sum = (sum + alphabetIndex * (index + 1)) % LICENSE_V2_ALPHABET.length
  }
  return LICENSE_V2_ALPHABET[sum]
}

export function normalizeV2DeviceCode(deviceCode) {
  const compact = compactDeviceCode(deviceCode)
  if (!compact.startsWith(DEVICE_CODE_PREFIX) || compact.length !== 10) {
    return failure('INVALID_DEVICE_CODE', '设备码格式无效')
  }
  const symbols = compact.slice(DEVICE_CODE_PREFIX.length)
  for (const symbol of symbols) {
    if (!LICENSE_V2_ALPHABET.includes(symbol)) {
      return failure('INVALID_DEVICE_CODE', '设备码包含无效字符')
    }
  }
  const payload = symbols.slice(0, 7)
  if (symbols[7] !== checksumSymbol(payload)) {
    return failure('INVALID_DEVICE_CODE_CHECKSUM', '设备码校验失败')
  }
  return { ok: true, value: `WS-${symbols.slice(0, 4)}-${symbols.slice(4)}` }
}

export function createLicenseV2Payload(deviceCode) {
  const normalized = normalizeV2DeviceCode(deviceCode)
  if (!normalized.ok) return normalized
  return {
    ok: true,
    value: [
      LICENSE_V2_PAYLOAD_DOMAIN,
      LICENSE_V2_VERSION_DOMAIN,
      LICENSE_V2_TYPE,
      normalized.value
    ].join('|')
  }
}

export function utf8Bytes(value) {
  const bytes = []
  for (let index = 0; index < value.length; index += 1) {
    let code = value.charCodeAt(index)
    if (code >= 0xd800 && code <= 0xdbff && index + 1 < value.length) {
      const low = value.charCodeAt(index + 1)
      if (low >= 0xdc00 && low <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00)
        index += 1
      }
    }
    if (code < 0x80) bytes.push(code)
    else if (code < 0x800) bytes.push(0xc0 | (code >>> 6), 0x80 | (code & 0x3f))
    else if (code < 0x10000) {
      bytes.push(0xe0 | (code >>> 12), 0x80 | ((code >>> 6) & 0x3f), 0x80 | (code & 0x3f))
    } else {
      bytes.push(
        0xf0 | (code >>> 18),
        0x80 | ((code >>> 12) & 0x3f),
        0x80 | ((code >>> 6) & 0x3f),
        0x80 | (code & 0x3f)
      )
    }
  }
  return new Uint8Array(bytes)
}
