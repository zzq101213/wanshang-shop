import test from 'node:test'
import assert from 'node:assert/strict'

import { editionConfig } from '../src/common/config/edition.js'
import { createDefaultGameState } from '../src/common/core/gameState.js'
import {
  deriveRetrySeed,
  generateDayContent
} from '../src/common/core/dayGenerator.js'

function createDayThreeState() {
  const state = createDefaultGameState()
  state.day = 3
  state.dayHistory = [
    { dayNumber: 1, eventId: 'sportsDay', challengeId: null },
    { dayNumber: 2, eventId: 'hotWeather', challengeId: 'goldService' }
  ]
  return state
}

test('same seed reproduces a valid day-three plan with exact special orders', () => {
  const state = createDayThreeState()
  const first = generateDayContent({ gameState: state, initialSeed: 987654, editionConfig })
  const second = generateDayContent({ gameState: state, initialSeed: 987654, editionConfig })

  assert.equal(first.ok, true)
  assert.deepEqual(first.dayState, second.dayState)
  assert.notEqual(first.dayState.challengeId, 'goldService')
  assert.ok(!['sportsDay', 'hotWeather'].includes(first.dayState.eventId))
  const mysteriousIndex = first.dayState.customerPlan.findIndex((order) => order.isMysterious)
  const emergencyIndex = first.dayState.customerPlan.findIndex((order) => order.isEmergency)
  assert.ok(emergencyIndex >= Math.floor(first.dayState.customerPlan.length / 2))
  assert.ok(Math.abs(mysteriousIndex - emergencyIndex) > 1)
  assert.deepEqual(first.trace.slice(0, 12), [
    'VALIDATE_DAY',
    'CREATE_SEED',
    'SELECT_EVENT',
    'RESOLVE_PRODUCTS',
    'SELECT_HEAT',
    'ESTIMATE_CUSTOMERS',
    'FILTER_CHALLENGES',
    'SELECT_CHALLENGE',
    'GENERATE_BASE_PLAN',
    'APPLY_CHALLENGE_GUARANTEE',
    'APPLY_SPECIAL_ORDERS',
    'VALIDATE_PLAN'
  ])
})

test('retry seed derivation and safe preset are deterministic', () => {
  assert.equal(deriveRetrySeed(123456, 2), (123456 + 2 * 2654435761) >>> 0)
  const state = createDayThreeState()
  const result = generateDayContent({
    gameState: state,
    initialSeed: 123456,
    editionConfig,
    validatePlan: () => ({ ok: false, errors: [{ code: 'FORCED' }] })
  })

  assert.equal(result.ok, true)
  assert.equal(result.usedSafePreset, true)
  assert.equal(result.dayState.eventId, 'supplierSale')
  assert.equal(result.dayState.challengeId, 'stockMaster')
})
