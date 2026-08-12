import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

export const PRODUCTION_LICENSE_SECRET_PROFILE = 'PRODUCTION_LICENSE_SECRET_V1'

function validateWords(words) {
  return Array.isArray(words) &&
    words.length === 8 &&
    words.every((value) => (
      Number.isInteger(value) && value >= 0 && value <= 0xffffffff
    ))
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
