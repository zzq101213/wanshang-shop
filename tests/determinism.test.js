import test from 'node:test'
import assert from 'node:assert/strict'

import { fullEditionConfig } from '../src/common/config/edition.js'
import { getDailyFocusMultipliers, getEligibleProductIds } from '../src/common/core/demandEngine.js'
import { getUnlockedProductIds } from '../src/common/core/editionEngine.js'
import {
  applySettlement,
  beginBasicDay,
  completeBusiness,
  continueAfterSettlement,
  startBusiness
} from '../src/common/core/gameFlow.js'
import { createDefaultGameState } from '../src/common/core/gameState.js'

function settleWithoutSales(state) {
  if (!Array.isArray(state.currentDay.shelfProductIds) || state.currentDay.shelfProductIds.length === 0) {
    const unlocked = getUnlockedProductIds(fullEditionConfig, state.upgrades, state.shopLevel)
    state.currentDay.shelfProductIds = getEligibleProductIds(unlocked).slice(0, 4)
  }
  const opened = startBusiness(state, {}, fullEditionConfig)
  assert.equal(opened.ok, true)
  const completed = completeBusiness(opened.state)
  assert.equal(completed.ok, true)
  const settled = applySettlement(completed.state)
  assert.equal(settled.ok, true)
  if (settled.state.day >= settled.state.maxDay) return settled.state
  const next = continueAfterSettlement(settled.state)
  assert.equal(next.ok, true)
  return next.state
}

function run30Days(seed) {
  let state = createDefaultGameState(fullEditionConfig)
  const trace = []

  for (let day = 1; day <= 30; day += 1) {
    const prepared = beginBasicDay(state, seed * 100 + day, fullEditionConfig)
    assert.equal(prepared.ok, true)
    state = prepared.state

    const unlocked = getUnlockedProductIds(fullEditionConfig, state.upgrades, state.shopLevel)
    const eligible = getEligibleProductIds(unlocked)
    const focus = getDailyFocusMultipliers(
      day,
      eligible,
      state.currentDay.eventId,
      state.currentDay.initialSeed
    )
    const customerPlan = state.currentDay.customerPlan.map((order) => {
      const items = Array.isArray(order.items) && order.items.length > 0
        ? order.items
        : [{ productId: order.productId, quantity: 1 }]
      return {
        ...order,
        items: items.map((item) => ({ ...item }))
      }
    })

    trace.push({
      day,
      eventId: state.currentDay.eventId,
      dailyFocus: focus,
      customers: customerPlan.map((order) => ({
        customerType: order.customerType,
        requestedOrderSize: order.items.reduce((sum, item) => sum + item.quantity, 0),
        secondaryChoices: order.items.slice(1).map((item) => ({ ...item }))
      })),
      customerPlan
    })

    if (day < 30) state = settleWithoutSales(state)
  }

  return trace
}

test('same-seed 30-day trace is identical for seeds 42/100/999', () => {
  for (const seed of [42, 100, 999]) {
    assert.deepEqual(run30Days(seed), run30Days(seed), `seed ${seed}`)
  }
})

test('different seeds 42 and 43 do not produce identical 30-day traces', () => {
  assert.notDeepEqual(run30Days(42), run30Days(43))
})
