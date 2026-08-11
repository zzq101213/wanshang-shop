import test from 'node:test'
import assert from 'node:assert/strict'

import { createActivationFlow, normalizeActivationInput } from '../src/common/license/activationFlow.js'
import { createDeviceIdentityService, createStaticDeviceIdProvider } from '../src/common/license/deviceIdentityService.js'
import { createLicenseManager } from '../src/common/license/licenseManager.js'
import { LICENSE_STORAGE_KEY } from '../src/common/license/licenseStorage.js'
import { generateActivationCode, generateDeviceCode } from '../src/common/license/seedLicenseBackend.js'
import { createMemoryStorageAdapter } from '../src/common/services/saveService.js'

const RAW_DEVICE_ID = 'BAND10PRO-DEVICE-A-2026'

function createManager(adapter) {
  return createLicenseManager({
    deviceIdentityService: createDeviceIdentityService(createStaticDeviceIdProvider(RAW_DEVICE_ID)),
    storageAdapter: adapter
  })
}

function getCodes() {
  const device = generateDeviceCode(RAW_DEVICE_ID)
  assert.equal(device.ok, true)
  const activation = generateActivationCode(device.value)
  assert.equal(activation.ok, true)
  return { deviceCode: device.value, activationCode: activation.value }
}

test('activation input ignores separators, normalizes case and rejects illegal symbols before manager', async () => {
  const { activationCode } = getCodes()
  const loose = ` ${activationCode.toLowerCase().replace(/-/g, ' ')} `
  assert.deepEqual(normalizeActivationInput(loose), {
    ok: true,
    value: activationCode,
    compact: activationCode.replace(/-/g, '')
  })

  let activateCalls = 0
  const flow = createActivationFlow({
    licenseManager: {
      async activate() { activateCalls += 1; return { ok: true } },
      async getLicenseStatus() { return { ok: true, activated: true } }
    }
  })
  assert.equal((await flow.activate('')).code, 'ACTIVATION_CODE_REQUIRED')
  assert.equal((await flow.activate('AAAA-AAAA-AAA!')).code, 'INVALID_ACTIVATION_INPUT')
  assert.equal((await flow.activate('A')).code, 'INVALID_ACTIVATION_INPUT')
  assert.equal(activateCalls, 0)
})

test('valid activation is re-read from storage before completing once', async () => {
  const adapter = createMemoryStorageAdapter()
  const manager = createManager(adapter)
  const { deviceCode, activationCode } = getCodes()
  let completed = 0
  const flow = createActivationFlow({
    licenseManager: manager,
    onActivated() { completed += 1 }
  })

  const result = await flow.activate(activationCode)
  assert.equal(result.ok, true)
  assert.equal(result.status.deviceCode, deviceCode)
  assert.equal(await manager.isActivated(), true)
  assert.notEqual(await adapter.get(LICENSE_STORAGE_KEY), '')
  assert.equal(completed, 1)

  const repeated = await flow.activate(activationCode)
  assert.equal(repeated.ok, false)
  assert.equal(repeated.code, 'ACTIVATION_ALREADY_COMPLETED')
  assert.equal(completed, 1)
})

test('wrong code and storage write failure never complete activation', async () => {
  const wrongAdapter = createMemoryStorageAdapter()
  let wrongCompleted = 0
  const wrongFlow = createActivationFlow({
    licenseManager: createManager(wrongAdapter),
    onActivated() { wrongCompleted += 1 }
  })
  const wrong = await wrongFlow.activate('AAAA-AAAA-AAAA')
  assert.equal(wrong.ok, false)
  assert.equal(wrongCompleted, 0)
  assert.equal(await wrongAdapter.get(LICENSE_STORAGE_KEY), '')

  const writeFailure = createManager({
    async get() { return '' },
    async set() { throw new Error('disk full') },
    async delete() {}
  })
  let writeCompleted = 0
  const failed = await createActivationFlow({
    licenseManager: writeFailure,
    onActivated() { writeCompleted += 1 }
  }).activate(getCodes().activationCode)
  assert.equal(failed.ok, false)
  assert.equal(failed.code, 'LICENSE_STORAGE_WRITE_FAILED')
  assert.equal(writeCompleted, 0)
})

test('acknowledged write that is not persisted fails read-back and does not complete', async () => {
  const adapter = {
    async get() { return '' },
    async set() {},
    async delete() {}
  }
  let completed = 0
  const result = await createActivationFlow({
    licenseManager: createManager(adapter),
    onActivated() { completed += 1 }
  }).activate(getCodes().activationCode)

  assert.equal(result.ok, false)
  assert.equal(result.code, 'LICENSE_PERSISTENCE_VERIFICATION_FAILED')
  assert.equal(completed, 0)
})

test('double activation click shares no second request and cannot navigate twice', async () => {
  let release
  const pending = new Promise((resolve) => { release = resolve })
  let activateCalls = 0
  let statusCalls = 0
  let completed = 0
  const manager = {
    async activate() {
      activateCalls += 1
      await pending
      return { ok: true }
    },
    async getLicenseStatus() {
      statusCalls += 1
      return { ok: true, activated: true, deviceCode: 'WS-AAAA-AAAA' }
    }
  }
  const flow = createActivationFlow({
    licenseManager: manager,
    onActivated() { completed += 1 }
  })
  const activationCode = getCodes().activationCode

  const first = flow.activate(activationCode)
  const second = await flow.activate(activationCode)
  assert.equal(second.code, 'ACTIVATION_IN_PROGRESS')
  assert.equal(activateCalls, 1)
  release()
  await first
  assert.equal(statusCalls, 1)
  assert.equal(completed, 1)
})

test('activation timeout fails closed and never calls the success callback', async () => {
  let activatedCallbacks = 0
  const flow = createActivationFlow({
    licenseManager: {
      activate() {
        return new Promise(() => {})
      },
      async getLicenseStatus() {
        return { ok: true, activated: true, deviceCode: 'WS-2346-789A' }
      }
    },
    timeoutMs: 20,
    onActivated() {
      activatedCallbacks += 1
    }
  })

  const result = await flow.activate(getCodes().activationCode)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'ACTIVATION_TIMEOUT')
  assert.equal(activatedCallbacks, 0)
  assert.equal(flow.isActivating(), false)
})
