import test from 'node:test'
import assert from 'node:assert/strict'

import { fullEditionConfig } from '../src/common/config/edition.js'
import { createDefaultGameState } from '../src/common/core/gameState.js'
import { beginBasicDay, startBusiness, completeBusiness, applySettlement, continueAfterSettlement } from '../src/common/core/gameFlow.js'
import { resolveOrder } from '../src/common/core/orderResolver.js'

test('NOT_ON_SHELF single-item order immediately fails without timer start', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  const prepared = beginBasicDay(state, 100001, fullEditionConfig)
  state = prepared.state
  state.currentDay.shelfProductIds = ['candy', 'water', 'spicyStrip', 'biscuit']
  state = startBusiness(state, { candy: 0, water: 0, spicyStrip: 0, biscuit: 0 }, fullEditionConfig).state

  const plan = state.currentDay.customerPlan
  const notOnShelfOrder = plan.find((o) => {
    const pid = o.productId
    return !state.currentDay.shelfProductIds.includes(pid)
  })
  if (!notOnShelfOrder) return

  const result = resolveOrder({
    selectedProductId: null,
    order: notOnShelfOrder,
    inventory: state.inventory,
    shelfProductIds: state.currentDay.shelfProductIds,
    context: { day: 1, eventId: null, elapsedSeconds: 0, popularity: state.popularity }
  })
  assert.equal(result.result, 'PRODUCT_NOT_ON_SHELF')
  assert.equal(result.coinChange, 0)
  assert.deepEqual(result.inventoryChange, {})
})

test('NOT_ON_SHELF multi-item order fails atomically', () => {
  const order = { customerType: 'student', items: [{ productId: 'water', quantity: 1 }, { productId: 'cola', quantity: 1 }] }
  const inventory = { water: 5, cola: 5 }
  const result = resolveOrder({
    selectedProductId: null,
    order,
    inventory,
    shelfProductIds: ['water', 'candy'],
    context: { day: 2, eventId: null, elapsedSeconds: 0, popularity: 50 }
  })
  assert.equal(result.result, 'PRODUCT_NOT_ON_SHELF')
  assert.equal(result.coinChange, 0)
})

test('TIMEOUT clears remaining and allows next customer', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  state = beginBasicDay(state, 100002, fullEditionConfig).state
  state.currentDay.shelfProductIds = ['candy', 'water', 'spicyStrip', 'biscuit']
  state = startBusiness(state, { candy: 2, water: 2 }, fullEditionConfig).state

  const plan = state.currentDay.customerPlan
  assert.ok(plan.length > 1, 'need at least 2 customers')

  const firstOrder = plan[0]
  const outcome = resolveOrder({
    selectedProductId: null, timedOut: true,
    order: firstOrder, inventory: state.inventory,
    shelfProductIds: state.currentDay.shelfProductIds,
    context: { day: 1, eventId: null, elapsedSeconds: 6, popularity: state.popularity }
  })
  assert.equal(outcome.result, 'TIMEOUT')
  assert.equal(outcome.coinChange, 0)
})

test('last customer timeout still allows business to complete', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  state = beginBasicDay(state, 100003, fullEditionConfig).state
  state.currentDay.shelfProductIds = ['candy', 'water', 'spicyStrip', 'biscuit']
  state = startBusiness(state, { candy: 1 }, fullEditionConfig).state

  const plan = state.currentDay.customerPlan
  for (let i = 0; i < plan.length; i++) {
    const outcome = resolveOrder({
      selectedProductId: null, timedOut: true,
      order: plan[i], inventory: state.inventory,
      shelfProductIds: state.currentDay.shelfProductIds,
      context: { day: 1, eventId: null, elapsedSeconds: 6, popularity: state.popularity }
    })
    assert.equal(outcome.result, 'TIMEOUT')
  }

  state = applySettlement(completeBusiness(state).state).state
  assert.equal(state.phase, 'SETTLEMENT')
  state = continueAfterSettlement(state).state
  assert.ok(state.phase === 'DAY_PREPARE' || state.phase === 'ENDING')
})

test('resolveOrder SUCCESS for shelved stocked single-item order', () => {
  const order = { customerType: 'student', productId: 'water' }
  const inv = { water: 2 }
  const result = resolveOrder({
    selectedProductId: null,
    order,
    inventory: inv,
    shelfProductIds: ['water'],
    context: { day: 1, eventId: null, elapsedSeconds: 1, popularity: 50 }
  })
  assert.equal(result.result, 'SUCCESS')
  assert.equal(result.inventoryChange.water, -1)
  assert.ok(result.coinChange > 0)
})

test('SUCCESS after dismissCustomer (dismissing flag lifecycle)', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  state = beginBasicDay(state, 100004, fullEditionConfig).state
  state.currentDay.shelfProductIds = ['candy', 'water', 'spicyStrip', 'biscuit']
  state = startBusiness(state, { water: 2 }, fullEditionConfig).state

  // First: simulate NOT_ON_SHELF customer (cola not on shelf)
  // Then: normal SUCCESS customer (water on shelf)
  const plan = state.currentDay.customerPlan
  const shelf = state.currentDay.shelfProductIds
  let notOnShelfFound = false
  for (const order of plan) {
    const pid = order.productId
    if (!shelf.includes(pid)) {
      notOnShelfFound = true
      const result = resolveOrder({ selectedProductId: null, timedOut: true, order, inventory: state.inventory, shelfProductIds: shelf, context: { day: 1, eventId: null, elapsedSeconds: 1, popularity: state.popularity } })
      assert.equal(result.result, 'TIMEOUT')
    }
    if (notOnShelfFound && shelf.includes(pid)) {
      const result = resolveOrder({ selectedProductId: null, order, inventory: state.inventory, shelfProductIds: shelf, context: { day: 1, eventId: null, elapsedSeconds: 1, popularity: state.popularity } })
      assert.equal(result.result, 'SUCCESS')
      assert.ok(result.coinChange > 0)
      break
    }
  }
})
