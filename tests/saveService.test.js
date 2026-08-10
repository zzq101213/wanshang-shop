import test from 'node:test'
import assert from 'node:assert/strict'

import { createDefaultGameState } from '../src/common/core/gameState.js'
import { createMemoryStorageAdapter, createSaveService } from '../src/common/services/saveService.js'

test('save service round-trips game state through an adapter', async () => {
  const adapter = createMemoryStorageAdapter()
  const service = createSaveService(adapter)
  const state = createDefaultGameState()
  state.coins = 77

  assert.equal((await service.saveGame(state)).ok, true)
  const loaded = await service.loadGame()

  assert.equal(loaded.ok, true)
  assert.equal(loaded.value.coins, 77)
})

test('save service reports malformed JSON without deleting it', async () => {
  const adapter = createMemoryStorageAdapter({
    wrist_shop_game_state: '{broken'
  })
  const service = createSaveService(adapter)
  const result = await service.loadGame()

  assert.equal(result.ok, false)
  assert.equal(result.code, 'INVALID_SAVE_DATA')
  assert.equal(await adapter.get('wrist_shop_game_state'), '{broken')
})
