import test from 'node:test'
import assert from 'node:assert/strict'

import { products } from '../src/common/config/products.js'
import { calcTrialTotalValue, resolveTrialRating } from '../src/common/core/endingResolver.js'

test('trial value includes base-price inventory refund and half upgrade value once', () => {
  const inventory = { candy: 2, water: 1, spicyStrip: 1, unknown: 99 }
  const upgrades = { extendedShelf: true, newSign: true }
  const result = calcTrialTotalValue(100, inventory, upgrades, products)

  assert.deepEqual(result, {
    totalValue: 157,
    inventoryRefund: 7,
    upgradeRefund: 50
  })
  assert.deepEqual(inventory, { candy: 2, water: 1, spicyStrip: 1, unknown: 99 })
})

test('trial rating applies value and popularity thresholds', () => {
  assert.equal(resolveTrialRating(150, 65).id, 'FAMOUS')
  assert.equal(resolveTrialRating(110, 40).id, 'STABLE')
  assert.equal(resolveTrialRating(200, 39).id, 'TRY_AGAIN')
})
