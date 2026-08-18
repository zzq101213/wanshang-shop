import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  auditProductionLicenseInput,
  auditRpkVerifierEntries,
  canRunSignedReleaseBuild,
  classifyCommercialTests,
  classifyRpkEntries,
  commonJsAudit,
  devOnlyAudit,
  extractRpkProvenance,
  frozenCoreAudit,
  isCompleteProductionTestVector,
  parseZipEntries,
  sellerSourceAudit,
  verifyRpkProvenance,
  versionAudit
} from '../scripts/commercial-release-gate.mjs'
import {
  PRODUCTION_LICENSE_SECRET_PROFILE,
  fingerprintLicenseMaterial,
  renderActiveLicenseSecretModule
} from '../scripts/license-secret.mjs'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

function storedZip(name, content) {
  const fileName = Buffer.from(name)
  const data = Buffer.from(content)
  const local = Buffer.alloc(30 + fileName.length)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(20, 4)
  local.writeUInt16LE(0, 6)
  local.writeUInt16LE(0, 8)
  local.writeUInt32LE(data.length, 18)
  local.writeUInt32LE(data.length, 22)
  local.writeUInt16LE(fileName.length, 26)
  fileName.copy(local, 30)
  const central = Buffer.alloc(46 + fileName.length)
  central.writeUInt32LE(0x02014b50, 0)
  central.writeUInt16LE(20, 4)
  central.writeUInt16LE(20, 6)
  central.writeUInt16LE(0, 8)
  central.writeUInt16LE(0, 10)
  central.writeUInt32LE(data.length, 20)
  central.writeUInt32LE(data.length, 24)
  central.writeUInt16LE(fileName.length, 28)
  fileName.copy(central, 46)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(1, 8)
  eocd.writeUInt16LE(1, 10)
  eocd.writeUInt32LE(central.length, 12)
  eocd.writeUInt32LE(local.length + data.length, 16)
  return Buffer.concat([local, data, central, eocd])
}

test('release gate audits preserve the CommonJS P0 and app version contract', () => {
  assert.equal(commonJsAudit().status, 'PASS')
  assert.equal(versionAudit().status, 'PASS')
})

test('frozen core audit matches the M3 business baseline', () => {
  const result = frozenCoreAudit()
  assert.equal(result.status, 'PASS')
  assert.deepEqual(result.unapprovedCoreDiff, [])
  assert.equal(result.businessWorkingTreeShaMatch, true)
  assert.equal(result.unexpectedProductionChanges.length, 0)
  assert.deepEqual(
    result.approvedCommercialCoreHotfixes.map(({ path, status }) => ({ path, status })),
    [
      { path: 'src/common/config/upgrades.js', status: 'PASS' },
      { path: 'src/common/config/version.js', status: 'PASS' },
      { path: 'src/common/core/customerGenerator.js', status: 'PASS' },
      { path: 'src/common/core/demandEngine.js', status: 'PASS' },
      { path: 'src/common/core/economy.js', status: 'PASS' },
      { path: 'src/common/core/gameController.js', status: 'PASS' },
      { path: 'src/common/core/gameFlow.js', status: 'PASS' },
      { path: 'src/common/core/gameState.js', status: 'PASS' },
      { path: 'src/common/core/orderResolver.js', status: 'PASS' },
      { path: 'src/common/core/upgradeEngine.js', status: 'PASS' },
      { path: 'src/common/services/saveService.js', status: 'PASS' },
      { path: 'src/common/validation/saveValidator.js', status: 'PASS' },
      { path: 'src/common/validation/stateValidator.js', status: 'PASS' },
      { path: 'src/pages/briefing/index.ux', status: 'PASS' },
      { path: 'src/pages/business/index.ux', status: 'PASS' },
      { path: 'src/pages/stock/index.ux', status: 'PASS' }
    ]
  )
  assert.deepEqual(result.commercialBoundaryOnlyChanges.sort(), [])
})

test('dev-only and seller scans classify current development material', () => {
  assert.equal(devOnlyAudit('dev').status, 'WARN')
  assert.equal(sellerSourceAudit().status, 'PASS')
  assert.ok(sellerSourceAudit().sourceClassification.verifierRuntime.hits.length > 0)
  assert.equal(sellerSourceAudit().sourceClassification.symmetricDrmRisk, 'ACCEPTED FOR V1')
})

test('RPK ZIP parser exposes entry names and content without extracting to disk', () => {
  const entries = parseZipEntries(storedZip('manifest.json', '{"versionCode":44}'))
  assert.equal(entries.length, 1)
  assert.equal(entries[0].name, 'manifest.json')
  assert.equal(entries[0].data.toString('utf8'), '{"versionCode":44}')
})

test('RPK verifier material must exist, use the production profile, and match every copy', () => {
  const words = [
    0x10203040, 0x50607080, 0x90a0b0c0, 0xd0e0f001,
    0x12345678, 0x9abcdef0, 0x0fedcba9, 0x87654321
  ]
  const otherWords = [...words]
  otherWords[7] = 0x87654320
  const expectedFingerprint = fingerprintLicenseMaterial(words)
  const source = renderActiveLicenseSecretModule({
    profile: PRODUCTION_LICENSE_SECRET_PROFILE,
    words
  })
  const otherSource = renderActiveLicenseSecretModule({
    profile: PRODUCTION_LICENSE_SECRET_PROFILE,
    words: otherWords
  })

  const matching = auditRpkVerifierEntries([
    { name: 'app.js', data: Buffer.from(source) },
    { name: 'pages/activation/index.js', data: Buffer.from(source) }
  ], expectedFingerprint)
  assert.equal(matching.status, 'PASS')
  assert.equal(matching.copyCount, 2)
  assert.equal(matching.materialMatch, true)
  assert.equal(auditRpkVerifierEntries([
    { name: 'app.js', data: Buffer.from(source) }
  ], expectedFingerprint.toLowerCase()).status, 'PASS')
  assert.doesNotMatch(JSON.stringify(matching), /10203040/i)

  const conflicting = auditRpkVerifierEntries([
    { name: 'app.js', data: Buffer.from(source) },
    { name: 'pages/activation/index.js', data: Buffer.from(otherSource) }
  ], expectedFingerprint)
  assert.equal(conflicting.status, 'FAIL')
  assert.equal(conflicting.code, 'RPK_VERIFIER_COPIES_MISMATCH')

  const wrongMaterial = auditRpkVerifierEntries([
    { name: 'app.js', data: Buffer.from(otherSource) }
  ], expectedFingerprint)
  assert.equal(wrongMaterial.status, 'FAIL')
  assert.equal(wrongMaterial.code, 'RPK_VERIFIER_MATERIAL_MISMATCH')

  const wrongProfile = auditRpkVerifierEntries([{
    name: 'app.js',
    data: Buffer.from(source.replace(PRODUCTION_LICENSE_SECRET_PROFILE, 'DEVELOPMENT'))
  }], expectedFingerprint)
  assert.equal(wrongProfile.status, 'FAIL')
  assert.equal(wrongProfile.code, 'RPK_VERIFIER_PROFILE_INVALID')

  const missing = auditRpkVerifierEntries([], expectedFingerprint)
  assert.equal(missing.status, 'FAIL')
  assert.equal(missing.code, 'RPK_VERIFIER_MATERIAL_MISSING')
})

test('release build prerequisites and verifier vectors fail closed', () => {
  const complete = {
    deviceCode: 'WS-RE33-BVFD',
    activationCode: 'X43M-4HKB-3NG3',
    wrongCode: 'WGEY-78NZ-GMJU',
    wrongDeviceCode: 'WS-HF2K-VGUB'
  }
  assert.equal(isCompleteProductionTestVector(complete), true)
  assert.equal(isCompleteProductionTestVector({ ...complete, wrongCode: '' }), false)
  assert.equal(canRunSignedReleaseBuild('release', 'PASS', true), true)
  assert.equal(canRunSignedReleaseBuild('release', 'PASS', false), false)
  assert.equal(canRunSignedReleaseBuild('release', 'PENDING', true), false)
  assert.equal(canRunSignedReleaseBuild('dev', 'PASS', true), false)

  const incomplete = spawnSync(process.execPath, [
    'scripts/check-startup-bundle.mjs'
  ], {
    cwd: projectRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      WRIST_SHOP_STARTUP_RPK: '',
      WRIST_SHOP_PRODUCTION_TEST_DEVICE_CODE: complete.deviceCode,
      WRIST_SHOP_PRODUCTION_TEST_ACTIVATION_CODE: '',
      WRIST_SHOP_PRODUCTION_TEST_WRONG_CODE: '',
      WRIST_SHOP_PRODUCTION_TEST_WRONG_DEVICE_CODE: ''
    }
  })
  assert.notEqual(incomplete.status, 0)
  assert.match(
    `${incomplete.stdout}\n${incomplete.stderr}`,
    /production verifier vector incomplete/
  )
})

test('release preflight rejects a format-valid but untrusted Production secret safely', () => {
  const directory = mkdtempSync(resolve(tmpdir(), 'wrist-shop-release-material-'))
  const path = resolve(directory, 'candidate.license-secret.json')
  try {
    writeFileSync(path, JSON.stringify({
      profile: PRODUCTION_LICENSE_SECRET_PROFILE,
      words: [
        0x10203040, 0x50607080, 0x90a0b0c0, 0xd0e0f001,
        0x12345678, 0x9abcdef0, 0x0fedcba9, 0x87654321
      ]
    }), 'utf8')
    const audit = auditProductionLicenseInput(path)
    assert.equal(audit.status, 'FAIL')
    assert.equal(audit.code, 'PRODUCTION_LICENSE_SECRET_FINGERPRINT_MISMATCH')
    assert.equal(audit.materialMatch, false)
    assert.doesNotMatch(JSON.stringify(audit), /10203040/i)
    assert.doesNotMatch(JSON.stringify(audit), /candidate\.license-secret/i)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('RPK provenance binds the packed artifact to one commit, edition, and version', () => {
  const expected = {
    gitCommit: '1234567890abcdef1234567890abcdef12345678',
    edition: 'full-release',
    version: '1.3.20'
  }
  const entries = parseZipEntries(storedZip(
    'app.js',
    `WRIST_SHOP_BUILD_PROVENANCE|gitCommit=${expected.gitCommit}|edition=${expected.edition}|version=${expected.version}`
  ))
  const provenance = extractRpkProvenance(entries)

  assert.equal(verifyRpkProvenance(provenance, expected), true)
  assert.equal(verifyRpkProvenance(provenance, { ...expected, gitCommit: '0'.repeat(40) }), false)
  assert.equal(provenance.markers.length, 1)
})

test('RPK scanner classifies every packed file by context instead of raw keyword alone', () => {
  const findings = classifyRpkEntries([
    { name: 'assets/opaque.bin', data: Buffer.from('C:\\Users\\Administrator\\Codex\\private') },
    { name: 'bundle/app.js.map', data: Buffer.from('{}') },
    { name: 'certificates/release.pem', data: Buffer.from('certificate') },
    { name: 'tools/license-generator/batch.bin', data: Buffer.from('seller-only CLI') },
    { name: 'app.js', data: Buffer.from('generateActivationCode LICENSE_ACTIVATION_SECRET_WORDS') }
  ])
  const classes = findings.map((finding) => finding.classification)
  assert.ok(classes.includes('NEEDS_REVIEW'))
  assert.ok(classes.includes('DEV_LEAK'))
  assert.ok(classes.includes('SECRET_LEAK'))
  assert.ok(classes.includes('SELLER_TOOL_LEAK'))
  assert.ok(classes.includes('RELEASE_REQUIRED_RUNTIME'))
})

test('generic generator, reset, DEV and DEBUG words do not fail without release-leak context', () => {
  const findings = classifyRpkEntries([{
    name: 'common/core/dayGenerator.js',
    data: Buffer.from('const generator = createDayGenerator(); resetCombo(); const labels = ["DEV", "DEBUG"]')
  }])
  assert.deepEqual(findings, [])
})

test('completed QA and chaos branches map into the intended gate groups', () => {
  const groups = classifyCommercialTests([
    'commercialActivationChaos.test.js',
    'commercialReleaseBlockerHotfix.test.js',
    'commercialSoakChaos.test.js',
    'commercialStorageChaos.test.js',
    'deviceBindingReport.test.js',
    'licenseSecurityAudit.test.js',
    'rpkContentAudit.test.js',
    'sellerToolIsolation.test.js'
  ])
  assert.deepEqual(groups.license, [
    'commercialActivationChaos.test.js',
    'deviceBindingReport.test.js',
    'licenseSecurityAudit.test.js'
  ])
  assert.deepEqual(groups.commercialFast, [
    'commercialReleaseBlockerHotfix.test.js',
    'commercialSoakChaos.test.js',
    'commercialStorageChaos.test.js',
    'rpkContentAudit.test.js',
    'sellerToolIsolation.test.js'
  ])
})
