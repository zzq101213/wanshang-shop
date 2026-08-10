import test from 'node:test'
import assert from 'node:assert/strict'

import { createDefaultDayState, createDefaultGameState } from '../src/common/core/gameState.js'
import { applyOrderOutcome } from '../src/common/core/gameFlow.js'

test('order outcome applies combo rewards and clamps popularity', () => {
  const state = createDefaultGameState()
  state.phase = 'BUSINESS'
  state.popularity = 100
  state.currentDay = createDefaultDayState(1)
  state.currentDay.currentCombo = 2
  state.currentDay.highestCombo = 2

  const result = applyOrderOutcome(state, {
    ok: true,
    result: 'SUCCESS',
    coinChange: 3,
    popularityChange: 0,
    inventoryChange: {},
    comboAction: 'INCREASE'
  })

  assert.equal(result.state.currentDay.currentCombo, 3)
  assert.equal(result.comboReward.coinChange, 2)
  assert.equal(result.state.coins, 65)
  assert.equal(result.state.popularity, 100)
})

test('popularity reaching zero raises an immediate business end signal', () => {
  const state = createDefaultGameState()
  state.phase = 'BUSINESS'
  state.popularity = 1
  state.currentDay = createDefaultDayState(1)

  const result = applyOrderOutcome(state, {
    ok: true,
    result: 'WRONG_PRODUCT',
    coinChange: 0,
    popularityChange: -1,
    inventoryChange: {},
    comboAction: 'RESET'
  })

  assert.equal(result.state.popularity, 0)
  assert.equal(result.businessShouldEnd, true)
})
