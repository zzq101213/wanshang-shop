import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classifyCommercialTests, commonJsAudit, devOnlyAudit, frozenCoreAudit, parseZipEntries, sellerSourceAudit, versionAudit } from '../scripts/commercial-release-gate.mjs'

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
  assert.equal(result.businessWorkingTreeShaMatch, true)
  assert.equal(result.unexpectedProductionChanges.length, 0)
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

test('completed QA and chaos branches map into the intended gate groups', () => {
  const groups = classifyCommercialTests([
    'commercialActivationChaos.test.js',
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
    'commercialSoakChaos.test.js',
    'commercialStorageChaos.test.js',
    'rpkContentAudit.test.js',
    'sellerToolIsolation.test.js'
  ])
})
