import test from 'node:test'
import assert from 'node:assert/strict'

import { validateCustomerPlan } from '../src/common/core/customerPlanValidator.js'
import { createSafeCustomerPlan } from '../src/common/core/dayGenerator.js'
import { editionConfig } from '../src/common/config/edition.js'

test('safe day-three plan satisfies all special-order constraints', () => {
  const plan = createSafeCustomerPlan(3)
  const result = validateCustomerPlan(plan, {
    day: 3,
    editionConfig,
    challengeId: 'stockMaster'
  })

  assert.equal(result.ok, true)
  assert.equal(plan.filter((order) => order.isMysterious).length, 1)
  assert.equal(plan.filter((order) => order.isEmergency).length, 1)
})

test('validator returns all errors for soda, bad indexes and adjacent specials', () => {
  const plan = createSafeCustomerPlan(3)
  plan[0].index = 4
  plan[2].productId = 'soda'
  plan[3].isEmergency = true
  const result = validateCustomerPlan(plan, {
    day: 3,
    editionConfig,
    challengeId: 'goldService'
  })

  assert.equal(result.ok, false)
  assert.ok(result.errors.length >= 3)
  assert.ok(result.errors.some((error) => error.code === 'INVALID_CUSTOMER_INDEX'))
  assert.ok(result.errors.some((error) => error.code === 'TRIAL_SODA_ORDER'))
  assert.ok(result.errors.some((error) => error.code === 'INVALID_EMERGENCY_COUNT'))
})
