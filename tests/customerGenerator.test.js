import test from 'node:test'
import assert from 'node:assert/strict'

import { create as createRandom } from '../src/common/services/randomService.js'
import { createBaseCustomerPlan } from '../src/common/core/customerGenerator.js'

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
