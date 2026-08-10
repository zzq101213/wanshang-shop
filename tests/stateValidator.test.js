import test from 'node:test'
import assert from 'node:assert/strict'

import { createDefaultGameState } from '../src/common/core/gameState.js'
import { validateGameState } from '../src/common/validation/stateValidator.js'

test('state validator accepts defaults and reports negative or over-capacity state', () => {
  assert.equal(validateGameState(createDefaultGameState()).ok, true)
  const broken = createDefaultGameState()
  broken.coins = -1
  broken.popularity = 101
  broken.inventory.candy = 13
  const result = validateGameState(broken)

  assert.equal(result.ok, false)
  assert.ok(result.errors.some((error) => error.path === 'coins'))
  assert.ok(result.errors.some((error) => error.path === 'popularity'))
  assert.ok(result.errors.some((error) => error.path === 'inventory'))
})
