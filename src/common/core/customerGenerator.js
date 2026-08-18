import { products } from '../config/products.js'
import { customers } from '../config/customers.js'
import { clamp } from '../utils/clamp.js'
import { events } from '../config/events.js'
import { balanceConfig } from '../config/balance.js'
import { upgrades } from '../config/upgrades.js'
import { getEligibleProductIds, pickDemandProduct, pickOrderSize, getDailyFocusMultipliers } from './demandEngine.js'

export function getCustomerWaitSeconds(customerType, context = {}) {
  const customer = customers[customerType]
  if (!customer) return 2
  let base = context.isEmergency
    ? balanceConfig.emergencyWaitSeconds
    : (customer.baseWaitSeconds * (customer.patience || 1))
  const dayBonus = Number(context.day) === 1 ? balanceConfig.firstDayWaitBonus : 0
  const eventBonus = Number(events[context.eventId] && events[context.eventId].waitSecondsBonus) || 0
  const upgradeBonus = context.upgrades && context.upgrades.fastCheckout === true
    ? Number(upgrades.fastCheckout.waitSecondsBonus) || 0
    : 0
  return clamp(base + dayBonus + eventBonus + upgradeBonus, 3, 8)
}

function getCustomerWeight(customerType, eventId) {
  const customer = customers[customerType]
  if (!customer) return 0
  const multipliers = events[eventId] && events[eventId].customerWeightMultipliers
  return (customer.baseWeight || 0) * (Number(multipliers && multipliers[customerType]) || 1)
}

export function getCustomerProductCandidates(customerType, unlockedProductIds) {
  const eligibleIds = getEligibleProductIds(unlockedProductIds || [])
  const customer = customers[customerType]
  if (!customer) return []
  if (!Array.isArray(customer.allowedProducts)) return eligibleIds
  const allowed = new Set(customer.allowedProducts)
  return eligibleIds.filter((productId) => allowed.has(productId))
}

export function getSecondaryOrderStrategy(roll) {
  const value = Number(roll)
  if (value < 0.70) return 'REPEAT_ANCHOR'
  if (value < 0.90) return 'SAME_CATEGORY'
  return 'PREFERENCE'
}

export function createProductWeight(productId, context) {
  const product = products[productId]
  if (!product) return 0
  let weight = product.baseWeight
  const eventDemand = events[context.eventId] && events[context.eventId].productDemandMultipliers
  weight *= Number(eventDemand && eventDemand[productId]) || 1
  if (context.hotProductId === productId) weight *= balanceConfig.heatMultiplier
  if (context.coldProductId === productId) weight *= balanceConfig.coldMultiplier
  const preferred = customers[context.customerType] && customers[context.customerType].preferredProducts || []
  if (preferred.includes(productId)) weight *= balanceConfig.preferenceMultiplier
  const categoryWeights = customers[context.customerType] && customers[context.customerType].categoryWeights
  if (categoryWeights && product.category) {
    weight *= Number(categoryWeights[product.category]) || 1.0
  }
  const eventCat = events[context.eventId] && events[context.eventId].categoryDemandMultipliers
  if (eventCat && product.category) {
    weight *= Number(eventCat[product.category]) || 1.0
  }
  const challenge = context.challenge
  if (challenge && challenge.productId === productId) {
    weight *= Number(challenge.productDemandGuaranteeMultiplier) || 1
  }
  return weight
}

export function createBaseCustomerPlan(context) {
  const count = Math.max(1, Math.floor(Number(context.count) || 1))
  const eligibleIds = getEligibleProductIds(context.availableProductIds || [])
  const random = context.random
  const plan = []
  const demandCtx = { ...context, dailyFocusMultiplier: getDailyFocusMultipliers(context.day || 1, eligibleIds, context.eventId, context.seed) }
  let previousType = null

  for (let index = 0; index < count; index += 1) {
    const day = context.day || 1
    const weights = [
      { value: 'student', weight: getCustomerWeight('student', context.eventId) },
      { value: 'athlete', weight: getCustomerWeight('athlete', context.eventId) },
      { value: 'teacher', weight: getCustomerWeight('teacher', context.eventId) }
    ]
    if (day >= 6) weights.push({ value: 'snackFan', weight: getCustomerWeight('snackFan', context.eventId) })
    if (day >= 8) weights.push({ value: 'hurried', weight: getCustomerWeight('hurried', context.eventId) })
    if (day >= 10) weights.push({ value: 'richStudent', weight: getCustomerWeight('richStudent', context.eventId) })
    const legalWeights = weights.filter((item) => (
      getCustomerProductCandidates(item.value, eligibleIds).length > 0
    ))
    if (legalWeights.length === 0) return []
    const antiRepeatWeights = legalWeights.map((item) => (
      item.value === previousType ? { value: item.value, weight: item.weight * 0.5 } : item
    ))
    const customerPick = random.weightedPick(antiRepeatWeights)
    const customerType = customerPick && customerPick.ok ? customerPick.value : legalWeights[0].value
    previousType = customerType
    const customerEligibleIds = getCustomerProductCandidates(customerType, eligibleIds)
    if (customerEligibleIds.length === 0) return []

    const orderSize = pickOrderSize(day, random)
    const items = []
    let anchorProductId = null
    let anchorCategory = null
    for (let i = 0; i < orderSize; i++) {
      let productId
      if (i === 0) {
        productId = pickDemandProduct(customerEligibleIds, customerType, demandCtx, random)
        if (!productId) productId = random.pick(customerEligibleIds) || customerEligibleIds[0]
        anchorProductId = productId
        anchorCategory = products[productId] ? products[productId].category : null
      } else {
        const strategy = getSecondaryOrderStrategy(random.next())
        if (strategy === 'REPEAT_ANCHOR' && anchorProductId) {
          productId = anchorProductId
        } else if (strategy === 'SAME_CATEGORY' && anchorCategory) {
          const sameCat = customerEligibleIds.filter((pid) => products[pid] && products[pid].category === anchorCategory && pid !== anchorProductId)
          productId = sameCat.length > 0 ? random.pick(sameCat) : (anchorProductId || customerEligibleIds[0])
        } else {
          productId = pickDemandProduct(customerEligibleIds, customerType, demandCtx, random)
          if (!productId) productId = customerEligibleIds[0]
        }
      }
      if (!productId && anchorProductId) productId = anchorProductId
      if (!productId && customerEligibleIds.length > 0) productId = customerEligibleIds[0]
      if (productId) {
        const existing = items.find((it) => it.productId === productId)
        if (existing) { existing.quantity += 1 }
        else if (items.length >= 2) {
          const repeat = items[0].productId
          const exr = items.find((it) => it.productId === repeat)
          if (exr) exr.quantity += 1
          else items.push({ productId: repeat, quantity: 1 })
        }
        else { items.push({ productId, quantity: 1 }) }
      }
    }
    if (items.length === 0 && customerEligibleIds.length > 0) {
      items.push({ productId: customerEligibleIds[0], quantity: 1 })
    }

    plan.push({
      index,
      customerType,
      productId: items[0] ? items[0].productId : customerEligibleIds[0],
      items,
      isEmergency: false,
      isMysterious: false,
      baseSpawnDelayMs: index === 0 ? 1000 : Math.round(clamp(
        random.nextInt(balanceConfig.baseSpawnIntervalSeconds[0], balanceConfig.baseSpawnIntervalSeconds[1]) *
        (Number(context.dayMultiplier) || 1) * (Number(context.popularityMultiplier) || 1) *
        (Number(context.eventMultiplier) || 1) * (Number(context.upgradeMultiplier) || 1),
        balanceConfig.spawnIntervalLimits[0], balanceConfig.spawnIntervalLimits[1]
      ) * 1000),
      waitSeconds: getCustomerWaitSeconds(customerType, {
        day: context.day, eventId: context.eventId, isEmergency: false, upgrades: context.upgrades
      }),
      preventTimeout: Number(context.day) === 1 && index < 2
    })
  }
  return plan
}
