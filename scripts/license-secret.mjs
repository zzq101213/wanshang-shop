import { createHash, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

export const PRODUCTION_LICENSE_SECRET_PROFILE = 'PRODUCTION_LICENSE_SECRET_V1'
export const LICENSE_MATERIAL_FINGERPRINT_DISPLAY_LENGTH = 12

function validateWords(words) {
  return Array.isArray(words) &&
    words.length === 8 &&
    words.every((value) => (
      Number.isInteger(value) && value >= 0 && value <= 0xffffffff
    ))
}

export function fingerprintLicenseMaterial(words) {
  if (!validateWords(words)) throw new Error('PRODUCTION_LICENSE_SECRET_INVALID')
  const bytes = Buffer.alloc(32)
  words.forEach((value, index) => bytes.writeUInt32BE(value >>> 0, index * 4))
  return createHash('sha256').update(bytes).digest('hex').toUpperCase()
}

export function displayLicenseMaterialFingerprint(fingerprint) {
  const normalized = String(fingerprint || '').trim().toUpperCase()
  if (!/^[0-9A-F]{64}$/.test(normalized)) {
    throw new Error('PRODUCTION_LICENSE_FINGERPRINT_INVALID')
  }
  return normalized.slice(0, LICENSE_MATERIAL_FINGERPRINT_DISPLAY_LENGTH)
}

export function assertProductionLicenseMaterial(secret, expectedFingerprint) {
  if (
    !secret ||
    secret.profile !== PRODUCTION_LICENSE_SECRET_PROFILE ||
    !validateWords(secret.words)
  ) {
    throw new Error('PRODUCTION_LICENSE_SECRET_INVALID')
  }
  const expected = String(expectedFingerprint || '').trim().toUpperCase()
  if (!/^[0-9A-F]{64}$/.test(expected)) {
    throw new Error('PRODUCTION_LICENSE_FINGERPRINT_REQUIRED')
  }
  const fingerprint = fingerprintLicenseMaterial(secret.words)
  if (fingerprint !== expected) {
    throw new Error('PRODUCTION_LICENSE_SECRET_FINGERPRINT_MISMATCH')
  }
  return {
    fingerprint,
    displayFingerprint: displayLicenseMaterialFingerprint(fingerprint)
  }
}

function parseMaterialWords(body) {
  const tokens = String(body || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  if (
    tokens.length !== 8 ||
    tokens.some((value) => !/^(?:0x[0-9a-f]{1,8}|\d{1,10})$/i.test(value))
  ) {
    return null
  }
  const words = tokens.map((value) => Number(value))
  return validateWords(words) ? words.map((value) => value >>> 0) : null
}

export function extractLicenseMaterialWordCopies(source) {
  const pattern = /LICENSE_ACTIVATION_SECRET_WORDS\s*=\s*(?:exports\.LICENSE_ACTIVATION_SECRET_WORDS\s*=\s*)?Object\.freeze\(\[([\s\S]*?)\]\)/g
  const copies = []
  let match = pattern.exec(String(source || ''))
  while (match) {
    const words = parseMaterialWords(match[1])
    if (words) copies.push(words)
    match = pattern.exec(String(source || ''))
  }
  return copies
}

export function readProductionLicenseSecret(path) {
  if (!path) throw new Error('PRODUCTION_LICENSE_SECRET_FILE_REQUIRED')
  const absolutePath = resolve(path)
  let parsed
  try {
    parsed = JSON.parse(readFileSync(absolutePath, 'utf8'))
  } catch {
    throw new Error('PRODUCTION_LICENSE_SECRET_READ_FAILED')
  }
  if (
    !parsed ||
    parsed.profile !== PRODUCTION_LICENSE_SECRET_PROFILE ||
    !validateWords(parsed.words)
  ) {
    throw new Error('PRODUCTION_LICENSE_SECRET_INVALID')
  }
  return {
    path: absolutePath,
    profile: parsed.profile,
    words: parsed.words.map((value) => value >>> 0)
  }
}

export function createProductionLicenseSecret(path) {
  const absolutePath = resolve(path)
  if (existsSync(absolutePath)) throw new Error('PRODUCTION_LICENSE_SECRET_ALREADY_EXISTS')
  const bytes = randomBytes(32)
  const words = Array.from({ length: 8 }, (_, index) => bytes.readUInt32BE(index * 4))
  writeFileSync(absolutePath, `${JSON.stringify({
    profile: PRODUCTION_LICENSE_SECRET_PROFILE,
    words
  }, null, 2)}\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
  return { path: absolutePath, profile: PRODUCTION_LICENSE_SECRET_PROFILE }
}

export function renderActiveLicenseSecretModule(secret) {
  return [
    `export const LICENSE_SECRET_PROFILE = '${secret.profile}'`,
    '',
    'export const LICENSE_ACTIVATION_SECRET_WORDS = Object.freeze([',
    `  ${secret.words.map((value) => `0x${value.toString(16).padStart(8, '0')}`).join(', ')}`,
    '])',
    ''
  ].join('\n')
}
