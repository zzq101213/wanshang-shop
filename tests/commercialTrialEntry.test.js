import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { createLicenseManager } from '../src/common/license/licenseManager.js'
import { LICENSE_MODE } from '../src/common/license/entitlement.js'
import {
  TRIAL_MAX_DAY,
  canContinueAfterSettlement,
  canPlayDay,
  requiresFullLicenseForSave
} from '../src/common/license/trialGate.js'
import { LICENSE_STORAGE_KEY } from '../src/common/license/licenseStorage.js'
import { createDeviceIdentityService, createStaticDeviceIdProvider } from '../src/common/license/deviceIdentityService.js'
import { generateActivationCode, generateDeviceCode } from '../src/common/license/seedLicenseBackend.js'
import { createMemoryStorageAdapter } from '../src/common/services/saveService.js'

const RAW_DEVICE_ID = 'TRIAL-HOME-ENTRY-DEVICE-2026'
const DEVICE_CODE = generateDeviceCode(RAW_DEVICE_ID).value
const ACTIVATION_CODE = generateActivationCode(DEVICE_CODE).value

function createManager(adapter, deviceIdentityService = null, operationTimeoutMs = 30) {
  return createLicenseManager({
    deviceIdentityService: deviceIdentityService || createDeviceIdentityService(
      createStaticDeviceIdProvider(RAW_DEVICE_ID)
    ),
    storageAdapter: adapter,
    operationTimeoutMs
  })
}

test('fresh, corrupt, failed and timed-out storage all open as TRIAL without device API', async () => {
  let deviceCalls = 0
  const forbiddenDevice = {
    async getDeviceCode() {
      deviceCalls += 1
      throw new Error('startup must not read device identity')
    }
  }
  const never = new Promise(() => {})
  const cases = [
    createMemoryStorageAdapter(),
    createMemoryStorageAdapter({ [LICENSE_STORAGE_KEY]: '{broken' }),
    { async get() { throw new Error('storage unavailable') }, async set() {} },
    { get() { return never }, async set() {} }
  ]

  for (const adapter of cases) {
    const entitlement = await createManager(adapter, forbiddenDevice, 10).getEntitlement()
    assert.equal(entitlement.ok, true)
    assert.equal(entitlement.mode, LICENSE_MODE.TRIAL)
    assert.equal(entitlement.activated, false)
  }
  assert.equal(deviceCalls, 0)
})

test('existing valid license opens FULL and survives manager restart without reactivation', async () => {
  const adapter = createMemoryStorageAdapter()
  const manager = createManager(adapter)
  assert.equal((await manager.activate(ACTIVATION_CODE)).ok, true)

  let startupDeviceCalls = 0
  const restarted = createManager(adapter, {
    async getDeviceCode() {
      startupDeviceCalls += 1
      throw new Error('not needed during startup')
    }
  })
  const entitlement = await restarted.getEntitlement()
  assert.equal(entitlement.mode, LICENSE_MODE.FULL)
  assert.equal(entitlement.activated, true)
  assert.equal(entitlement.deviceCode, DEVICE_CODE)
  assert.equal(startupDeviceCalls, 0)
})

test('trial allows complete days 1-3 and blocks day 4 without mutating advanced saves', () => {
  const trial = { mode: LICENSE_MODE.TRIAL }
  const full = { mode: LICENSE_MODE.FULL }
  assert.equal(TRIAL_MAX_DAY, 3)
  for (const day of [1, 2, 3]) assert.equal(canPlayDay(day, trial), true)
  assert.equal(canPlayDay(4, trial), false)
  assert.equal(canPlayDay(30, trial), false)
  assert.equal(canPlayDay(30, full), true)
  assert.equal(canContinueAfterSettlement({ day: 3 }, trial), false)
  assert.equal(canContinueAfterSettlement({ day: 3 }, full), true)

  const advanced = {
    day: 18,
    coins: 1234,
    storeExp: 300,
    shopLevel: 4,
    inventory: { candy: 9 },
    upgrades: { newSign: true },
    currentDay: { eventId: 'sportsDay' }
  }
  const before = JSON.stringify(advanced)
  assert.equal(requiresFullLicenseForSave(advanced, trial), true)
  assert.equal(JSON.stringify(advanced), before)
})

test('commercial source contracts are HOME-first and keep device identity out of startup', () => {
  const manifest = JSON.parse(readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8'))
  const app = readFileSync(new URL('../src/app.ux', import.meta.url), 'utf8')
  const home = readFileSync(new URL('../src/pages/home/index.ux', import.meta.url), 'utf8')
  const settlement = readFileSync(new URL('../src/pages/settlement/index.ux', import.meta.url), 'utf8')
  const activation = readFileSync(new URL('../src/pages/activation/index.ux', import.meta.url), 'utf8')

  assert.equal(manifest.router.entry, 'pages/home')
  assert.match(app, /getEntitlement/)
  assert.doesNotMatch(app, /getLicenseStatus\s*\(/)
  assert.doesNotMatch(app, /getDeviceCode\s*\(/)
  assert.match(home, /激活正式版/)
  assert.match(home, /requiresFullLicenseForSave/)
  assert.match(settlement, /canContinueAfterSettlement/)
  assert.match(activation, /返回主页/)
  assert.match(activation, /正式版已激活/)
})
