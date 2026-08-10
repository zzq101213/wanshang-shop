import test from 'node:test'
import assert from 'node:assert/strict'

import { createDefaultGameState } from '../src/common/core/gameState.js'
import { purchaseUpgrade } from '../src/common/core/upgradeEngine.js'
import { editionConfig } from '../src/common/config/edition.js'

test('open upgrade can be purchased once during settlement', () => {
  const state = createDefaultGameState()
  state.phase = 'SETTLEMENT'
  state.coins = 100
  const result = purchaseUpgrade(state, 'extendedShelf', editionConfig)

  assert.equal(result.ok, true)
  assert.equal(result.state.coins, 60)
  assert.equal(result.state.upgrades.extendedShelf, true)
  assert.equal(result.state.shopLevel, 1)
  assert.equal(result.state.storeExp, 0)
  assert.equal(purchaseUpgrade(result.state, 'extendedShelf', editionConfig).code, 'UPGRADE_ALREADY_OWNED')
})

test('purchase upgrade preserves shopLevel from storeExp (Lv2)', () => {
  const state = createDefaultGameState()
  state.phase = 'SETTLEMENT'
  state.coins = 100
  state.storeExp = 80
  state.shopLevel = 2
  const result = purchaseUpgrade(state, 'extendedShelf', editionConfig)
  assert.equal(result.ok, true)
  assert.equal(result.state.shopLevel, 2, 'shopLevel should remain 2')
  assert.equal(result.state.storeExp, 80, 'storeExp must not change')
})

test('purchase upgrade preserves shopLevel from storeExp (Lv4)', () => {
  const state = createDefaultGameState()
  state.phase = 'SETTLEMENT'
  state.coins = 200
  state.storeExp = 350
  state.shopLevel = 4
  const result = purchaseUpgrade(state, 'extendedShelf', editionConfig)
  assert.equal(result.ok, true)
  assert.equal(result.state.shopLevel, 4, 'Lv4 must stay Lv4 after upgrade')
  assert.equal(result.state.storeExp, 350, 'storeExp must not change')
  // Buy second upgrade
  const state2 = result.state
  state2.coins = 200
  const result2 = purchaseUpgrade(state2, 'newSign', editionConfig)
  assert.equal(result2.ok, true)
  assert.equal(result2.state.shopLevel, 4, 'Lv4 must stay Lv4 after second upgrade')
  assert.equal(result2.state.storeExp, 350, 'storeExp must not change')
})

test('purchase upgrade preserves shopLevel from storeExp (Lv5)', () => {
  const state = createDefaultGameState()
  state.phase = 'SETTLEMENT'
  state.coins = 300
  state.storeExp = 550
  state.shopLevel = 5
  const result = purchaseUpgrade(state, 'extendedShelf', editionConfig)
  assert.equal(result.ok, true)
  assert.equal(result.state.shopLevel, 5, 'Lv5 must stay Lv5 after upgrade')
})

test('locked and unaffordable upgrades are rejected without changing coins', () => {
  const state = createDefaultGameState()
  state.phase = 'SETTLEMENT'
  state.coins = 59
  const locked = purchaseUpgrade(state, 'refrigerator', editionConfig)
  const expensive = purchaseUpgrade(state, 'newSign', editionConfig)

  assert.equal(locked.code, 'PRODUCT_LOCKED')
  assert.equal(expensive.code, 'INSUFFICIENT_COINS')
  assert.equal(state.coins, 59)
})
