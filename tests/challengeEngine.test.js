import test from 'node:test'
import assert from 'node:assert/strict'

import {
  applyChallengeReward,
  evaluateChallengeAfterOrder,
  evaluateStockOnCustomerAppearance,
  finalizeChallenge
} from '../src/common/core/challengeEngine.js'
import { createDefaultDayState, createDefaultGameState } from '../src/common/core/gameState.js'

test('stock master fails as soon as a requested out-of-stock customer appears', () => {
  const day = createDefaultDayState(2)
  day.challengeId = 'stockMaster'
  const result = evaluateStockOnCustomerAppearance(
    day,
    { productId: 'water' },
    { candy: 1, water: 0, spicyStrip: 1, soda: 0 }
  )

  assert.equal(result.challengeFailed, true)
  assert.equal(result.challengeCompleted, false)
})

test('gold service and friendly boss evaluate from order outcomes', () => {
  const gold = createDefaultDayState(2)
  gold.challengeId = 'goldService'
  gold.currentCombo = 5
  const completedGold = evaluateChallengeAfterOrder(gold, { result: 'SUCCESS' })

  const friendly = createDefaultDayState(3)
  friendly.challengeId = 'friendlyBoss'
  const failedFriendly = evaluateChallengeAfterOrder(friendly, { result: 'TIMEOUT' })

  assert.equal(completedGold.challengeCompleted, true)
  assert.equal(failedFriendly.challengeFailed, true)
})

test('challenge reward is finalized and applied once', () => {
  const state = createDefaultGameState()
  state.phase = 'SETTLEMENT'
  state.currentDay = createDefaultDayState(2)
  state.currentDay.challengeId = 'friendlyBoss'
  state.currentDay = finalizeChallenge(state.currentDay)
  const applied = applyChallengeReward(state)

  assert.equal(applied.ok, true)
  assert.equal(applied.state.popularity, 53)
  assert.equal(applied.state.statistics.completedChallenges, 1)
  assert.equal(applyChallengeReward(applied.state).code, 'CHALLENGE_REWARD_ALREADY_APPLIED')
})
