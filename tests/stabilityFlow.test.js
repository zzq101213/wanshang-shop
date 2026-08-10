import test from 'node:test'
import assert from 'node:assert/strict'

import { createDefaultGameState } from '../src/common/core/gameState.js'
import {
  applyOrderOutcome,
  applySettlement,
  beginBasicDay,
  completeBusiness,
  continueAfterSettlement,
  registerCustomerAppearance,
  startBusiness
} from '../src/common/core/gameFlow.js'
import { resolveOrder } from '../src/common/core/orderResolver.js'

test('five complete three-day loops stay finite, non-negative and reset cleanly', () => {
  for (let loop = 0; loop < 5; loop += 1) {
    let state = createDefaultGameState()
    for (let dayNumber = 1; dayNumber <= 3; dayNumber += 1) {
      state = beginBasicDay(state, 5000 + loop * 100 + dayNumber).state
      state.currentDay.shelfProductIds = ['candy', 'water', 'spicyStrip']
      const plan = state.currentDay.customerPlan
      const purchasePlan = { candy: 0, water: 0, spicyStrip: 0 }
      for (const order of plan) purchasePlan[order.productId] += 1
      state = startBusiness(state, purchasePlan).state

      for (const order of plan) {
        state = registerCustomerAppearance(state, order).state
        const outcome = resolveOrder({
          selectedProductId: order.productId,
          order,
          inventory: state.inventory,
          context: {
            day: dayNumber,
            eventId: state.currentDay.eventId,
            elapsedSeconds: 1,
            popularity: state.popularity
          }
        })
        state = applyOrderOutcome(state, outcome).state
      }

      state = completeBusiness(state).state
      state = applySettlement(state).state
      state = continueAfterSettlement(state).state
      assert.ok(state.coins >= 0)
      assert.ok(state.popularity >= 0 && state.popularity <= 100)
      assert.ok(Object.values(state.inventory).every((quantity) => quantity >= 0))
    }
    assert.equal(state.phase, 'ENDING')
    assert.ok(Number.isFinite(state.statistics.totalRevenue))
  }
})
