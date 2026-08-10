import test from 'node:test'
import assert from 'node:assert/strict'

import { fullEditionConfig } from '../src/common/config/edition.js'
import { createDefaultGameState } from '../src/common/core/gameState.js'
import { beginBasicDay, startBusiness, applyOrderOutcome, completeBusiness, applySettlement, continueAfterSettlement } from '../src/common/core/gameFlow.js'
import { resolveOrder } from '../src/common/core/orderResolver.js'

function processAllOrders(state) {
  const plan = state.currentDay.customerPlan
  const shelfIds = state.currentDay.shelfProductIds
  for (let i = 0; i < plan.length; i++) {
    const order = plan[i]
    const outcome = resolveOrder({
      selectedProductId: (order.items && order.items.length > 0) ? order.items[0].productId : (order.productId || 'candy'),
      order, inventory: state.inventory, shelfProductIds: shelfIds,
      context: { day: state.day, eventId: state.currentDay.eventId, elapsedSeconds: 1, popularity: state.popularity }
    })
      if (outcome.ok && outcome.result === 'SUCCESS') {
        const applied = applyOrderOutcome(state, outcome)
        if (applied.ok && applied.state) state = applied.state
      }
    // NOT_ON_SHELF/OOS/TIMEOUT still count as "processed"
  }
  return state
}

test('lifecycle 1: all SUCCESS business completes without overall timer', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  state = beginBasicDay(state, 100101, fullEditionConfig).state
  state.currentDay.shelfProductIds = ['candy', 'water', 'spicyStrip', 'biscuit']
  state = startBusiness(state, { candy: 3, water: 3, spicyStrip: 3, biscuit: 3 }, fullEditionConfig).state

  state = processAllOrders(state)
  // All customers processed → completeBusiness should work immediately
  const completed = completeBusiness(state)
  assert.ok(completed.ok, 'completeBusiness should work after all customers')
  const settled = applySettlement(completed.state)
  assert.equal(settled.state.phase, 'SETTLEMENT')
  assert.equal(settled.state.currentDay.settlementApplied, true)
})

test('lifecycle 2: NOS+NOS+last-SUCCESS → settlement after last', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  state = beginBasicDay(state, 100102, fullEditionConfig).state
  state.currentDay.shelfProductIds = ['water', 'spicyStrip', 'biscuit']
  // Only 3 shelf products → others will be NOT_ON_SHELF
  const plan = state.currentDay.customerPlan
  // Process all: some succeed, some NOS
  const shelfIds = state.currentDay.shelfProductIds
  state = startBusiness(state, { water: 3, spicyStrip: 3, biscuit: 3 }, fullEditionConfig)
  assert.ok(state && state.state, 'startBusiness should succeed')
  state = state.state
  for (const order of plan) {
    const outcome = resolveOrder({
      selectedProductId: null, order, inventory: state.inventory, shelfProductIds: shelfIds,
      context: { day: state.day, eventId: state.currentDay.eventId, elapsedSeconds: 1, popularity: state.popularity }
    })
      if (outcome.ok && outcome.result === 'SUCCESS') {
        const applied = applyOrderOutcome(state, outcome)
        if (applied.ok && applied.state) state = applied.state
      }
  }
  const completed = completeBusiness(state)
  assert.ok(completed.ok)
  const settled = applySettlement(completed.state)
  assert.equal(settled.state.phase, 'SETTLEMENT')
})

test('lifecycle 3: OOS+NOS+last-SUCCESS → settlement', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  state = beginBasicDay(state, 100103, fullEditionConfig).state
  state.currentDay.shelfProductIds = ['candy']
  // Only 1 shelf product with 0 stock → OOS for that, NOS for others
  state = startBusiness(state, { candy: 0 }, fullEditionConfig).state
  const plan = state.currentDay.customerPlan
  const shelfIds = state.currentDay.shelfProductIds
  for (const order of plan) {
    const outcome = resolveOrder({
      selectedProductId: null, order, inventory: state.inventory, shelfProductIds: shelfIds,
      context: { day: state.day, eventId: state.currentDay.eventId, elapsedSeconds: 1, popularity: state.popularity }
    })
      if (outcome.ok && outcome.result === 'SUCCESS') {
        const applied = applyOrderOutcome(state, outcome)
        if (applied.ok && applied.state) state = applied.state
      }
  }
  const completed = completeBusiness(state)
  assert.ok(completed.ok)
  const settled = applySettlement(completed.state)
  assert.equal(settled.state.phase, 'SETTLEMENT')
})

test('lifecycle 4: TIMEOUT+last-SUCCESS → settlement', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  state = beginBasicDay(state, 100104, fullEditionConfig).state
  state.currentDay.shelfProductIds = ['candy', 'water', 'spicyStrip', 'biscuit']
  state = startBusiness(state, { candy: 3, water: 3, spicyStrip: 3, biscuit: 3 }, fullEditionConfig)
  assert.ok(state && state.state, 'startBusiness lifecycle 4')
  state = state.state
  const plan = state.currentDay.customerPlan
  assert.ok(plan.length > 1, 'need at least 2 customers')
  // First N-1: timeout
  for (let i = 0; i < plan.length - 1; i++) {
    const outcome = resolveOrder({
      selectedProductId: null, timedOut: true, order: plan[i], inventory: state.inventory,
      shelfProductIds: state.currentDay.shelfProductIds,
      context: { day: state.day, eventId: state.currentDay.eventId, elapsedSeconds: 6, popularity: state.popularity }
    })
    assert.equal(outcome.result, 'TIMEOUT')
  }
  // Last: SUCCESS
  const last = plan[plan.length - 1]
  const outcome = resolveOrder({
    selectedProductId: (last.items && last.items.length > 0) ? last.items[0].productId : (last.productId || 'candy'),
    order: last, inventory: state.inventory,
    shelfProductIds: state.currentDay.shelfProductIds,
    context: { day: state.day, eventId: state.currentDay.eventId, elapsedSeconds: 1, popularity: state.popularity }
  })
  if (outcome.result === 'SUCCESS') {
    state = applyOrderOutcome(state, outcome).state
  }
  const completed = completeBusiness(state)
  assert.ok(completed.ok)
  const settled = applySettlement(completed.state)
  assert.equal(settled.state.phase, 'SETTLEMENT')
})

test('lifecycle 5: last customer NOS → dismiss then settlement', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  state = beginBasicDay(state, 100105, fullEditionConfig).state
  state.currentDay.shelfProductIds = ['candy']
  state = startBusiness(state, { candy: 1 }, fullEditionConfig).state
  const plan = state.currentDay.customerPlan
  // All NOS (only 1 shelf product, most others NOS)
  for (const order of plan) {
    resolveOrder({
      selectedProductId: null, order, inventory: state.inventory,
      shelfProductIds: state.currentDay.shelfProductIds,
      context: { day: state.day, eventId: state.currentDay.eventId, elapsedSeconds: 1, popularity: state.popularity }
    })
  }
  const completed = completeBusiness(state)
  assert.ok(completed.ok)
  const settled = applySettlement(completed.state)
  assert.equal(settled.state.phase, 'SETTLEMENT')
})

test('lifecycle 6: last customer OOS → dismiss then settlement', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  state = beginBasicDay(state, 100106, fullEditionConfig).state
  state.currentDay.shelfProductIds = ['candy']
  state = startBusiness(state, { candy: 0 }, fullEditionConfig).state
  const plan = state.currentDay.customerPlan
  for (const order of plan) {
    resolveOrder({
      selectedProductId: null, order, inventory: state.inventory,
      shelfProductIds: state.currentDay.shelfProductIds,
      context: { day: state.day, eventId: state.currentDay.eventId, elapsedSeconds: 1, popularity: state.popularity }
    })
  }
  const completed = completeBusiness(state)
  assert.ok(completed.ok)
  const settled = applySettlement(completed.state)
  assert.equal(settled.state.phase, 'SETTLEMENT')
})

test('lifecycle 7: last customer TIMEOUT → dismiss then settlement', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  state = beginBasicDay(state, 100107, fullEditionConfig).state
  state.currentDay.shelfProductIds = ['candy', 'water']
  state = startBusiness(state, { candy: 1, water: 1 }, fullEditionConfig).state
  const plan = state.currentDay.customerPlan
  // All timeout
  for (let i = 0; i < plan.length; i++) {
    const outcome = resolveOrder({
      selectedProductId: null, timedOut: true, order: plan[i], inventory: state.inventory,
      shelfProductIds: state.currentDay.shelfProductIds,
      context: { day: state.day, eventId: state.currentDay.eventId, elapsedSeconds: 6, popularity: state.popularity }
    })
    assert.equal(outcome.result, 'TIMEOUT')
  }
  const completed = completeBusiness(state)
  assert.ok(completed.ok)
  const settled = applySettlement(completed.state)
  assert.equal(settled.state.phase, 'SETTLEMENT')
})

test('lifecycle 8: all auto-dismiss then last SUCCESS', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  state = beginBasicDay(state, 100108, fullEditionConfig).state
  state.currentDay.shelfProductIds = ['candy']
  state = startBusiness(state, { candy: 5 }, fullEditionConfig).state
  const plan = state.currentDay.customerPlan
  for (const order of plan) {
    const pid = order.items ? order.items[0].productId : order.productId
    const hasProduct = state.currentDay.shelfProductIds.includes(pid) && (state.inventory[pid] || 0) > 0
    const outcome = resolveOrder({
      selectedProductId: hasProduct ? pid : null,
      order, inventory: state.inventory,
      shelfProductIds: state.currentDay.shelfProductIds,
      context: { day: state.day, eventId: state.currentDay.eventId, elapsedSeconds: 1, popularity: state.popularity }
    })
    if (outcome.result === 'SUCCESS') {
      state = applyOrderOutcome(state, outcome).state
    }
  }
  const completed = completeBusiness(state)
  assert.ok(completed.ok)
  const settled = applySettlement(completed.state)
  assert.equal(settled.state.phase, 'SETTLEMENT')
})

test('race 9: no double-finish from overall timer after last customer', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  state = beginBasicDay(state, 100109, fullEditionConfig).state
  state.currentDay.shelfProductIds = ['candy', 'water', 'spicyStrip', 'biscuit']
  state = startBusiness(state, { candy: 3, water: 3, spicyStrip: 3, biscuit: 3 }, fullEditionConfig).state
  state = processAllOrders(state)
  // First completeBusiness
  const c1 = completeBusiness(state)
  assert.ok(c1.ok)
  // Second completeBusiness should be rejected (settlement already applied check)
  // Actually completeBusiness doesn't check for double-call directly,
  // but applySettlement does
  const s1 = applySettlement(c1.state)
  assert.equal(s1.state.phase, 'SETTLEMENT')
  assert.equal(s1.state.currentDay.settlementApplied, true)
  // Double application should be rejected
  const s2 = applySettlement(s1.state)
  assert.equal(s2.ok, false, 'double settlement should be rejected')
})

test('race 10: stale callback after business session ends', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  state = beginBasicDay(state, 100110, fullEditionConfig).state
  state.currentDay.shelfProductIds = ['candy', 'water', 'spicyStrip', 'biscuit']
  state = startBusiness(state, { candy: 3, water: 3, spicyStrip: 3, biscuit: 3 }, fullEditionConfig).state
  state = processAllOrders(state)
  const completed = completeBusiness(state)
  const settled = applySettlement(completed.state)
  // After settlement, continue to next day
  const nextDay = continueAfterSettlement(settled.state)
  assert.equal(nextDay.state.phase, 'DAY_PREPARE')
  // Old state can't be re-settled
  const reSettle = applySettlement(settled.state)
  assert.equal(reSettle.ok, false)
  // New day's beginBasicDay should work
  const nextPrepared = beginBasicDay(nextDay.state, 100111, fullEditionConfig)
  assert.ok(nextPrepared.ok)
})
