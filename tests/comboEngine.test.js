import test from 'node:test'
import assert from 'node:assert/strict'

import { applyComboAction } from '../src/common/core/comboEngine.js'

test('combo rewards at 3, 5 and 8 trigger exactly once per day', () => {
  let comboState = {
    currentCombo: 0,
    highestCombo: 0,
    comboRewardsClaimed: { 3: false, 5: false, 8: false }
  }
  let coins = 0
  let popularity = 0

  for (let count = 1; count <= 9; count += 1) {
    const result = applyComboAction(comboState, 'INCREASE')
    comboState = result.state
    coins += result.coinChange
    popularity += result.popularityChange
  }

  assert.equal(comboState.currentCombo, 9)
  assert.equal(comboState.highestCombo, 9)
  assert.equal(coins, 17)
  assert.equal(popularity, 3)
  assert.deepEqual(comboState.comboRewardsClaimed, { 3: true, 5: true, 8: true })
})

test('failed order resets current combo but preserves claimed rewards', () => {
  const state = {
    currentCombo: 5,
    highestCombo: 5,
    comboRewardsClaimed: { 3: true, 5: true, 8: false }
  }
  const result = applyComboAction(state, 'RESET')

  assert.equal(result.state.currentCombo, 0)
  assert.equal(result.state.highestCombo, 5)
  assert.deepEqual(result.state.comboRewardsClaimed, state.comboRewardsClaimed)
  assert.deepEqual(state, {
    currentCombo: 5,
    highestCombo: 5,
    comboRewardsClaimed: { 3: true, 5: true, 8: false }
  })
})
