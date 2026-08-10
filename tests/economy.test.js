import test from 'node:test'
import assert from 'node:assert/strict'

import { products } from '../src/common/config/products.js'
import {
  applyStockPlan,
  getPurchasePrice,
  validateStockPlan
} from '../src/common/core/economy.js'

test('purchase price uses supplier sale discount with a floor of one', () => {
  assert.equal(getPurchasePrice(products.candy, 'supplierSale'), 1)
  assert.equal(getPurchasePrice(products.water, 'supplierSale'), 1)
  assert.equal(getPurchasePrice(products.spicyStrip, null), 3)
})

test('stock validation rejects plans over capacity', () => {
  const result = validateStockPlan({
    coins: 60,
    inventory: { candy: 5, water: 4, spicyStrip: 3, soda: 0 },
    purchasePlan: { candy: 1, water: 0, spicyStrip: 0 },
    shelfCapacity: 12,
    eventId: null,
    availableProductIds: ['candy', 'water', 'spicyStrip']
  })

  assert.equal(result.ok, false)
  assert.equal(result.code, 'CAPACITY_EXCEEDED')
})

test('stock validation rejects unaffordable and locked purchases', () => {
  const noCoins = validateStockPlan({
    coins: 2,
    inventory: { candy: 0, water: 0, spicyStrip: 0, soda: 0 },
    purchasePlan: { spicyStrip: 1 },
    shelfCapacity: 12,
    eventId: null,
    availableProductIds: ['candy', 'water', 'spicyStrip']
  })
  const locked = validateStockPlan({
    coins: 60,
    inventory: { candy: 0, water: 0, spicyStrip: 0, soda: 0 },
    purchasePlan: { soda: 1 },
    shelfCapacity: 12,
    eventId: null,
    availableProductIds: ['candy', 'water', 'spicyStrip']
  })

  assert.equal(noCoins.code, 'INSUFFICIENT_COINS')
  assert.equal(locked.code, 'PRODUCT_LOCKED')
})

test('applying a valid stock plan is atomic and does not mutate inputs', () => {
  const inventory = { candy: 1, water: 1, spicyStrip: 0, soda: 0 }
  const plan = { candy: 2, water: 1, spicyStrip: 1 }
  const result = applyStockPlan({
    coins: 20,
    inventory,
    purchasePlan: plan,
    shelfCapacity: 12,
    eventId: null,
    availableProductIds: ['candy', 'water', 'spicyStrip']
  })

  assert.equal(result.ok, true)
  assert.equal(result.cost, 7)
  assert.equal(result.coins, 13)
  assert.deepEqual(result.inventory, {
    candy: 3,
    water: 2,
    spicyStrip: 1,
    soda: 0
  })
  assert.deepEqual(inventory, { candy: 1, water: 1, spicyStrip: 0, soda: 0 })
  assert.deepEqual(plan, { candy: 2, water: 1, spicyStrip: 1 })
})
