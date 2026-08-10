import test from 'node:test'
import assert from 'node:assert/strict'

import { createDefaultGameState } from '../src/common/core/gameState.js'
import { advancePhase, canTransition } from '../src/common/core/phaseManager.js'

test('default trial state matches the three-day starting values', () => {
  const state = createDefaultGameState()

  assert.equal(state.edition, 'trial')
  assert.equal(state.phase, 'HOME')
  assert.equal(state.day, 1)
  assert.equal(state.maxDay, 3)
  assert.equal(state.coins, 60)
  assert.equal(state.popularity, 50)
  assert.deepEqual(state.inventory, {
    candy: 0,
    water: 0,
    spicyStrip: 0,
    soda: 0
  })
})

test('phase manager rejects illegal transitions without mutating input', () => {
  const state = createDefaultGameState()
  const result = advancePhase(state, 'BUSINESS')

  assert.equal(canTransition('HOME', 'BUSINESS'), false)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'INVALID_PHASE')
  assert.equal(state.phase, 'HOME')
})

test('phase manager returns a new state for legal transitions', () => {
  const state = createDefaultGameState()
  const result = advancePhase(state, 'DAY_PREPARE')

  assert.equal(result.ok, true)
  assert.equal(result.state.phase, 'DAY_PREPARE')
  assert.equal(state.phase, 'HOME')
})
