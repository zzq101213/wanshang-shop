import { challenges } from '../config/challenges.js'
import { clamp } from '../utils/clamp.js'
import { ERROR_CODES } from '../../constants/errorCodes.js'

function getRequiredCustomerCount(challenge) {
  return Math.max(
    0,
    Math.floor(Number(challenge && challenge.minCustomerCount) || 0),
    Math.floor(Number(challenge && challenge.targetProductSales) || 0),
    Math.floor(Number(challenge && challenge.targetFastOrders) || 0),
    Math.floor(Number(challenge && challenge.targetSuccessfulOrders) || 0),
    Math.floor(Number(challenge && challenge.requiredCustomerCount) || 0)
  )
}

function getOutcomeProductId(outcome) {
  const changedProductIds = Object.keys(outcome && outcome.inventoryChange ? outcome.inventoryChange : {})
  return changedProductIds.length === 1 ? changedProductIds[0] : null
}

function hasConfiguredFailure(challenge, outcome) {
  return Array.isArray(challenge.failureResults) && challenge.failureResults.includes(outcome.result)
}

function getProductSales(dayState, productId) {
  if (dayState.productSales && Number.isFinite(dayState.productSales[productId])) {
    return dayState.productSales[productId]
  }
  return productId === 'candy' ? Number(dayState.candySold) || 0 : 0
}

export function getEligibleChallengeIds(context) {
  if (Number(context.day) === 1) return []
  const previous = context.previousChallengeIds || []
  const availableProductIds = Array.isArray(context.availableProductIds) ? context.availableProductIds : []
  const availableChallengeIds = Array.isArray(context.availableChallengeIds)
    ? context.availableChallengeIds
    : []
  const completable = availableChallengeIds.filter((challengeId) => {
    const challenge = challenges[challengeId]
    if (!challenge || challenge.implemented === false) return false
    if ((Number(challenge.minDay) || 1) > Number(context.day)) return false
    if (Number(context.customerEstimate) < getRequiredCustomerCount(challenge)) return false
    if (challenge.productId && Number(challenge.targetProductSales) > 0 && !availableProductIds.includes(challenge.productId)) {
      return false
    }
    return true
  })
  const unused = completable.filter((challengeId) => !previous.includes(challengeId))
  return unused
}

export function evaluateStockOnCustomerAppearance(dayState, order, inventory) {
  const next = { ...dayState }
  const challenge = challenges[next.challengeId]
  if (
    challenge &&
    challenge.failOnAppearanceOutOfStock === true &&
    (Number(inventory && inventory[order.productId]) || 0) <= 0
  ) {
    next.challengeFailed = true
    next.challengeCompleted = false
  }
  return next
}

export function evaluateChallengeAfterOrder(dayState, outcome) {
  const next = { ...dayState }
  const challenge = challenges[next.challengeId]
  if (!challenge) return next

  if (hasConfiguredFailure(challenge, outcome)) {
    next.challengeFailed = true
    next.challengeCompleted = false
    return next
  }

  if (
    outcome.result === 'SUCCESS' &&
    Number(challenge.targetFastOrders) > 0 &&
    Number(outcome.elapsedSeconds) <= Number(challenge.fastServiceSeconds)
  ) {
    next.fastServiceCount = (Number(next.fastServiceCount) || 0) + 1
  }

  if (Number(challenge.targetCombo) > 0 && next.currentCombo >= Number(challenge.targetCombo)) {
    next.challengeCompleted = true
  }
  if (
    Number(challenge.targetProductSales) > 0 &&
    getOutcomeProductId(outcome) === challenge.productId &&
    getProductSales(next, challenge.productId) >= Number(challenge.targetProductSales)
  ) {
    next.challengeCompleted = true
  }
  if (
    Number(challenge.targetFastOrders) > 0 &&
    (Number(next.fastServiceCount) || 0) >= Number(challenge.targetFastOrders)
  ) {
    next.challengeCompleted = true
  }
  return next
}

export function finalizeChallenge(dayState, context = {}) {
  const next = { ...dayState }
  const challenge = challenges[next.challengeId]
  if (!challenge || next.challengeFailed) {
    next.challengeCompleted = false
    return next
  }

  const checks = []
  if (Number(challenge.targetCombo) > 0) {
    checks.push(next.highestCombo >= Number(challenge.targetCombo))
  }
  if (Number.isFinite(challenge.maxShortageCount)) {
    checks.push((Number(next.shortageCount) || 0) <= Number(challenge.maxShortageCount))
  }
  if (Number.isFinite(challenge.maxLostCustomers)) {
    checks.push((Number(next.lostCustomers) || 0) <= Number(challenge.maxLostCustomers))
  }
  if (Number(challenge.targetProductSales) > 0) {
    checks.push(getProductSales(next, challenge.productId) >= Number(challenge.targetProductSales))
  }
  if (Number(challenge.targetFastOrders) > 0) {
    checks.push((Number(next.fastServiceCount) || 0) >= Number(challenge.targetFastOrders))
  }
  if (Number(challenge.targetSuccessfulOrders) > 0) {
    checks.push((Number(next.successfulOrders) || 0) >= Number(challenge.targetSuccessfulOrders))
  }
  if (Number(challenge.targetPopularityGain) > 0) {
    checks.push(
      (Number(context.popularity) || 0) - (Number(next.startPopularity) || 0) >=
        Number(challenge.targetPopularityGain)
    )
  }
  next.challengeCompleted = checks.length > 0 && checks.every(Boolean)
  return next
}

export function applyChallengeReward(gameState) {
  const day = gameState && gameState.currentDay
  if (!day || !day.challengeId) return { ok: true, state: gameState }
  if (day.challengeRewardApplied) {
    return {
      ok: false,
      code: ERROR_CODES.CHALLENGE_REWARD_ALREADY_APPLIED,
      message: '挑战奖励已经发放'
    }
  }

  const challenge = challenges[day.challengeId] || {}
  const completed = day.challengeCompleted === true && day.challengeFailed !== true
  const rewardCoins = completed ? Number(challenge.rewardCoins) || 0 : 0
  const rewardPopularity = completed ? Number(challenge.rewardPopularity) || 0 : 0
  return {
    ok: true,
    rewardCoins,
    rewardPopularity,
    state: {
      ...gameState,
      coins: Math.max(0, gameState.coins + rewardCoins),
      popularity: clamp(gameState.popularity + rewardPopularity, 0, 100),
      currentDay: { ...day, challengeRewardApplied: true },
      statistics: {
        ...gameState.statistics,
        completedChallenges: gameState.statistics.completedChallenges + (completed ? 1 : 0)
      }
    }
  }
}
