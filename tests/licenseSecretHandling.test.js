import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import {
  PRODUCTION_LICENSE_SECRET_PROFILE,
  assertProductionLicenseMaterial,
  createProductionLicenseSecret,
  fingerprintLicenseMaterial,
  readProductionLicenseSecret,
  renderActiveLicenseSecretModule
} from '../scripts/license-secret.mjs'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))
const CURRENT_PRODUCTION_FINGERPRINT =
  '772D7E8C545A198CCB4BB64D594B4AE07C74BE68FB79EA2E7CE2523027586C4B'

test('release material policy rejects a structurally valid non-production secret', () => {
  const nonProductionSecret = {
    profile: PRODUCTION_LICENSE_SECRET_PROFILE,
    words: [
      0x10203040, 0x50607080, 0x90a0b0c0, 0xd0e0f001,
      0x12345678, 0x9abcdef0, 0x0fedcba9, 0x87654321
    ]
  }

  assert.match(fingerprintLicenseMaterial(nonProductionSecret.words), /^[0-9A-F]{64}$/)
  assert.throws(
    () => assertProductionLicenseMaterial(
      nonProductionSecret,
      CURRENT_PRODUCTION_FINGERPRINT
    ),
    /PRODUCTION_LICENSE_SECRET_FINGERPRINT_MISMATCH/
  )
})

test('release build verifies material identity before writing generated source', () => {
  const source = readFileSync(resolve(projectRoot, 'scripts', 'build-edition.js'), 'utf8')
  const assertion = source.indexOf('assertProductionLicenseMaterial(')
  const generatedWrite = source.indexOf('writeFileSync(activeLicenseSecretPath')
  assert.ok(assertion >= 0)
  assert.ok(generatedWrite > assertion)
})

test('direct release-content build rejects untrusted material before toolkit execution', () => {
  const directory = mkdtempSync(resolve(tmpdir(), 'wrist-shop-build-material-'))
  const path = resolve(directory, 'candidate.license-secret.json')
  try {
    writeFileSync(path, JSON.stringify({
      profile: PRODUCTION_LICENSE_SECRET_PROFILE,
      words: [
        0x10203040, 0x50607080, 0x90a0b0c0, 0xd0e0f001,
        0x12345678, 0x9abcdef0, 0x0fedcba9, 0x87654321
      ]
    }), 'utf8')
    const result = spawnSync(process.execPath, [
      'scripts/build-edition.js',
      'full',
      'build'
    ], {
      cwd: projectRoot,
      encoding: 'utf8',
      env: {
        ...process.env,
        WRIST_SHOP_COMMERCIAL_MODE: 'release',
        WRIST_SHOP_LICENSE_SECRET_FILE: path,
        WRIST_SHOP_RELEASE_PATH: resolve(directory, 'release'),
        WRIST_SHOP_OUTPUT_PATH: resolve(directory, 'build')
      }
    })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /PRODUCTION_LICENSE_SECRET_FINGERPRINT_MISMATCH/)
    assert.doesNotMatch(result.stdout, /build success/i)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('release command cannot be downgraded to commercial dev mode', () => {
  const result = spawnSync(process.execPath, [
    'scripts/build-edition.js',
    'full',
    'release'
  ], {
    cwd: projectRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      WRIST_SHOP_COMMERCIAL_MODE: 'dev',
      WRIST_SHOP_LICENSE_SECRET_FILE: ''
    }
  })
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /RELEASE_BUILD_REQUIRES_PRODUCTION_COMMERCIAL_MODE/)
  assert.doesNotMatch(result.stdout, /build success/i)
})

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
