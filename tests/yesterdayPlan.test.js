import test from 'node:test'
import assert from 'node:assert/strict'

import { createYesterdayPlan } from '../src/common/core/economy.js'

test('yesterday plan replenishes toward yesterday target without exceeding it', () => {
  const result = createYesterdayPlan({
    previousTargetInventory: { candy: 5, water: 4, spicyStrip: 3, soda: 0 },
    inventory: { candy: 2, water: 1, spicyStrip: 0, soda: 0 },
    coins: 60,
    shelfCapacity: 12,
    eventId: null,
    availableProductIds: ['candy', 'water', 'spicyStrip']
  })

  assert.equal(result.ok, true)
  assert.deepEqual(result.purchasePlan, { candy: 3, water: 3, spicyStrip: 3 })
})

test('yesterday plan respects capacity and fills affordable products in required priority', () => {
  const result = createYesterdayPlan({
    previousTargetInventory: { candy: 5, water: 4, spicyStrip: 3, soda: 0 },
    inventory: { candy: 0, water: 0, spicyStrip: 0, soda: 0 },
    coins: 5,
    shelfCapacity: 4,
    eventId: null,
    availableProductIds: ['candy', 'water', 'spicyStrip']
  })

  assert.equal(result.ok, true)
  assert.deepEqual(result.purchasePlan, { candy: 4, water: 0, spicyStrip: 0 })
  assert.equal(result.cost, 4)
})
