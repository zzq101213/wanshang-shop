import test from 'node:test'
import assert from 'node:assert/strict'

import { fullEditionConfig } from '../src/common/config/edition.js'
import { createDefaultGameState, createDefaultDayState } from '../src/common/core/gameState.js'
import { createGameController } from '../src/common/core/gameController.js'
import { resolveOrder } from '../src/common/core/orderResolver.js'
import { applyOrderOutcome } from '../src/common/core/gameFlow.js'

function makeHarness(initialValue) {
  const memory = { value: initialValue === undefined ? null : initialValue }
  const saveService = {
    loadGame: async () => (memory.value === null ? { ok: true, value: null } : { ok: true, value: memory.value }),
    saveGame: async (state) => { memory.value = JSON.parse(JSON.stringify(state)); return { ok: true, commitStatus: 'SUCCESS' } }
  }
  const vibrationService = {
    setEnabled: () => {},
    vibrateSuccess: () => {},
    vibrateError: () => {},
    vibrateShort: () => {}
  }
  return { controller: createGameController({ saveService, vibrationService, editionConfig: fullEditionConfig }), memory }
}

test('unshelved order resolves as PRODUCT_NOT_ON_SHELF with -1 popularity', () => {
  const outcome = resolveOrder({
    selectedProductId: null,
    timedOut: false,
    failureCause: 'PRODUCT_NOT_ON_SHELF',
    order: { customerType: 'student', productId: 'cola', items: [{ productId: 'cola', quantity: 1 }], isEmergency: false, isMysterious: false },
    inventory: { cola: 5 },
    shelfProductIds: ['candy', 'water', 'spicyStrip', 'biscuit'],
    context: { day: 10, eventId: null, elapsedSeconds: 1, popularity: 50 }
  })
  assert.equal(outcome.result, 'PRODUCT_NOT_ON_SHELF')
  assert.equal(outcome.popularityChange, -1)
  assert.equal(outcome.coinChange, 0)
  assert.deepEqual(outcome.inventoryChange, {})
})

test('shelved but empty order resolves as OUT_OF_STOCK with -2 popularity', () => {
  const outcome = resolveOrder({
    selectedProductId: null,
    timedOut: false,
    failureCause: 'OUT_OF_STOCK',
    order: { customerType: 'student', productId: 'candy', items: [{ productId: 'candy', quantity: 1 }], isEmergency: false, isMysterious: false },
    inventory: { candy: 0 },
    shelfProductIds: ['candy', 'water'],
    context: { day: 10, eventId: null, elapsedSeconds: 1, popularity: 50 }
  })
  assert.equal(outcome.result, 'OUT_OF_STOCK')
  assert.equal(outcome.popularityChange, -2)
  assert.equal(outcome.coinChange, 0)
})

test('real timeout still resolves as TIMEOUT with -2 popularity', () => {
  const outcome = resolveOrder({
    selectedProductId: null,
    timedOut: true,
    order: { customerType: 'student', productId: 'candy', items: [{ productId: 'candy', quantity: 1 }], isEmergency: false, isMysterious: false },
    inventory: { candy: 5 },
    shelfProductIds: ['candy', 'water'],
    context: { day: 10, eventId: null, elapsedSeconds: 9, popularity: 50 }
  })
  assert.equal(outcome.result, 'TIMEOUT')
  assert.equal(outcome.popularityChange, -2)
})

test('failure cause applies popularity exactly once through applyOrderOutcome', () => {
  const state = createDefaultGameState(fullEditionConfig)
  const currentDay = {
    ...createDefaultDayState(10),
    eventId: null,
    shelfProductIds: ['candy', 'water'],
    customerPlan: [{ index: 0, customerType: 'student', productId: 'cola', items: [{ productId: 'cola', quantity: 1 }], waitSeconds: 5 }]
  }
  const base = { ...state, phase: 'BUSINESS', day: 10, currentDay, businessSnapshot: { schemaVersion: 1, dayNumber: 10, coins: state.coins, popularity: state.popularity, inventory: state.inventory, upgrades: state.upgrades, currentDay } }
  const outcome = resolveOrder({
    selectedProductId: null, timedOut: false, failureCause: 'PRODUCT_NOT_ON_SHELF',
    order: currentDay.customerPlan[0], inventory: base.inventory,
    shelfProductIds: currentDay.shelfProductIds,
    context: { day: 10, eventId: null, elapsedSeconds: 1, popularity: base.popularity }
  })
  const applied = applyOrderOutcome(base, outcome)
  assert.equal(applied.ok, true)
  assert.equal(applied.state.popularity, 50 - 1)
  assert.equal(applied.state.currentDay.missedDemandCount, 1)
  assert.equal(applied.state.currentDay.lostCustomers, 1)
  assert.equal(applied.state.currentDay.timeoutCount, 0, 'NOS must not count as timeout')
})

test('multi-item order fails atomically without inventory or coin change', () => {
  const order = {
    customerType: 'student',
    items: [
      { productId: 'candy', quantity: 1 },
      { productId: 'cola', quantity: 1 }
    ],
    isEmergency: false,
    isMysterious: false
  }
  const outcome = resolveOrder({
    selectedProductId: null,
    timedOut: false,
    failureCause: 'PRODUCT_NOT_ON_SHELF',
    order,
    inventory: { candy: 9, cola: 9 },
    shelfProductIds: ['candy', 'water', 'spicyStrip'],
    context: { day: 12, eventId: null, elapsedSeconds: 1, popularity: 60 }
  })
  assert.equal(outcome.result, 'PRODUCT_NOT_ON_SHELF')
  assert.equal(outcome.coinChange, 0)
  assert.deepEqual(outcome.inventoryChange, {})

  const oosOutcome = resolveOrder({
    selectedProductId: null,
    timedOut: false,
    failureCause: 'OUT_OF_STOCK',
    order,
    inventory: { candy: 0, cola: 9 },
    shelfProductIds: ['candy', 'cola'],
    context: { day: 12, eventId: null, elapsedSeconds: 1, popularity: 60 }
  })
  assert.equal(oosOutcome.result, 'OUT_OF_STOCK')
  assert.equal(oosOutcome.coinChange, 0)
  assert.deepEqual(oosOutcome.inventoryChange, {})
})

test('controller passes failure cause through resolveCurrentOrder', async () => {
  const plan = [
    { index: 0, customerType: 'student', productId: 'cola', items: [{ productId: 'cola', quantity: 1 }], isEmergency: false, isMysterious: false, waitSeconds: 5, preventTimeout: false }
  ]
  const defaultState = createDefaultGameState(fullEditionConfig)
  const saved = {
    ...defaultState,
    schemaVersion: 3,
    phase: 'BUSINESS',
    day: 10,
    currentDay: {
      ...createDefaultDayState(10),
      eventId: null,
      shelfProductIds: ['candy', 'water'],
      customerPlan: plan,
      startCoins: defaultState.coins,
      startPopularity: defaultState.popularity
    },
    inventory: { candy: 3, water: 3, cola: 3 },
    businessSnapshot: {
      schemaVersion: 1,
      dayNumber: 10,
      coins: defaultState.coins,
      popularity: defaultState.popularity,
      inventory: { candy: 3, water: 3, cola: 3 },
      upgrades: defaultState.upgrades,
      currentDay: {
        ...createDefaultDayState(10),
        eventId: null,
        shelfProductIds: ['candy', 'water'],
        customerPlan: plan
      }
    }
  }
  const harness = makeHarness(saved)
  const booted = await harness.controller.boot()
  assert.equal(booted.ok, true)
  const restarted = await harness.controller.restartCurrentBusiness()
  assert.equal(restarted.ok, true)

  const result = harness.controller.resolveCurrentOrder(0, null, 0, false, 'PRODUCT_NOT_ON_SHELF')
  assert.equal(result.ok, true)
  assert.equal(result.outcome.result, 'PRODUCT_NOT_ON_SHELF')
  assert.equal(result.outcome.popularityChange, -1)
  assert.equal(result.state.currentDay.missedDemandCount, 1)
})
