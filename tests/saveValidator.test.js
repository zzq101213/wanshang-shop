import test from 'node:test'
import assert from 'node:assert/strict'

import { createDefaultGameState } from '../src/common/core/gameState.js'
import { validateAndMigrateSave } from '../src/common/validation/saveValidator.js'

test('missing fields are filled without changing valid saved values', () => {
  const result = validateAndMigrateSave({ schemaVersion: 1, coins: 88, phase: 'HOME' })
  assert.equal(result.ok, true)
  assert.equal(result.value.coins, 88)
  assert.equal(result.value.popularity, 50)
  assert.deepEqual(result.value.inventory, createDefaultGameState().inventory)
})

test('legacy save migrates and unknown future version is rejected', () => {
  const legacy = validateAndMigrateSave({ coins: 70, day: 2, phase: 'STOCKING' })
  const future = validateAndMigrateSave({ schemaVersion: 99, coins: 70 })

  assert.equal(legacy.ok, true)
  assert.equal(legacy.value.schemaVersion, 3)
  assert.equal(legacy.value.day, 2)
  assert.equal(legacy.value.phase, 'HOME')
  assert.equal(future.code, 'INVALID_SAVE_VERSION')
})

test('invalid field types are rejected without mutating input', () => {
  const input = { schemaVersion: 1, coins: 'many', phase: 'BUSINESS' }
  const result = validateAndMigrateSave(input)

  assert.equal(result.ok, false)
  assert.equal(result.code, 'INVALID_SAVE_DATA')
  assert.deepEqual(input, { schemaVersion: 1, coins: 'many', phase: 'BUSINESS' })
})
