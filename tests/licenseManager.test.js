import test from 'node:test'
import assert from 'node:assert/strict'

import { SAVE_KEYS } from '../src/constants/saveKeys.js'
import { createDeviceIdentityService, createStaticDeviceIdProvider } from '../src/common/license/deviceIdentityService.js'
import { resolveLicenseDestination } from '../src/common/license/licenseGate.js'
import { createLicenseManager } from '../src/common/license/licenseManager.js'
import { createDevLicenseManager } from '../src/common/license/devLicenseManager.js'
import { LICENSE_STORAGE_KEY } from '../src/common/license/licenseStorage.js'
import { generateActivationCode, generateDeviceCode } from '../src/common/license/seedLicenseBackend.js'
import { createMemoryStorageAdapter, createSaveService } from '../src/common/services/saveService.js'

const RAW_DEVICE_A = 'BAND10PRO-DEVICE-A-2026'
const RAW_DEVICE_B = 'BAND10PRO-DEVICE-B-2026'

function createManager(rawDeviceId, adapter, options = {}) {
  const identity = createDeviceIdentityService(createStaticDeviceIdProvider(rawDeviceId))
  const factory = options.allowDevReset === true
    ? createDevLicenseManager
    : createLicenseManager
  return factory({
    deviceIdentityService: identity,
    storageAdapter: adapter
  })
}

function getActivationCode(rawDeviceId) {
  const device = generateDeviceCode(rawDeviceId)
  assert.equal(device.ok, true)
  const activation = generateActivationCode(device.value)
  assert.equal(activation.ok, true)
  return activation.value
}

test('activation persists and a new manager revalidates it on the same device', async () => {
  const adapter = createMemoryStorageAdapter()
  const activated = await createManager(RAW_DEVICE_A, adapter).activate(getActivationCode(RAW_DEVICE_A))
  assert.equal(activated.ok, true)
  const restarted = createManager(RAW_DEVICE_A, adapter)
  assert.equal(await restarted.isActivated(), true)
  const status = await restarted.getLicenseStatus()
  assert.equal(status.activated, true)
  assert.equal(resolveLicenseDestination(status), 'HOME')
})

test('saved license is rejected on a different device', async () => {
  const adapter = createMemoryStorageAdapter()
  assert.equal((await createManager(RAW_DEVICE_A, adapter).activate(getActivationCode(RAW_DEVICE_A))).ok, true)
  const status = await createManager(RAW_DEVICE_B, adapter).getLicenseStatus()
  assert.equal(status.activated, false)
  assert.equal(status.code, 'LICENSE_DEVICE_MISMATCH')
  assert.equal(resolveLicenseDestination(status), 'ACTIVATION')
})

test('boolean-only and corrupted license storage fail closed', async () => {
  const booleanOnly = createMemoryStorageAdapter({
    [LICENSE_STORAGE_KEY]: JSON.stringify({ activated: true })
  })
  const booleanStatus = await createManager(RAW_DEVICE_A, booleanOnly).getLicenseStatus()
  assert.equal(booleanStatus.activated, false)
  assert.equal(booleanStatus.code, 'INVALID_LICENSE_RECORD')

  const corrupted = createMemoryStorageAdapter({ [LICENSE_STORAGE_KEY]: '{broken' })
  const corruptedStatus = await createManager(RAW_DEVICE_A, corrupted).getLicenseStatus()
  assert.equal(corruptedStatus.ok, false)
  assert.equal(corruptedStatus.activated, false)
  assert.equal(resolveLicenseDestination(corruptedStatus), 'ACTIVATION')
})

test('clearing game save does not clear a valid license', async () => {
  const adapter = createMemoryStorageAdapter()
  const saveService = createSaveService(adapter)
  await saveService.saveGame({ coins: 88 })
  const manager = createManager(RAW_DEVICE_A, adapter)
  assert.equal((await manager.activate(getActivationCode(RAW_DEVICE_A))).ok, true)
  assert.equal((await saveService.deleteGame()).ok, true)
  assert.equal(await manager.isActivated(), true)
  assert.notEqual(await adapter.get(LICENSE_STORAGE_KEY), '')
})

test('bad game save does not affect license and bad activation does not affect save', async () => {
  const adapter = createMemoryStorageAdapter({ [SAVE_KEYS.GAME_STATE]: '{broken' })
  const manager = createManager(RAW_DEVICE_A, adapter)
  assert.equal((await manager.activate(getActivationCode(RAW_DEVICE_A))).ok, true)
  assert.equal(await manager.isActivated(), true)
  assert.equal((await createSaveService(adapter).loadGame()).ok, false)

  const gameSaveBefore = await adapter.get(SAVE_KEYS.GAME_STATE)
  const failed = await manager.activate('AAAA-AAAA-AAAA')
  assert.equal(failed.ok, false)
  assert.equal(await adapter.get(SAVE_KEYS.GAME_STATE), gameSaveBefore)
})

test('device and storage read failures safely route to activation', async () => {
  const failingIdentity = createDeviceIdentityService({
    async getDeviceId() { throw new Error('device unavailable') }
  })
  const deviceManager = createLicenseManager({
    deviceIdentityService: failingIdentity,
    storageAdapter: createMemoryStorageAdapter()
  })
  const deviceStatus = await deviceManager.getLicenseStatus()
  assert.equal(deviceStatus.ok, false)
  assert.equal(deviceStatus.activated, false)
  assert.equal(resolveLicenseDestination(deviceStatus), 'ACTIVATION')

  const storageManager = createManager(RAW_DEVICE_A, {
    async get() { throw new Error('storage unavailable') },
    async set() {},
    async delete() {}
  })
  const storageStatus = await storageManager.getLicenseStatus()
  assert.equal(storageStatus.ok, false)
  assert.equal(storageStatus.activated, false)
  assert.equal(resolveLicenseDestination(storageStatus), 'ACTIVATION')
})

test('license uses a separate storage key from game state', async () => {
  const adapter = createMemoryStorageAdapter()
  const manager = createManager(RAW_DEVICE_A, adapter)
  assert.equal((await manager.activate(getActivationCode(RAW_DEVICE_A))).ok, true)
  assert.equal(await adapter.get(SAVE_KEYS.GAME_STATE), '')
  assert.notEqual(await adapter.get(LICENSE_STORAGE_KEY), '')
  assert.notEqual(LICENSE_STORAGE_KEY, SAVE_KEYS.GAME_STATE)
})

test('development reset is disabled by default and explicit when enabled', async () => {
  const adapter = createMemoryStorageAdapter()
  const saveService = createSaveService(adapter)
  await saveService.saveGame({ coins: 88, day: 7 })
  const manager = createManager(RAW_DEVICE_A, adapter)
  assert.equal(manager.clearActivationForDev, undefined)
  const devManager = createManager(RAW_DEVICE_A, adapter, { allowDevReset: true })
  assert.equal((await devManager.activate(getActivationCode(RAW_DEVICE_A))).ok, true)
  assert.equal((await devManager.clearActivationForDev()).ok, true)
  assert.equal(await devManager.isActivated(), false)
  assert.deepEqual((await saveService.loadGame()).value, { coins: 88, day: 7 })
})
