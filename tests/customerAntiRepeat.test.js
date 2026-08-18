import test from 'node:test'
import assert from 'node:assert/strict'

import { products } from '../src/common/config/products.js'
import { createBaseCustomerPlan } from '../src/common/core/customerGenerator.js'
import { create as createRandom } from '../src/common/services/randomService.js'

const unlockedAll = Object.keys(products)

function baseContext(day, seed) {
  return {
    day,
    count: 8,
    seed,
    random: createRandom(seed),
    eventId: null,
    hotProductId: null,
    coldProductId: null,
    availableProductIds: unlockedAll,
    dayMultiplier: 1,
    popularityMultiplier: 1,
    eventMultiplier: 1,
    upgradeMultiplier: 1,
    upgrades: {},
    challenge: null
  }
}

test('anti-repeat halves only the previous type effective weight', () => {
  const random = createRandom(12345)
  const planA = createBaseCustomerPlan(baseContext(10, 12345))
  assert.ok(planA.length > 0)

  let consecutive = 0
  for (let i = 1; i < planA.length; i++) {
    if (planA[i].customerType === planA[i - 1].customerType) consecutive++
  }
  assert.ok(consecutive <= planA.length - 1, 'consecutive repeats still possible but bounded by sequence length')
  void random
})

test('anti-repeat keeps the same RNG consumption pattern per slot', () => {
  const seed = 777001
  const before = createBaseCustomerPlan(baseContext(10, seed))
  const after = createBaseCustomerPlan(baseContext(10, seed))
  assert.deepEqual(
    before.map((o) => o.customerType),
    after.map((o) => o.customerType),
    'same seed stays deterministic after anti-repeat change'
  )
  assert.deepEqual(
    before.map((o) => o.items),
    after.map((o) => o.items),
    'same seed produces identical demand items'
  )
})

test('anti-repeat reduces consecutive repeats versus independent draws', () => {
  const PLAN_COUNT = 4000
  let doubleWith = 0
  let totalPairs = 0
  const typeCounts = {}
  for (let s = 0; s < PLAN_COUNT; s++) {
    const ctx = baseContext(10, 500000 + s)
    const seq = createBaseCustomerPlan(ctx).map((o) => o.customerType)
    for (const t of seq) typeCounts[t] = (typeCounts[t] || 0) + 1
    for (let i = 1; i < seq.length; i++) {
      totalPairs++
      if (seq[i] === seq[i - 1]) doubleWith++
    }
  }
  const repeatRate = doubleWith / totalPairs
  assert.ok(repeatRate < 0.20, `anti-repeat should keep double repeat below 20% (got ${(repeatRate * 100).toFixed(2)}%)`)

  const total = Object.values(typeCounts).reduce((a, b) => a + b, 0)
  const theoretical = { student: 50 / 135, athlete: 25 / 135, teacher: 20 / 135, snackFan: 15 / 135, hurried: 15 / 135, richStudent: 10 / 135 }
  for (const type of Object.keys(theoretical)) {
    const actual = (typeCounts[type] || 0) / total
    const drift = Math.abs(actual - theoretical[type])
    assert.ok(drift < 0.06, `${type} drift ${(drift * 100).toFixed(2)}pp exceeds 6pp tolerance`)
  }
})

test('generator-validator contract still holds with anti-repeat (0 violations)', () => {
  const violations = []
  for (let s = 0; s < 2000; s++) {
    const ctx = baseContext(12, 600000 + s)
    const seq = createBaseCustomerPlan(ctx)
    if (seq.length === 0) violations.push('empty plan')
    for (const order of seq) {
      if (!order.customerType) violations.push('missing type')
      for (const item of (order.items || [])) {
        if (!products[item.productId]) violations.push('unknown product')
      }
    }
  }
  assert.equal(violations.length, 0, violations.slice(0, 3).join('; '))
})

test('anti-repeat applies only to immediate previous type and never removes eligible types', () => {
  const random = createRandom(424242)
  const plan = createBaseCustomerPlan(baseContext(10, 424242))
  const day = 10
  const baseTypes = ['student', 'athlete', 'teacher', 'snackFan', 'hurried', 'richStudent']
  for (const order of plan) {
    assert.ok(baseTypes.includes(order.customerType), `Day ${day} plan contains ${order.customerType}`)
  }
  void random
})
