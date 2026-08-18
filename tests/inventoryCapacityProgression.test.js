import test from 'node:test'
import assert from 'node:assert/strict'

import { fullEditionConfig, editionConfig } from '../src/common/config/edition.js'
import { createDefaultGameState, createDefaultDayState } from '../src/common/core/gameState.js'
import { deriveInventoryCapacity, getMaxShelfProducts, calcInventoryWeight } from '../src/common/core/economy.js'
import { purchaseUpgrade } from '../src/common/core/upgradeEngine.js'
import { startBusiness } from '../src/common/core/gameFlow.js'
import { validateAndMigrateSave } from '../src/common/validation/saveValidator.js'

function settlementState(overrides = {}) {
  const state = createDefaultGameState(fullEditionConfig)
  state.phase = 'SETTLEMENT'
  state.coins = 9999
  state.shopLevel = 5
  state.currentDay = {
    ...createDefaultDayState(1),
    businessCompleted: true,
    settlementApplied: false,
    revenue: 5,
    purchaseCost: 1,
    successfulOrders: 1,
    customerPlan: [
      { index: 0, customerType: 'student', productId: 'candy', items: [{ productId: 'candy', quantity: 1 }], waitSeconds: 5, preventTimeout: false }
    ]
  }
  return { ...state, ...overrides }
}

test('capacity progression derives 12 → 18 → 24 → 28', () => {
  assert.equal(deriveInventoryCapacity({}), 12)
  assert.equal(deriveInventoryCapacity({ extendedShelf: true }), 18)
  assert.equal(deriveInventoryCapacity({ extendedShelf: true, capacityII: true }), 24)
  assert.equal(deriveInventoryCapacity({ extendedShelf: true, capacityII: true, capacityIII: true }), 28)
})

test('capacityIII without capacityII degrades safely (no 28)', () => {
  assert.equal(deriveInventoryCapacity({ capacityIII: true }), 12)
  assert.equal(deriveInventoryCapacity({ extendedShelf: true, capacityIII: true }), 18, 'capacityIII alone must not reach 28')
  assert.equal(deriveInventoryCapacity({ extendedShelf: true, capacityII: false, capacityIII: true }), 18)
})

test('capacityII purchase requires extendedShelf and Lv4, deducts 120 once', () => {
  const base = settlementState({ shopLevel: 5 })

  const noPrereq = purchaseUpgrade({ ...base, upgrades: { ...base.upgrades, extendedShelf: false } }, 'capacityII', fullEditionConfig)
  assert.equal(noPrereq.ok, false)
  assert.equal(noPrereq.code, 'UPGRADE_PREREQUISITE_MISSING')

  const lowLevel = purchaseUpgrade({ ...base, shopLevel: 3, coins: 500, upgrades: { ...base.upgrades, extendedShelf: true } }, 'capacityII', fullEditionConfig)
  assert.equal(lowLevel.ok, false)
  assert.equal(lowLevel.code, 'UPGRADE_LEVEL_REQUIRED')

  const poor = purchaseUpgrade({ ...base, coins: 100, upgrades: { ...base.upgrades, extendedShelf: true } }, 'capacityII', fullEditionConfig)
  assert.equal(poor.ok, false)
  assert.equal(poor.code, 'INSUFFICIENT_COINS')
  assert.equal(poor.ok === false && poor.state === undefined, true, 'failure must not mutate state')

  const ok = purchaseUpgrade({ ...base, upgrades: { ...base.upgrades, extendedShelf: true } }, 'capacityII', fullEditionConfig)
  assert.equal(ok.ok, true)
  assert.equal(ok.state.coins, 9999 - 120)
  assert.equal(ok.state.upgrades.capacityII, true)
  assert.equal(deriveInventoryCapacity(ok.state.upgrades), 24)

  const dup = purchaseUpgrade(ok.state, 'capacityII', fullEditionConfig)
  assert.equal(dup.ok, false)
  assert.equal(dup.code, 'UPGRADE_ALREADY_OWNED')
  assert.equal(dup.ok === false && dup.state === undefined, true)
})

test('capacityIII purchase requires capacityII and Lv5, deducts 220 once', () => {
  const base = settlementState({ shopLevel: 5 })
  base.upgrades = { ...base.upgrades, extendedShelf: true }

  const noPrereq = purchaseUpgrade(base, 'capacityIII', fullEditionConfig)
  assert.equal(noPrereq.ok, false)
  assert.equal(noPrereq.code, 'UPGRADE_PREREQUISITE_MISSING')

  const withII = purchaseUpgrade(base, 'capacityII', fullEditionConfig)
  assert.equal(withII.ok, true)

  const lowLevel = purchaseUpgrade({ ...withII.state, shopLevel: 4 }, 'capacityIII', fullEditionConfig)
  assert.equal(lowLevel.ok, false)
  assert.equal(lowLevel.code, 'UPGRADE_LEVEL_REQUIRED')

  const ok = purchaseUpgrade(withII.state, 'capacityIII', fullEditionConfig)
  assert.equal(ok.ok, true)
  assert.equal(ok.state.coins, 9999 - 120 - 220)
  assert.equal(deriveInventoryCapacity(ok.state.upgrades), 28)
})

test('shelf slots and inventory capacity stay fully independent', () => {
  const base = createDefaultGameState(fullEditionConfig)
  base.upgrades = { ...base.upgrades, shelfSlot5: true, shelfSlot6: true }
  assert.equal(getMaxShelfProducts(base.upgrades), 6)
  assert.equal(deriveInventoryCapacity(base.upgrades), 12, 'shelf slots must not grow inventory capacity')

  base.upgrades = { ...base.upgrades, extendedShelf: true, capacityII: true, capacityIII: true }
  assert.equal(deriveInventoryCapacity(base.upgrades), 28)
  assert.equal(getMaxShelfProducts({ shelfSlot5: true, shelfSlot6: true }), 6)
  assert.equal(getMaxShelfProducts({ extendedShelf: true, capacityII: true, capacityIII: true }), 4, 'capacity upgrades must not grow shelf slots')
})

test('old saves without capacityII/III load with defaults and keep day intact', () => {
  const plan = [
    { index: 0, customerType: 'student', productId: 'cola', items: [{ productId: 'cola', quantity: 1 }], waitSeconds: 5, preventTimeout: false }
  ]
  const oldSave = {
    ...createDefaultGameState(fullEditionConfig),
    schemaVersion: 3,
    phase: 'SETTLEMENT',
    day: 7,
    coins: 500,
    shopLevel: 4,
    storeExp: 320,
    upgrades: { extendedShelf: true, newSign: false, refrigerator: false, fastCheckout: false },
    currentDay: {
      ...createDefaultDayState(7),
      eventId: 'sportsDay',
      businessCompleted: true,
      settlementApplied: false,
      revenue: 5,
      purchaseCost: 1,
      successfulOrders: 1,
      shelfProductIds: ['candy', 'water', 'spicyStrip', 'biscuit'],
      customerPlan: plan,
      dailyFocusHint: '陈旧提示'
    }
  }
  const beforePlan = JSON.stringify(oldSave.currentDay.customerPlan)
  const result = validateAndMigrateSave(oldSave, fullEditionConfig)
  assert.equal(result.ok, true)
  assert.equal(result.value.schemaVersion, 3)
  assert.equal(result.value.upgrades.capacityII, false)
  assert.equal(result.value.upgrades.capacityIII, false)
  assert.equal(deriveInventoryCapacity(result.value.upgrades), 18, 'old extendedShelf save keeps 18')
  assert.equal(JSON.stringify(result.value.currentDay.customerPlan), beforePlan, 'customerPlan must not be rerolled')
  assert.equal(result.value.currentDay.dayNumber, 7)
  assert.equal(result.value.currentDay.eventId, 'sportsDay')
  assert.equal(result.value.shopLevel, 4)
  assert.equal(result.value.storeExp, 320)
})

test('capacity upgrades persist through save round-trip', () => {
  const state = settlementState({ shopLevel: 5 })
  state.upgrades = { ...state.upgrades, extendedShelf: true }
  const withII = purchaseUpgrade(state, 'capacityII', fullEditionConfig)
  const withIII = purchaseUpgrade(withII.state, 'capacityIII', fullEditionConfig)
  assert.equal(withIII.ok, true)
  const result = validateAndMigrateSave(withIII.state, fullEditionConfig)
  assert.equal(result.ok, true)
  assert.equal(result.value.upgrades.capacityII, true)
  assert.equal(result.value.upgrades.capacityIII, true)
  assert.equal(deriveInventoryCapacity(result.value.upgrades), 28)
})

test('startBusiness respects 24/28 capacity and rejects overflow', () => {
  const base = createDefaultGameState(fullEditionConfig)
  base.day = 2
  base.shopLevel = 5
  base.storeExp = 500
  base.phase = 'DAILY_BRIEFING'
  base.coins = 500
  base.upgrades = { ...base.upgrades, extendedShelf: true, capacityII: true }
  base.currentDay = {
    ...createDefaultDayState(2),
    eventId: 'sportsDay',
    shelfProductIds: ['candy', 'water', 'spicyStrip', 'biscuit'],
    customerPlan: [
      { index: 0, customerType: 'student', productId: 'candy', items: [{ productId: 'candy', quantity: 1 }], waitSeconds: 5, preventTimeout: false }
    ]
  }
  const overPlan = { candy: 25, water: 0, spicyStrip: 0, biscuit: 0 }
  const rejected = startBusiness(base, overPlan, fullEditionConfig)
  assert.equal(rejected.ok, false)
  assert.equal(rejected.code, 'CAPACITY_EXCEEDED')

  const okPlan = { candy: 5, water: 5, spicyStrip: 5, biscuit: 3 }
  const opened = startBusiness(base, okPlan, fullEditionConfig)
  assert.equal(opened.ok, true)
  assert.ok(calcInventoryWeight(opened.state.inventory) <= 24)
})

test('capacityCost=2 products consume two weight units', () => {
  const state = createDefaultGameState(fullEditionConfig)
  state.upgrades = { ...state.upgrades, extendedShelf: true, capacityII: true, capacityIII: true }
  assert.equal(deriveInventoryCapacity(state.upgrades), 28)
  assert.equal(calcInventoryWeight({ bread: 4, milk: 2 }), 12, 'capacityCost 2 must count double')
  assert.equal(calcInventoryWeight({ candy: 5 }), 5)
})

test('trial edition cannot buy capacity upgrades', () => {
  const state = settlementState({ shopLevel: 5 })
  const result = purchaseUpgrade(state, 'capacityII', editionConfig)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'PRODUCT_LOCKED')
})
