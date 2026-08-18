import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { fullEditionConfig } from '../src/common/config/edition.js'
import { createDefaultGameState, createDefaultDayState } from '../src/common/core/gameState.js'
import { getMaxShelfProducts, deriveInventoryCapacity } from '../src/common/core/economy.js'
import { purchaseUpgrade } from '../src/common/core/upgradeEngine.js'
import { startBusiness } from '../src/common/core/gameFlow.js'
import { resolveOrder } from '../src/common/core/orderResolver.js'
import { validateAndMigrateSave } from '../src/common/validation/saveValidator.js'

function settlementState(upgrades = {}) {
  const state = createDefaultGameState(fullEditionConfig)
  state.phase = 'SETTLEMENT'
  state.coins = 9999
  state.shopLevel = 5
  state.upgrades = { ...state.upgrades, ...upgrades }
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
  return state
}

test('CASE 1-3: canonical slot derivation is 4 / 5 / 6', () => {
  assert.equal(getMaxShelfProducts({}), 4)
  assert.equal(getMaxShelfProducts({ shelfSlot5: true }), 5)
  assert.equal(getMaxShelfProducts({ shelfSlot5: true, shelfSlot6: true }), 6)
})

test('CASE 4: legacy invalid slot6-only derives 6 (never degrade a paid purchase)', () => {
  assert.equal(getMaxShelfProducts({ shelfSlot6: true, shelfSlot5: false }), 6)
  assert.equal(getMaxShelfProducts({ shelfSlot6: true }), 6)
})

test('CASE 5: direct shelfSlot6 purchase without shelfSlot5 is rejected atomically', () => {
  const state = settlementState({ shelfSlot5: false, shelfSlot6: false })
  const result = purchaseUpgrade(state, 'shelfSlot6', fullEditionConfig)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'UPGRADE_PREREQUISITE_MISSING')
  assert.equal(result.state, undefined, 'rejected purchase must not return a mutated state')
  assert.equal(state.coins, 9999)
  assert.equal(state.upgrades.shelfSlot6, false)
  assert.equal(state.upgrades.shelfSlot5, false)
})

test('CASE 6: slot5 then slot6, save/reload keeps 6', () => {
  let state = settlementState()
  const bought5 = purchaseUpgrade(state, 'shelfSlot5', fullEditionConfig)
  assert.equal(bought5.ok, true)
  assert.equal(getMaxShelfProducts(bought5.state.upgrades), 5)

  const reloaded5 = validateAndMigrateSave(bought5.state, fullEditionConfig)
  assert.equal(reloaded5.ok, true)
  assert.equal(getMaxShelfProducts(reloaded5.value.upgrades), 5)

  const bought6 = purchaseUpgrade(bought5.state, 'shelfSlot6', fullEditionConfig)
  assert.equal(bought6.ok, true)
  assert.equal(getMaxShelfProducts(bought6.state.upgrades), 6)

  const reloaded6 = validateAndMigrateSave(bought6.state, fullEditionConfig)
  assert.equal(reloaded6.ok, true)
  assert.equal(getMaxShelfProducts(reloaded6.value.upgrades), 6)
})

test('legacy slot6-only save normalizes slot5 additively and never rerolls the day', () => {
  const plan = [
    { index: 0, customerType: 'student', productId: 'cola', items: [{ productId: 'cola', quantity: 1 }], waitSeconds: 5, preventTimeout: false },
    { index: 1, customerType: 'athlete', productId: 'water', items: [{ productId: 'water', quantity: 1 }], waitSeconds: 4, preventTimeout: false }
  ]
  const legacySave = {
    ...createDefaultGameState(fullEditionConfig),
    schemaVersion: 3,
    phase: 'SETTLEMENT',
    day: 7,
    coins: 500,
    shopLevel: 5,
    storeExp: 520,
    upgrades: {
      extendedShelf: true,
      newSign: false,
      refrigerator: false,
      fastCheckout: false,
      shelfSlot5: false,
      shelfSlot6: true
    },
    currentDay: {
      ...createDefaultDayState(7),
      eventId: 'sportsDay',
      businessCompleted: true,
      settlementApplied: false,
      revenue: 5,
      purchaseCost: 1,
      successfulOrders: 1,
      shelfProductIds: ['candy', 'water', 'spicyStrip', 'biscuit', 'cola'],
      customerPlan: plan
    }
  }
  const beforePlan = JSON.stringify(plan)
  const beforeCoins = legacySave.coins
  const result = validateAndMigrateSave(legacySave, fullEditionConfig)
  assert.equal(result.ok, true)
  assert.equal(result.value.schemaVersion, 3)
  assert.equal(result.value.upgrades.shelfSlot6, true)
  assert.equal(result.value.upgrades.shelfSlot5, true, 'prerequisite must be completed additively')
  assert.equal(getMaxShelfProducts(result.value.upgrades), 6)
  assert.equal(result.value.coins, beforeCoins)
  assert.equal(JSON.stringify(result.value.currentDay.customerPlan), beforePlan, 'customerPlan must not reroll')
  assert.equal(result.value.currentDay.dayNumber, 7)
  assert.equal(result.value.currentDay.eventId, 'sportsDay')
})

test('startBusiness accepts and keeps 6 shelf products with both upgrades', () => {
  const base = createDefaultGameState(fullEditionConfig)
  base.day = 2
  base.shopLevel = 5
  base.storeExp = 500
  base.phase = 'DAILY_BRIEFING'
  base.coins = 500
  base.upgrades = { ...base.upgrades, shelfSlot5: true, shelfSlot6: true }
  base.currentDay = {
    ...createDefaultDayState(2),
    eventId: 'sportsDay',
    shelfProductIds: ['candy', 'water', 'spicyStrip', 'biscuit', 'cola', 'bread'],
    customerPlan: [
      { index: 0, customerType: 'student', productId: 'cola', items: [{ productId: 'cola', quantity: 1 }], waitSeconds: 5, preventTimeout: false }
    ]
  }
  const opened = startBusiness(base, { cola: 1 }, fullEditionConfig)
  assert.equal(opened.ok, true)
  assert.equal(opened.state.currentDay.shelfProductIds.length, 6)
})

test('products #5 and #6 on the shelf are servable and never false NOS', () => {
  const base = createDefaultGameState(fullEditionConfig)
  base.day = 2
  base.shopLevel = 5
  base.storeExp = 500
  base.phase = 'DAILY_BRIEFING'
  base.coins = 500
  base.upgrades = { ...base.upgrades, shelfSlot5: true, shelfSlot6: true }
  const shelf = ['candy', 'water', 'spicyStrip', 'biscuit', 'cola', 'bread']
  base.currentDay = {
    ...createDefaultDayState(2),
    eventId: 'sportsDay',
    shelfProductIds: shelf,
    customerPlan: [
      { index: 0, customerType: 'student', productId: 'bread', items: [{ productId: 'bread', quantity: 1 }], waitSeconds: 5, preventTimeout: false },
      { index: 1, customerType: 'student', productId: 'cola', items: [{ productId: 'cola', quantity: 1 }], waitSeconds: 5, preventTimeout: false }
    ]
  }
  const opened = startBusiness(base, { bread: 2, cola: 2 }, fullEditionConfig)
  assert.equal(opened.ok, true)
  const state = opened.state

  for (const order of state.currentDay.customerPlan) {
    const outcome = resolveOrder({
      selectedProductId: null,
      timedOut: false,
      order,
      inventory: state.inventory,
      shelfProductIds: state.currentDay.shelfProductIds,
      context: { day: 2, eventId: 'sportsDay', elapsedSeconds: 2, popularity: state.popularity }
    })
    assert.equal(outcome.result, 'SUCCESS', '5th/6th shelf products must not be treated as unshelved')
  }
})

test('business UI renders six shelf buttons', () => {
  const source = readFileSync(new URL('../src/pages/business/index.ux', import.meta.url), 'utf8')
  assert.match(source, /showShelf4/)
  assert.match(source, /showShelf5/)
  assert.match(source, /shelfLabel4/)
  assert.match(source, /shelfLabel5/)
  assert.match(source, /sellShelf\(4\)/)
  assert.match(source, /sellShelf\(5\)/)
  assert.match(source, /for \(let i = 0; i < 6; i\+\+\)/)
})

test('inventory capacity remains independent of shelf slot fixes', () => {
  assert.equal(deriveInventoryCapacity({ shelfSlot5: true, shelfSlot6: true }), 12, 'slots must not change weight capacity')
  assert.equal(deriveInventoryCapacity({ extendedShelf: true, capacityII: true, capacityIII: true, shelfSlot5: true, shelfSlot6: true }), 28)
  assert.equal(getMaxShelfProducts({ extendedShelf: true, capacityII: true, capacityIII: true }), 4)
})
