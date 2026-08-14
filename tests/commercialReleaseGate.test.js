import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  classifyCommercialTests,
  classifyRpkEntries,
  commonJsAudit,
  devOnlyAudit,
  extractRpkProvenance,
  frozenCoreAudit,
  parseZipEntries,
  sellerSourceAudit,
  verifyRpkProvenance,
  versionAudit
} from '../scripts/commercial-release-gate.mjs'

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
  assert.equal(result.businessWorkingTreeShaMatch, true)
  assert.equal(result.unexpectedProductionChanges.length, 0)
  assert.deepEqual(
    result.approvedCommercialCoreHotfixes.map(({ path, status }) => ({ path, status })),
    [
      { path: 'src/common/core/gameController.js', status: 'PASS' },
      { path: 'src/common/services/saveService.js', status: 'PASS' }
    ]
  )
  assert.deepEqual(result.commercialBoundaryOnlyChanges.sort(), [
    'src/pages/briefing/index.ux',
    'src/pages/business/index.ux',
    'src/pages/stock/index.ux'
  ])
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
