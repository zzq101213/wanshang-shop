import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { fullEditionConfig } from '../src/common/config/edition.js'
import { challenges } from '../src/common/config/challenges.js'
import { events } from '../src/common/config/events.js'
import { createGameController } from '../src/common/core/gameController.js'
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
import { createSaveService } from '../src/common/services/saveService.js'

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

test('game save write timeout feeds the controller transaction failure and rollback', async () => {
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
  assert.equal(result.code, 'SAVE_WRITE_FAILED')
  assert.equal(result.timedOut, true)
  assert.deepEqual(controller.getState(), beforeMemory)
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
    guardCommercialGameplayEntry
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
              dailyFocusHint: ''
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
