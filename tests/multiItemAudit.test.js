import test from 'node:test'
import assert from 'node:assert/strict'

import { fullEditionConfig } from '../src/common/config/edition.js'
import { createBaseCustomerPlan, getSecondaryOrderStrategy } from '../src/common/core/customerGenerator.js'
import { getOrderSizeProbability } from '../src/common/core/demandEngine.js'
import { beginBasicDay } from '../src/common/core/gameFlow.js'
import { createDefaultGameState } from '../src/common/core/gameState.js'

function createOrderSizeHarness(requestedSize) {
  return {
    weightedPick(items) {
      if (items.some((item) => item.value === 'student')) return { ok: true, value: 'student' }
      if (items.every((item) => typeof item.value === 'number')) return { ok: true, value: requestedSize }
      return { ok: true, value: items[0].value }
    },
    next() { return 0.1 },
    nextInt(min) { return min },
    pick(items) { return items[0] }
  }
}

function createOneOrder(requestedSize) {
  return createBaseCustomerPlan({
    count: 1,
    day: 20,
    seed: 20260810,
    eventId: null,
    availableProductIds: ['candy', 'water', 'spicyStrip', 'biscuit'],
    random: createOrderSizeHarness(requestedSize),
    dayMultiplier: 1,
    popularityMultiplier: 1,
    eventMultiplier: 1,
    upgradeMultiplier: 1,
    upgrades: {}
  })[0]
}

test('multi-order probability curve remains frozen at M3 values', () => {
  assert.deepEqual(getOrderSizeProbability(1), { 1: 1, 2: 0, 3: 0, 4: 0 })
  assert.deepEqual(getOrderSizeProbability(6), { 1: 0.75, 2: 0.25, 3: 0, 4: 0 })
  assert.deepEqual(getOrderSizeProbability(15), { 1: 0.5, 2: 0.4, 3: 0.1, 4: 0 })
  assert.deepEqual(getOrderSizeProbability(20), { 1: 0.35, 2: 0.5, 3: 0.15, 4: 0 })
  assert.deepEqual(getOrderSizeProbability(25), { 1: 0.25, 2: 0.55, 3: 0.2, 4: 0 })
  assert.deepEqual(getOrderSizeProbability(30), { 1: 0.25, 2: 0.55, 3: 0.2, 4: 0 })
})

test('secondary order branch boundaries are exactly 70/20/10', () => {
  assert.equal(getSecondaryOrderStrategy(0), 'REPEAT_ANCHOR')
  assert.equal(getSecondaryOrderStrategy(0.699999), 'REPEAT_ANCHOR')
  assert.equal(getSecondaryOrderStrategy(0.70), 'SAME_CATEGORY')
  assert.equal(getSecondaryOrderStrategy(0.899999), 'SAME_CATEGORY')
  assert.equal(getSecondaryOrderStrategy(0.90), 'PREFERENCE')
  assert.equal(getSecondaryOrderStrategy(0.999999), 'PREFERENCE')
})

test('requested order sizes 1/2/3 preserve final total quantity', () => {
  for (const requestedSize of [1, 2, 3]) {
    const order = createOneOrder(requestedSize)
    const totalQuantity = order.items.reduce((sum, item) => sum + item.quantity, 0)
    assert.equal(totalQuantity, requestedSize)
    assert.ok(order.items.length <= 2)
  }
})

test('production plans cap total quantity at 3 and unique products at 2', () => {
  for (const day of [1, 6, 15, 20, 25, 30]) {
    for (let seed = 1; seed <= 100; seed += 1) {
      const state = createDefaultGameState(fullEditionConfig)
      state.day = day
      state.storeExp = 500
      state.shopLevel = 5
      state.upgrades.refrigerator = true
      const prepared = beginBasicDay(state, seed * 100 + day, fullEditionConfig)
      assert.equal(prepared.ok, true)
      for (const order of prepared.state.currentDay.customerPlan) {
        const items = Array.isArray(order.items) && order.items.length > 0
          ? order.items
          : [{ productId: order.productId, quantity: 1 }]
        const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0)
        assert.ok(totalQuantity >= 1 && totalQuantity <= 3)
        assert.ok(items.length >= 1 && items.length <= 2)
        if (day <= 5) assert.equal(totalQuantity, 1)
      }
    }
  }
})
