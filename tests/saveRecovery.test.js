import test from 'node:test'
import assert from 'node:assert/strict'
import { validateAndMigrateSave } from '../src/common/validation/saveValidator.js'
import { fullEditionConfig } from '../src/common/config/edition.js'
import { createDefaultDayState, createDefaultGameState } from '../src/common/core/gameState.js'
import { getBriefingHint } from '../src/common/core/demandEngine.js'

function createPlan(productIds) {
  return productIds.map((productId, index) => ({
    index,
    customerType: 'student',
    productId,
    items: [{ productId, quantity: 1 }],
    isEmergency: false,
    isMysterious: false,
    baseSpawnDelayMs: index === 0 ? 1000 : 4000
  }))
}

function createDay7Save(overrides = {}) {
  const defaults = createDefaultGameState(fullEditionConfig)
  const customerPlan = createPlan(['water', 'bread', 'bread', 'stationery'])
  return {
    ...defaults,
    schemaVersion: 3,
    phase: 'DAILY_BRIEFING',
    day: 7,
    coins: 321,
    popularity: 68,
    storeExp: 350,
    shopLevel: 3,
    inventory: { ...defaults.inventory, candy: 5, water: 4, bread: 2 },
    upgrades: { ...defaults.upgrades, newSign: true, refrigerator: true },
    currentDay: {
      ...createDefaultDayState(7),
      eventId: 'luckyDay',
      dailyFocusProductIds: ['water', 'bread'],
      customerPlan,
      dailyFocusHint: '饮水走俏'
    },
    ...overrides
  }
}

test('A1: corrupted 1.3.19 save recovers shopLevel from storeExp (Lv4)', () => {
  const save = {
    schemaVersion: 3,
    phase: 'HOME',
    day: 9,
    coins: 200,
    popularity: 50,
    shopLevel: 3,
    storeExp: 350,
    inventory: { candy: 2, water: 3 },
    upgrades: { extendedShelf: true, newSign: true }
  }
  const result = validateAndMigrateSave(save, fullEditionConfig)
  assert.equal(result.ok, true)
  assert.equal(result.value.storeExp, 350, 'storeExp preserved')
  assert.equal(result.value.shopLevel, 4, 'shopLevel recovered to Lv4 from 3')
  assert.equal(result.value.coins, 200)
  assert.equal(result.value.inventory.candy, 2)
  assert.equal(result.value.inventory.water, 3)
})

test('A2: corrupted save recovers shopLevel from storeExp (Lv5)', () => {
  const save = {
    schemaVersion: 3,
    phase: 'HOME',
    day: 20,
    coins: 500,
    shopLevel: 2,
    storeExp: 550
  }
  const result = validateAndMigrateSave(save, fullEditionConfig)
  assert.equal(result.ok, true)
  assert.equal(result.value.shopLevel, 5, 'recovered to Lv5 from 2')
})

test('A2b: saved shopLevel higher than derived gets normalized down', () => {
  const save = {
    schemaVersion: 3,
    phase: 'HOME',
    day: 20,
    coins: 500,
    shopLevel: 5,
    storeExp: 200
  }
  const result = validateAndMigrateSave(save, fullEditionConfig)
  assert.equal(result.ok, true)
  assert.equal(result.value.shopLevel, 3, 'normalized from 5 to 3 based on storeExp=200')
})

test('A3: normal save keeps correct shopLevel', () => {
  const save = {
    schemaVersion: 3,
    phase: 'HOME',
    day: 5,
    coins: 80,
    shopLevel: 3,
    storeExp: 200
  }
  const result = validateAndMigrateSave(save, fullEditionConfig)
  assert.equal(result.ok, true)
  assert.equal(result.value.shopLevel, 3, 'correct level preserved')
})

test('A4: recovery does not change coins or inventory', () => {
  const save = {
    schemaVersion: 3,
    phase: 'HOME',
    day: 12,
    coins: 350,
    shopLevel: 3,
    storeExp: 320,
    inventory: { candy: 5, water: 4, spicyStrip: 2, cola: 3, bread: 2 },
    upgrades: { extendedShelf: true }
  }
  const result = validateAndMigrateSave(save, fullEditionConfig)
  assert.equal(result.ok, true)
  assert.equal(result.value.shopLevel, 4)
  assert.equal(result.value.coins, 350, 'coins unchanged')
  assert.equal(result.value.inventory.candy, 5)
  assert.equal(result.value.inventory.water, 4)
  assert.equal(result.value.inventory.spicyStrip, 2)
  assert.equal(result.value.inventory.cola, 3)
  assert.equal(result.value.inventory.bread, 2)
  assert.equal(result.value.upgrades.extendedShelf, true)
  assert.equal(result.value.storeExp, 320)
})

test('A5: Day7 recovery refreshes stale briefing without changing saved business data', () => {
  const save = createDay7Save()
  const before = structuredClone(save)
  const expectedHint = '主食 比较走俏 · 面包\n饮水 需求偏热 · 矿泉水\n文具 需求偏热 · 文具'

  const result = validateAndMigrateSave(save, fullEditionConfig)

  assert.equal(result.ok, true)
  assert.deepEqual(save, before, 'validation must not mutate the loaded save')
  assert.equal(result.value.coins, before.coins)
  assert.deepEqual(result.value.inventory, before.inventory)
  assert.deepEqual(result.value.upgrades, before.upgrades)
  assert.equal(result.value.storeExp, before.storeExp)
  assert.equal(result.value.shopLevel, 4, 'shopLevel remains derived from storeExp')
  assert.equal(result.value.currentDay.eventId, before.currentDay.eventId)
  assert.deepEqual(result.value.currentDay.dailyFocusProductIds, before.currentDay.dailyFocusProductIds)
  assert.deepEqual(result.value.currentDay.customerPlan, before.currentDay.customerPlan)
  assert.equal(result.value.currentDay.dailyFocusHint, expectedHint)
})

test('A6: correct or missing Day7 briefing is canonical after recovery', () => {
  const canonical = getBriefingHint(createDay7Save().currentDay.customerPlan)
  const correct = createDay7Save()
  correct.currentDay.dailyFocusHint = canonical
  const missing = createDay7Save()
  delete missing.currentDay.dailyFocusHint

  assert.equal(validateAndMigrateSave(correct, fullEditionConfig).value.currentDay.dailyFocusHint, canonical)
  assert.equal(validateAndMigrateSave(missing, fullEditionConfig).value.currentDay.dailyFocusHint, canonical)
})

test('A7: missing currentDay and damaged customerPlan recover safely without demand reroll', () => {
  const fresh = createDefaultGameState(fullEditionConfig)
  const freshResult = validateAndMigrateSave(fresh, fullEditionConfig)
  assert.equal(freshResult.ok, true)
  assert.equal(freshResult.value.currentDay, null)

  const damaged = createDay7Save()
  damaged.currentDay.customerPlan = [null, { items: [null] }]
  damaged.currentDay.dailyFocusHint = '不得继续信任的旧文本'
  const beforePlan = structuredClone(damaged.currentDay.customerPlan)
  const damagedResult = validateAndMigrateSave(damaged, fullEditionConfig)

  assert.equal(damagedResult.ok, false)
  assert.equal(damagedResult.code, 'INVALID_SAVE_DATA')
  assert.equal(damagedResult.message, '存档顾客计划无效')
  assert.deepEqual(damaged.currentDay.customerPlan, beforePlan)
})

test('A8: an unchanged canonical schemaVersion 3 save is not reported as migrated', () => {
  const canonical = createDefaultGameState(fullEditionConfig)
  const result = validateAndMigrateSave(canonical, fullEditionConfig)

  assert.equal(result.ok, true)
  assert.deepEqual(result.value, canonical)
  assert.equal(result.migrated, false)
})

test('A9: legacy single-product plan entries remain recoverable and unchanged', () => {
  const save = createDay7Save()
  save.currentDay.customerPlan = [
    { index: 0, customerType: 'student', productId: 'water' }
  ]
  const beforePlan = structuredClone(save.currentDay.customerPlan)

  const result = validateAndMigrateSave(save, fullEditionConfig)

  assert.equal(result.ok, true)
  assert.deepEqual(result.value.currentDay.customerPlan, beforePlan)
  assert.equal(result.value.currentDay.dailyFocusHint, '饮水 比较走俏 · 矿泉水')
})
