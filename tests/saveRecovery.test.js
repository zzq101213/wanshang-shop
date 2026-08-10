import test from 'node:test'
import assert from 'node:assert/strict'
import { validateAndMigrateSave } from '../src/common/validation/saveValidator.js'
import { fullEditionConfig } from '../src/common/config/edition.js'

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
