import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { createLicenseManager } from '../src/common/license/licenseManager.js'
import {
  LICENSE_MODE,
  LICENSE_RESULT_STATE,
  createDegradedTrialEntitlement,
  createFullEntitlement,
  createTrialEntitlement,
  isEntitlementDegraded
} from '../src/common/license/entitlement.js'
import { generateActivationCode, generateDeviceCode } from '../src/common/license/seedLicenseBackend.js'
import { LICENSE_STORAGE_KEY } from '../src/common/license/licenseStorage.js'
import {
  GAMEPLAY_ENTRY,
  guardCommercialGameplayEntry,
  requiresEntitlementConfirmationForSave,
  requiresFullLicenseForSave
} from '../src/common/license/trialGate.js'
import { createSaveService } from '../src/common/services/saveService.js'

function instantiateUxModule(source, dependencies) {
  const script = source.match(/<script>([\s\S]*?)<\/script>/)
  assert.ok(script, 'UX script block missing')
  const executable = script[1]
    .replace(/import\s+(?:\{[\s\S]*?\}|[^\n]+)\s+from\s+['"][^'"]+['"]\s*/g, '')
    .replace(/export\s+default\s+/, 'return ')
  const names = Object.keys(dependencies)
  return Function(...names, executable)(...names.map((name) => dependencies[name]))
}

function materializeUxPage(definition) {
  const page = JSON.parse(JSON.stringify(definition.private || {}))
  for (const [key, value] of Object.entries(definition)) {
    if (key !== 'private') page[key] = value
  }
  return page
}

const DEVICE_CODE = generateDeviceCode('STARTUP-RACE-DEVICE-2026').value
const ACTIVATION_CODE = generateActivationCode(DEVICE_CODE).value
const VALID_LICENSE_RECORD = {
  schemaVersion: 1,
  backendId: 'SEED-HMAC-SHA256-V1',
  licenseType: 'PERMANENT_FULL',
  versionDomain: 'WRIST_SHOP_FULL_V1',
  deviceCode: DEVICE_CODE,
  activationCode: ACTIVATION_CODE
}

function createForbiddenDevice(counter) {
  return {
    async getDeviceCode() {
      counter.calls += 1
      throw new Error('startup must not call device API')
    }
  }
}

function createManager(adapter, operationTimeoutMs = 15, deviceCounter = { calls: 0 }) {
  return createLicenseManager({
    deviceIdentityService: createForbiddenDevice(deviceCounter),
    storageAdapter: adapter,
    operationTimeoutMs
  })
}

function createHomeGame(day = 1, hasSave = false) {
  const state = {
    day,
    phase: 'DAILY_BRIEFING',
    currentDay: hasSave ? { eventId: 'sportsDay' } : null,
    shopLevel: 1,
    coins: 60
  }
  return {
    async boot() { return { ok: true } },
    getState: () => state,
    getEditionConfig: () => ({ isTrial: false }),
    getLastError: () => null,
    getSaveSafetyStatus: () => ({ canRetryLoad: false, commitUnknown: false }),
    hasSavedGame: () => hasSave,
    async startNewGame() { return { ok: true } },
    async restartGame() { return { ok: true } }
  }
}

function createHomePage(app, router, game) {
  const source = readFileSync(new URL('../src/pages/home/index.ux', import.meta.url), 'utf8')
  const definition = instantiateUxModule(source, {
    router,
    getRouteForPhase: () => '/briefing',
    ROUTES: {
      ACTIVATION: '/activation',
      BRIEFING: '/briefing',
      FULL_VERSION_INFO: '/full-info',
      RULES: '/rules',
      SETTINGS: '/settings',
      TRIAL_GATE: '/trial-gate'
    },
    versionConfig: { versionName: '1.3.20' },
    LICENSE_MODE,
    isEntitlementDegraded,
    requiresEntitlementConfirmationForSave,
    requiresFullLicenseForSave
  })
  const page = materializeUxPage(definition)
  app.game = game
  page.$app = { $def: app }
  return page
}

function createAppWithEntitlementSequence(sequence, game = createHomeGame()) {
  let reads = 0
  const appSource = readFileSync(new URL('../src/app.ux', import.meta.url), 'utf8')
  const definition = instantiateUxModule(appSource, {
    createGameController: () => game,
    createSaveService: () => ({}),
    createVelaStorageAdapter: () => ({}),
    createVibrationService: () => ({}),
    createVelaVibrationAdapter: () => ({}),
    createLifecycleService: () => ({ resume() {}, pause() {} }),
    activeEditionConfig: {},
    createDeviceIdentityService: () => createForbiddenDevice({ calls: 0 }),
    createActiveLicenseManager: () => ({
      async getEntitlement() {
        const value = sequence[Math.min(reads, sequence.length - 1)]
        reads += 1
        return value
      }
    }),
    createVelaDeviceIdProvider: () => ({}),
    createDegradedTrialEntitlement,
    createTrialEntitlement,
    isEntitlementDegraded,
    buildProvenanceMarker: ''
  })
  definition.getReadCount = () => reads
  return definition
}

function createConcurrencySensitiveAdapter(initialValues) {
  const values = new Map(Object.entries(initialValues || {}))
  let activeGets = 0
  let maxConcurrentGets = 0
  return {
    async get(key) {
      activeGets += 1
      maxConcurrentGets = Math.max(maxConcurrentGets, activeGets)
      const overlapped = activeGets > 1
      await new Promise((resolve) => setTimeout(resolve, 5))
      activeGets -= 1
      if (overlapped) throw new Error('concurrent storage.get rejected')
      return values.has(key) ? values.get(key) : ''
    },
    async set(key, value) { values.set(key, value) },
    async delete(key) { values.delete(key) },
    getMaxConcurrentGets() { return maxConcurrentGets }
  }
}

test('startup serializes game-save and entitlement storage reads', async () => {
  const adapter = createConcurrencySensitiveAdapter({
    [LICENSE_STORAGE_KEY]: JSON.stringify(VALID_LICENSE_RECORD)
  })
  let startupDeviceCalls = 0
  const game = {
    async boot() {
      const loaded = await createSaveService(adapter, { timeoutMs: 50 }).loadGame()
      return loaded.ok ? { ok: true } : loaded
    }
  }
  const appSource = readFileSync(new URL('../src/app.ux', import.meta.url), 'utf8')
  const app = instantiateUxModule(appSource, {
    createGameController: () => game,
    createSaveService: () => ({}),
    createVelaStorageAdapter: () => adapter,
    createVibrationService: () => ({}),
    createVelaVibrationAdapter: () => ({}),
    createLifecycleService: () => ({ resume() {}, pause() {} }),
    activeEditionConfig: {},
    createDeviceIdentityService: () => ({
      async getDeviceCode() {
        startupDeviceCalls += 1
        throw new Error('startup must not call device API')
      }
    }),
    createActiveLicenseManager: (options) => createLicenseManager({
      ...options,
      operationTimeoutMs: 50
    }),
    createVelaDeviceIdProvider: () => ({}),
    createDegradedTrialEntitlement,
    createTrialEntitlement,
    isEntitlementDegraded,
    buildProvenanceMarker: ''
  })

  app.onCreate.call(app)
  await Promise.all([
    app.whenReady.call(app),
    app.whenEntitlementReady.call(app)
  ])

  assert.equal(adapter.getMaxConcurrentGets(), 1)
  assert.equal(app.getEntitlement.call(app).mode, LICENSE_MODE.FULL)
  assert.equal(startupDeviceCalls, 0)
})

test('license entitlement distinguishes degraded reads from confirmed trial results', async () => {
  const deviceCounter = { calls: 0 }
  const timedOut = await createManager({
    get() { return new Promise(() => {}) },
    async set() {}
  }, 8, deviceCounter).getEntitlement()
  const failed = await createManager({
    async get() { throw new Error('read failed') },
    async set() {}
  }, 8, deviceCounter).getEntitlement()
  const missing = await createManager({
    async get() { return '' },
    async set() {}
  }, 8, deviceCounter).getEntitlement()
  const invalid = await createManager({
    async get() { return '{broken' },
    async set() {}
  }, 8, deviceCounter).getEntitlement()

  assert.equal(timedOut.resultState, LICENSE_RESULT_STATE.TRIAL_DEGRADED)
  assert.equal(timedOut.code, 'LICENSE_STORAGE_READ_TIMEOUT')
  assert.equal(failed.resultState, LICENSE_RESULT_STATE.TRIAL_DEGRADED)
  assert.equal(failed.code, 'LICENSE_STORAGE_READ_FAILED')
  assert.equal(missing.resultState, LICENSE_RESULT_STATE.TRIAL_CONFIRMED)
  assert.equal(invalid.resultState, LICENSE_RESULT_STATE.TRIAL_CONFIRMED)
  assert.equal(deviceCounter.calls, 0)
})

for (const firstResult of ['TIMEOUT', 'ERROR']) {
  test(`valid existing license recovers from first ${firstResult} on bounded retry`, async () => {
    let reads = 0
    let writes = 0
    const deviceCounter = { calls: 0 }
    const manager = createManager({
      get() {
        reads += 1
        if (reads === 1 && firstResult === 'TIMEOUT') return new Promise(() => {})
        if (reads === 1) return Promise.reject(new Error('transient read error'))
        return Promise.resolve(JSON.stringify(VALID_LICENSE_RECORD))
      },
      async set() { writes += 1 }
    }, 8, deviceCounter)

    const initial = await manager.getEntitlement()
    const retried = await manager.getEntitlement()

    assert.equal(initial.resultState, LICENSE_RESULT_STATE.TRIAL_DEGRADED)
    assert.equal(retried.resultState, LICENSE_RESULT_STATE.FULL)
    assert.equal(retried.mode, LICENSE_MODE.FULL)
    assert.equal(reads, 2)
    assert.equal(writes, 0)
    assert.equal(deviceCounter.calls, 0)
  })
}

for (const transientCode of ['LICENSE_STORAGE_READ_TIMEOUT', 'LICENSE_STORAGE_READ_FAILED']) {
  test(`${transientCode} retries once after HOME stabilizes and ends FULL`, async () => {
    const game = createHomeGame(1, false)
    const app = createAppWithEntitlementSequence([
      createDegradedTrialEntitlement(transientCode),
      createFullEntitlement(VALID_LICENSE_RECORD)
    ], game)
    app.onCreate.call(app)
    const router = { push() {}, replace() {} }
    const home = createHomePage(app, router, game)

    await home.onShow()

    assert.equal(app.getReadCount(), 2)
    assert.equal(app.getEntitlement().resultState, LICENSE_RESULT_STATE.FULL)
    assert.equal(home.licenseMode, LICENSE_MODE.FULL)
    assert.equal(home.licenseLabel, '正式版 · 已激活')
  })
}

for (const confirmed of [
  createTrialEntitlement('LICENSE_NOT_ACTIVATED'),
  createTrialEntitlement('INVALID_LICENSE_RECORD')
]) {
  test(`${confirmed.code} is confirmed TRIAL and does not auto-retry`, async () => {
    const game = createHomeGame(1, false)
    const app = createAppWithEntitlementSequence([confirmed], game)
    app.onCreate.call(app)
    const home = createHomePage(app, { push() {}, replace() {} }, game)

    await home.onShow()

    assert.equal(app.getReadCount(), 1)
    assert.equal(app.getEntitlement().resultState, LICENSE_RESULT_STATE.TRIAL_CONFIRMED)
    assert.equal(home.licenseMode, LICENSE_MODE.TRIAL)
  })
}

function createHighDayHome(initial, automaticResult, manualResult) {
  const game = createHomeGame(12, true)
  let entitlement = initial
  let automaticRetries = 0
  let manualRetries = 0
  const actions = []
  const app = {
    whenReady: async () => ({ ok: true }),
    whenEntitlementReady: async () => entitlement,
    getEntitlement: () => ({ ...entitlement }),
    async retryEntitlementAfterStartup() {
      automaticRetries += 1
      entitlement = automaticResult
      return entitlement
    },
    async recheckEntitlement() {
      manualRetries += 1
      entitlement = manualResult
      return entitlement
    }
  }
  const router = {
    push({ uri }) { actions.push(uri) },
    replace({ uri }) { actions.push(uri) }
  }
  return {
    app,
    game,
    home: createHomePage(app, router, game),
    actions,
    getAutomaticRetries: () => automaticRetries,
    getManualRetries: () => manualRetries
  }
}

test('Day12 degraded entitlement rechecks to FULL before allowing gameplay', async () => {
  const degraded = createDegradedTrialEntitlement('LICENSE_STORAGE_READ_TIMEOUT')
  const harness = createHighDayHome(
    degraded,
    degraded,
    createFullEntitlement(VALID_LICENSE_RECORD)
  )
  await harness.home.onShow()
  assert.equal(harness.home.errorMessage, '授权状态暂时无法确认，请重试。')

  await harness.home.handlePrimary()

  assert.deepEqual(harness.actions, ['/briefing'])
  assert.equal(harness.getAutomaticRetries(), 1)
  assert.equal(harness.getManualRetries(), 1)
})

test('Day12 repeated transient failure blocks safely without opening Trial Gate', async () => {
  const degraded = createDegradedTrialEntitlement('LICENSE_STORAGE_READ_TIMEOUT')
  const harness = createHighDayHome(degraded, degraded, degraded)
  await harness.home.onShow()
  await harness.home.handlePrimary()

  assert.deepEqual(harness.actions, [])
  assert.equal(harness.home.primaryLabel, '重新确认')
  assert.equal(harness.home.errorMessage, '授权状态暂时无法确认，请重试。')
})

test('Day12 confirmed missing license opens the ordinary Trial Gate', async () => {
  const confirmed = createTrialEntitlement('LICENSE_NOT_ACTIVATED')
  const harness = createHighDayHome(confirmed, confirmed, confirmed)
  await harness.home.onShow()
  await harness.home.handlePrimary()

  assert.deepEqual(harness.actions, ['/trial-gate'])
  assert.equal(harness.getAutomaticRetries(), 0)
  assert.equal(harness.getManualRetries(), 0)
})

test('automatic entitlement retry is session-bounded and manual confirmation remains available', async () => {
  const degraded = createDegradedTrialEntitlement('LICENSE_STORAGE_READ_TIMEOUT')
  const game = createHomeGame(12, true)
  const app = createAppWithEntitlementSequence([
    degraded,
    degraded,
    createFullEntitlement(VALID_LICENSE_RECORD)
  ], game)
  app.onCreate.call(app)
  const actions = []
  const home = createHomePage(app, {
    push({ uri }) { actions.push(uri) },
    replace({ uri }) { actions.push(uri) }
  }, game)

  await home.onShow()
  await home.onShow()
  assert.equal(app.getReadCount(), 2, 'HOME lifecycle must not start a retry loop')
  assert.equal(app.getEntitlement().resultState, LICENSE_RESULT_STATE.TRIAL_DEGRADED)

  await home.handlePrimary()
  assert.equal(app.getReadCount(), 3)
  assert.equal(app.getEntitlement().resultState, LICENSE_RESULT_STATE.FULL)
  assert.deepEqual(actions, ['/briefing'])
})

test('manual entitlement confirmation is single-flight', async () => {
  let releaseRetry
  let reads = 0
  const degraded = createDegradedTrialEntitlement('LICENSE_STORAGE_READ_FAILED')
  const app = createAppWithEntitlementSequence([degraded], createHomeGame(12, true))
  app.onCreate.call(app)
  await app.whenEntitlementReady()
  app.licenseManager.getEntitlement = () => {
    reads += 1
    return new Promise((resolve) => {
      releaseRetry = () => resolve(createFullEntitlement(VALID_LICENSE_RECORD))
    })
  }

  const first = app.recheckEntitlement()
  const second = app.recheckEntitlement()
  assert.equal(reads, 1)
  assert.equal(first, second)
  releaseRetry()
  assert.equal((await first).resultState, LICENSE_RESULT_STATE.FULL)
})

test('direct high-day entry sends degraded entitlement HOME, never to Trial Gate', () => {
  let unconfirmed = 0
  let blocked = 0
  const sourceFiles = ['briefing', 'stock', 'business', 'settlement'].map((page) =>
    readFileSync(new URL(`../src/pages/${page}/index.ux`, import.meta.url), 'utf8')
  )
  for (const source of sourceFiles) {
    assert.match(source, /onUnconfirmed:\s*\(\) => router\.replace\(\{ uri: ROUTES\.HOME \}\)/)
  }
  const degraded = createDegradedTrialEntitlement('LICENSE_STORAGE_READ_FAILED')
  const access = guardCommercialGameplayEntry({
    entryId: GAMEPLAY_ENTRY.BRIEFING,
    state: { day: 12 },
    entitlement: degraded,
    onUnconfirmed() { unconfirmed += 1 },
    onBlocked() { blocked += 1 }
  })
  assert.equal(access.code, 'LICENSE_STATUS_UNCONFIRMED')
  assert.equal(unconfirmed, 1)
  assert.equal(blocked, 0)
})
