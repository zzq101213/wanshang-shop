import test from 'node:test'
import assert from 'node:assert/strict'

import { fullEditionConfig } from '../src/common/config/edition.js'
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
import { purchaseUpgrade } from '../src/common/core/upgradeEngine.js'

test('full edition completes seven deterministic business days and continues toward long-term play', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 1000

  for (let dayNumber = 1; dayNumber <= 7; dayNumber += 1) {
    const prepared = beginBasicDay(state, 7000 + dayNumber, fullEditionConfig)
    assert.equal(prepared.ok, true)
    state = prepared.state
    state.currentDay.shelfProductIds = ['candy', 'water', 'spicyStrip', 'biscuit']

    const plan = state.currentDay.customerPlan
    const purchasePlan = { candy: 0, water: 0, spicyStrip: 0, soda: 0 }
    for (const order of plan) purchasePlan[order.productId] += 1

    const opened = startBusiness(state, purchasePlan, fullEditionConfig)
    assert.equal(opened.ok, true)
    state = opened.state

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

    state = applySettlement(completeBusiness(state).state).state
    if (dayNumber === 2) {
      const refrigerator = purchaseUpgrade(state, 'refrigerator', fullEditionConfig)
      assert.equal(refrigerator.ok, true)
      state = refrigerator.state
    }
    state = continueAfterSettlement(state).state
  }

  assert.equal(state.phase, 'DAY_PREPARE')
  assert.equal(state.day, 8)
  assert.equal(state.edition, 'full')
  assert.equal(state.upgrades.refrigerator, true)
  assert.ok(state.dayHistory.some((day) => day.dayNumber > 3))
  assert.ok(Number.isFinite(state.storeExp))
  assert.ok(state.storeExp > 0)
})
