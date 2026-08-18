import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { fullEditionConfig } from '../src/common/config/edition.js'
import { challenges } from '../src/common/config/challenges.js'
import { events } from '../src/common/config/events.js'
import { getCustomerHint } from '../src/common/core/demandEngine.js'
import {
  SAVE_SESSION_STATE,
  createGameController
} from '../src/common/core/gameController.js'
import {
  applySettlement,
  beginBasicDay,
  completeBusiness,
  startBusiness
} from '../src/common/core/gameFlow.js'
import { createDefaultGameState } from '../src/common/core/gameState.js'
import { LICENSE_MODE } from '../src/common/license/entitlement.js'
import {
  GAMEPLAY_ENTRY,
  canContinueAfterSettlement,
  canPlayDay,
  guardCommercialGameplayEntry,
  requiresFullLicenseForSave
} from '../src/common/license/trialGate.js'
import {
  SAVE_LOAD_STATUS,
  SAVE_WRITE_STATUS,
  createSaveService
} from '../src/common/services/saveService.js'

const clone = (value) => JSON.parse(JSON.stringify(value))
const vibrationService = {
  setEnabled() {},
  vibrateShort() { return { ok: true } },
  vibrateSuccess() { return { ok: true } },
  vibrateError() { return { ok: true } }
}

function createBusinessState(day = 3) {
  let state = createDefaultGameState(fullEditionConfig)
  state.day = day
  state.coins = 500
  state = beginBasicDay(state, 24681357, fullEditionConfig).state
  state.currentDay.shelfProductIds = ['candy', 'water', 'spicyStrip', 'biscuit']
  return startBusiness(state, {}, fullEditionConfig).state
}

function createFailingPersistence(initialState) {
  let persisted = clone(initialState)
  let failWrite = false
  const saveService = {
    async loadGame() {
      return { ok: true, value: clone(persisted) }
    },
    async saveGame(nextState) {
      if (failWrite) {
        failWrite = false
        return {
          ok: false,
          code: 'SAVE_WRITE_FAILED',
          message: 'injected persistence failure'
        }
      }
      persisted = clone(nextState)
      return { ok: true }
    }
  }
  return {
    saveService,
    getPersisted: () => clone(persisted),
    failNextWrites: () => { failWrite = true }
  }
}

function createDelayedPersistence(initialState, timeoutMs = 12) {
  let raw = JSON.stringify(initialState)
  let mode = 'SUCCESS'
  let writeCalls = 0
  let lateCompletions = 0
  const adapter = {
    async get() {
      return raw
    },
    set(_key, value) {
      writeCalls += 1
      if (mode === 'SUCCESS') {
        raw = value
        return Promise.resolve()
      }
      if (mode === 'LATE_SUCCESS') {
        return new Promise((resolve) => {
          setTimeout(() => {
            raw = value
            lateCompletions += 1
            resolve()
          }, timeoutMs * 3)
        })
      }
      return new Promise((_resolve, reject) => {
        setTimeout(() => {
          lateCompletions += 1
          reject(new Error('late storage error'))
        }, timeoutMs * 3)
      })
    },
    async delete() {}
  }
  return {
    saveService: createSaveService(adapter, { timeoutMs }),
    arm(nextMode) { mode = nextMode },
    getPersisted() { return JSON.parse(raw) },
    getWriteCalls() { return writeCalls },
    getLateCompletions() { return lateCompletions },
    waitForLateCompletion() {
      return new Promise((resolve) => setTimeout(resolve, timeoutMs * 4))
    }
  }
}

async function createCriticalTransactionCase(kind, persistence) {
  if (kind === 'endBusiness') {
    const controller = await createController(createBusinessState(), persistence)
    assert.equal((await controller.restartBusiness()).ok, true)
    return {
      controller,
      invoke: () => controller.endBusiness(),
      assertApplied(state) {
        assert.equal(state.phase, 'SETTLEMENT')
        assert.equal(state.currentDay.businessCompleted, true)
      }
    }
  }
  if (kind === 'ensureSettlement') {
    const controller = await createController(
      completeBusiness(createBusinessState()).state,
      persistence
    )
    return {
      controller,
      invoke: () => controller.ensureSettlement(),
      assertApplied(state) {
        assert.equal(state.currentDay.settlementApplied, true)
        assert.ok(state.storeExp > 0)
      }
    }
  }
  const controller = await createController(
    applySettlement(completeBusiness(createBusinessState()).state).state,
    persistence
  )
  return {
    controller,
    invoke: () => controller.continueAfterSettlement(),
    assertApplied(state) {
      assert.equal(state.day, 4)
      assert.equal(state.phase, 'DAILY_BRIEFING')
    }
  }
}

async function createController(initialState, persistence) {
  const controller = createGameController({
    editionConfig: fullEditionConfig,
    saveService: persistence.saveService,
    vibrationService,
    now: () => 1700000000000
  })
  assert.equal((await controller.boot()).ok, true)
  return controller
}

function withTestDeadline(operation, timeoutMs = 80) {
  return Promise.race([
    operation,
    new Promise((resolve) => setTimeout(() => resolve({ testDeadlineExceeded: true }), timeoutMs))
  ])
}

function deferred() {
  let resolve
  const promise = new Promise((settle) => { resolve = settle })
  return { promise, resolve }
}

function instantiateUxPage(source, dependencies) {
  const script = source.match(/<script>([\s\S]*?)<\/script>/)
  assert.ok(script, 'UX script block missing')
  const executable = script[1]
    .replace(/import\s+(?:\{[\s\S]*?\}|[^\n]+)\s+from\s+['"][^'"]+['"]\s*/g, '')
    .replace(/export\s+default\s+/, 'return ')
  const names = Object.keys(dependencies)
  const definition = Function(...names, executable)(...names.map((name) => dependencies[name]))
  const page = { ...definition.private }
  for (const [key, value] of Object.entries(definition)) {
    if (key !== 'private') page[key] = value
  }
  return page
}

test('endBusiness propagates persistence failure and rolls memory back to BUSINESS', async () => {
  const persistence = createFailingPersistence(createBusinessState())
  const controller = await createController(createBusinessState(), persistence)
  assert.equal((await controller.restartBusiness()).ok, true)
  const beforeMemory = controller.getState()
  const beforeSave = persistence.getPersisted()

  persistence.failNextWrites()
  const result = await controller.endBusiness()

  assert.equal(result.ok, false)
  assert.equal(result.code, 'SAVE_WRITE_FAILED')
  assert.deepEqual(controller.getState(), beforeMemory)
  assert.deepEqual(persistence.getPersisted(), beforeSave)
})

test('ensureSettlement propagates persistence failure without applying EXP twice in memory', async () => {
  const initialState = completeBusiness(createBusinessState()).state
  const persistence = createFailingPersistence(initialState)
  const controller = await createController(initialState, persistence)
  const beforeMemory = controller.getState()
  const beforeSave = persistence.getPersisted()

  persistence.failNextWrites()
  const result = await controller.ensureSettlement()

  assert.equal(result.ok, false)
  assert.equal(result.code, 'SAVE_WRITE_FAILED')
  assert.deepEqual(controller.getState(), beforeMemory)
  assert.deepEqual(persistence.getPersisted(), beforeSave)
})

test('continueAfterSettlement propagates persistence failure and cannot expose Day 4 in memory', async () => {
  const initialState = applySettlement(completeBusiness(createBusinessState()).state).state
  const persistence = createFailingPersistence(initialState)
  const controller = await createController(initialState, persistence)
  const beforeMemory = controller.getState()
  const beforeSave = persistence.getPersisted()

  persistence.failNextWrites()
  const result = await controller.continueAfterSettlement()

  assert.equal(result.ok, false)
  assert.equal(result.code, 'SAVE_WRITE_FAILED')
  assert.deepEqual(controller.getState(), beforeMemory)
  assert.deepEqual(persistence.getPersisted(), beforeSave)
})

test('successful settlement remains byte-for-byte equivalent to the production pure result', async () => {
  const initialState = completeBusiness(createBusinessState()).state
  const expected = applySettlement(initialState)
  const persistence = createFailingPersistence(initialState)
  const controller = await createController(initialState, persistence)

  const result = await controller.ensureSettlement()

  assert.equal(result.ok, true)
  assert.equal(result.alreadyApplied, false)
  assert.deepEqual(result.state, expected.state)
  assert.deepEqual(controller.getState(), expected.state)
  assert.deepEqual(persistence.getPersisted(), expected.state)
})

test('game save read timeout fails safely without creating or overwriting a save', async () => {
  const never = new Promise(() => {})
  let writes = 0
  const service = createSaveService({
    get() { return never },
    async set() { writes += 1 },
    async delete() {}
  }, { timeoutMs: 15 })

  const result = await withTestDeadline(service.loadGame())

  assert.equal(result.testDeadlineExceeded, undefined, 'loadGame must have its own timeout')
  assert.equal(result.ok, false)
  assert.equal(result.code, 'SAVE_READ_FAILED')
  assert.equal(result.timedOut, true)
  assert.equal(writes, 0)
})

test('controller BOOT read timeout stays on safe state and never writes a replacement save', async () => {
  const never = new Promise(() => {})
  let writes = 0
  const controller = createGameController({
    editionConfig: fullEditionConfig,
    saveService: createSaveService({
      get() { return never },
      async set() { writes += 1 },
      async delete() {}
    }, { timeoutMs: 15 }),
    vibrationService,
    now: () => 1700000000000
  })

  const result = await withTestDeadline(controller.boot())

  assert.equal(result.testDeadlineExceeded, undefined)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'SAVE_READ_FAILED')
  assert.equal(result.timedOut, true)
  assert.equal(controller.getState().phase, 'HOME')
  assert.equal(writes, 0)
})

test('game save write timeout becomes COMMIT_UNKNOWN and preserves post-transaction memory', async () => {
  const never = new Promise(() => {})
  const initialState = completeBusiness(createBusinessState()).state
  const service = createSaveService({
    async get() { return JSON.stringify(initialState) },
    set() { return never },
    async delete() {}
  }, { timeoutMs: 15 })
  const controller = createGameController({
    editionConfig: fullEditionConfig,
    saveService: service,
    vibrationService,
    now: () => 1700000000000
  })
  assert.equal((await controller.boot()).ok, true)
  const beforeMemory = controller.getState()

  const result = await withTestDeadline(controller.ensureSettlement())

  assert.equal(result.testDeadlineExceeded, undefined, 'saveGame must have its own timeout')
  assert.equal(result.ok, false)
  assert.equal(result.code, 'SAVE_COMMIT_UNKNOWN')
  assert.equal(result.commitStatus, SAVE_WRITE_STATUS.COMMIT_UNKNOWN)
  assert.equal(result.timedOut, true)
  assert.notDeepEqual(controller.getState(), beforeMemory)
  assert.equal(controller.getState().currentDay.settlementApplied, true)
  assert.equal(
    controller.getSaveSafetyStatus().sessionState,
    SAVE_SESSION_STATE.COMMIT_UNKNOWN
  )
})

test('controller has no remaining mutate-then-ignore persist call site', () => {
  const source = readFileSync(
    new URL('../src/common/core/gameController.js', import.meta.url),
    'utf8'
  )
  assert.doesNotMatch(source, /^\s*await persist\(\)/m)
  assert.match(source, /async function acceptAndPersist\([\s\S]*?state = previousState/)
})

test('Trial Gate fails closed for every non-canonical day value', () => {
  const trial = { mode: LICENSE_MODE.TRIAL }
  const full = { mode: LICENSE_MODE.FULL }
  const invalidDays = [
    undefined,
    null,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '4x',
    {},
    [],
    -1,
    0,
    1.5
  ]

  for (const day of invalidDays) {
    assert.equal(canPlayDay(day, trial), false)
    assert.equal(canPlayDay(day, full), false)
    assert.equal(requiresFullLicenseForSave({ day }, trial), true)
    assert.equal(canContinueAfterSettlement({ day }, trial), false)
  }
  for (const day of [1, 2, 3]) assert.equal(canPlayDay(day, trial), true)
  for (const day of [4, 10, 30]) assert.equal(canPlayDay(day, trial), false)
  for (const day of [1, 4, 10, 30]) assert.equal(canPlayDay(day, full), true)
})

test('every direct gameplay page waits for final entitlement before reading state or gating', () => {
  for (const page of ['briefing', 'stock', 'business', 'settlement']) {
    const source = readFileSync(
      new URL(`../src/pages/${page}/index.ux`, import.meta.url),
      'utf8'
    )
    const onShowIndex = source.indexOf('async onShow()')
    const readyIndex = source.indexOf('await this.$app.$def.whenEntitlementReady()', onShowIndex)
    const stateIndex = source.indexOf('this.$app.$def.game.getState()', onShowIndex)
    const guardIndex = source.indexOf('guardCommercialGameplayEntry({', onShowIndex)
    assert.ok(onShowIndex >= 0, `${page} onShow must be async`)
    assert.ok(readyIndex > onShowIndex, `${page} must await final entitlement`)
    assert.ok(stateIndex > readyIndex, `${page} must read state only after entitlement settles`)
    assert.ok(guardIndex > stateIndex, `${page} must gate after reading the current state`)
  }
})

test('FULL high-day cold entry does not redirect while entitlement is still loading', async () => {
  const source = readFileSync(
    new URL('../src/pages/briefing/index.ux', import.meta.url),
    'utf8'
  )
  const entitlement = deferred()
  let stateReads = 0
  let redirects = 0
  const page = instantiateUxPage(source, {
    router: { replace() { redirects += 1 }, push() {} },
    ROUTES: { TRIAL_GATE: '/trial-gate', STOCK: '/stock' },
    events,
    challenges,
    GAMEPLAY_ENTRY,
    guardCommercialGameplayEntry,
    getCustomerHint
  })
  page.$app = {
    $def: {
      whenEntitlementReady: () => entitlement.promise,
      game: {
        getState() {
          stateReads += 1
          return {
            day: 10,
            currentDay: {
              eventId: 'sportsDay',
              challengeId: null,
              dailyFocusHint: '',
              customerPlan: []
            }
          }
        }
      }
    }
  }

  const showing = page.onShow()
  await Promise.resolve()
  assert.equal(stateReads, 0)
  assert.equal(redirects, 0)

  entitlement.resolve({ mode: LICENSE_MODE.FULL })
  await showing
  assert.equal(stateReads, 1)
  assert.equal(redirects, 0)
  assert.equal(page.day, 10)
})

test('activation page has an onHide cancellation boundary for stale callbacks', async () => {
  const source = readFileSync(
    new URL('../src/pages/activation/index.ux', import.meta.url),
    'utf8'
  )
  assert.match(source, /onHide\s*\(\)\s*\{[\s\S]*?deactivateSession\s*\(/)
  assert.match(source, /deactivateSession\([\s\S]*?sessionGeneration\s*\+=\s*1/)
  assert.match(source, /deactivateSession\([\s\S]*?activationFlow\.cancel\s*\(/)
  assert.match(source, /isSessionCurrent\([\s\S]*?pageActive/)

  let releaseActivation
  let cancelCalls = 0
  let navigationCalls = 0
  const page = instantiateUxPage(source, {
    router: { replace() { navigationCalls += 1 } },
    createActivationFlow({ onActivated }) {
      return {
        activate() {
          return new Promise((resolve) => {
            releaseActivation = () => {
              onActivated({ ok: true, activated: true, deviceCode: 'WS-TEST-TEST' })
              resolve({ ok: true })
            }
          })
        },
        cancel() { cancelCalls += 1 }
      }
    },
    COMMERCIAL_DEV_LABEL: '',
    LICENSE_MODE,
    ROUTES: { HOME: '/home' }
  })
  page.$app = {
    $def: {
      async refreshEntitlement() { return { mode: LICENSE_MODE.TRIAL } },
      licenseManager: {
        async getLicenseStatus() {
          return { ok: true, activated: false, deviceCode: 'WS-TEST-TEST' }
        }
      }
    }
  }
  await page.onShow()
  page.compactCode = '2346789ABCDE'
  const activation = page.activateLicense()
  while (!releaseActivation) await Promise.resolve()
  const hiddenStatus = page.statusMessage
  page.onHide()
  releaseActivation()
  await activation
  await new Promise((resolve) => setTimeout(resolve, 5))

  assert.equal(cancelCalls, 1)
  assert.equal(navigationCalls, 0)
  assert.equal(page.statusMessage, hiddenStatus)
  assert.equal(page.pageActive, false)
})

test('save load results distinguish FOUND, NOT_FOUND, READ_ERROR, and READ_TIMEOUT', async () => {
  const found = await createSaveService({
    async get() { return JSON.stringify({ day: 7 }) },
    async set() {},
    async delete() {}
  }).loadGame()
  const missing = await createSaveService({
    async get() { return '' },
    async set() {},
    async delete() {}
  }).loadGame()
  const failed = await createSaveService({
    async get() { throw new Error('read failed') },
    async set() {},
    async delete() {}
  }).loadGame()
  const timedOut = await createSaveService({
    get() { return new Promise(() => {}) },
    async set() {},
    async delete() {}
  }, { timeoutMs: 12 }).loadGame()

  assert.equal(found.status, SAVE_LOAD_STATUS.FOUND)
  assert.deepEqual(found.value, { day: 7 })
  assert.equal(missing.status, SAVE_LOAD_STATUS.NOT_FOUND)
  assert.equal(missing.value, null)
  assert.equal(failed.status, SAVE_LOAD_STATUS.READ_ERROR)
  assert.equal(timedOut.status, SAVE_LOAD_STATUS.READ_TIMEOUT)
})

test('read timeout and read error block direct new-game writes', async () => {
  for (const failure of ['TIMEOUT', 'ERROR']) {
    let writes = 0
    const adapter = {
      get() {
        if (failure === 'TIMEOUT') return new Promise(() => {})
        return Promise.reject(new Error('read failed'))
      },
      async set() { writes += 1 },
      async delete() {}
    }
    const controller = createGameController({
      editionConfig: fullEditionConfig,
      saveService: createSaveService(adapter, { timeoutMs: 12 }),
      vibrationService,
      now: () => 1700000000000
    })

    const boot = await controller.boot()
    const started = await controller.startNewGame()

    assert.equal(boot.ok, false)
    assert.equal(started.ok, false)
    assert.equal(writes, 0)
    assert.equal(
      controller.getSaveSafetyStatus().loadStatus,
      failure === 'TIMEOUT' ? SAVE_LOAD_STATUS.READ_TIMEOUT : SAVE_LOAD_STATUS.READ_ERROR
    )
  }
})

test('read timeout retry can recover FOUND without overwriting the old save', async () => {
  const oldSave = completeBusiness(createBusinessState(5)).state
  let reads = 0
  let writes = 0
  const service = createSaveService({
    get() {
      reads += 1
      return reads === 1
        ? new Promise(() => {})
        : Promise.resolve(JSON.stringify(oldSave))
    },
    async set() { writes += 1 },
    async delete() {}
  }, { timeoutMs: 12 })
  const controller = createGameController({
    editionConfig: fullEditionConfig,
    saveService: service,
    vibrationService,
    now: () => 1700000000000
  })

  assert.equal((await controller.boot()).ok, false)
  const retried = await controller.retryLoadGame()

  assert.equal(retried.ok, true)
  assert.equal(controller.getSaveSafetyStatus().loadStatus, SAVE_LOAD_STATUS.FOUND)
  assert.equal(controller.getState().day, 5)
  assert.equal(writes, 0)
})

test('only confirmed NOT_FOUND allows a fresh new game', async () => {
  let reads = 0
  let writes = 0
  const service = createSaveService({
    get() {
      reads += 1
      return reads === 1 ? new Promise(() => {}) : Promise.resolve('')
    },
    async set() { writes += 1 },
    async delete() {}
  }, { timeoutMs: 12 })
  const controller = createGameController({
    editionConfig: fullEditionConfig,
    saveService: service,
    vibrationService,
    now: () => 1700000000000
  })

  assert.equal((await controller.boot()).ok, false)
  assert.equal((await controller.startNewGame()).ok, false)
  assert.equal(writes, 0)
  assert.equal((await controller.retryLoadGame()).ok, true)
  assert.equal(controller.getSaveSafetyStatus().loadStatus, SAVE_LOAD_STATUS.NOT_FOUND)
  assert.equal((await controller.startNewGame()).ok, true)
  assert.equal(writes, 1)
})

test('confirmed write failure rolls back and permits one safe retry for critical transactions', async () => {
  for (const kind of ['endBusiness', 'ensureSettlement', 'continueAfterSettlement']) {
    const initial = kind === 'endBusiness'
      ? createBusinessState()
      : kind === 'ensureSettlement'
        ? completeBusiness(createBusinessState()).state
        : applySettlement(completeBusiness(createBusinessState()).state).state
    const persistence = createFailingPersistence(initial)
    const scenario = await createCriticalTransactionCase(kind, persistence)
    const before = scenario.controller.getState()
    persistence.failNextWrites()

    const failed = await scenario.invoke()
    assert.equal(failed.ok, false, kind)
    assert.equal(failed.code, 'SAVE_WRITE_FAILED', kind)
    assert.deepEqual(scenario.controller.getState(), before, kind)
    assert.equal(scenario.controller.getSaveSafetyStatus().sessionState, SAVE_SESSION_STATE.READY)

    const succeeded = await scenario.invoke()
    assert.equal(succeeded.ok, true, kind)
    scenario.assertApplied(scenario.controller.getState())
  }
})

test('successful writes complete every critical transaction without entering the safety lock', async () => {
  for (const kind of ['endBusiness', 'ensureSettlement', 'continueAfterSettlement']) {
    const initial = kind === 'endBusiness'
      ? createBusinessState()
      : kind === 'ensureSettlement'
        ? completeBusiness(createBusinessState()).state
        : applySettlement(completeBusiness(createBusinessState()).state).state
    const persistence = createFailingPersistence(initial)
    const scenario = await createCriticalTransactionCase(kind, persistence)

    const result = await scenario.invoke()

    assert.equal(result.ok, true, kind)
    scenario.assertApplied(scenario.controller.getState())
    assert.equal(
      scenario.controller.getSaveSafetyStatus().sessionState,
      SAVE_SESSION_STATE.READY
    )
  }
})

test('write timeout is COMMIT_UNKNOWN and late completion never unlocks the session', async () => {
  for (const kind of ['endBusiness', 'ensureSettlement', 'continueAfterSettlement']) {
    for (const lateMode of ['LATE_SUCCESS', 'LATE_ERROR']) {
      const initial = kind === 'endBusiness'
        ? createBusinessState()
        : kind === 'ensureSettlement'
          ? completeBusiness(createBusinessState()).state
          : applySettlement(completeBusiness(createBusinessState()).state).state
      const persistence = createDelayedPersistence(initial)
      const scenario = await createCriticalTransactionCase(kind, persistence)
      persistence.arm(lateMode)
      const writeCallsBefore = persistence.getWriteCalls()

      const timedOut = await scenario.invoke()
      const stateAfterTimeout = scenario.controller.getState()
      assert.equal(timedOut.ok, false, `${kind}/${lateMode}`)
      assert.equal(timedOut.commitStatus, SAVE_WRITE_STATUS.COMMIT_UNKNOWN)
      assert.equal(timedOut.code, 'SAVE_COMMIT_UNKNOWN')
      assert.equal(
        scenario.controller.getSaveSafetyStatus().sessionState,
        SAVE_SESSION_STATE.COMMIT_UNKNOWN
      )
      scenario.assertApplied(stateAfterTimeout)

      const retry = await scenario.invoke()
      assert.equal(retry.ok, false)
      assert.equal(retry.code, 'SAVE_SESSION_LOCKED')
      assert.equal(persistence.getWriteCalls(), writeCallsBefore + 1)

      await persistence.waitForLateCompletion()
      assert.equal(persistence.getLateCompletions(), 1)
      assert.deepEqual(scenario.controller.getState(), stateAfterTimeout)
      assert.equal(
        scenario.controller.getSaveSafetyStatus().sessionState,
        SAVE_SESSION_STATE.COMMIT_UNKNOWN
      )
      assert.equal(persistence.getWriteCalls(), writeCallsBefore + 1)
      if (lateMode === 'LATE_SUCCESS') {
        assert.deepEqual(persistence.getPersisted(), stateAfterTimeout)
      } else {
        assert.deepEqual(persistence.getPersisted(), initial)
      }
    }
  }
})

test('HOME exposes read retry and checks save safety before any new-game call', () => {
  const source = readFileSync(
    new URL('../src/pages/home/index.ux', import.meta.url),
    'utf8'
  )
  const primaryStart = source.indexOf('async handlePrimary()')
  const safetyCheck = source.indexOf('game.getSaveSafetyStatus()', primaryStart)
  const newGameCall = source.indexOf('game.startNewGame()', primaryStart)

  assert.ok(primaryStart >= 0)
  assert.ok(safetyCheck > primaryStart)
  assert.ok(newGameCall > safetyCheck)
  assert.match(source, /onclick="retrySaveLoad"/)
  assert.match(source, /game\.retryLoadGame\(\)/)
  assert.match(source, /if="\{\{!saveUnavailable\}\}" onclick="handlePrimary"/)
})
