import test from 'node:test'
import assert from 'node:assert/strict'

import { customers } from '../src/common/config/customers.js'
import { fullEditionConfig } from '../src/common/config/edition.js'
import { products } from '../src/common/config/products.js'
import { generateDayContent } from '../src/common/core/dayGenerator.js'
import { getUnlockedProductIds } from '../src/common/core/editionEngine.js'
import { createDefaultGameState } from '../src/common/core/gameState.js'
import { validateCustomerPlan } from '../src/common/core/customerPlanValidator.js'

const CRITICAL_DAYS = [1, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30]
const PLANS_PER_DAY = 1000
const ALL_DAYS = Array.from({ length: 30 }, (_, index) => index + 1)
const NON_CRITICAL_PLANS_PER_DAY = 100

function getShopLevel(day) {
  if (day >= 12) return 5
  if (day >= 10) return 4
  if (day >= 8) return 3
  if (day >= 4) return 2
  return 1
}

function createProductionState(day, sample) {
  const state = createDefaultGameState(fullEditionConfig)
  state.day = day
  state.shopLevel = getShopLevel(day)
  state.storeExp = [0, 0, 60, 150, 300, 500][state.shopLevel] || 0
  state.upgrades.refrigerator = state.shopLevel >= 2 && sample % 2 === 0
  return state
}

function orderItems(order) {
  return Array.isArray(order.items) && order.items.length > 0
    ? order.items
    : [{ productId: order.productId, quantity: 1 }]
}

function increment(map, key, amount = 1) {
  map[key] = (map[key] || 0) + amount
}

function percent(value, total) {
  return Number((value / Math.max(1, total) * 100).toFixed(2))
}

test('canonical Day1-Day30 production plans satisfy the generator-validator contract', () => {
  const report = {
    totalPlans: 0,
    generatedCustomers: 0,
    productNotAllowed: 0,
    validationFailures: 0,
    safePreset: 0,
    retryAttempts: 0,
    byDay: {}
  }

  for (const day of ALL_DAYS) {
    const planCount = CRITICAL_DAYS.includes(day)
      ? PLANS_PER_DAY
      : NON_CRITICAL_PLANS_PER_DAY
    const dayStats = {
      plans: 0,
      retryAttempts: 0,
      safePreset: 0,
      customerTypes: {},
      categories: {},
      products: {},
      plansWithSnackFan: 0,
      plansWithNewCustomer: 0
    }

    for (let sample = 1; sample <= planCount; sample += 1) {
      const state = createProductionState(day, sample)
      const initialSeed = (day * 1000003 + sample * 7919) >>> 0
      const generated = generateDayContent({
        gameState: state,
        initialSeed,
        editionConfig: fullEditionConfig
      })

      report.totalPlans += 1
      dayStats.plans += 1
      if (!generated.ok) {
        report.validationFailures += 1
        continue
      }

      const plan = generated.dayState.customerPlan
      const availableProductIds = getUnlockedProductIds(
        fullEditionConfig,
        state.upgrades,
        state.shopLevel
      )
      const validation = validateCustomerPlan(plan, {
        day,
        editionConfig: fullEditionConfig,
        availableProductIds,
        upgrades: state.upgrades,
        challengeId: generated.dayState.challengeId,
        previousChallengeIds: []
      })
      if (!validation.ok) report.validationFailures += 1

      const attempt = Number(generated.dayState.generation.attempt) || 0
      report.retryAttempts += attempt
      dayStats.retryAttempts += attempt
      if (generated.usedSafePreset) {
        report.safePreset += 1
        dayStats.safePreset += 1
      }

      const types = new Set()
      for (const order of plan) {
        report.generatedCustomers += 1
        types.add(order.customerType)
        increment(dayStats.customerTypes, order.customerType)
        const allowedProducts = customers[order.customerType] && customers[order.customerType].allowedProducts
        for (const item of orderItems(order)) {
          if (Array.isArray(allowedProducts) && !allowedProducts.includes(item.productId)) {
            report.productNotAllowed += 1
          }
          increment(dayStats.products, item.productId, Number(item.quantity) || 1)
          increment(dayStats.categories, products[item.productId].category, Number(item.quantity) || 1)
        }
      }
      if (types.has('snackFan')) dayStats.plansWithSnackFan += 1
      if (['snackFan', 'hurried', 'richStudent'].some((type) => types.has(type))) {
        dayStats.plansWithNewCustomer += 1
      }
    }

    report.byDay[day] = {
      ...dayStats,
      safePresetRate: percent(dayStats.safePreset, dayStats.plans),
      snackFanPlanRate: percent(dayStats.plansWithSnackFan, dayStats.plans),
      newCustomerPlanRate: percent(dayStats.plansWithNewCustomer, dayStats.plans)
    }
  }

  const summary = {
    totalPlans: report.totalPlans,
    generatedCustomers: report.generatedCustomers,
    productNotAllowed: report.productNotAllowed,
    validationFailures: report.validationFailures,
    safePreset: report.safePreset,
    retryAttempts: report.retryAttempts,
    coveredDays: Object.keys(report.byDay).length,
    byDay: Object.fromEntries(CRITICAL_DAYS.map((day) => [day, {
      safePresetRate: report.byDay[day].safePresetRate,
      retryAttempts: report.byDay[day].retryAttempts,
      snackFanPlanRate: report.byDay[day].snackFanPlanRate,
      newCustomerPlanRate: report.byDay[day].newCustomerPlanRate
    }]))
  }
  console.log(`CUSTOMER_PROGRESSION_CONTRACT ${JSON.stringify(summary)}`)
  assert.ok(report.generatedCustomers >= 10000)
  assert.equal(Object.keys(report.byDay).length, 30)
  assert.equal(report.productNotAllowed, 0)
  assert.equal(report.validationFailures, 0)
  assert.equal(report.safePreset, 0)
  assert.ok(report.byDay[6].plansWithSnackFan > 0)
  assert.ok(report.byDay[8].customerTypes.hurried > 0)
  assert.ok(report.byDay[10].customerTypes.richStudent > 0)
})

test('Day12 production demand retains advanced legal products across 1500 plans', () => {
  const stats = {
    plans: 1500,
    safePreset: 0,
    validationFailures: 0,
    plansWithNewCustomer: 0,
    customerTypes: {},
    categories: {},
    products: {}
  }

  for (let sample = 1; sample <= stats.plans; sample += 1) {
    const state = createProductionState(12, sample)
    const generated = generateDayContent({
      gameState: state,
      initialSeed: (12000019 + sample * 104729) >>> 0,
      editionConfig: fullEditionConfig
    })
    if (!generated.ok) {
      stats.validationFailures += 1
      continue
    }
    if (generated.usedSafePreset) stats.safePreset += 1
    const types = new Set()
    for (const order of generated.dayState.customerPlan) {
      types.add(order.customerType)
      increment(stats.customerTypes, order.customerType)
      for (const item of orderItems(order)) {
        increment(stats.products, item.productId, Number(item.quantity) || 1)
        increment(stats.categories, products[item.productId].category, Number(item.quantity) || 1)
      }
    }
    if (['snackFan', 'hurried', 'richStudent'].some((type) => types.has(type))) {
      stats.plansWithNewCustomer += 1
    }
  }

  stats.newCustomerPlanRate = percent(stats.plansWithNewCustomer, stats.plans)
  console.log(`DAY12_CUSTOMER_DEMAND_DISTRIBUTION ${JSON.stringify(stats)}`)
  assert.equal(stats.validationFailures, 0)
  assert.equal(stats.safePreset, 0)
  for (const productId of [
    'bread', 'cola', 'biscuit', 'sportsDrink', 'stationery',
    'energyDrink', 'noodles', 'smallToy', 'chocolate', 'limitedSnack'
  ]) {
    assert.ok(stats.products[productId] > 0, `${productId} should appear in Day12 demand`)
  }
})
