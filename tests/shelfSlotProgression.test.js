import test from 'node:test'
import assert from 'node:assert/strict'

import { fullEditionConfig, editionConfig } from '../src/common/config/edition.js'
import { balanceConfig } from '../src/common/config/balance.js'
import { createDefaultGameState, createDefaultDayState } from '../src/common/core/gameState.js'
import { getMaxShelfProducts, calcInventoryWeight } from '../src/common/core/economy.js'
import { purchaseUpgrade } from '../src/common/core/upgradeEngine.js'
import { startBusiness } from '../src/common/core/gameFlow.js'
import { validateAndMigrateSave } from '../src/common/validation/saveValidator.js'
import { validateGameState } from '../src/common/validation/stateValidator.js'

test('shelf slot base is 4 and upgrades extend to 5 and 6', () => {
  const state = createDefaultGameState(fullEditionConfig)
  assert.equal(getMaxShelfProducts(state.upgrades), 4)
  assert.equal(balanceConfig.maxShelfProducts, 4)

  const five = { ...state.upgrades, shelfSlot5: true }
  assert.equal(getMaxShelfProducts(five), 5)

  const six = { ...state.upgrades, shelfSlot5: true, shelfSlot6: true }
  assert.equal(getMaxShelfProducts(six), 6)
})

test('shelf slot upgrades require shop level and coins', () => {
  const state = createDefaultGameState(fullEditionConfig)
  state.phase = 'SETTLEMENT'

  const lowLevel = purchaseUpgrade({ ...state, coins: 999, shopLevel: 2 }, 'shelfSlot5', fullEditionConfig)
  assert.equal(lowLevel.ok, false)
  assert.equal(lowLevel.code, 'UPGRADE_LEVEL_REQUIRED')

  const poor = purchaseUpgrade({ ...state, coins: 10, shopLevel: 3 }, 'shelfSlot5', fullEditionConfig)
  assert.equal(poor.ok, false)
  assert.equal(poor.code, 'INSUFFICIENT_COINS')

  const ok5 = purchaseUpgrade({ ...state, coins: 200, shopLevel: 3 }, 'shelfSlot5', fullEditionConfig)
  assert.equal(ok5.ok, true)
  assert.equal(ok5.state.coins, 120)
  assert.equal(ok5.state.upgrades.shelfSlot5, true)
  assert.equal(getMaxShelfProducts(ok5.state.upgrades), 5)

  const noPrereq6 = purchaseUpgrade({ ...state, coins: 999, shopLevel: 5 }, 'shelfSlot6', fullEditionConfig)
  assert.equal(noPrereq6.ok, false)
  assert.equal(noPrereq6.code, 'UPGRADE_PREREQUISITE_MISSING', 'shelfSlot6 requires shelfSlot5 first')

  const lowLevel6 = purchaseUpgrade({ ...ok5.state, coins: 999, shopLevel: 4 }, 'shelfSlot6', fullEditionConfig)
  assert.equal(lowLevel6.ok, false)
  assert.equal(lowLevel6.code, 'UPGRADE_LEVEL_REQUIRED')

  const ok6 = purchaseUpgrade({ ...ok5.state, coins: ok5.state.coins + 500, shopLevel: 5 }, 'shelfSlot6', fullEditionConfig)
  assert.equal(ok6.ok, true)
  assert.equal(ok6.state.upgrades.shelfSlot6, true)
  assert.equal(getMaxShelfProducts(ok6.state.upgrades), 6)
})

test('old saves without new upgrade fields default to 4 slots', () => {
  const oldSave = {
    ...createDefaultGameState(fullEditionConfig),
    schemaVersion: 3,
    phase: 'SETTLEMENT',
    upgrades: { extendedShelf: true, newSign: false, refrigerator: false, fastCheckout: false },
    currentDay: {
      ...createDefaultDayState(1),
      businessCompleted: true,
      settlementApplied: false,
      revenue: 5,
      purchaseCost: 1,
      successfulOrders: 1,
      shelfProductIds: ['candy', 'water', 'spicyStrip', 'biscuit'],
      customerPlan: [
        { index: 0, customerType: 'student', productId: 'candy', items: [{ productId: 'candy', quantity: 1 }], waitSeconds: 5, preventTimeout: false }
      ]
    }
  }
  const result = validateAndMigrateSave(oldSave, fullEditionConfig)
  assert.equal(result.ok, true)
  assert.equal(result.value.upgrades.shelfSlot5, false)
  assert.equal(result.value.upgrades.shelfSlot6, false)
  assert.equal(getMaxShelfProducts(result.value.upgrades), 4)
})

test('shelf slot upgrade persists through save round-trip', () => {
  const state = createDefaultGameState(fullEditionConfig)
  state.phase = 'SETTLEMENT'
  state.coins = 999
  state.shopLevel = 5
  const bought = purchaseUpgrade(purchaseUpgrade(state, 'shelfSlot5', fullEditionConfig).state, 'shelfSlot6', fullEditionConfig)
  assert.equal(bought.ok, true)

  const saved = {
    ...bought.state,
    currentDay: {
      ...createDefaultDayState(1),
      businessCompleted: true,
      settlementApplied: false,
      revenue: 5,
      purchaseCost: 1,
      successfulOrders: 1,
      shelfProductIds: ['candy', 'water', 'spicyStrip', 'biscuit', 'cola'],
      customerPlan: [
        { index: 0, customerType: 'student', productId: 'candy', items: [{ productId: 'candy', quantity: 1 }], waitSeconds: 5, preventTimeout: false }
      ]
    }
  }
  const result = validateAndMigrateSave(saved, fullEditionConfig)
  assert.equal(result.ok, true)
  assert.equal(result.value.upgrades.shelfSlot5, true)
  assert.equal(result.value.upgrades.shelfSlot6, true)
  assert.equal(getMaxShelfProducts(result.value.upgrades), 6)
})

test('startBusiness accepts 5 products only with the 5th slot upgrade', () => {
  const base = createDefaultGameState(fullEditionConfig)
  base.day = 2
  base.shopLevel = 2
  base.storeExp = 60
  base.dayHistory = [{ dayNumber: 1, eventId: 'sportsDay', challengeId: null }]
  base.currentDay = null
  base.phase = 'DAILY_BRIEFING'
  base.coins = 500
  base.upgrades = { ...base.upgrades, shelfSlot5: true }
  base.currentDay = {
    ...createDefaultDayState(2),
    eventId: 'sportsDay',
    shelfProductIds: ['candy', 'water', 'spicyStrip', 'biscuit', 'cola'],
    customerPlan: [
      { index: 0, customerType: 'student', productId: 'candy', items: [{ productId: 'candy', quantity: 1 }], waitSeconds: 5, preventTimeout: false }
    ]
  }

  const opened = startBusiness(base, { candy: 1 }, fullEditionConfig)
  assert.equal(opened.ok, true, '5th slot allows five products')

  const withoutUpgrade = { ...base, upgrades: { ...base.upgrades, shelfSlot5: false } }
  const rejected = startBusiness(withoutUpgrade, { candy: 1 }, fullEditionConfig)
  assert.equal(rejected.ok, false)
  assert.equal(rejected.code, 'TOO_MANY_SHELF_PRODUCTS')
})

test('shelf slots are independent from weighted inventory capacity', () => {
  const state = createDefaultGameState(fullEditionConfig)
  state.upgrades = { ...state.upgrades, shelfSlot5: true, shelfSlot6: true, extendedShelf: true }
  assert.equal(getMaxShelfProducts(state.upgrades), 6)
  const capacity = state.upgrades.extendedShelf
    ? balanceConfig.initialShelfWeight + balanceConfig.extendedShelfWeightBonus
    : balanceConfig.initialShelfWeight
  assert.equal(capacity, 18)
  assert.equal(calcInventoryWeight({ bread: 4, milk: 2 }), 12)
})

test('state validator rejects more shelf products than owned slots', () => {
  const base = createDefaultGameState(fullEditionConfig)
  base.phase = 'DAILY_BRIEFING'
  base.currentDay = {
    ...createDefaultDayState(1),
    customerPlan: [{ index: 0, customerType: 'student', productId: 'candy', items: [{ productId: 'candy', quantity: 1 }], waitSeconds: 5 }],
    shelfProductIds: ['candy', 'water', 'spicyStrip', 'biscuit', 'cola']
  }
  const rejected = validateGameState(base)
  assert.equal(rejected.ok, false)
  assert.ok(rejected.errors.some((error) => error.path === 'currentDay.shelfProductIds'))

  base.upgrades = { ...base.upgrades, shelfSlot5: true }
  const accepted = validateGameState(base)
  assert.equal(accepted.ok, true)
})

test('trial edition cannot buy shelf slot upgrades', () => {
  const state = createDefaultGameState(editionConfig)
  state.phase = 'SETTLEMENT'
  state.coins = 999
  state.shopLevel = 5
  const result = purchaseUpgrade(state, 'shelfSlot5', editionConfig)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'PRODUCT_LOCKED')
})
