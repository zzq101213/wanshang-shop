import test from 'node:test'
import assert from 'node:assert/strict'

import { auditRpkSnapshot } from '../tools/commercial-qa/audit-rpk.mjs'

test('a clean runtime-only archive passes both RPK gates', () => {
  const result = auditRpkSnapshot(
    ['manifest.json', 'app.js', 'pages/home/index.js'],
    'runtime application content'
  )
  assert.equal(result.sellerToolLeakagePass, true)
  assert.equal(result.rpkContentAuditPass, true)
})

test('seller tools, tests, vectors, and batch files fail the leakage gate', () => {
  const result = auditRpkSnapshot(
    [
      'tools/license-generator/generate-license.mjs',
      'tests/licenseAlgorithm.test.js',
      'docs/seller/README.md',
      'devices.txt',
      'licenses.csv'
    ],
    'test-vectors.json'
  )
  assert.equal(result.sellerToolLeakagePass, false)
  assert.equal(result.rpkContentAuditPass, false)
  assert.equal(result.sellerFindings.length > 0, true)
})

test('development diagnostics fail release while seller leakage remains clean', () => {
  const result = auditRpkSnapshot(
    ['manifest.json', 'pages/device-diagnostic/index.js'],
    'COMMERCIAL DEV ONLY clearActivationForDev'
  )
  assert.equal(result.sellerToolLeakagePass, true)
  assert.equal(result.rpkContentAuditPass, false)
  assert.deepEqual(result.releaseBlockers.sort(), [
    'COMMERCIAL DEV ONLY marker',
    'development activation reset',
    'device diagnostic page'
  ])
})

test('required symmetric verifier material is reported but not misclassified as seller tooling', () => {
  const result = auditRpkSnapshot(
    ['common/license/seedLicenseBackend.js'],
    'seedLicenseBackend LICENSE_PERMANENT_FULL_V1 generateActivationCode'
  )
  assert.equal(result.sellerToolLeakagePass, true)
  assert.equal(result.rpkContentAuditPass, true)
  assert.equal(result.verifierMaterial.length, 3)
})
