import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import {
  PRODUCTION_LICENSE_SECRET_PROFILE,
  createProductionLicenseSecret,
  readProductionLicenseSecret,
  renderActiveLicenseSecretModule
} from '../scripts/license-secret.mjs'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

test('production license secret is external, validated and never rendered in logs', () => {
  const directory = mkdtempSync(resolve(tmpdir(), 'wrist-shop-license-'))
  const path = resolve(directory, 'production.license-secret.json')
  try {
    const created = createProductionLicenseSecret(path)
    assert.equal(created.profile, PRODUCTION_LICENSE_SECRET_PROFILE)
    const loaded = readProductionLicenseSecret(path)
    assert.equal(loaded.words.length, 8)
    const moduleSource = renderActiveLicenseSecretModule(loaded)
    assert.match(moduleSource, /PRODUCTION_LICENSE_SECRET_V1/)
    assert.match(moduleSource, /LICENSE_ACTIVATION_SECRET_WORDS/)
    assert.equal(JSON.stringify(created).includes(loaded.words[0].toString()), false)
    assert.throws(() => createProductionLicenseSecret(path), /ALREADY_EXISTS/)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('missing, malformed and wrong-profile production secrets fail closed', () => {
  const directory = mkdtempSync(resolve(tmpdir(), 'wrist-shop-license-invalid-'))
  try {
    assert.throws(() => readProductionLicenseSecret(''), /REQUIRED/)
    assert.throws(() => readProductionLicenseSecret(resolve(directory, 'missing.json')), /READ_FAILED/)
    const path = resolve(directory, 'bad.json')
    writeFileSync(path, JSON.stringify({ profile: 'DEVELOPMENT', words: [1] }), 'utf8')
    assert.throws(() => readProductionLicenseSecret(path), /INVALID/)
    assert.doesNotMatch(readFileSync(path, 'utf8'), /PRODUCTION_LICENSE_SECRET_V1/)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('seller secret CLI creates only an external file and refuses overwrite', () => {
  const directory = mkdtempSync(resolve(tmpdir(), 'wrist-shop-license-cli-'))
  const path = resolve(directory, 'production.license-secret.json')
  try {
    const first = spawnSync(process.execPath, [
      'tools/license-generator/create-production-secret.mjs',
      path
    ], { cwd: projectRoot, encoding: 'utf8' })
    assert.equal(first.status, 0, first.stderr)
    assert.match(first.stdout, /PRODUCTION LICENSE SECRET CREATED/)
    assert.doesNotMatch(first.stdout, /"words"/)
    const second = spawnSync(process.execPath, [
      'tools/license-generator/create-production-secret.mjs',
      path
    ], { cwd: projectRoot, encoding: 'utf8' })
    assert.equal(second.status, 1)
    assert.match(second.stderr, /ALREADY_EXISTS/)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
