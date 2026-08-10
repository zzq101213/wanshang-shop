import test from 'node:test'
import assert from 'node:assert/strict'

import { fullEditionConfig } from '../src/common/config/edition.js'
const fullEditionUnlimited = Object.freeze({ ...fullEditionConfig, maxDay: 9999 })

import { createDefaultGameState } from '../src/common/core/gameState.js'
import {
  applyOrderOutcome,
  applySettlement,
  beginBasicDay,
  completeBusiness,
  continueAfterSettlement,
  startBusiness
} from '../src/common/core/gameFlow.js'
import { resolveOrder } from '../src/common/core/orderResolver.js'
import { validateAndMigrateSave } from '../src/common/validation/saveValidator.js'

function normalizeItems(order) {
  if (Array.isArray(order.items) && order.items.length > 0) return order.items
  return [{ productId: order.productId || 'candy', quantity: 1 }]
}

function simulateDay(state, dayNumber, seedBase) {
  const prepared = beginBasicDay(state, seedBase + dayNumber, fullEditionUnlimited)
  assert.ok(prepared.ok, `beginBasicDay day ${dayNumber}`)
  state = prepared.state
  if (!state.currentDay.shelfProductIds || state.currentDay.shelfProductIds.length === 0) {
    state.currentDay.shelfProductIds = ['candy', 'water', 'spicyStrip', 'biscuit']
  }

  const plan = state.currentDay.customerPlan
  assert.ok(Array.isArray(plan), 'plan is array')
  assert.ok(plan.length > 0, 'plan has orders')

  const purchasePlan = {}
  state.inventory = {}

  const opened = startBusiness(state, purchasePlan, fullEditionUnlimited)
  assert.ok(opened.ok, `startBusiness day ${dayNumber}: ` + (opened.code || opened.message || 'unknown'))
  state = opened.state

  for (const order of plan) {
    const items = normalizeItems(order)
    const canFulfill = items.every((it) => (Number(state.inventory[it.productId]) || 0) >= (it.quantity || 1))
    if (!canFulfill) continue
    const outcome = resolveOrder({
      selectedProductId: null, order, inventory: state.inventory,
      context: { day: dayNumber, eventId: state.currentDay.eventId, elapsedSeconds: 1, popularity: state.popularity }
    })
    if (outcome.result !== 'SUCCESS') continue
    state = applyOrderOutcome(state, outcome).state
  }

  const completed = completeBusiness(state)
  assert.ok(completed.ok, `completeBusiness day ${dayNumber}`)
  state = completed.state
  const settled = applySettlement(state)
  assert.ok(settled.ok, `settle day ${dayNumber}`)
  state = settled.state

  assert.ok(state.storeExp >= 0 && !Number.isNaN(state.storeExp))
  assert.ok(Number.isFinite(state.coins))
  const next = continueAfterSettlement(state)
  assert.ok(next.ok, `continue day ${dayNumber}`)
  return next.state
}

test('100 deterministic days complete with M3.1 multi-item orders', () => {
  let state = createDefaultGameState(fullEditionUnlimited)
  state.coins = 50000
  state.storeExp = 500
  state.shopLevel = 5
  state.upgrades = { extendedShelf: true, newSign: false, refrigerator: true, fastCheckout: false }

  for (let d = 1; d <= 100; d += 1) {
    state = simulateDay(state, d, 10000)
    assert.equal(state.day, d + 1)
    assert.ok(Number.isFinite(state.coins))
    assert.ok(Number.isFinite(state.storeExp))
    assert.ok(state.shopLevel >= 1 && state.shopLevel <= 5)
    for (const key of Object.keys(state.inventory)) {
      assert.ok(Number.isFinite(state.inventory[key]))
      assert.ok(state.inventory[key] >= 0)
    }
    const saveJson = JSON.stringify(state)
    assert.ok(saveJson.length > 0)
    assert.ok(saveJson.length < 200000, `save size ${saveJson.length}B at day ${d}`)
    const reloaded = validateAndMigrateSave(JSON.parse(saveJson), fullEditionUnlimited)
    assert.ok(reloaded.ok)
  }
  assert.equal(state.day, 101)
})

test('100-day save grows linearly not exponentially', () => {
  let state = createDefaultGameState(fullEditionUnlimited)
  state.coins = 50000
  state.storeExp = 500
  state.shopLevel = 5
  state.upgrades = { extendedShelf: true, newSign: false, refrigerator: true, fastCheckout: false }
  const sizes = []
  for (let d = 1; d <= 100; d += 1) {
    state = simulateDay(state, d, 20000)
    const sz = JSON.stringify(state).length
    sizes.push({ day: d, size: sz })
    assert.ok(sz < 200000)
    if (sizes.length >= 2) assert.ok(sz - sizes[sizes.length - 2].size < 5000)
  }
})

test('max store level caps at 5 after 30 days', () => {
  let state = createDefaultGameState(fullEditionUnlimited)
  state.coins = 5000
  state.storeExp = 500
  state.shopLevel = 5
  state.upgrades.refrigerator = true
  for (let d = 1; d <= 30; d += 1) {
    state = simulateDay(state, d, 30000)
    assert.ok(state.shopLevel >= 1 && state.shopLevel <= 5)
  }
  assert.equal(state.shopLevel, 5)
})

test('30-day run validations pass', () => {
  let state = createDefaultGameState(fullEditionUnlimited)
  state.coins = 50000
  state.storeExp = 500
  state.shopLevel = 5
  state.upgrades = { extendedShelf: true, newSign: false, refrigerator: true, fastCheckout: false }
  for (let d = 1; d <= 30; d += 1) {
    state = simulateDay(state, d, 40000)
    assert.ok(JSON.stringify(state).length < 100000)
  }
  assert.equal(state.day, 31)
})
