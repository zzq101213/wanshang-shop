import test from 'node:test'
import assert from 'node:assert/strict'

import { createDefaultGameState } from '../src/common/core/gameState.js'
import {
  applySettlement,
  applyOrderOutcome,
  beginBasicDay,
  completeBusiness,
  continueAfterSettlement,
  startBusiness
} from '../src/common/core/gameFlow.js'
import { resolveOrder } from '../src/common/core/orderResolver.js'

test('three basic days can complete without duplicate settlement or negative state', () => {
  let state = createDefaultGameState()

  for (let day = 1; day <= 3; day += 1) {
    let result = beginBasicDay(state, 1000 + day)
    assert.equal(result.ok, true)
    state = result.state
    state.currentDay.shelfProductIds = ['candy', 'water', 'spicyStrip']

    result = startBusiness(state, {
      candy: Math.max(0, 4 - state.inventory.candy),
      water: Math.max(0, 4 - state.inventory.water),
      spicyStrip: Math.max(0, 4 - state.inventory.spicyStrip)
    })
    assert.equal(result.ok, true)
    state = result.state

    const order = state.currentDay.customerPlan[0]
    const sale = resolveOrder({
      selectedProductId: order.productId,
      order,
      inventory: state.inventory,
      context: { day, eventId: null, elapsedSeconds: 1, popularity: state.popularity }
    })
    state = applyOrderOutcome(state, sale).state
    state = completeBusiness(state).state

    result = applySettlement(state)
    assert.equal(result.ok, true)
    state = result.state
    assert.equal(applySettlement(state).code, 'SETTLEMENT_ALREADY_APPLIED')

    result = continueAfterSettlement(state)
    assert.equal(result.ok, true)
    state = result.state

    if (day < 3) {
      assert.equal(state.phase, 'DAY_PREPARE')
      assert.equal(state.day, day + 1)
    }
  }

  assert.equal(state.phase, 'ENDING')
  assert.ok(state.coins >= 0)
  assert.ok(Object.values(state.inventory).every((quantity) => quantity >= 0))
  assert.equal(state.statistics.servedCustomers, 3)
})
