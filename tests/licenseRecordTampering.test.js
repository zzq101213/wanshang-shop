import test from 'node:test'
import assert from 'node:assert/strict'

import { createDeviceIdentityService, createStaticDeviceIdProvider } from '../src/common/license/deviceIdentityService.js'
import { createLicenseManager } from '../src/common/license/licenseManager.js'
import { LICENSE_STORAGE_KEY } from '../src/common/license/licenseStorage.js'
import { generateActivationCode, generateDeviceCode } from '../src/common/license/seedLicenseBackend.js'
import { createMemoryStorageAdapter } from '../src/common/services/saveService.js'

const RAW_DEVICE_A = 'COMMERCIAL-QA-RECORD-A'
const RAW_DEVICE_B = 'COMMERCIAL-QA-RECORD-B'

function createManager(rawDeviceId, adapter) {
  return createLicenseManager({
    deviceIdentityService: createDeviceIdentityService(createStaticDeviceIdProvider(rawDeviceId)),
    storageAdapter: adapter
  })
}

function activationFor(rawDeviceId) {
  const device = generateDeviceCode(rawDeviceId)
  assert.equal(device.ok, true)
  const activation = generateActivationCode(device.value)
  assert.equal(activation.ok, true)
  return activation.value
}

async function createValidRecord() {
  const adapter = createMemoryStorageAdapter()
  const activated = await createManager(RAW_DEVICE_A, adapter).activate(activationFor(RAW_DEVICE_A))
  assert.equal(activated.ok, true)
  return JSON.parse(await adapter.get(LICENSE_STORAGE_KEY))
}

function mutateFirstSymbol(code) {
  const compact = code.replace(/-/g, '')
  const replacement = compact[0] === 'A' ? 'B' : 'A'
  return replacement + compact.slice(1)
}

test('backendId, licenseType, and versionDomain tampering fail closed', async () => {
  const record = await createValidRecord()
  const mutations = [
    ['backendId', 'UNTRUSTED-BACKEND'],
    ['licenseType', 'TEMPORARY'],
    ['versionDomain', 'WRIST_SHOP_OTHER_V1']
  ]

  for (const [field, value] of mutations) {
    const adapter = createMemoryStorageAdapter({
      [LICENSE_STORAGE_KEY]: JSON.stringify({ ...record, [field]: value })
    })
    const status = await createManager(RAW_DEVICE_A, adapter).getLicenseStatus()
    assert.equal(status.activated, false)
    assert.equal(status.code, 'INVALID_LICENSE_RECORD')
  }
})

test('device-code tampering and a valid license from another device fail closed', async () => {
  const record = await createValidRecord()
  const otherDevice = generateDeviceCode(RAW_DEVICE_B)
  assert.equal(otherDevice.ok, true)

  const wrongDeviceRecord = {
    ...record,
    deviceCode: otherDevice.value
  }
  const wrongDeviceStatus = await createManager(
    RAW_DEVICE_A,
    createMemoryStorageAdapter({ [LICENSE_STORAGE_KEY]: JSON.stringify(wrongDeviceRecord) })
  ).getLicenseStatus()
  assert.equal(wrongDeviceStatus.activated, false)
  assert.equal(wrongDeviceStatus.code, 'LICENSE_DEVICE_MISMATCH')

  const otherActivationRecord = {
    ...record,
    activationCode: activationFor(RAW_DEVICE_B)
  }
  const otherActivationStatus = await createManager(
    RAW_DEVICE_A,
    createMemoryStorageAdapter({ [LICENSE_STORAGE_KEY]: JSON.stringify(otherActivationRecord) })
  ).getLicenseStatus()
  assert.equal(otherActivationStatus.activated, false)
  assert.equal(otherActivationStatus.code, 'ACTIVATION_CODE_MISMATCH')
})

test('single-symbol or checksum corruption cannot activate a stored record', async () => {
  const record = await createValidRecord()
  const corrupted = {
    ...record,
    activationCode: mutateFirstSymbol(record.activationCode)
  }
  const status = await createManager(
    RAW_DEVICE_A,
    createMemoryStorageAdapter({ [LICENSE_STORAGE_KEY]: JSON.stringify(corrupted) })
  ).getLicenseStatus()
  assert.equal(status.activated, false)
  assert.match(status.code, /INVALID_ACTIVATION_CODE_CHECKSUM|ACTIVATION_CODE_MISMATCH/)
})
