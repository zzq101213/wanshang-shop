import test from 'node:test'
import assert from 'node:assert/strict'

import { SAVE_KEYS } from '../src/constants/saveKeys.js'
import { createDeviceIdentityService, createStaticDeviceIdProvider } from '../src/common/license/deviceIdentityService.js'
import { createLicenseManager } from '../src/common/license/licenseManager.js'
import { createDevLicenseManager } from '../src/common/license/devLicenseManager.js'
import { LICENSE_STORAGE_KEY } from '../src/common/license/licenseStorage.js'
import { generateActivationCode, generateDeviceCode } from '../src/common/license/seedLicenseBackend.js'
import { createMemoryStorageAdapter, createSaveService } from '../src/common/services/saveService.js'

const RAW_DEVICE_ID = 'COMMERCIAL-QA-STORAGE-DEVICE'
const GAME_STATE = Object.freeze({ schemaVersion: 1, coins: 88, day: 2 })

function createManager(adapter, allowDevReset = false) {
  const factory = allowDevReset ? createDevLicenseManager : createLicenseManager
  return factory({
    deviceIdentityService: createDeviceIdentityService(createStaticDeviceIdProvider(RAW_DEVICE_ID)),
    storageAdapter: adapter
  })
}

function getActivationCode() {
  const device = generateDeviceCode(RAW_DEVICE_ID)
  assert.equal(device.ok, true)
  const activation = generateActivationCode(device.value)
  assert.equal(activation.ok, true)
  return activation.value
}

async function seedGameAndLicense(adapter) {
  assert.equal((await createSaveService(adapter).saveGame(GAME_STATE)).ok, true)
  assert.equal((await createManager(adapter).activate(getActivationCode())).ok, true)
}

test('clearGameSave keeps the license intact', async () => {
  const adapter = createMemoryStorageAdapter()
  await seedGameAndLicense(adapter)
  assert.equal((await createSaveService(adapter).deleteGame()).ok, true)
  assert.equal(await createManager(adapter).isActivated(), true)
  assert.equal(await adapter.get(SAVE_KEYS.GAME_STATE), '')
})

test('clearLicense keeps the game save intact', async () => {
  const adapter = createMemoryStorageAdapter()
  await seedGameAndLicense(adapter)
  const gameBefore = await adapter.get(SAVE_KEYS.GAME_STATE)
  assert.equal((await createManager(adapter, true).clearActivationForDev()).ok, true)
  assert.equal(await adapter.get(SAVE_KEYS.GAME_STATE), gameBefore)
  assert.equal(await adapter.get(LICENSE_STORAGE_KEY), '')
})

test('corruptGameSave keeps the license intact', async () => {
  const adapter = createMemoryStorageAdapter()
  await seedGameAndLicense(adapter)
  await adapter.set(SAVE_KEYS.GAME_STATE, '{broken')
  assert.equal((await createSaveService(adapter).loadGame()).ok, false)
  assert.equal(await createManager(adapter).isActivated(), true)
})

test('corruptLicense keeps the game save intact', async () => {
  const adapter = createMemoryStorageAdapter()
  await seedGameAndLicense(adapter)
  const gameBefore = await adapter.get(SAVE_KEYS.GAME_STATE)
  await adapter.set(LICENSE_STORAGE_KEY, '{broken')
  const status = await createManager(adapter).getLicenseStatus()
  assert.equal(status.activated, false)
  assert.equal(await adapter.get(SAVE_KEYS.GAME_STATE), gameBefore)
})

test('license storage write failure leaves the game save unchanged', async () => {
  const gameRaw = JSON.stringify(GAME_STATE)
  const values = { [SAVE_KEYS.GAME_STATE]: gameRaw }
  const adapter = {
    async get(key) {
      return Object.hasOwn(values, key) ? values[key] : ''
    },
    async set(key, value) {
      if (key === LICENSE_STORAGE_KEY) throw new Error('simulated license write failure')
      values[key] = value
    },
    async delete(key) {
      delete values[key]
    }
  }

  const result = await createManager(adapter).activate(getActivationCode())
  assert.equal(result.ok, false)
  assert.equal(result.code, 'LICENSE_STORAGE_WRITE_FAILED')
  assert.equal(await adapter.get(SAVE_KEYS.GAME_STATE), gameRaw)
})
