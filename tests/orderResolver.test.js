import test from 'node:test'
import assert from 'node:assert/strict'

import { resolveOrder } from '../src/common/core/orderResolver.js'

const inventory = { candy: 2, water: 0, spicyStrip: 1, soda: 0 }
const studentCandy = {
  customerType: 'student',
  productId: 'candy',
  isEmergency: false,
  isMysterious: false
}

test('correct student order returns a sale delta', () => {
  const result = resolveOrder({
    selectedProductId: 'candy',
    order: studentCandy,
    inventory,
    context: { day: 1, eventId: null, elapsedSeconds: 1, popularity: 50 }
  })

  assert.deepEqual(result, {
    ok: true,
    result: 'SUCCESS',
    coinChange: 3,
    popularityChange: 0,
    inventoryChange: { candy: -1 },
    comboAction: 'INCREASE',
    vibration: 'SUCCESS',
    message: '+3金币',
    elapsedSeconds: 1
  })
})

test('wrong product leaves inventory unchanged and resets combo', () => {
  const result = resolveOrder({
    selectedProductId: 'spicyStrip',
    order: studentCandy,
    inventory,
    context: { day: 1, eventId: null, elapsedSeconds: 1, popularity: 50 }
  })

  assert.equal(result.result, 'WRONG_PRODUCT')
  assert.equal(result.popularityChange, -1)
  assert.deepEqual(result.inventoryChange, {})
  assert.equal(result.comboAction, 'RESET')
})

test('clicking the requested but empty product reports shortage', () => {
  const result = resolveOrder({
    selectedProductId: 'water',
    order: { ...studentCandy, productId: 'water' },
    inventory,
    context: { day: 1, eventId: null, elapsedSeconds: 1, popularity: 50 }
  })

  assert.equal(result.result, 'OUT_OF_STOCK')
  assert.equal(result.popularityChange, -2)
  assert.equal(result.message, '缺货')
})

test('timeout has no inventory or coin delta', () => {
  const result = resolveOrder({
    selectedProductId: null,
    timedOut: true,
    order: studentCandy,
    inventory,
    context: { day: 1, eventId: null, elapsedSeconds: 6, popularity: 50 }
  })

  assert.equal(result.result, 'TIMEOUT')
  assert.equal(result.coinChange, 0)
  assert.equal(result.popularityChange, -2)
  assert.deepEqual(result.inventoryChange, {})
})

test('athlete bonus is added after emergency price multiplier', () => {
  const result = resolveOrder({
    selectedProductId: 'water',
    order: {
      customerType: 'athlete',
      productId: 'water',
      isEmergency: true,
      isMysterious: false
    },
    inventory: { ...inventory, water: 1 },
    context: { day: 3, eventId: 'hotWeather', elapsedSeconds: 2, popularity: 50 }
  })

  assert.equal(result.coinChange, 15)
  assert.equal(result.popularityChange, 1)
})

test('teacher gains popularity for quick service and loses one extra for a wrong click', () => {
  const order = {
    customerType: 'teacher',
    productId: 'candy',
    isEmergency: false,
    isMysterious: false
  }
  const quick = resolveOrder({
    selectedProductId: 'candy',
    order,
    inventory,
    context: { day: 2, eventId: null, elapsedSeconds: 3, popularity: 50 }
  })
  const wrong = resolveOrder({
    selectedProductId: 'spicyStrip',
    order,
    inventory,
    context: { day: 2, eventId: null, elapsedSeconds: 1, popularity: 50 }
  })

  assert.equal(quick.popularityChange, 1)
  assert.equal(wrong.popularityChange, -2)
})
