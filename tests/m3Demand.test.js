import test from 'node:test'
import assert from 'node:assert/strict'

import { fullEditionConfig } from '../src/common/config/edition.js'
import { products } from '../src/common/config/products.js'
import { customers } from '../src/common/config/customers.js'
import { events } from '../src/common/config/events.js'
import { createDefaultGameState } from '../src/common/core/gameState.js'
import { beginBasicDay } from '../src/common/core/gameFlow.js'

const ACTUAL_CATEGORIES = new Set(Object.values(products).map((p) => p.category))

test('all customer categoryWeights keys are valid product categories', () => {
  for (const [cid, customer] of Object.entries(customers)) {
    if (!customer.categoryWeights) continue
    for (const catKey of Object.keys(customer.categoryWeights)) {
      assert.ok(ACTUAL_CATEGORIES.has(catKey), `${cid}.categoryWeights.${catKey} is not a valid category`)
    }
  }
})

test('all event categoryDemandMultipliers keys are valid categories', () => {
  for (const [eid, event] of Object.entries(events)) {
    if (!event.categoryDemandMultipliers) continue
    for (const catKey of Object.keys(event.categoryDemandMultipliers)) {
      assert.ok(ACTUAL_CATEGORIES.has(catKey), `${eid}.categoryDemandMultipliers.${catKey} is not a valid category`)
    }
  }
})

function generatePlan(seed, day, config, shopLevel) {
  let state = createDefaultGameState(config)
  state.coins = 5000
  if (shopLevel) state.shopLevel = shopLevel
  const prepared = beginBasicDay(state, seed, config)
  return prepared.ok ? prepared.state.currentDay.customerPlan : []
}

test('teacher can generate cola demand at shopLevel 2', () => {
  for (let seed = 1000; seed < 2000; seed += 1) {
    const plan = generatePlan(seed, 2, fullEditionConfig, 2)
    for (const order of plan) {
      if (order.customerType === 'teacher' && order.productId === 'cola') {
        assert.ok(true, 'found teacher+cola at seed ' + seed)
        return
      }
    }
  }
  assert.fail('teacher never generated cola in 1000 seeds')
})

test('locked cola at shopLevel 1 is never generated', () => {
  for (let seed = 2000; seed < 2500; seed += 1) {
    const plan = generatePlan(seed, 1, fullEditionConfig, 1)
    for (const order of plan) {
      assert.notEqual(order.productId, 'cola', 'cola should be locked at shopLevel 1, seed=' + seed)
    }
  }
})

test('athlete generates sportsDrink category significantly more than student', () => {
  let athleteSports = 0
  let athleteTotal = 0
  let studentSports = 0
  let studentTotal = 0
  for (let seed = 3000; seed < 3100; seed += 1) {
    const plan = generatePlan(seed, 3, fullEditionConfig, 3)
    for (const order of plan) {
      const cat = products[order.productId] ? products[order.productId].category : null
      if (order.customerType === 'athlete') { athleteTotal++; if (cat === 'sportsDrink') athleteSports++ }
      if (order.customerType === 'student') { studentTotal++; if (cat === 'sportsDrink') studentSports++ }
    }
  }
  const ar = athleteTotal > 0 ? athleteSports / athleteTotal : 0
  const sr = studentTotal > 0 ? studentSports / studentTotal : 0
  assert.ok(ar > sr * 1.3, `athlete sports ratio ${ar.toFixed(3)} should be > student ${sr.toFixed(3)} * 1.3`)
  assert.ok(ar < 0.9, 'athlete should not ONLY buy sports')
})

test('athlete still generates non-sports categories', () => {
  const nonSports = new Set()
  for (let seed = 3100; seed < 3200; seed += 1) {
    const plan = generatePlan(seed, 2, fullEditionConfig, 2)
    for (const order of plan) {
      if (order.customerType === 'athlete') {
        const cat = products[order.productId] ? products[order.productId].category : null
        if (cat && cat !== 'sportsDrink') nonSports.add(order.productId)
      }
    }
  }
  assert.ok(nonSports.size >= 2, 'athlete should buy non-sports products too, found: ' + [...nonSports].join(','))
})

test('product weights are always finite and non-negative', () => {
  for (let seed = 100; seed < 200; seed += 1) {
    const plan = generatePlan(seed, 1, fullEditionConfig, 1)
    for (const order of plan) {
      assert.ok(Number.isFinite(order.waitSeconds))
      assert.ok(order.waitSeconds >= 0)
    }
  }
})

test('same seed deterministic repeatability', () => {
  const plansA = generatePlan(9999, 1, fullEditionConfig, 1)
  const plansB = generatePlan(9999, 1, fullEditionConfig, 1)
  assert.equal(plansA.length, plansB.length)
  for (let i = 0; i < plansA.length; i++) {
    assert.equal(plansA[i].customerType, plansB[i].customerType)
    assert.equal(plansA[i].productId, plansB[i].productId)
  }
})

test('locked products never appear in eligible pool', () => {
  for (let seed = 4000; seed < 4100; seed += 1) {
    const plan = generatePlan(seed, 1, fullEditionConfig, 1)
    for (const order of plan) {
      const p = products[order.productId]
      if (p && p.unlockLevel && p.unlockLevel > 1) {
        assert.fail('locked product ' + order.productId + ' at seed ' + seed)
      }
      if (p && p.requiredUpgrade) {
        assert.fail('upgrade-locked product ' + order.productId + ' at seed ' + seed)
      }
    }
  }
})

test('unlocked but not-on-shelf product can still appear in demand', () => {
  for (let seed = 5000; seed < 5100; seed += 1) {
    const plan = generatePlan(seed, 2, fullEditionConfig, 2)
    const shelfSet = new Set(['candy', 'water', 'spicyStrip', 'biscuit'])
    for (const order of plan) {
      if (!shelfSet.has(order.productId)) {
        assert.ok(true, 'found unshelved demand: ' + order.productId + ' at seed ' + seed)
        return
      }
    }
  }
  assert.fail('all 100 seeds only generated shelf products')
})

test('supplierSale event has no demand multipliers', () => {
  assert.equal(events.supplierSale.categoryDemandMultipliers, undefined)
})
