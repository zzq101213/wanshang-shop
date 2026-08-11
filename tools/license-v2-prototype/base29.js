import {
  LICENSE_V2_ALPHABET,
  LICENSE_V2_CODE_SYMBOLS,
  LICENSE_V2_SIGNATURE_BYTES
} from './protocol.js'

function failure(code, message) {
  return { ok: false, code, message }
}

export function formatLicenseV2Code(compact) {
  const groups = []
  for (let index = 0; index < compact.length; index += 4) {
    groups.push(compact.slice(index, index + 4))
  }
  return groups.join('-')
}

export function compactLicenseV2Code(value) {
  return typeof value === 'string'
    ? value.trim().toUpperCase().replace(/[\s-]+/g, '')
    : ''
}

export function encodeLicenseV2Signature(signature) {
  if (!(signature instanceof Uint8Array) || signature.length !== LICENSE_V2_SIGNATURE_BYTES) {
    return failure('INVALID_SIGNATURE_BYTES', '签名字节长度无效')
  }

  let working = Array.from(signature)
  const symbols = []
  while (working.some((value) => value !== 0)) {
    const quotient = []
    let remainder = 0
    for (const value of working) {
      const accumulator = remainder * 256 + value
      const digit = Math.floor(accumulator / LICENSE_V2_ALPHABET.length)
      remainder = accumulator % LICENSE_V2_ALPHABET.length
      if (quotient.length > 0 || digit !== 0) quotient.push(digit)
    }
    symbols.push(LICENSE_V2_ALPHABET[remainder])
    working = quotient.length > 0 ? quotient : [0]
  }

  while (symbols.length < LICENSE_V2_CODE_SYMBOLS) symbols.push(LICENSE_V2_ALPHABET[0])
  if (symbols.length !== LICENSE_V2_CODE_SYMBOLS) {
    return failure('SIGNATURE_ENCODING_OVERFLOW', '签名编码溢出')
  }
  const compact = symbols.reverse().join('')
  return { ok: true, value: formatLicenseV2Code(compact), compact }
}

export function decodeLicenseV2Signature(value) {
  const compact = compactLicenseV2Code(value)
  if (compact.length !== LICENSE_V2_CODE_SYMBOLS) {
    return failure('INVALID_ACTIVATION_CODE_LENGTH', '激活码长度无效')
  }

  const bytes = new Uint8Array(LICENSE_V2_SIGNATURE_BYTES)
  for (const symbol of compact) {
    const digit = LICENSE_V2_ALPHABET.indexOf(symbol)
    if (digit < 0) return failure('INVALID_ACTIVATION_CODE_SYMBOL', '激活码包含无效字符')
    let carry = digit
    for (let index = bytes.length - 1; index >= 0; index -= 1) {
      const accumulator = bytes[index] * LICENSE_V2_ALPHABET.length + carry
      bytes[index] = accumulator & 0xff
      carry = accumulator >>> 8
    }
    if (carry !== 0) return failure('ACTIVATION_CODE_OVERFLOW', '激活码数值溢出')
  }
  return { ok: true, value: bytes, compact }
}
