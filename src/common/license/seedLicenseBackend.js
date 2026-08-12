import {
  LICENSE_ACTIVATION_SECRET_WORDS,
  LICENSE_SECRET_PROFILE
} from './activeLicenseSecret.js'

export const LICENSE_TYPE = 'PERMANENT_FULL'
export const LICENSE_VERSION_DOMAIN = 'WRIST_SHOP_FULL_V1'
export const LICENSE_BACKEND_ID = 'SEED-HMAC-SHA256-V1'
export const DEVICE_CODE_HMAC_DOMAIN = 'DEVICE_CODE_V1'
export const LICENSE_HMAC_DOMAIN = 'LICENSE_PERMANENT_FULL_V1'

const CODE_ALPHABET = '2346789ABCDEFGHJKMNPQRTUVWXYZ'
const DEVICE_CODE_PREFIX = 'WS'
// Frozen V1 identity material. It must never be rotated as part of license
// secret maintenance because doing so would change existing Device Codes.
const DEVICE_IDENTITY_WORDS = Object.freeze([
  0x6d3a91f2, 0xb74c205e, 0x19e8da63, 0xc52f407b,
  0x8a16e935, 0x34db7fc1, 0xe2095a6d, 0x71c483be
])
const SHA256_CONSTANTS = Object.freeze([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5,
  0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
  0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
  0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5,
  0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
])

function error(code, message) {
  return { ok: false, code, message }
}

function rotateRight(value, count) {
  return (value >>> count) | (value << (32 - count))
}

function utf8Bytes(value) {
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
    if (code < 0x80) {
      bytes.push(code)
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >>> 6), 0x80 | (code & 0x3f))
    } else if (code < 0x10000) {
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
  return bytes
}

function sha256(inputBytes) {
  const byteLength = inputBytes.length
  const paddedLength = Math.ceil((byteLength + 9) / 64) * 64
  const bytes = new Array(paddedLength).fill(0)
  for (let index = 0; index < byteLength; index += 1) bytes[index] = inputBytes[index]
  bytes[byteLength] = 0x80
  const bitLengthHigh = Math.floor(byteLength / 0x20000000)
  const bitLengthLow = (byteLength << 3) >>> 0
  const lengthOffset = paddedLength - 8
  bytes[lengthOffset] = (bitLengthHigh >>> 24) & 0xff
  bytes[lengthOffset + 1] = (bitLengthHigh >>> 16) & 0xff
  bytes[lengthOffset + 2] = (bitLengthHigh >>> 8) & 0xff
  bytes[lengthOffset + 3] = bitLengthHigh & 0xff
  bytes[lengthOffset + 4] = (bitLengthLow >>> 24) & 0xff
  bytes[lengthOffset + 5] = (bitLengthLow >>> 16) & 0xff
  bytes[lengthOffset + 6] = (bitLengthLow >>> 8) & 0xff
  bytes[lengthOffset + 7] = bitLengthLow & 0xff

  const hash = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ]
  const words = new Array(64).fill(0)

  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let index = 0; index < 16; index += 1) {
      const base = offset + index * 4
      words[index] = (
        (bytes[base] << 24) |
        (bytes[base + 1] << 16) |
        (bytes[base + 2] << 8) |
        bytes[base + 3]
      ) >>> 0
    }
    for (let index = 16; index < 64; index += 1) {
      const value15 = words[index - 15]
      const value2 = words[index - 2]
      const sigma0 = rotateRight(value15, 7) ^ rotateRight(value15, 18) ^ (value15 >>> 3)
      const sigma1 = rotateRight(value2, 17) ^ rotateRight(value2, 19) ^ (value2 >>> 10)
      words[index] = (words[index - 16] + sigma0 + words[index - 7] + sigma1) >>> 0
    }

    let a = hash[0]
    let b = hash[1]
    let c = hash[2]
    let d = hash[3]
    let e = hash[4]
    let f = hash[5]
    let g = hash[6]
    let h = hash[7]

    for (let index = 0; index < 64; index += 1) {
      const sum1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25)
      const choose = (e & f) ^ ((~e) & g)
      const temp1 = (h + sum1 + choose + SHA256_CONSTANTS[index] + words[index]) >>> 0
      const sum0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22)
      const majority = (a & b) ^ (a & c) ^ (b & c)
      const temp2 = (sum0 + majority) >>> 0
      h = g
      g = f
      f = e
      e = (d + temp1) >>> 0
      d = c
      c = b
      b = a
      a = (temp1 + temp2) >>> 0
    }

    hash[0] = (hash[0] + a) >>> 0
    hash[1] = (hash[1] + b) >>> 0
    hash[2] = (hash[2] + c) >>> 0
    hash[3] = (hash[3] + d) >>> 0
    hash[4] = (hash[4] + e) >>> 0
    hash[5] = (hash[5] + f) >>> 0
    hash[6] = (hash[6] + g) >>> 0
    hash[7] = (hash[7] + h) >>> 0
  }

  const output = []
  for (const value of hash) {
    output.push(
      (value >>> 24) & 0xff,
      (value >>> 16) & 0xff,
      (value >>> 8) & 0xff,
      value & 0xff
    )
  }
  return output
}

function getSeedBytes(seedWords) {
  const output = []
  for (const value of seedWords) {
    output.push(
      (value >>> 24) & 0xff,
      (value >>> 16) & 0xff,
      (value >>> 8) & 0xff,
      value & 0xff
    )
  }
  return output
}

function hmacSha256(message, seedWords) {
  const blockSize = 64
  const key = getSeedBytes(seedWords)
  const innerPad = new Array(blockSize).fill(0x36)
  const outerPad = new Array(blockSize).fill(0x5c)
  for (let index = 0; index < key.length; index += 1) {
    innerPad[index] ^= key[index]
    outerPad[index] ^= key[index]
  }
  const innerHash = sha256(innerPad.concat(utf8Bytes(message)))
  return sha256(outerPad.concat(innerHash))
}

function digestSymbols(digest, count) {
  let output = ''
  let state = 0
  for (let index = 0; index < count; index += 1) {
    const first = digest[(index * 2) % digest.length]
    const second = digest[(index * 2 + 1) % digest.length]
    state = (state + (first << 8) + second + index * 257) >>> 0
    output += CODE_ALPHABET[state % CODE_ALPHABET.length]
  }
  return output
}

function checksumSymbol(payload, domainSalt) {
  let sum = domainSalt % CODE_ALPHABET.length
  for (let index = 0; index < payload.length; index += 1) {
    const alphabetIndex = CODE_ALPHABET.indexOf(payload[index])
    sum = (sum + alphabetIndex * (index + 1)) % CODE_ALPHABET.length
  }
  return CODE_ALPHABET[sum]
}

function compactCode(value) {
  return typeof value === 'string'
    ? value.trim().toUpperCase().replace(/[\s-]+/g, '')
    : ''
}

function formatGroups(value, groupSize) {
  const groups = []
  for (let index = 0; index < value.length; index += groupSize) {
    groups.push(value.slice(index, index + groupSize))
  }
  return groups.join('-')
}

function isAllowedSymbols(value) {
  for (const symbol of value) {
    if (!CODE_ALPHABET.includes(symbol)) return false
  }
  return true
}

function constantTimeEqual(left, right) {
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index)
  }
  return difference === 0
}

export function normalizeRawDeviceId(rawDeviceId) {
  if (typeof rawDeviceId !== 'string') return ''
  return rawDeviceId.trim().toUpperCase().replace(/\s+/g, '')
}

export function normalizeDeviceCode(deviceCode) {
  const compact = compactCode(deviceCode)
  if (!compact.startsWith(DEVICE_CODE_PREFIX) || compact.length !== 10) {
    return error('INVALID_DEVICE_CODE', '设备码格式无效')
  }
  const symbols = compact.slice(DEVICE_CODE_PREFIX.length)
  if (!isAllowedSymbols(symbols)) return error('INVALID_DEVICE_CODE', '设备码包含无效字符')
  const payload = symbols.slice(0, 7)
  if (symbols[7] !== checksumSymbol(payload, 11)) {
    return error('INVALID_DEVICE_CODE_CHECKSUM', '设备码校验失败')
  }
  return { ok: true, value: `${DEVICE_CODE_PREFIX}-${formatGroups(symbols, 4)}`, compact }
}

export function normalizeActivationCode(activationCode) {
  const compact = compactCode(activationCode)
  if (compact.length !== 12) return error('INVALID_ACTIVATION_CODE', '激活码长度无效')
  if (!isAllowedSymbols(compact)) return error('INVALID_ACTIVATION_CODE', '激活码包含无效字符')
  const payload = compact.slice(0, 11)
  if (compact[11] !== checksumSymbol(payload, 23)) {
    return error('INVALID_ACTIVATION_CODE_CHECKSUM', '激活码校验失败')
  }
  return { ok: true, value: formatGroups(compact, 4), compact }
}

export function generateDeviceCode(rawDeviceId) {
  const normalized = normalizeRawDeviceId(rawDeviceId)
  if (!normalized || normalized.length > 128) {
    return error('INVALID_DEVICE_ID', '无法生成设备码')
  }
  const digest = hmacSha256(
    `${DEVICE_CODE_HMAC_DOMAIN}|${LICENSE_VERSION_DOMAIN}|${normalized}`,
    DEVICE_IDENTITY_WORDS
  )
  const payload = digestSymbols(digest, 7)
  const symbols = payload + checksumSymbol(payload, 11)
  return { ok: true, value: `${DEVICE_CODE_PREFIX}-${formatGroups(symbols, 4)}` }
}

export function generateActivationCode(deviceCode) {
  return generateActivationCodeWithSecret(deviceCode, LICENSE_ACTIVATION_SECRET_WORDS)
}

function generateActivationCodeWithSecret(deviceCode, licenseSecretWords) {
  const normalizedDevice = normalizeDeviceCode(deviceCode)
  if (!normalizedDevice.ok) return normalizedDevice
  const digest = hmacSha256(
    `${LICENSE_HMAC_DOMAIN}|${LICENSE_VERSION_DOMAIN}|${LICENSE_TYPE}|${normalizedDevice.compact}`,
    licenseSecretWords
  )
  const payload = digestSymbols(digest, 11)
  return { ok: true, value: formatGroups(payload + checksumSymbol(payload, 23), 4) }
}

export function verifyActivationCode(deviceCode, activationCode) {
  return verifyActivationCodeWithSecret(
    deviceCode,
    activationCode,
    LICENSE_ACTIVATION_SECRET_WORDS
  )
}

function verifyActivationCodeWithSecret(deviceCode, activationCode, licenseSecretWords) {
  const normalizedDevice = normalizeDeviceCode(deviceCode)
  if (!normalizedDevice.ok) return normalizedDevice
  const normalizedActivation = normalizeActivationCode(activationCode)
  if (!normalizedActivation.ok) return normalizedActivation
  const expected = generateActivationCodeWithSecret(
    normalizedDevice.value,
    licenseSecretWords
  )
  if (!expected.ok || !constantTimeEqual(expected.value.replace(/-/g, ''), normalizedActivation.compact)) {
    return error('ACTIVATION_CODE_MISMATCH', '激活码与当前设备不匹配')
  }
  return {
    ok: true,
    value: {
      valid: true,
      deviceCode: normalizedDevice.value,
      activationCode: normalizedActivation.value,
      licenseType: LICENSE_TYPE,
      versionDomain: LICENSE_VERSION_DOMAIN,
      backendId: LICENSE_BACKEND_ID
    }
  }
}

export const seedLicenseBackend = Object.freeze({
  id: LICENSE_BACKEND_ID,
  licenseType: LICENSE_TYPE,
  versionDomain: LICENSE_VERSION_DOMAIN,
  generateDeviceCode,
  generateActivationCode,
  verifyActivationCode
})

export function createSeedLicenseBackend(licenseSecretWords, profile = 'EXTERNAL') {
  if (
    !Array.isArray(licenseSecretWords) ||
    licenseSecretWords.length !== 8 ||
    licenseSecretWords.some((value) => (
      !Number.isInteger(value) || value < 0 || value > 0xffffffff
    ))
  ) {
    throw new Error('license secret must contain exactly 8 uint32 words')
  }
  const words = Object.freeze(licenseSecretWords.map((value) => value >>> 0))
  return Object.freeze({
    id: LICENSE_BACKEND_ID,
    licenseType: LICENSE_TYPE,
    versionDomain: LICENSE_VERSION_DOMAIN,
    secretProfile: profile,
    generateDeviceCode,
    generateActivationCode(deviceCode) {
      return generateActivationCodeWithSecret(deviceCode, words)
    },
    verifyActivationCode(deviceCode, activationCode) {
      return verifyActivationCodeWithSecret(deviceCode, activationCode, words)
    }
  })
}

export const LICENSE_RUNTIME_SECRET_PROFILE = LICENSE_SECRET_PROFILE
