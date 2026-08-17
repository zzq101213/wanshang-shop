import test from 'node:test'
import assert from 'node:assert/strict'

import { create as createRandom } from '../src/common/services/randomService.js'
import { createBaseCustomerPlan } from '../src/common/core/customerGenerator.js'

function createForcedStudentHarness(preferredValue) {
  return {
    weightedPick(items) {
      const values = items.map((item) => item.value)
      if (values.includes('student')) return { ok: true, value: 'student' }
      if (values.every((value) => typeof value === 'number')) return { ok: true, value: 1 }
      if (values.includes(preferredValue)) return { ok: true, value: preferredValue }
      return { ok: true, value: values[0] }
    },
    next() { return 0.1 },
    nextInt(min) { return min },
    pick(items) { return items[0] }
  }
}

function generateForcedStudent(preferredValue, availableProductIds) {
  return createBaseCustomerPlan({
    day: 12,
    count: 1,
    seed: 20260817,
    random: createForcedStudentHarness(preferredValue),
    eventId: null,
    hotProductId: null,
    coldProductId: null,
    availableProductIds
  })[0]
}

test('base customer plan includes supported customer types and never requests soda in trial', () => {
  const random = createRandom(123456)
  const plan = createBaseCustomerPlan({
    day: 2,
    count: 20,
    random,
    eventId: null,
    hotProductId: null,
    coldProductId: null,
    availableProductIds: ['candy', 'water', 'spicyStrip']
  })

  assert.equal(plan.length, 20)
  assert.ok(plan.some((order) => order.customerType === 'athlete'))
  assert.ok(plan.some((order) => order.customerType === 'teacher'))
  assert.ok(plan.every((order) => order.productId !== 'soda'))
  assert.ok(plan.every((order) => order.waitSeconds >= 2 && order.waitSeconds <= 8))
})

test('student demand intersects unlocked products with its explicit allowedProducts whitelist', () => {
  const unlocked = ['candy', 'water', 'spicyStrip', 'biscuit', 'bread', 'cola']

  const breadBiased = generateForcedStudent('stapleFood', unlocked)
  const colaBiased = generateForcedStudent('carbonatedDrink', unlocked)

  assert.equal(breadBiased.customerType, 'student')
  assert.equal(colaBiased.customerType, 'student')
  assert.notEqual(breadBiased.productId, 'bread')
  assert.notEqual(colaBiased.productId, 'cola')
  assert.ok(['candy', 'water', 'spicyStrip', 'biscuit'].includes(breadBiased.productId))
  assert.ok(['candy', 'water', 'spicyStrip', 'biscuit'].includes(colaBiased.productId))
})

test('student can still demand an unlocked product that is in its whitelist', () => {
  const order = generateForcedStudent('snack', ['spicyStrip', 'biscuit', 'bread'])

  assert.equal(order.customerType, 'student')
  assert.ok(['spicyStrip', 'biscuit'].includes(order.productId))
  assert.notEqual(order.productId, 'bread')
})

test('customer types without allowedProducts retain access to all unlocked products', () => {
  const random = createForcedStudentHarness('stapleFood')
  random.weightedPick = (items) => {
    const values = items.map((item) => item.value)
    if (values.includes('athlete')) return { ok: true, value: 'athlete' }
    if (values.every((value) => typeof value === 'number')) return { ok: true, value: 1 }
    if (values.includes('stapleFood')) return { ok: true, value: 'stapleFood' }
    if (values.includes('bread')) return { ok: true, value: 'bread' }
    return { ok: true, value: values[0] }
  }

  const order = createBaseCustomerPlan({
    day: 12,
    count: 1,
    seed: 20260817,
    random,
    eventId: null,
    availableProductIds: ['candy', 'bread']
  })[0]

  assert.equal(order.customerType, 'athlete')
  assert.equal(order.productId, 'bread')
})

test('an empty explicit whitelist intersection never falls back to an illegal product', () => {
  const plan = createBaseCustomerPlan({
    day: 12,
    count: 1,
    seed: 20260817,
    random: createForcedStudentHarness('stapleFood'),
    eventId: null,
    availableProductIds: ['bread']
  })

  assert.equal(plan.length, 1)
  assert.notEqual(plan[0].customerType, 'student')
  assert.equal(plan[0].productId, 'bread')

  const noKnownProducts = createBaseCustomerPlan({
    day: 12,
    count: 1,
    seed: 20260817,
    random: createForcedStudentHarness('stapleFood'),
    eventId: null,
    availableProductIds: ['notAProduct']
  })
  assert.deepEqual(noKnownProducts, [])
})
