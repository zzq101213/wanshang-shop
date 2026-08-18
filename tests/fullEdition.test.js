import test from 'node:test'
import assert from 'node:assert/strict'

import { fullEditionConfig } from '../src/common/config/edition.js'
import { events } from '../src/common/config/events.js'
import { challenges } from '../src/common/config/challenges.js'
import { upgrades } from '../src/common/config/upgrades.js'
import {
  getUnlockedProductIds,
  resolveEditionConfig
} from '../src/common/core/editionEngine.js'
import { createDefaultGameState } from '../src/common/core/gameState.js'
import { getCustomerWaitSeconds } from '../src/common/core/customerGenerator.js'
import { generateDayContent } from '../src/common/core/dayGenerator.js'
import { purchaseUpgrade } from '../src/common/core/upgradeEngine.js'
import { createGameController } from '../src/common/core/gameController.js'

test('full edition expands all configured categories and creates a seven-day state', () => {
  const resolved = resolveEditionConfig(fullEditionConfig)
  const state = createDefaultGameState(fullEditionConfig)

  assert.deepEqual(resolved.availableEvents, Object.keys(events))
  assert.deepEqual(resolved.availableChallenges, Object.keys(challenges))
  assert.deepEqual(resolved.availableUpgrades, Object.keys(upgrades))
  assert.equal(state.edition, 'full')
  assert.equal(state.maxDay, 30)
})

test('soda stays unavailable until the refrigerator is owned', () => {
  const state = createDefaultGameState(fullEditionConfig)

  assert.deepEqual(getUnlockedProductIds(fullEditionConfig, state.upgrades, state.shopLevel), [
    'candy',
    'water',
    'spicyStrip',
    'biscuit'
  ])

  state.upgrades.refrigerator = true
  assert.deepEqual(getUnlockedProductIds(fullEditionConfig, state.upgrades, state.shopLevel), [
    'candy',
    'water',
    'spicyStrip',
    'biscuit',
    'soda',
    'milk',
    'juice'
  ])
})

test('full-only upgrades can be purchased and fast checkout adds one wait second', () => {
  const state = createDefaultGameState(fullEditionConfig)
  state.phase = 'SETTLEMENT'
  state.coins = 200
  state.shopLevel = 3

  const purchase = purchaseUpgrade(state, 'fastCheckout', fullEditionConfig)

  assert.equal(purchase.ok, true)
  assert.equal(purchase.state.coins, 100)
  assert.equal(
    getCustomerWaitSeconds('athlete', {
      day: 4,
      eventId: null,
      upgrades: purchase.state.upgrades
    }),
    4.4
  )
})

test('a full-edition day after the trial boundary generates without trial special orders', () => {
  const state = createDefaultGameState(fullEditionConfig)
  state.day = 4
  state.dayHistory = [
    { dayNumber: 1, eventId: 'sportsDay', challengeId: null },
    { dayNumber: 2, eventId: 'hotWeather', challengeId: 'goldService' },
    { dayNumber: 3, eventId: 'rainyDay', challengeId: 'stockMaster' }
  ]

  const result = generateDayContent({
    gameState: state,
    initialSeed: 24680,
    editionConfig: fullEditionConfig
  })

  assert.equal(result.ok, true)
  assert.equal(result.usedSafePreset, false)
  assert.ok(Object.prototype.hasOwnProperty.call(events, result.dayState.eventId))
  assert.ok(Object.prototype.hasOwnProperty.call(challenges, result.dayState.challengeId))
  assert.equal(result.dayState.customerPlan.some((order) => order.isEmergency), false)
  assert.equal(result.dayState.customerPlan.some((order) => order.isMysterious), false)
  assert.equal(result.dayState.customerPlan.some((order) => order.productId === 'soda'), false)
})

test('full ending summary does not reuse the trial rating thresholds', () => {
  const controller = createGameController({
    editionConfig: fullEditionConfig,
    saveService: {},
    vibrationService: {}
  })

  const summary = controller.getEndingSummary()

  assert.equal(summary.isTrial, false)
  assert.equal(summary.rating.id, 'NEW_START')
  assert.equal(summary.inventoryRefund, 0)
  assert.equal(summary.upgradeRefund, 0)
})
