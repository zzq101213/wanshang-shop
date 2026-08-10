import { clamp } from '../utils/clamp.js'
import { balanceConfig } from '../config/balance.js'
import { editionConfig as defaultEditionConfig } from '../config/edition.js'
import { create as createRandom } from '../services/randomService.js'
import { createDefaultDayState } from './gameState.js'
import { createBaseCustomerPlan, getCustomerWaitSeconds } from './customerGenerator.js'
import { getEligibleChallengeIds } from './challengeEngine.js'
import { validateCustomerPlan } from './customerPlanValidator.js'
import { events } from '../config/events.js'
import { challenges } from '../config/challenges.js'
import { customers } from '../config/customers.js'
import { getUnlockedProductIds, resolveEditionConfig } from './editionEngine.js'

export function getDayMultiplier(day, editionConfig) {
  const edition = editionConfig ? resolveEditionConfig(editionConfig) : null
  const multipliers = edition && edition.dayMultipliers
    ? edition.dayMultipliers
    : balanceConfig.dayMultipliers
  return Number(multipliers[Number(day)]) || 1
}

export function getPopularityMultiplier(popularity) {
  const value = clamp(popularity, 0, 100)
  const band = balanceConfig.popularityMultipliers.find((item) => value >= item.min)
  return band ? band.multiplier : 1
}

export function getEventSpawnMultiplier(eventId) {
  return Number(events[eventId] && events[eventId].spawnIntervalMultiplier) || 1
}

export function getCustomerSpawnIntervalSeconds(context) {
  return clamp(
    Number(context.baseIntervalSeconds) *
      Number(context.dayMultiplier) *
      Number(context.popularityMultiplier) *
      Number(context.eventMultiplier) *
      Number(context.upgradeMultiplier),
    balanceConfig.spawnIntervalLimits[0],
    balanceConfig.spawnIntervalLimits[1]
  )
}

export function estimateCustomerCount(context) {
  const durationSeconds = Math.max(1, Number(context.businessDurationSeconds) || 45)
  const averageBaseInterval = (
    balanceConfig.baseSpawnIntervalSeconds[0] +
    balanceConfig.baseSpawnIntervalSeconds[1]
  ) / 2
  const adjustedInterval = clamp(
    averageBaseInterval *
      context.dayMultiplier *
      context.popularityMultiplier *
      context.eventMultiplier *
      context.upgradeMultiplier,
    balanceConfig.spawnIntervalLimits[0],
    balanceConfig.spawnIntervalLimits[1]
  )
  const availableSeconds = Math.max(0, durationSeconds - 1)
  return Math.max(1, Math.floor(availableSeconds / adjustedInterval))
}

export function selectEvent(context) {
  const previous = context.previousEventIds || []
  const availableEventIds = (context.availableEventIds || []).filter((eventId) => (
    Number(events[eventId] && events[eventId].minDay) || 1) <= Number(context.day)
  )
  const excluded = Number(context.day) === 3
    ? previous
    : previous.slice(Math.max(0, previous.length - 1))
  const candidates = availableEventIds.filter((eventId) => !excluded.includes(eventId))
  return context.random.pick(candidates.length > 0 ? candidates : availableEventIds)
}

export function selectProductHeat(context) {
  if (Number(context.day) === 1) {
    return { hotProductId: null, coldProductId: null }
  }
  const excludedProductId = events[context.eventId]
    ? events[context.eventId].heatExcludedProductId || null
    : null
  const candidates = context.availableProductIds.filter((productId) => productId !== excludedProductId)
  if (candidates.length < 2) return { hotProductId: null, coldProductId: null }
  const hotProductId = context.random.pick(candidates)
  const coldProductId = context.random.pick(candidates.filter((productId) => productId !== hotProductId))
  return { hotProductId, coldProductId }
}

export function deriveRetrySeed(initialSeed, attempt) {
  return (Number(initialSeed) + Number(attempt) * balanceConfig.retrySeedStep) >>> 0
}

/**
 * Returns the configured special orders for a day. The edition owns the
 * schedule so the shared generator never has to fork trial/full behavior.
 */
export function getSpecialOrderRequirements(day, editionConfig = defaultEditionConfig) {
  const edition = resolveEditionConfig(editionConfig)
  const schedule = edition.specialOrders || {}
  const dayNumber = Number(day)
  const mysteriousDays = Array.isArray(schedule.mysteriousDays) ? schedule.mysteriousDays : []
  const emergencyDays = Array.isArray(schedule.emergencyDays) ? schedule.emergencyDays : []
  return {
    mysteriousCount: mysteriousDays.includes(dayNumber) ? 1 : 0,
    emergencyCount: emergencyDays.includes(dayNumber) ? 1 : 0
  }
}

function canCustomerRequestProduct(customerType, productId) {
  const customer = customers[customerType]
  if (!customer) return false
  return !Array.isArray(customer.allowedProducts) || customer.allowedProducts.includes(productId)
}

/**
 * Applies only configuration-declared guarantees. A guarantee never awards a
 * challenge; it merely makes the target possible before special orders are
 * inserted into the frozen daily plan.
 */
export function applyChallengeGuarantee(plan, challengeId, context = {}) {
  const challenge = challenges[challengeId]
  if (!challenge) return { ok: true, value: plan.map((order) => ({ ...order })) }
  const next = plan.map((order) => ({ ...order }))
  const requiredCustomerCount = Math.max(0, Math.floor(Number(challenge.requiredCustomerCount) || 0))
  const requiredCustomerType = challenge.requiredCustomerType

  if (requiredCustomerCount > 0) {
    if (!customers[requiredCustomerType] || next.length < requiredCustomerCount) {
      return {
        ok: false,
        code: 'CHALLENGE_GUARANTEE_FAILED',
        message: '挑战顾客保底不足'
      }
    }
    for (let index = 0; index < requiredCustomerCount; index += 1) {
      next[index] = {
        ...next[index],
        customerType: requiredCustomerType,
        waitSeconds: getCustomerWaitSeconds(requiredCustomerType, {
          day: context.day,
          eventId: context.eventId,
          isEmergency: false,
          upgrades: context.upgrades
        }),
        challengeGuaranteed: true
      }
    }
  }

  const targetProductSales = Math.max(0, Math.floor(Number(challenge.targetProductSales) || 0))
  if (targetProductSales > 0) {
    const productId = challenge.productId
    const candidates = next.filter((order) => canCustomerRequestProduct(order.customerType, productId))
    if (!productId || candidates.length < targetProductSales) {
      return {
        ok: false,
        code: 'CHALLENGE_GUARANTEE_FAILED',
        message: '挑战商品保底不足'
      }
    }
    for (let index = 0; index < targetProductSales; index += 1) {
      const targetIndex = candidates[index].index
      next[targetIndex] = {
        ...next[targetIndex],
        productId,
        challengeGuaranteed: true
      }
    }
  }

  return { ok: true, value: next }
}

function getSpecialCandidates(plan, predicate) {
  return plan
    .filter((order, index) => order.challengeGuaranteed !== true && predicate(order, index))
    .map((order) => order.index)
}

function applySpecialOrders(plan, context) {
  const requirements = getSpecialOrderRequirements(context.day, context.editionConfig)
  if (requirements.mysteriousCount === 0 && requirements.emergencyCount === 0) {
    return { ok: true, value: plan }
  }

  const next = plan.map((order) => ({ ...order }))
  const halfway = Math.floor(next.length / 2)
  let emergencyIndex = null

  if (requirements.emergencyCount > 0) {
    const emergencyCandidates = getSpecialCandidates(next, (order, index) => (
      index >= halfway && ['student', 'athlete', 'teacher'].includes(order.customerType)
    ))
    if (emergencyCandidates.length < requirements.emergencyCount) {
      return { ok: false, code: 'SPECIAL_ORDER_PLACEMENT_FAILED', message: '紧急订单位置不足' }
    }
    emergencyIndex = context.random.pick(emergencyCandidates)
    next[emergencyIndex] = {
      ...next[emergencyIndex],
      isEmergency: true,
      waitSeconds: getCustomerWaitSeconds(next[emergencyIndex].customerType, {
        day: context.day,
        eventId: context.eventId,
        isEmergency: true,
        upgrades: context.upgrades
      })
    }
  }

  if (requirements.mysteriousCount > 0) {
    const mysteriousCandidates = getSpecialCandidates(next, (order, index) => (
      index !== emergencyIndex && (emergencyIndex === null || Math.abs(index - emergencyIndex) > 1)
    ))
    if (mysteriousCandidates.length < requirements.mysteriousCount) {
      return { ok: false, code: 'SPECIAL_ORDER_PLACEMENT_FAILED', message: '神秘顾客位置不足' }
    }
    const mysteriousIndex = context.random.pick(mysteriousCandidates)
    next[mysteriousIndex] = {
      ...next[mysteriousIndex],
      customerType: 'mysterious',
      isMysterious: true,
      isEmergency: false,
      waitSeconds: getCustomerWaitSeconds('mysterious', {
        day: context.day,
        eventId: context.eventId,
        isEmergency: false,
        upgrades: context.upgrades
      })
    }
  }

  return { ok: true, value: next }
}

function applySafeSpecialOrders(plan, day, context) {
  const requirements = getSpecialOrderRequirements(day, context.editionConfig)
  const next = plan.map((order) => ({ ...order }))
  const mysteriousIndex = requirements.mysteriousCount > 0 ? 2 : null
  const emergencyIndex = requirements.emergencyCount > 0 ? 5 : null

  if (mysteriousIndex !== null) {
    next[mysteriousIndex] = {
      ...next[mysteriousIndex],
      customerType: 'mysterious',
      isMysterious: true,
      isEmergency: false,
      waitSeconds: getCustomerWaitSeconds('mysterious', {
        day,
        eventId: context.eventId,
        isEmergency: false,
        upgrades: context.upgrades
      })
    }
  }
  if (emergencyIndex !== null) {
    next[emergencyIndex] = {
      ...next[emergencyIndex],
      isEmergency: true,
      waitSeconds: getCustomerWaitSeconds(next[emergencyIndex].customerType, {
        day,
        eventId: context.eventId,
        isEmergency: true,
        upgrades: context.upgrades
      })
    }
  }
  return next
}

export function createSafeCustomerPlan(day, context = {}) {
  const productIds = ['candy', 'water', 'spicyStrip']
  const plan = []
  for (let index = 0; index < 8; index += 1) {
    plan.push({
      index,
      customerType: 'student',
      productId: productIds[index % productIds.length],
      isEmergency: false,
      isMysterious: false,
      baseSpawnDelayMs: index === 0 ? 1000 : 5000,
      waitSeconds: getCustomerWaitSeconds('student', {
        day,
        eventId: context.eventId,
        upgrades: context.upgrades
      }),
      preventTimeout: Number(day) === 1 && index < 2
    })
  }
  return applySafeSpecialOrders(plan, day, {
    ...context,
    editionConfig: context.editionConfig || defaultEditionConfig
  })
}

function chooseSafeChallengeId(day, edition, state) {
  if (Number(day) === 1) return null
  const previousChallengeIds = (state.dayHistory || []).map((item) => item.challengeId).filter(Boolean)
  const eligible = getEligibleChallengeIds({
    day,
    customerEstimate: 8,
    previousChallengeIds,
    availableChallengeIds: edition.availableChallenges,
    availableProductIds: getUnlockedProductIds(edition, state.upgrades, state.shopLevel)
  })
  if (eligible.includes('stockMaster')) return 'stockMaster'
  return eligible[0] || null
}

function populateDayState(dayState, generated) {
  dayState.eventId = generated.eventId
  dayState.hotProductId = generated.hotProductId
  dayState.coldProductId = generated.coldProductId
  dayState.challengeId = generated.challengeId
  dayState.customerPlan = generated.customerPlan
  dayState.mysteriousCustomerIndex = generated.customerPlan.findIndex((order) => order.isMysterious)
  if (dayState.mysteriousCustomerIndex < 0) dayState.mysteriousCustomerIndex = null
  dayState.emergencyCustomerIndexes = generated.customerPlan
    .filter((order) => order.isEmergency)
    .map((order) => order.index)
}

function generateAttempt(context, attempt) {
  const trace = []
  trace.push('VALIDATE_DAY')
  const state = context.gameState
  const edition = resolveEditionConfig(context.editionConfig)
  if (!state || state.day < 1 || state.day > edition.maxDay) {
    return { ok: false, errors: [{ code: 'INVALID_DAY', message: '营业日无效' }], trace }
  }

  trace.push('CREATE_SEED')
  const seed = attempt === 0
    ? Number(context.initialSeed) >>> 0
    : deriveRetrySeed(context.initialSeed, attempt)
  const random = createRandom(seed)
  if (!random.ok) return { ok: false, errors: [random], trace }

  trace.push('SELECT_EVENT')
  const previousDays = state.dayHistory || []
  const eventId = selectEvent({
    day: state.day,
    previousEventIds: previousDays.map((item) => item.eventId),
    availableEventIds: edition.availableEvents,
    random
  })

  trace.push('RESOLVE_PRODUCTS')
  const availableProductIds = getUnlockedProductIds(edition, state.upgrades, state.shopLevel)

  trace.push('SELECT_HEAT')
  const heat = selectProductHeat({
    day: state.day,
    eventId,
    availableProductIds,
    random
  })

  const dayMultiplier = getDayMultiplier(state.day, edition)
  const popularityMultiplier = getPopularityMultiplier(state.popularity)
  const eventMultiplier = getEventSpawnMultiplier(eventId)
  const upgradeMultiplier = state.upgrades.newSign ? 0.85 : 1

  trace.push('ESTIMATE_CUSTOMERS')
  const customerEstimate = estimateCustomerCount({
    businessDurationSeconds: balanceConfig.businessDurationSeconds,
    dayMultiplier,
    popularityMultiplier,
    eventMultiplier,
    upgradeMultiplier
  })

  trace.push('FILTER_CHALLENGES')
  const eligibleChallenges = getEligibleChallengeIds({
    day: state.day,
    customerEstimate,
    previousChallengeIds: previousDays.map((item) => item.challengeId).filter(Boolean),
    availableChallengeIds: edition.availableChallenges,
    availableProductIds
  })

  trace.push('SELECT_CHALLENGE')
  const challengeId = state.day === 1 ? null : random.pick(eligibleChallenges)
  const challenge = challengeId ? challenges[challengeId] : null
  const minimumCustomerCount = Math.max(1, Math.floor(Number(challenge && challenge.minCustomerCount) || 1))

  trace.push('GENERATE_BASE_PLAN')
  let customerPlan = createBaseCustomerPlan({
    day: state.day,
    count: Math.max(customerEstimate, minimumCustomerCount),
    seed: Number(context.initialSeed) >>> 0,
    random,
    eventId,
    hotProductId: heat.hotProductId,
    coldProductId: heat.coldProductId,
    availableProductIds,
    dayMultiplier,
    popularityMultiplier,
    eventMultiplier,
    upgradeMultiplier,
    upgrades: state.upgrades,
    challenge
  })

  trace.push('APPLY_CHALLENGE_GUARANTEE')
  const guarantee = applyChallengeGuarantee(customerPlan, challengeId, {
    day: state.day,
    eventId,
    upgrades: state.upgrades
  })
  if (!guarantee.ok) return { ok: false, errors: [guarantee], trace }
  customerPlan = guarantee.value

  trace.push('APPLY_SPECIAL_ORDERS')
  const specials = applySpecialOrders(customerPlan, {
    day: state.day,
    eventId,
    random,
    upgrades: state.upgrades,
    editionConfig: edition
  })
  if (!specials.ok) return { ok: false, errors: [specials], trace }
  customerPlan = specials.value

  trace.push('VALIDATE_PLAN')
  const validation = context.validatePlan(customerPlan, {
    day: state.day,
    editionConfig: edition,
    availableProductIds,
    upgrades: state.upgrades,
    challengeId,
    previousChallengeIds: previousDays.map((item) => item.challengeId).filter(Boolean)
  })
  if (!validation.ok) return { ok: false, errors: validation.errors, trace }

  const dayState = createDefaultDayState(state.day)
  dayState.generation = {
    initialSeed: Number(context.initialSeed) >>> 0,
    finalSeed: random.getSeed(),
    attempt,
    usedSafePreset: false
  }
  populateDayState(dayState, { eventId, ...heat, challengeId, customerPlan })
  trace.push('READY_FOR_SAVE')
  return { ok: true, dayState, trace }
}

export function generateDayContent(options) {
  const context = {
    gameState: options.gameState,
    initialSeed: options.initialSeed,
    editionConfig: options.editionConfig,
    validatePlan: options.validatePlan || validateCustomerPlan
  }
  let lastFailure = null
  for (let attempt = 0; attempt <= 3; attempt += 1) {
    const result = generateAttempt(context, attempt)
    if (result.ok) return { ...result, usedSafePreset: false }
    lastFailure = result
  }

  const state = context.gameState
  const day = state.day
  const edition = resolveEditionConfig(context.editionConfig)
  const challengeId = chooseSafeChallengeId(day, edition, state)
  let customerPlan = createSafeCustomerPlan(day, {
    eventId: 'supplierSale',
    upgrades: state.upgrades,
    editionConfig: edition
  })
  const guarantee = applyChallengeGuarantee(customerPlan, challengeId, {
    day,
    eventId: 'supplierSale',
    upgrades: state.upgrades
  })
  if (!guarantee.ok) {
    return { ok: false, errors: [guarantee], trace: [...(lastFailure ? lastFailure.trace : []), 'SAFE_PRESET'] }
  }
  customerPlan = guarantee.value
  const safeValidation = validateCustomerPlan(customerPlan, {
    day,
    editionConfig: edition,
    availableProductIds: getUnlockedProductIds(edition, state.upgrades, state.shopLevel),
    upgrades: state.upgrades,
    challengeId,
    previousChallengeIds: (state.dayHistory || []).map((item) => item.challengeId).filter(Boolean)
  })
  if (!safeValidation.ok) {
    return { ok: false, errors: safeValidation.errors, trace: [...(lastFailure ? lastFailure.trace : []), 'SAFE_PRESET'] }
  }

  const dayState = createDefaultDayState(day)
  dayState.generation = {
    initialSeed: Number(context.initialSeed) >>> 0,
    finalSeed: deriveRetrySeed(context.initialSeed, 3),
    attempt: 3,
    usedSafePreset: true
  }
  populateDayState(dayState, {
    eventId: 'supplierSale',
    hotProductId: null,
    coldProductId: null,
    challengeId,
    customerPlan
  })
  return {
    ok: true,
    dayState,
    usedSafePreset: true,
    generationErrors: lastFailure ? lastFailure.errors : [],
    trace: [...(lastFailure ? lastFailure.trace : []), 'SAFE_PRESET', 'READY_FOR_SAVE']
  }
}
