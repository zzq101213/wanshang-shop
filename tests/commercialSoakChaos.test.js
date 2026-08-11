import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

import {
  createDeviceIdentityService,
  createStaticDeviceIdProvider
} from '../src/common/license/deviceIdentityService.js'
import { LICENSE_DESTINATIONS, resolveLicenseDestination } from '../src/common/license/licenseGate.js'
import { createLicenseManager } from '../src/common/license/licenseManager.js'
import { createActivationFlow } from '../src/common/license/activationFlow.js'
import { runAsyncOperation } from '../src/common/license/asyncOperation.js'
import { LICENSE_STORAGE_KEY } from '../src/common/license/licenseStorage.js'
import {
  generateActivationCode,
  generateDeviceCode,
  verifyActivationCode
} from '../src/common/license/seedLicenseBackend.js'
import { createMemoryStorageAdapter } from '../src/common/services/saveService.js'
import { ROUTES } from '../src/constants/routes.js'

const RAW_DEVICE_ID = 'BAND10PRO-COMMERCIAL-SOAK-2026'
const COLD_START_ROUNDS = 100
const CHAOS_SEEDS = 16
const CHAOS_STEPS_PER_SEED = 48
const FUZZ_CASES_PER_CATEGORY = 160

const STARTUP_STATES = Object.freeze({
  NOT_ACTIVATED: 'NOT_ACTIVATED',
  ACTIVATING: 'ACTIVATING',
  ACTIVATED: 'ACTIVATED',
  DEVICE_UNAVAILABLE: 'DEVICE_UNAVAILABLE',
  INVALID_LICENSE: 'INVALID_LICENSE',
  STORAGE_FAILURE: 'STORAGE_FAILURE'
})

const STABLE_STATES = new Set([
  STARTUP_STATES.NOT_ACTIVATED,
  STARTUP_STATES.ACTIVATED,
  STARTUP_STATES.DEVICE_UNAVAILABLE,
  STARTUP_STATES.INVALID_LICENSE,
  STARTUP_STATES.STORAGE_FAILURE
])

const ACTIONS = Object.freeze(['startup', 'close', 'resume', 'restart', 'retry', 'activate'])
const ALPHABET = '2346789ABCDEFGHJKMNPQRTUVWXYZ'

const generatedDevice = generateDeviceCode(RAW_DEVICE_ID)
assert.equal(generatedDevice.ok, true)
const generatedActivation = generateActivationCode(generatedDevice.value)
assert.equal(generatedActivation.ok, true)
const VALID_ACTIVATION_CODE = generatedActivation.value

/*
 * Base-commit limitation: there is no production commercial startup controller
 * that owns startup/close/resume/restart/retry/activate as one state machine.
 * The harness below is deliberately test-only. It composes the real device,
 * license storage/manager, verification backend and license gate, then enforces
 * the controller contract that the production integration must eventually own.
 */

function createSeededRandom(seed) {
  let value = seed >>> 0
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0
    return value / 4294967296
  }
}

function mutateOneCharacter(code, variant = 0) {
  const compact = code.replace(/-/g, '')
  const index = variant % compact.length
  const current = compact[index]
  const replacementOffset = ALPHABET.indexOf(current) + 1 + (variant % (ALPHABET.length - 1))
  const replacement = ALPHABET[replacementOffset % ALPHABET.length]
  const mutated = compact.slice(0, index) + replacement + compact.slice(index + 1)
  return `${mutated.slice(0, 4)}-${mutated.slice(4, 8)}-${mutated.slice(8)}`
}

function createIdentity(mode = 'available', tracker = null) {
  const provider = mode === 'available'
    ? createStaticDeviceIdProvider(RAW_DEVICE_ID)
    : {
        async getDeviceId() {
          throw new Error('device unavailable')
        }
      }
  const identity = createDeviceIdentityService(provider)
  if (!tracker) return identity
  return {
    async getDeviceCode() {
      tracker.devicePendingRequests += 1
      tracker.peakDevicePendingRequests = Math.max(
        tracker.peakDevicePendingRequests,
        tracker.devicePendingRequests
      )
      tracker.deviceRequests += 1
      try {
        return await identity.getDeviceCode()
      } finally {
        tracker.devicePendingRequests -= 1
      }
    }
  }
}

function createTrackedStorage(initialValues = {}, faults = {}) {
  const base = createMemoryStorageAdapter(initialValues)
  const tracker = {
    pendingRequests: 0,
    peakPendingRequests: 0,
    getCalls: 0,
    setCalls: 0,
    deleteCalls: 0
  }

  async function instrument(name, operation) {
    tracker.pendingRequests += 1
    tracker.peakPendingRequests = Math.max(tracker.peakPendingRequests, tracker.pendingRequests)
    tracker[`${name}Calls`] += 1
    try {
      if (faults[name]) throw new Error(faults[name])
      await Promise.resolve()
      return await operation()
    } finally {
      tracker.pendingRequests -= 1
    }
  }

  return {
    tracker,
    adapter: {
      get(key) {
        return instrument('get', () => base.get(key))
      },
      set(key, value) {
        return instrument('set', () => base.set(key, value))
      },
      delete(key) {
        return instrument('delete', () => base.delete(key))
      }
    }
  }
}

function createManager(adapter, deviceMode = 'available', tracker = null) {
  return createLicenseManager({
    deviceIdentityService: createIdentity(deviceMode, tracker),
    storageAdapter: adapter
  })
}

function classifyResult(result) {
  if (result && result.ok === true && result.activated === true) {
    return STARTUP_STATES.ACTIVATED
  }
  if (result && result.ok === true && result.code === 'LICENSE_NOT_ACTIVATED') {
    return STARTUP_STATES.NOT_ACTIVATED
  }
  if (result && result.code === 'DEVICE_ID_UNAVAILABLE') {
    return STARTUP_STATES.DEVICE_UNAVAILABLE
  }
  if (result && (
    result.code === 'LICENSE_STORAGE_READ_FAILED' ||
    result.code === 'LICENSE_STORAGE_WRITE_FAILED'
  )) {
    return STARTUP_STATES.STORAGE_FAILURE
  }
  return STARTUP_STATES.INVALID_LICENSE
}

function expectedRouteForState(state) {
  return resolveLicenseDestination({
    ok: state === STARTUP_STATES.ACTIVATED,
    activated: state === STARTUP_STATES.ACTIVATED
  })
}

function assertStableSnapshot(snapshot, context) {
  assert.equal(STABLE_STATES.has(snapshot.state), true, `${context}: unstable state ${snapshot.state}`)
  assert.equal(snapshot.route, expectedRouteForState(snapshot.state), `${context}: wrong route`)
  assert.ok(snapshot.route === 'HOME' || snapshot.route === 'ACTIVATION', `${context}: blank route`)
  if (snapshot.state !== STARTUP_STATES.ACTIVATED) {
    assert.notEqual(snapshot.route, 'HOME', `${context}: fail-open HOME route`)
  }
  assert.equal(snapshot.metrics.pendingRequests, 0, `${context}: pending request leaked`)
  assert.ok(snapshot.metrics.peakPendingRequests <= 1, `${context}: concurrent request leak`)
  assert.equal(snapshot.metrics.devicePendingRequests, 0, `${context}: device request leaked`)
  assert.ok(snapshot.metrics.peakDevicePendingRequests <= 1, `${context}: device request overlap`)
  for (let index = 1; index < snapshot.metrics.navigationEvents.length; index += 1) {
    assert.notEqual(
      snapshot.metrics.navigationEvents[index],
      snapshot.metrics.navigationEvents[index - 1],
      `${context}: duplicate navigation`
    )
  }
}

function createStartupHarness({ adapter, deviceMode = 'available' }) {
  const metrics = {
    pendingRequests: 0,
    peakPendingRequests: 0,
    deduplicatedRequests: 0,
    staleCompletions: 0,
    activatingTransitions: 0,
    deviceRequests: 0,
    devicePendingRequests: 0,
    peakDevicePendingRequests: 0,
    navigationEvents: []
  }
  let manager = createManager(adapter, deviceMode, metrics)
  let opened = false
  let generation = 0
  let pendingPromise = null
  let state = STARTUP_STATES.NOT_ACTIVATED
  let lastStableState = state
  let route = 'ACTIVATION'

  function navigate(nextRoute) {
    if (nextRoute === route) return
    route = nextRoute
    metrics.navigationEvents.push(nextRoute)
  }

  function commit(result, requestGeneration) {
    if (!opened || requestGeneration !== generation) {
      metrics.staleCompletions += 1
      return
    }
    state = classifyResult(result)
    lastStableState = state
    navigate(resolveLicenseDestination(result))
  }

  function runRequest(operation, onComplete = commit) {
    if (pendingPromise) {
      metrics.deduplicatedRequests += 1
      return pendingPromise
    }
    const requestGeneration = generation
    metrics.pendingRequests += 1
    metrics.peakPendingRequests = Math.max(metrics.peakPendingRequests, metrics.pendingRequests)
    const request = (async () => {
      const result = await operation()
      await onComplete(result, requestGeneration)
      return result
    })()
    pendingPromise = request.finally(() => {
      metrics.pendingRequests -= 1
      if (pendingPromise === settled) pendingPromise = null
    })
    const settled = pendingPromise
    return pendingPromise
  }

  async function waitForPending() {
    if (pendingPromise) await pendingPromise
  }

  const harness = {
    snapshot() {
      return {
        opened,
        state,
        route,
        metrics: {
          ...metrics,
          navigationEvents: [...metrics.navigationEvents]
        }
      }
    },

    async startup() {
      await waitForPending()
      opened = true
      generation += 1
      manager = createManager(adapter, deviceMode, metrics)
      await runRequest(() => manager.getLicenseStatus())
      return harness.snapshot()
    },

    close() {
      opened = false
      generation += 1
      state = lastStableState
      navigate(expectedRouteForState(state))
      return Promise.resolve(harness.snapshot())
    },

    async resume() {
      await waitForPending()
      return opened ? harness.retry() : harness.startup()
    },

    async restart() {
      await harness.close()
      await waitForPending()
      return harness.startup()
    },

    async retry() {
      if (!opened) return harness.startup()
      await runRequest(() => manager.getLicenseStatus())
      return harness.snapshot()
    },

    async activate(code) {
      if (!opened) await harness.startup()
      await waitForPending()
      state = STARTUP_STATES.ACTIVATING
      metrics.activatingTransitions += 1
      navigate('ACTIVATION')
      await runRequest(
        () => manager.activate(code),
        async (activationResult, requestGeneration) => {
          if (!opened || requestGeneration !== generation) {
            metrics.staleCompletions += 1
            return
          }
          if (activationResult.ok) {
            const status = await manager.getLicenseStatus()
            commit(status, requestGeneration)
            return
          }
          const existing = await manager.getLicenseStatus()
          commit(existing.activated === true ? existing : activationResult, requestGeneration)
        }
      )
      return harness.snapshot()
    }
  }

  return harness
}

async function createEnvironment(name) {
  if (name === 'ACTIVATED') {
    const tracked = createTrackedStorage()
    const manager = createManager(tracked.adapter)
    assert.equal((await manager.activate(VALID_ACTIVATION_CODE)).ok, true)
    return { ...tracked, deviceMode: 'available' }
  }
  if (name === 'INVALID_LICENSE') {
    return {
      ...createTrackedStorage({ [LICENSE_STORAGE_KEY]: '{broken-license' }),
      deviceMode: 'available'
    }
  }
  if (name === 'DEVICE_UNAVAILABLE') {
    return { ...createTrackedStorage(), deviceMode: 'unavailable' }
  }
  if (name === 'STORAGE_FAILURE') {
    return { ...createTrackedStorage({}, { get: 'storage unavailable', set: 'storage unavailable' }), deviceMode: 'available' }
  }
  return { ...createTrackedStorage(), deviceMode: 'available' }
}

async function measureColdStarts(environmentName, expectedState) {
  const environment = await createEnvironment(environmentName)
  const failures = {
    crash: 0,
    timeout: 0,
    wrongRoute: 0,
    stateMismatch: 0
  }
  for (let iteration = 0; iteration < COLD_START_ROUNDS; iteration += 1) {
    try {
      const manager = createManager(environment.adapter, environment.deviceMode)
      const status = await manager.getLicenseStatus()
      const state = classifyResult(status)
      if (state !== expectedState) failures.stateMismatch += 1
      if (resolveLicenseDestination(status) !== expectedRouteForState(expectedState)) {
        failures.wrongRoute += 1
      }
    } catch {
      failures.crash += 1
    }
  }
  return { failures, tracker: environment.tracker }
}

function buildInvalidFuzzCorpus() {
  const categories = {
    overlong: [],
    whitespace: [],
    unicode: [],
    emoji: [],
    chinese: [],
    newline: [],
    multiHyphen: [],
    boundaryGarbage: [],
    singleCharacterMutation: []
  }
  const unicodeSamples = ['é', 'Ω', 'Ж', '１２３', 'ＡＢＣ', '\u200b', '\ud800']
  const emojiSamples = ['😀', '🧪', '🛒', '⌚️', '👨‍👩‍👧‍👦']
  const chineseSamples = ['腕上小卖部', '激活码', '设备不可用', '永久授权']
  const whitespaceSamples = [' ', '\t', '\r', '\n', '\r\n', '\v', '\f', '\u00a0']

  for (let index = 0; index < FUZZ_CASES_PER_CATEGORY; index += 1) {
    categories.overlong.push(`${VALID_ACTIVATION_CODE}${'A'.repeat(1 + (index % 80))}`)
    categories.whitespace.push(whitespaceSamples[index % whitespaceSamples.length].repeat(1 + (index % 40)))
    categories.unicode.push(`${unicodeSamples[index % unicodeSamples.length]}-${index}-INVALID`)
    categories.emoji.push(`${emojiSamples[index % emojiSamples.length]}-${index}-INVALID`)
    categories.chinese.push(`${chineseSamples[index % chineseSamples.length]}-${index}`)
    categories.newline.push(`INVALID-${index}\nCODE-${index % 17}!`)
    categories.multiHyphen.push(`${'-'.repeat(2 + (index % 20))}INVALID${'-'.repeat(2 + (index % 11))}`)
    categories.boundaryGarbage.push(index % 2 === 0
      ? `#${VALID_ACTIVATION_CODE}`
      : `${VALID_ACTIVATION_CODE}!`)
    categories.singleCharacterMutation.push(mutateOneCharacter(VALID_ACTIVATION_CODE, index))
  }

  return Object.entries(categories).flatMap(([category, values]) => (
    values.map((value) => ({ category, value }))
  ))
}

function extractUxComponent(source, dependencies) {
  const scriptMatch = source.match(/<script>([\s\S]*?)<\/script>/)
  assert.ok(scriptMatch, 'UX script block missing')
  const executable = scriptMatch[1]
    .replace(/import\s+(?:\{[\s\S]*?\}|[^\n]+)\s+from\s+['"][^'"]+['"]\s*/g, '')
    .replace(/export\s+default\s+/, 'return ')
  const names = Object.keys(dependencies)
  const factory = Function(...names, executable)
  return factory(...names.map((name) => dependencies[name]))
}

function instantiateUxComponent(definition) {
  const instance = { ...definition.private }
  for (const [key, value] of Object.entries(definition)) {
    if (key !== 'private') instance[key] = value
  }
  return instance
}

function createDeferredDeviceProvider(rawDeviceId = RAW_DEVICE_ID) {
  const callbacks = []
  const tracker = {
    calls: 0,
    pendingRequests: 0,
    peakPendingRequests: 0,
    retainedCallbacks: 0
  }
  return {
    tracker,
    provider: {
      getDeviceId() {
        tracker.calls += 1
        tracker.pendingRequests += 1
        tracker.peakPendingRequests = Math.max(tracker.peakPendingRequests, tracker.pendingRequests)
        return new Promise((resolve) => {
          callbacks.push(() => {
            tracker.pendingRequests -= 1
            resolve(rawDeviceId)
          })
          tracker.retainedCallbacks = callbacks.length
        })
      }
    },
    releaseNext() {
      const callback = callbacks.shift()
      tracker.retainedCallbacks = callbacks.length
      assert.ok(callback, 'no deferred device callback to release')
      callback()
    }
  }
}

test('real license modules cover all six commercial startup states and fail closed', async () => {
  const cases = [
    ['NOT_ACTIVATED', STARTUP_STATES.NOT_ACTIVATED],
    ['ACTIVATED', STARTUP_STATES.ACTIVATED],
    ['INVALID_LICENSE', STARTUP_STATES.INVALID_LICENSE],
    ['DEVICE_UNAVAILABLE', STARTUP_STATES.DEVICE_UNAVAILABLE],
    ['STORAGE_FAILURE', STARTUP_STATES.STORAGE_FAILURE]
  ]

  for (const [environmentName, expectedState] of cases) {
    const environment = await createEnvironment(environmentName)
    const status = await createManager(environment.adapter, environment.deviceMode).getLicenseStatus()
    assert.equal(classifyResult(status), expectedState, environmentName)
    assert.equal(resolveLicenseDestination(status), expectedRouteForState(expectedState), environmentName)
  }

  let releaseWrite
  const base = createMemoryStorageAdapter()
  const deferredAdapter = {
    get: (key) => base.get(key),
    delete: (key) => base.delete(key),
    set(key, value) {
      return new Promise((resolve) => {
        releaseWrite = async () => {
          await base.set(key, value)
          resolve()
        }
      })
    }
  }
  const harness = createStartupHarness({ adapter: deferredAdapter })
  await harness.startup()
  const activation = harness.activate(VALID_ACTIVATION_CODE)
  while (harness.snapshot().state !== STARTUP_STATES.ACTIVATING) await Promise.resolve()
  assert.equal(harness.snapshot().state, STARTUP_STATES.ACTIVATING)
  assert.equal(harness.snapshot().route, 'ACTIVATION')
  while (!releaseWrite) await Promise.resolve()
  await releaseWrite()
  const settled = await activation
  assert.equal(settled.state, STARTUP_STATES.ACTIVATED)
  assert.equal(settled.route, 'HOME')
})

test(`cold-start soak is clean for ${COLD_START_ROUNDS} unactivated, ${COLD_START_ROUNDS} activated and ${COLD_START_ROUNDS} corrupted-license launches`, async () => {
  const scenarios = [
    ['NOT_ACTIVATED', STARTUP_STATES.NOT_ACTIVATED],
    ['ACTIVATED', STARTUP_STATES.ACTIVATED],
    ['INVALID_LICENSE', STARTUP_STATES.INVALID_LICENSE]
  ]

  for (const [environmentName, expectedState] of scenarios) {
    const result = await measureColdStarts(environmentName, expectedState)
    assert.deepEqual(result.failures, {
      crash: 0,
      timeout: 0,
      wrongRoute: 0,
      stateMismatch: 0
    }, environmentName)
    assert.equal(result.tracker.pendingRequests, 0, `${environmentName}: pending storage request`)
    assert.ok(result.tracker.peakPendingRequests <= 1, `${environmentName}: storage concurrency`)
  }
})

test(`seeded startup/close/resume/restart/retry/activate chaos stays legal across ${CHAOS_SEEDS * CHAOS_STEPS_PER_SEED * 5} actions`, async () => {
  const environmentNames = [
    'NOT_ACTIVATED',
    'ACTIVATED',
    'INVALID_LICENSE',
    'DEVICE_UNAVAILABLE',
    'STORAGE_FAILURE'
  ]
  let observedActivatingTransitions = 0

  for (const environmentName of environmentNames) {
    for (let seed = 1; seed <= CHAOS_SEEDS; seed += 1) {
      const environment = await createEnvironment(environmentName)
      const harness = createStartupHarness(environment)
      const random = createSeededRandom(seed * 0x9e3779b1 + environmentName.length)
      let snapshot = await harness.startup()
      assertStableSnapshot(snapshot, `${environmentName}/${seed}/startup`)

      for (let step = 0; step < CHAOS_STEPS_PER_SEED; step += 1) {
        const action = ACTIONS[Math.floor(random() * ACTIONS.length)]
        const activationCode = random() < 0.65
          ? VALID_ACTIVATION_CODE
          : mutateOneCharacter(VALID_ACTIVATION_CODE, step + seed)
        snapshot = action === 'activate'
          ? await harness.activate(activationCode)
          : await harness[action]()
        assertStableSnapshot(snapshot, `${environmentName}/${seed}/${step}/${action}`)
      }

      snapshot = await harness.resume()
      assertStableSnapshot(snapshot, `${environmentName}/${seed}/final-resume`)
      observedActivatingTransitions += snapshot.metrics.activatingTransitions
      assert.equal(environment.tracker.pendingRequests, 0, `${environmentName}/${seed}: storage pending`)
      assert.ok(environment.tracker.peakPendingRequests <= 1, `${environmentName}/${seed}: storage overlap`)
    }
  }

  assert.ok(observedActivatingTransitions > 0, 'random sequences did not exercise ACTIVATING')
})

const invalidFuzzCorpus = buildInvalidFuzzCorpus()

test(`${invalidFuzzCorpus.length} deterministic invalid Activation Code fuzz cases never throw, hang or pass`, { timeout: 10000 }, async () => {
  const tracked = createTrackedStorage()
  const manager = createManager(tracked.adapter)
  const unexpectedPasses = []
  const thrown = []

  for (const fuzzCase of invalidFuzzCorpus) {
    try {
      const direct = verifyActivationCode(generatedDevice.value, fuzzCase.value)
      const throughManager = await manager.verifyActivationCode(fuzzCase.value)
      if (direct.ok || throughManager.ok) unexpectedPasses.push(fuzzCase)
    } catch (error) {
      thrown.push({ ...fuzzCase, error: String(error && error.message ? error.message : error) })
    }
  }

  assert.deepEqual(thrown, [])
  assert.deepEqual(unexpectedPasses, [])
  assert.equal(await tracked.adapter.get(LICENSE_STORAGE_KEY), '')
  assert.equal(tracked.tracker.pendingRequests, 0)
})

test('commercial startup sources statically balance timer/listener registration APIs', () => {
  const relativePaths = [
    '../src/app.ux',
    '../src/pages/device-diagnostic/index.ux',
    '../src/common/license/deviceIdentityService.js',
    '../src/common/license/licenseGate.js',
    '../src/common/license/licenseManager.js',
    '../src/common/license/licenseStorage.js',
    '../src/common/license/seedLicenseBackend.js'
  ]
  const optionalActivationPage = new URL('../src/pages/activation/index.ux', import.meta.url)
  if (existsSync(optionalActivationPage)) relativePaths.push('../src/pages/activation/index.ux')

  const source = relativePaths
    .map((relativePath) => readFileSync(new URL(relativePath, import.meta.url), 'utf8'))
    .join('\n')
  const count = (pattern) => source.match(pattern)?.length || 0
  const setIntervals = count(/\bsetInterval\s*\(/g)
  const clearIntervals = count(/\bclearInterval\s*\(/g)
  const setTimeouts = count(/\bsetTimeout\s*\(/g)
  const clearTimeouts = count(/\bclearTimeout\s*\(/g)
  const listenerAdds = count(/\baddEventListener\s*\(/g) + count(/\bsubscribe\s*\(/g)
  const listenerRemoves = count(/\bremoveEventListener\s*\(/g) + count(/\bunsubscribe\s*\(/g)

  assert.ok(clearIntervals >= setIntervals, 'interval registration lacks matching cleanup')
  assert.ok(clearTimeouts >= setTimeouts, 'timeout registration lacks matching cleanup')
  assert.ok(listenerRemoves >= listenerAdds, 'listener registration lacks matching cleanup')
})

test('executable diagnostic retry storm has bounded pending requests and retained callbacks', async () => {
  const source = readFileSync(new URL('../src/pages/device-diagnostic/index.ux', import.meta.url), 'utf8')
  const deferred = createDeferredDeviceProvider()
  const trackedStorage = createTrackedStorage()
  const definition = extractUxComponent(source, {
    createDeviceIdentityService,
    createStaticDeviceIdProvider,
    createLicenseManager,
    runAsyncOperation,
    resolveLicenseDestination,
    LICENSE_DESTINATIONS,
    ROUTES,
    router: { replace() {} },
    createVelaDeviceIdProvider: () => deferred.provider,
    createVelaStorageAdapter: () => trackedStorage.adapter
  })
  const page = instantiateUxComponent(definition)
  const initialFunctionCount = Object.values(page).filter((value) => typeof value === 'function').length
  const waves = 100
  const clicksPerWave = 25

  for (let wave = 0; wave < waves; wave += 1) {
    const first = page.retry()
    const duplicates = Array.from({ length: clicksPerWave - 1 }, () => page.retry())
    await Promise.resolve()
    assert.equal(deferred.tracker.calls, wave + 1, `wave ${wave}: retry was not deduplicated`)
    assert.equal(deferred.tracker.pendingRequests, 1, `wave ${wave}: device pending count`)
    assert.equal(deferred.tracker.retainedCallbacks, 1, `wave ${wave}: callback retention`)
    deferred.releaseNext()
    await Promise.all([first, ...duplicates])
    assert.equal(page.loading, false, `wave ${wave}: loading did not settle`)
    assert.equal(deferred.tracker.pendingRequests, 0, `wave ${wave}: device request leaked`)
    assert.equal(deferred.tracker.retainedCallbacks, 0, `wave ${wave}: callback leaked`)
    assert.equal(trackedStorage.tracker.pendingRequests, 0, `wave ${wave}: storage request leaked`)
    assert.equal(
      Object.values(page).filter((value) => typeof value === 'function').length,
      initialFunctionCount,
      `wave ${wave}: callback surface grew`
    )
  }

  assert.equal(deferred.tracker.calls, waves)
  assert.equal(deferred.tracker.peakPendingRequests, 1)
  assert.ok(trackedStorage.tracker.peakPendingRequests <= 1)
})

test('production activation flow ignores completion after page destruction cancellation', async () => {
  let releaseActivation
  let statusReads = 0
  let navigationCallbacks = 0
  const flow = createActivationFlow({
    licenseManager: {
      activate() {
        return new Promise((resolve) => {
          releaseActivation = () => resolve({
            ok: true,
            value: { deviceCode: generatedDevice.value }
          })
        })
      },
      async getLicenseStatus() {
        statusReads += 1
        return { ok: true, activated: true, deviceCode: generatedDevice.value }
      }
    },
    onActivated() {
      navigationCallbacks += 1
    },
    timeoutMs: 100
  })

  const pending = flow.activate(VALID_ACTIVATION_CODE)
  while (!releaseActivation) await Promise.resolve()
  flow.cancel()
  releaseActivation()
  const result = await pending

  assert.equal(result.ok, false)
  assert.equal(result.code, 'ACTIVATION_CANCELLED')
  assert.equal(statusReads, 0)
  assert.equal(navigationCallbacks, 0)
  const activationSource = readFileSync(
    new URL('../src/pages/activation/index.ux', import.meta.url),
    'utf8'
  )
  assert.match(activationSource, /onDestroy\s*\([\s\S]*?activationFlow\.cancel\s*\(/)
})
