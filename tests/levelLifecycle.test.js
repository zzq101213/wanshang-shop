import test from 'node:test'
import assert from 'node:assert/strict'

import { fullEditionConfig } from '../src/common/config/edition.js'
import { createDefaultDayState, createDefaultGameState } from '../src/common/core/gameState.js'
import { applySettlement } from '../src/common/core/gameFlow.js'
import { purchaseUpgrade } from '../src/common/core/upgradeEngine.js'

function settlementState(storeExp, shopLevel) {
  return {
    ...createDefaultGameState(fullEditionConfig),
    phase: 'SETTLEMENT',
    storeExp,
    shopLevel,
    currentDay: {
      ...createDefaultDayState(1),
      businessCompleted: true,
      revenue: 3,
      purchaseCost: 1,
      successfulOrders: 1,
      shortageCount: 0
    }
  }
}

test('settlement EXP crosses every Lv1-Lv5 threshold and derives shopLevel', () => {
  const cases = [
    { before: 59, levelBefore: 1, after: 77, levelAfter: 2 },
    { before: 149, levelBefore: 2, after: 167, levelAfter: 3 },
    { before: 299, levelBefore: 3, after: 317, levelAfter: 4 },
    { before: 499, levelBefore: 4, after: 517, levelAfter: 5 }
  ]

  for (const expected of cases) {
    const result = applySettlement(settlementState(expected.before, expected.levelBefore))
    assert.equal(result.ok, true)
    assert.equal(result.state.storeExp - expected.before, 18, 'earned EXP follows the settlement formula')
    assert.equal(result.state.storeExp, expected.after)
    assert.equal(result.state.shopLevel, expected.levelAfter)
  }
})

test('buying upgrades preserves Lv4 storeExp-derived level', () => {
  let state = {
    ...createDefaultGameState(fullEditionConfig),
    phase: 'SETTLEMENT',
    coins: 999,
    storeExp: 350,
    shopLevel: 4
  }

  const sign = purchaseUpgrade(state, 'newSign', fullEditionConfig)
  assert.equal(sign.ok, true)
  assert.equal(sign.state.storeExp, 350)
  assert.equal(sign.state.shopLevel, 4)

  const refrigerator = purchaseUpgrade(sign.state, 'refrigerator', fullEditionConfig)
  assert.equal(refrigerator.ok, true)
  assert.equal(refrigerator.state.storeExp, 350)
  assert.equal(refrigerator.state.shopLevel, 4)
})
