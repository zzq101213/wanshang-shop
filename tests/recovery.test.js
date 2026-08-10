import test from 'node:test'
import assert from 'node:assert/strict'

import { createDefaultDayState, createDefaultGameState } from '../src/common/core/gameState.js'
import { restoreBusinessSnapshot } from '../src/common/core/gameController.js'

test('business recovery restores snapshot and keeps the saved customer plan', () => {
  const state = createDefaultGameState()
  const day = createDefaultDayState(2)
  day.customerPlan = [{ index: 0, customerType: 'student', productId: 'candy' }]
  state.phase = 'BUSINESS'
  state.coins = 999
  state.inventory.candy = 0
  state.currentDay = { ...day, revenue: 100 }
  state.businessSnapshot = {
    schemaVersion: 1,
    dayNumber: 2,
    coins: 40,
    popularity: 55,
    inventory: { candy: 4, water: 2, spicyStrip: 1, soda: 0 },
    upgrades: state.upgrades,
    currentDay: day
  }
  const restored = restoreBusinessSnapshot(state)

  assert.equal(restored.phase, 'BUSINESS_RESTART')
  assert.equal(restored.coins, 40)
  assert.equal(restored.inventory.candy, 4)
  assert.deepEqual(restored.currentDay.customerPlan, day.customerPlan)
})
