import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

import {
  createDeviceIdentityService,
  createStaticDeviceIdProvider
} from '../src/common/license/deviceIdentityService.js'
import { LICENSE_DESTINATIONS, resolveLicenseDestination } from '../src/common/license/licenseGate.js'
import { createLicenseManager } from '../src/common/license/licenseManager.js'
import { createLicenseStorage } from '../src/common/license/licenseStorage.js'
import { runAsyncOperation } from '../src/common/license/asyncOperation.js'
import {
  generateActivationCode,
  generateDeviceCode
} from '../src/common/license/seedLicenseBackend.js'
import { createMemoryStorageAdapter } from '../src/common/services/saveService.js'
import { ROUTES } from '../src/constants/routes.js'

const RAW_DEVICE_ID = 'BAND10PRO-COMMERCIAL-CHAOS-2026'
const DEVICE_CODE_RESULT = generateDeviceCode(RAW_DEVICE_ID)
if (!DEVICE_CODE_RESULT.ok) throw new Error('commercial chaos fixture device code is invalid')
const DEVICE_CODE = DEVICE_CODE_RESULT.value
const ACTIVATION_CODE_RESULT = generateActivationCode(DEVICE_CODE)
if (!ACTIVATION_CODE_RESULT.ok) throw new Error('commercial chaos fixture activation code is invalid')
const ACTIVATION_CODE = ACTIVATION_CODE_RESULT.value

const diagnosticPageSource = readFileSync(
  new URL('../src/pages/device-diagnostic/index.ux', import.meta.url),
  'utf8'
)
const velaDeviceIdProviderSource = readFileSync(
  new URL('../src/common/license/velaDeviceIdProvider.js', import.meta.url),
  'utf8'
)

function loadVelaDeviceIdProviderFactory() {
  const executable = velaDeviceIdProviderSource
    .replace(/^import[^\n]*\n/m, '')
    .replace(
      /export\s+function\s+createVelaDeviceIdProvider/,
      'globalThis.__factory = function createVelaDeviceIdProvider'
    )
  const context = { device: {} }
  vm.runInNewContext(executable, context, {
    filename: 'src/common/license/velaDeviceIdProvider.js'
  })
  assert.equal(typeof context.__factory, 'function')
  return context.__factory
}

const createVelaDeviceIdProvider = loadVelaDeviceIdProviderFactory()

function deferred() {
  let resolve
  let reject
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

function nextTurn() {
  return new Promise((resolve) => setImmediate(resolve))
}

function createManager(storageAdapter, deviceIdentityService = null) {
  const identity = deviceIdentityService || createDeviceIdentityService(
    createStaticDeviceIdProvider(RAW_DEVICE_ID)
  )
  return createLicenseManager({
    deviceIdentityService: identity,
    storageAdapter
  })
}

function instantiateDiagnosticPage(deviceIdProvider, storageAdapter = createMemoryStorageAdapter()) {
  const scriptMatch = diagnosticPageSource.match(/<script>([\s\S]*?)<\/script>/)
  assert.ok(scriptMatch, 'device diagnostic page must contain a script block')

  const executable = scriptMatch[1]
    .replace(/import\s+(?:\{[\s\S]*?\}|[^\n]+)\s+from\s+['"][^'"]+['"]\s*/g, '')
    .replace(/export\s+default\s+/, 'globalThis.__pageDefinition = ')

  const context = {
    createDeviceIdentityService,
    createStaticDeviceIdProvider,
    createLicenseManager,
    runAsyncOperation,
    resolveLicenseDestination,
    LICENSE_DESTINATIONS,
    ROUTES,
    router: { replace() {} },
    createVelaDeviceIdProvider: () => deviceIdProvider,
    createVelaStorageAdapter: () => storageAdapter,
    console: {
      info() {},
      error() {},
      log() {}
    }
  }
  vm.runInNewContext(executable, context, {
    filename: 'src/pages/device-diagnostic/index.ux'
  })

  const definition = context.__pageDefinition
  assert.ok(definition && definition.private, 'device diagnostic page definition must load')
  const page = { ...definition.private }
  for (const [name, value] of Object.entries(definition)) {
    if (name !== 'private') page[name] = value
  }
  return page
}

function visibleDiagnosticState(page) {
  return {
    deviceApiStatus: page.deviceApiStatus,
    deviceStatusClass: page.deviceStatusClass,
    deviceCode: page.deviceCode,
    licenseStatus: page.licenseStatus,
    rawDeviceIdLength: page.rawDeviceIdLength,
    errorMessage: page.errorMessage,
    retryLabel: page.retryLabel
  }
}

test('ten activation taps (including a double-click while in flight) share one verification and save', async () => {
  const verificationGate = deferred()
  const storage = createMemoryStorageAdapter()
  const originalSet = storage.set
  const stats = {
    deviceRequests: 0,
    deviceRequestsInFlight: 0,
    maxDeviceRequestsInFlight: 0,
    storageWrites: 0
  }
  storage.set = async (key, value) => {
    stats.storageWrites += 1
    return originalSet(key, value)
  }

  const identity = {
    async getDeviceCode() {
      stats.deviceRequests += 1
      stats.deviceRequestsInFlight += 1
      stats.maxDeviceRequestsInFlight = Math.max(
        stats.maxDeviceRequestsInFlight,
        stats.deviceRequestsInFlight
      )
      await verificationGate.promise
      stats.deviceRequestsInFlight -= 1
      return { ok: true, value: DEVICE_CODE }
    }
  }
  const manager = createManager(storage, identity)

  const firstTap = manager.activate(ACTIVATION_CODE)
  const doubleClick = manager.activate(ACTIVATION_CODE)
  const inFlightRetaps = Array.from(
    { length: 8 },
    () => manager.activate(ACTIVATION_CODE)
  )
  await nextTurn()
  verificationGate.resolve()
  const results = await Promise.all([firstTap, doubleClick, ...inFlightRetaps])

  assert.equal(results.every((result) => result.ok === true), true)
  assert.deepEqual(stats, {
    deviceRequests: 1,
    deviceRequestsInFlight: 0,
    maxDeviceRequestsInFlight: 1,
    storageWrites: 1
  })
})

test('submitting the same code after activation is idempotent and does not save twice', async () => {
  const memory = createMemoryStorageAdapter()
  const originalSet = memory.set
  let storageWrites = 0
  memory.set = async (key, value) => {
    storageWrites += 1
    return originalSet(key, value)
  }
  const manager = createManager(memory)

  assert.equal((await manager.activate(ACTIVATION_CODE)).ok, true)
  assert.equal((await manager.activate(ACTIVATION_CODE)).ok, true)
  assert.equal(await manager.isActivated(), true)
  assert.equal(storageWrites, 1, 'the second identical activation must reuse the committed license')
})

test('activation never reports success before the storage commit and restart revalidates it', async () => {
  const commitGate = deferred()
  const saveStarted = deferred()
  let committedValue = ''
  const storage = {
    async get() {
      return committedValue
    },
    async set(_key, value) {
      saveStarted.resolve()
      await commitGate.promise
      committedValue = value
    },
    async delete() {
      committedValue = ''
    }
  }
  const manager = createManager(storage)
  let activationSettled = false
  const activation = manager.activate(ACTIVATION_CODE).finally(() => {
    activationSettled = true
  })

  await saveStarted.promise
  await nextTurn()
  assert.equal(activationSettled, false, 'activation must wait for the physical storage write')

  const restartedDuringWrite = createManager(storage)
  const duringWriteStatus = await restartedDuringWrite.getLicenseStatus()
  assert.equal(duringWriteStatus.activated, false)
  assert.equal(resolveLicenseDestination(duringWriteStatus), 'ACTIVATION')

  commitGate.resolve()
  assert.equal((await activation).ok, true)
  const restartedAfterCommit = createManager(storage)
  const committedStatus = await restartedAfterCommit.getLicenseStatus()
  assert.equal(committedStatus.activated, true)
  assert.equal(resolveLicenseDestination(committedStatus), 'HOME')
})

test('a storage write failure fails closed and leaves a restart unactivated', async () => {
  const storage = {
    async get() {
      return ''
    },
    async set() {
      throw new Error('simulated storage failure')
    },
    async delete() {}
  }
  const manager = createManager(storage)

  const result = await manager.activate(ACTIVATION_CODE)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'LICENSE_STORAGE_WRITE_FAILED')
  const restartedStatus = await createManager(storage).getLicenseStatus()
  assert.equal(restartedStatus.activated, false)
  assert.equal(resolveLicenseDestination(restartedStatus), 'ACTIVATION')
})

test('activation success requires a storage read-back re-verification before HOME', async () => {
  let storageWrites = 0
  const acknowledgingButDroppingStorage = {
    async get() {
      return ''
    },
    async set() {
      storageWrites += 1
    },
    async delete() {}
  }
  const manager = createManager(acknowledgingButDroppingStorage)

  const activation = await manager.activate(ACTIVATION_CODE)
  const statusAfterAcknowledgedWrite = await manager.getLicenseStatus()
  assert.equal(storageWrites, 1)
  assert.equal(statusAfterAcknowledgedWrite.activated, false)
  assert.equal(resolveLicenseDestination(statusAfterAcknowledgedWrite), 'ACTIVATION')
  assert.equal(
    activation.ok,
    false,
    'activate() must not report success when the persisted record cannot be read back'
  )
})

test('read-back mismatch, corruption and wrong device all fail closed', async () => {
  const transforms = [
    (raw) => JSON.stringify({
      ...JSON.parse(raw),
      activationCode: '2346-789A-BCDE'
    }),
    () => '{broken',
    (raw) => JSON.stringify({
      ...JSON.parse(raw),
      deviceCode: 'WS-2346-789A'
    })
  ]

  for (const transform of transforms) {
    let stored = ''
    const adapter = {
      async get() {
        return stored ? transform(stored) : ''
      },
      async set(_key, value) {
        stored = value
      },
      async delete() {
        stored = ''
      }
    }
    const manager = createManager(adapter)
    const result = await manager.activate(ACTIVATION_CODE)
    assert.equal(result.ok, false)
    const status = await manager.getLicenseStatus()
    assert.equal(status.activated, false)
    assert.equal(resolveLicenseDestination(status), 'ACTIVATION')
  }
})

test('device, storage and activation operations have bounded timeout failures', async () => {
  const never = new Promise(() => {})
  const manager = createLicenseManager({
    deviceIdentityService: { getDeviceCode: () => never },
    storageAdapter: createMemoryStorageAdapter(),
    operationTimeoutMs: 20
  })
  const deviceStatus = await manager.getLicenseStatus()
  assert.equal(deviceStatus.ok, false)
  assert.equal(deviceStatus.code, 'DEVICE_ID_TIMEOUT')

  const readTimeout = await createLicenseStorage({
    get: () => never,
    async set() {},
    async delete() {}
  }, { timeoutMs: 20 }).load()
  assert.equal(readTimeout.code, 'LICENSE_STORAGE_READ_TIMEOUT')

  const writeTimeout = await createLicenseStorage({
    async get() { return '' },
    set: () => never,
    async delete() {}
  }, { timeoutMs: 20 }).save({ schemaVersion: 1 })
  assert.equal(writeTimeout.code, 'LICENSE_STORAGE_WRITE_TIMEOUT')
})

test('twenty sequential retries cover success, failure, timeout, success-to-failure, and failure-to-success', async () => {
  const outcomes = [
    'success', 'failure', 'timeout', 'success', 'failure',
    'failure', 'success', 'timeout', 'success', 'success',
    'failure', 'success', 'failure', 'timeout', 'failure',
    'success', 'success', 'failure', 'timeout', 'success'
  ]
  let calls = 0
  let requestsInFlight = 0
  let maxRequestsInFlight = 0
  const provider = {
    async getDeviceId() {
      const outcome = outcomes[calls]
      calls += 1
      requestsInFlight += 1
      maxRequestsInFlight = Math.max(maxRequestsInFlight, requestsInFlight)
      await Promise.resolve()
      try {
        if (outcome === 'failure') throw new Error('simulated device failure')
        if (outcome === 'timeout') throw new Error('simulated device timeout')
        return { deviceId: RAW_DEVICE_ID }
      } finally {
        requestsInFlight -= 1
      }
    }
  }
  const page = instantiateDiagnosticPage(provider)

  for (const outcome of outcomes) {
    await page.retry()
    assert.equal(page.loading, false)
    if (outcome === 'success') {
      assert.equal(page.deviceApiStatus, 'OK')
      assert.equal(page.deviceStatusClass, 'ready')
    } else {
      assert.equal(page.deviceApiStatus, 'FAIL')
      assert.equal(page.deviceStatusClass, 'failed')
      assert.equal(page.errorMessage, 'DEVICE_ID_UNAVAILABLE')
    }
  }

  await nextTurn()
  assert.equal(calls, 20, 'a failure must not schedule an automatic retry loop')
  assert.equal(requestsInFlight, 0)
  assert.equal(maxRequestsInFlight, 1)
})

test('twenty retry clicks while one request is pending keep exactly one request in flight', async () => {
  const response = deferred()
  let calls = 0
  let requestsInFlight = 0
  let maxRequestsInFlight = 0
  const provider = {
    async getDeviceId() {
      calls += 1
      requestsInFlight += 1
      maxRequestsInFlight = Math.max(maxRequestsInFlight, requestsInFlight)
      try {
        return await response.promise
      } finally {
        requestsInFlight -= 1
      }
    }
  }
  const page = instantiateDiagnosticPage(provider)

  const firstRetry = page.retry()
  await nextTurn()
  const repeatedClicks = Array.from({ length: 19 }, () => page.retry())
  await nextTurn()
  assert.equal(calls, 1)
  assert.equal(requestsInFlight, 1)
  assert.equal(maxRequestsInFlight, 1)

  response.resolve({ deviceId: RAW_DEVICE_ID })
  await Promise.all([firstRetry, ...repeatedClicks])
  assert.equal(calls, 1)
  assert.equal(requestsInFlight, 0)
  assert.equal(page.loading, false)
})

test('an unresolved device request times out and releases Retry instead of soft-locking forever', async () => {
  const never = deferred()
  let calls = 0
  const page = instantiateDiagnosticPage({
    async getDeviceId() {
      calls += 1
      return never.promise
    }
  })
  page.deviceRequestTimeoutMs = 20

  void page.retry()
  await new Promise((resolve) => setTimeout(resolve, 40))

  assert.equal(calls, 1)
  assert.equal(page.loading, false, 'a watchdog must release the in-flight retry')
  assert.equal(page.deviceApiStatus, 'FAIL')
  assert.equal(page.errorMessage, 'DEVICE_ID_TIMEOUT')
})

test('a late result from a timed-out request cannot overwrite the newest retry state', async () => {
  const first = deferred()
  const second = deferred()
  let calls = 0
  const page = instantiateDiagnosticPage({
    getDeviceId() {
      calls += 1
      return calls === 1 ? first.promise : second.promise
    }
  })

  const staleRetry = page.retry()
  await nextTurn()

  // Model the watchdog releasing Retry while the platform callback is still outstanding.
  page.setDeviceFailure('DEVICE_ID_TIMEOUT')
  page.loading = false
  page.retryLabel = '重试'
  const newestRetry = page.retry()
  second.resolve({ deviceId: RAW_DEVICE_ID })
  await newestRetry
  const newestState = visibleDiagnosticState(page)
  assert.equal(newestState.deviceApiStatus, 'OK')

  first.reject(new Error('late failure from the first request'))
  await staleRetry
  assert.deepEqual(
    visibleDiagnosticState(page),
    newestState,
    'a stale callback must not mutate the state produced by a newer request'
  )
})

test('a callback arriving after page destruction cannot mutate page state', async () => {
  const response = deferred()
  const page = instantiateDiagnosticPage({
    getDeviceId() {
      return response.promise
    }
  })
  const pendingRetry = page.retry()
  await nextTurn()

  if (typeof page.onDestroy === 'function') page.onDestroy()
  page.deviceApiStatus = 'DESTROYED'
  page.deviceStatusClass = 'destroyed'
  page.deviceCode = 'DESTROYED'
  page.licenseStatus = 'DESTROYED'
  page.errorMessage = ''
  const destroyedState = visibleDiagnosticState(page)

  response.resolve({ deviceId: RAW_DEVICE_ID })
  await pendingRetry
  assert.deepEqual(
    visibleDiagnosticState(page),
    destroyedState,
    'destroyed pages must ignore late platform callbacks'
  )
})

test('duplicate and contradictory device callbacks settle the provider exactly once', async () => {
  let firstOptions
  const firstProvider = createVelaDeviceIdProvider({
    getDeviceId(options) {
      firstOptions = options
    }
  })
  const firstResultPromise = firstProvider.getDeviceId()
  firstOptions.success({ deviceId: RAW_DEVICE_ID })
  firstOptions.success({ deviceId: 'DUPLICATE-SUCCESS' })
  firstOptions.fail('late failure', 500)
  assert.deepEqual(await firstResultPromise, { deviceId: RAW_DEVICE_ID })

  let secondOptions
  const secondProvider = createVelaDeviceIdProvider({
    getDeviceId(options) {
      secondOptions = options
    }
  })
  const secondResultPromise = secondProvider.getDeviceId()
  secondOptions.fail('first failure', 403)
  secondOptions.success({ deviceId: 'LATE-SUCCESS' })
  await assert.rejects(secondResultPromise, /device\.getDeviceId 403/)
})

test('the commercial entry wires one license-gated navigation site', () => {
  const manifest = JSON.parse(
    readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8')
  )
  const entrySource = readFileSync(
    new URL(`../src/${manifest.router.entry}/index.ux`, import.meta.url),
    'utf8'
  )
  const navigationCalls = entrySource.match(/\brouter\.(?:replace|push)\s*\(/g) || []

  assert.equal(
    /resolveLicenseDestination/.test(entrySource),
    true,
    'the commercial entry does not consult the license gate'
  )
  assert.equal(
    /getLicenseStatus/.test(entrySource),
    true,
    'the commercial entry does not read persisted license status'
  )
  assert.equal(
    navigationCalls.length,
    1,
    'the entry must funnel HOME/Activation routing through one guarded navigation call site'
  )
})
