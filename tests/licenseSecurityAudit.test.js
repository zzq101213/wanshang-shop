import test from 'node:test'
import assert from 'node:assert/strict'

import {
  DEVICE_CODE_HMAC_DOMAIN,
  LICENSE_HMAC_DOMAIN,
  LICENSE_VERSION_DOMAIN,
  generateActivationCode,
  generateDeviceCode,
  normalizeActivationCode,
  normalizeDeviceCode,
  verifyActivationCode
} from '../src/common/license/seedLicenseBackend.js'

const RAW_DEVICE_A = 'COMMERCIAL-QA-DEVICE-A'
const RAW_DEVICE_B = 'COMMERCIAL-QA-DEVICE-B'

function createFixture() {
  const deviceA = generateDeviceCode(RAW_DEVICE_A)
  const deviceB = generateDeviceCode(RAW_DEVICE_B)
  assert.equal(deviceA.ok, true)
  assert.equal(deviceB.ok, true)
  const activationA = generateActivationCode(deviceA.value)
  assert.equal(activationA.ok, true)
  return {
    deviceA: deviceA.value,
    deviceB: deviceB.value,
    activationA: activationA.value
  }
}

function mutateFirstSymbol(code) {
  const compact = code.replace(/-/g, '')
  const replacement = compact[0] === 'A' ? 'B' : 'A'
  return replacement + compact.slice(1)
}

function assertFormalFailure(callback) {
  let result
  assert.doesNotThrow(() => {
    result = callback()
  })
  assert.equal(result.ok, false)
  assert.equal(typeof result.code, 'string')
  assert.equal(typeof result.message, 'string')
}

test('commercial license domains remain isolated and version-independent', () => {
  assert.equal(DEVICE_CODE_HMAC_DOMAIN, 'DEVICE_CODE_V1')
  assert.equal(LICENSE_HMAC_DOMAIN, 'LICENSE_PERMANENT_FULL_V1')
  assert.equal(LICENSE_VERSION_DOMAIN, 'WRIST_SHOP_FULL_V1')
  assert.notEqual(DEVICE_CODE_HMAC_DOMAIN, LICENSE_HMAC_DOMAIN)

  const { deviceA, activationA } = createFixture()
  for (const gameVersion of ['1.3.20', 'build44', '999.0.0']) {
    assert.equal(verifyActivationCode(deviceA, activationA, { gameVersion }).ok, true)
  }
})

test('documented case, whitespace, and hyphen normalization stays compatible', () => {
  const { deviceA, activationA } = createFixture()
  const acceptedPairs = [
    [deviceA.toLowerCase(), activationA.toLowerCase()],
    [`  ${deviceA}  `, `  ${activationA}  `],
    [deviceA.replace(/-/g, ''), activationA.replace(/-/g, '')],
    [deviceA.replace(/-/g, '---'), activationA.replace(/-/g, '--')],
    [deviceA.replace(/-/g, ' \t '), activationA.replace(/-/g, '  ')]
  ]

  for (const [deviceCode, activationCode] of acceptedPairs) {
    assert.equal(verifyActivationCode(deviceCode, activationCode).ok, true)
  }
})

test('malformed string inputs fail formally without throwing', () => {
  const { deviceA, activationA } = createFixture()
  const malformedActivationCodes = [
    '',
    '   ',
    'A',
    'AAAA-AAAA-AAAA-AAAA',
    'OOOO-OOOO-OOOO',
    `\u200B${activationA}`,
    `Ａ${activationA.slice(1)}`,
    `${activationA}TRASH`,
    `TRASH${activationA}`,
    activationA + activationA,
    'A'.repeat(10000),
    mutateFirstSymbol(activationA)
  ]

  for (const activationCode of malformedActivationCodes) {
    assertFormalFailure(() => verifyActivationCode(deviceA, activationCode))
  }
})

test('null, undefined, number, object, and other non-string inputs fail formally', () => {
  const { deviceA, activationA } = createFixture()
  const invalidValues = [null, undefined, 42, {}, [], true, Symbol('code'), 10n]

  for (const invalid of invalidValues) {
    assertFormalFailure(() => normalizeDeviceCode(invalid))
    assertFormalFailure(() => normalizeActivationCode(invalid))
    assertFormalFailure(() => verifyActivationCode(invalid, activationA))
    assertFormalFailure(() => verifyActivationCode(deviceA, invalid))
  }
})

test('wrong device, illegal device characters, and concatenated fragments fail', () => {
  const { deviceA, deviceB, activationA } = createFixture()
  assertFormalFailure(() => verifyActivationCode(deviceB, activationA))

  for (const deviceCode of [
    'WS-OOOO-OOOO',
    'WS-1234-5678',
    `${deviceA}@`,
    `\u200B${deviceA}`,
    deviceA + deviceA,
    mutateFirstSymbol(deviceA.slice(3))
  ]) {
    assertFormalFailure(() => verifyActivationCode(deviceCode, activationA))
  }
})
