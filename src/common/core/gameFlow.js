import { editionConfig as defaultEditionConfig } from '../config/edition.js'
import { products } from '../config/products.js'
import { balanceConfig } from '../config/balance.js'
import { applyStockPlan, getMaxShelfProducts } from './economy.js'
import { advancePhase } from './phaseManager.js'
import { clamp } from '../utils/clamp.js'
import { deepClone } from '../utils/deepClone.js'
import { ERROR_CODES } from '../../constants/errorCodes.js'
import { applyComboAction } from './comboEngine.js'
import { generateDayContent } from './dayGenerator.js'
import {
  applyChallengeReward,
  evaluateChallengeAfterOrder,
  evaluateStockOnCustomerAppearance,
  finalizeChallenge
} from './challengeEngine.js'
import { getUnlockedProductIds, getProductAvailability } from './editionEngine.js'

import { getBriefingHint } from './demandEngine.js'

export function beginBasicDay(gameState, seed, editionConfig = defaultEditionConfig) {
  if (!gameState || gameState.day < 1 || gameState.day > gameState.maxDay) {
    return { ok: false, code: ERROR_CODES.INVALID_PHASE, message: '营业日无效' }
  }

  let state = gameState
  if (state.phase === 'HOME') {
    const transition = advancePhase(state, 'DAY_PREPARE')
    if (!transition.ok) return transition
    state = transition.state
  }
  if (state.phase !== 'DAY_PREPARE') {
    return { ok: false, code: ERROR_CODES.INVALID_PHASE, message: '当前不能准备营业日' }
  }

  const generated = generateDayContent({
    gameState: state,
    initialSeed: seed,
    editionConfig
  })
  if (!generated.ok) return generated
  const currentDay = generated.dayState

  currentDay.dailyFocusHint = getBriefingHint(currentDay.customerPlan)

  if (!Array.isArray(currentDay.shelfProductIds) || currentDay.shelfProductIds.length === 0) {
    if (gameState.day === 1 && gameState.phase === 'HOME') {
      currentDay.shelfProductIds = []
    } else {
      const prev = (state.currentDay && Array.isArray(state.currentDay.shelfProductIds)
        ? state.currentDay.shelfProductIds
        : [])
        .concat(state.previousShelfProductIds || [])
      const unlockedAll = getUnlockedProductIds(editionConfig, state.upgrades, state.shopLevel)
      const unlockedSet = new Set(unlockedAll)
      const inherited = []
      for (const pid of prev) {
        if (unlockedSet.has(pid) && !inherited.includes(pid)) inherited.push(pid)
      }
      currentDay.shelfProductIds = inherited.length > 0 ? inherited : unlockedAll.slice(0, getMaxShelfProducts(state.upgrades))
    }
  }

  const transition = advancePhase({ ...state, currentDay }, 'DAILY_BRIEFING')
  return transition.ok ? { ok: true, state: transition.state } : transition
}

export function enterStocking(gameState) {
  if (gameState.phase === 'STOCKING') return { ok: true, state: gameState }
  return advancePhase(gameState, 'STOCKING')
}

export function startBusiness(gameState, purchasePlan, editionConfig = defaultEditionConfig) {
  let state = gameState
  if (state.phase === 'DAILY_BRIEFING') {
    const stockTransition = enterStocking(state)
    if (!stockTransition.ok) return stockTransition
    state = stockTransition.state
  }
  if (state.phase !== 'STOCKING') {
    return { ok: false, code: ERROR_CODES.INVALID_PHASE, message: '当前不能开始营业' }
  }

  const shelfProductIds = state.currentDay && state.currentDay.shelfProductIds
  if (!Array.isArray(shelfProductIds)) {
    const unlocked = getUnlockedProductIds(editionConfig, state.upgrades, state.shopLevel)
    state.currentDay.shelfProductIds = unlocked.slice(0, getMaxShelfProducts(state.upgrades))
  }
  const shelf = Array.isArray(state.currentDay && state.currentDay.shelfProductIds)
    ? state.currentDay.shelfProductIds
    : []
  const maxShelfProducts = getMaxShelfProducts(state.upgrades)
  if (shelf.length === 0) {
    return { ok: false, code: 'NO_SHELF_PRODUCTS', message: '请至少选择1种商品上架' }
  }
  if (shelf.length > maxShelfProducts) {
    return { ok: false, code: 'TOO_MANY_SHELF_PRODUCTS', message: '今日最多上架' + maxShelfProducts + '种商品' }
  }
  for (const pid of shelf) {
    if (!getProductAvailability(editionConfig, state.upgrades, pid, state.shopLevel).available) {
      return { ok: false, code: 'SHELF_PRODUCT_LOCKED', message: '包含未解锁商品' }
    }
  }

  const shelfCapacity = (state.upgrades.extendedShelf
    ? balanceConfig.initialShelfWeight + balanceConfig.extendedShelfWeightBonus
    : balanceConfig.initialShelfWeight)
  const stockResult = applyStockPlan({
    coins: state.coins,
    inventory: state.inventory,
    purchasePlan,
    shelfCapacity,
    eventId: state.currentDay.eventId,
        availableProductIds: getUnlockedProductIds(editionConfig, state.upgrades, state.shopLevel)
      })
  if (!stockResult.ok) return stockResult

  const targetInventoryAtStart = deepClone(stockResult.inventory)
  const currentDay = {
    ...state.currentDay,
    startCoins: stockResult.coins,
    startPopularity: state.popularity,
    purchaseCost: stockResult.cost,
    targetInventoryAtStart
  }
  const purchasedState = {
    ...state,
    coins: stockResult.coins,
    inventory: stockResult.inventory,
    previousTargetInventory: targetInventoryAtStart,
    currentDay
  }
  const businessSnapshot = {
    schemaVersion: 1,
    dayNumber: state.day,
    coins: purchasedState.coins,
    popularity: purchasedState.popularity,
    inventory: deepClone(purchasedState.inventory),
    upgrades: deepClone(purchasedState.upgrades),
    currentDay: deepClone(purchasedState.currentDay)
  }

  const transition = advancePhase({ ...purchasedState, businessSnapshot }, 'BUSINESS')
  return transition.ok ? { ok: true, state: transition.state } : transition
}

export function applyOrderOutcome(gameState, outcome) {
  if (!gameState || gameState.phase !== 'BUSINESS' || !outcome || !outcome.ok) {
    return { ok: false, code: ERROR_CODES.INVALID_PHASE, message: '订单结果无法应用' }
  }

  const inventory = { ...gameState.inventory }
  for (const productId of Object.keys(outcome.inventoryChange || {})) {
    inventory[productId] = Math.max(0, (Number(inventory[productId]) || 0) + outcome.inventoryChange[productId])
  }

  let day = { ...gameState.currentDay }
  day.revenue += Math.max(0, Number(outcome.coinChange) || 0)
  if (outcome.result === 'SUCCESS') {
    day.successfulOrders += 1
    const soldProductId = Object.keys(outcome.inventoryChange || {})[0]
    if (soldProductId) {
      day.productSales = {
        ...(day.productSales || {}),
        [soldProductId]: (Number(day.productSales && day.productSales[soldProductId]) || 0) + 1
      }
    }
    if (soldProductId === 'candy') day.candySold = (Number(day.candySold) || 0) + 1
  } else {
    day.lostCustomers += 1
    if (outcome.result === 'WRONG_PRODUCT') day.wrongClicks += 1
    if (outcome.result === 'PRODUCT_NOT_ON_SHELF') day.missedDemandCount = (Number(day.missedDemandCount) || 0) + 1
    if (outcome.result === 'OUT_OF_STOCK') day.shortageCount += 1
    if (outcome.result === 'TIMEOUT') day.timeoutCount += 1
  }

  const comboReward = applyComboAction(day, outcome.comboAction)
  day = { ...day, ...comboReward.state }
  day = evaluateChallengeAfterOrder(day, outcome)
  const popularity = clamp(
    gameState.popularity +
      (Number(outcome.popularityChange) || 0) +
      comboReward.popularityChange,
    0,
    100
  )

  return {
    ok: true,
    comboReward: {
      coinChange: comboReward.coinChange,
      popularityChange: comboReward.popularityChange,
      threshold: comboReward.threshold
    },
    businessShouldEnd: popularity === 0,
    state: {
      ...gameState,
      coins: Math.max(
        0,
        gameState.coins + (Number(outcome.coinChange) || 0) + comboReward.coinChange
      ),
      popularity,
      inventory,
      currentDay: day
    }
  }
}

export function registerCustomerAppearance(gameState, order) {
  if (!gameState || gameState.phase !== 'BUSINESS' || !gameState.currentDay) {
    return { ok: false, code: ERROR_CODES.INVALID_PHASE, message: '当前没有营业' }
  }
  const currentDay = evaluateStockOnCustomerAppearance(
    gameState.currentDay,
    order,
    gameState.inventory
  )
  return { ok: true, state: { ...gameState, currentDay } }
}

export function completeBusiness(gameState) {
  if (!gameState || gameState.phase !== 'BUSINESS') {
    return { ok: false, code: ERROR_CODES.INVALID_PHASE, message: '当前没有营业' }
  }
  const currentDay = {
    ...finalizeChallenge(gameState.currentDay, { popularity: gameState.popularity }),
    businessCompleted: true
  }
  const transition = advancePhase({ ...gameState, currentDay }, 'SETTLEMENT')
  return transition.ok ? { ok: true, state: transition.state } : transition
}

export function applySettlement(gameState) {
  if (!gameState || gameState.phase !== 'SETTLEMENT' || !gameState.currentDay) {
    return { ok: false, code: ERROR_CODES.INVALID_PHASE, message: '当前不能结算' }
  }
  if (gameState.currentDay.settlementApplied) {
    return {
      ok: false,
      code: ERROR_CODES.SETTLEMENT_ALREADY_APPLIED,
      message: '今日已经结算'
    }
  }

  const rewardResult = applyChallengeReward(gameState)
  if (!rewardResult.ok) return rewardResult
  const rewardedState = rewardResult.state
  const currentDay = { ...rewardedState.currentDay, settlementApplied: true }
  const dayHistory = [
    ...(rewardedState.dayHistory || []),
    {
      dayNumber: gameState.day,
      eventId: currentDay.eventId,
      hotProductId: currentDay.hotProductId,
      coldProductId: currentDay.coldProductId,
      challengeId: currentDay.challengeId
    }
  ]
  const statistics = {
    ...rewardedState.statistics,
    totalRevenue: rewardedState.statistics.totalRevenue + currentDay.revenue,
    totalPurchaseCost: rewardedState.statistics.totalPurchaseCost + currentDay.purchaseCost,
    servedCustomers: rewardedState.statistics.servedCustomers + currentDay.successfulOrders,
    lostCustomers: rewardedState.statistics.lostCustomers + currentDay.lostCustomers,
    highestCombo: Math.max(rewardedState.statistics.highestCombo, currentDay.highestCombo)
  }

  const config = balanceConfig.shopExpConfig
  const profit = Math.max(0, currentDay.revenue - currentDay.purchaseCost)
  const dayExp = config.baseExpPerDay
    + Math.floor(profit * config.expPerProfit)
    + currentDay.successfulOrders * config.expPerCustomerServed
    + (currentDay.challengeCompleted ? config.expPerChallengeCompleted : 0)
    + (currentDay.shortageCount === 0 && currentDay.successfulOrders > 0 ? config.expBonusForNoShortage : 0)
  const newExp = (rewardedState.storeExp || 0) + dayExp
  const newLevel = config.levels.filter((l) => l.expRequired <= newExp).reduce((best, l) => (l.level > best.level ? l : best), config.levels[0])
  const state = { ...rewardedState, storeExp: newExp, shopLevel: newLevel.level, currentDay, statistics, dayHistory, businessSnapshot: null }
  // Service performance bonus at settlement
  const totalCustomers = currentDay.successfulOrders + currentDay.lostCustomers
  if (totalCustomers > 0) {
    const successRate = currentDay.successfulOrders / totalCustomers
    if (successRate >= 0.75) state.popularity = clamp(state.popularity + 5, 0, 100)
    else if (successRate >= 0.50) state.popularity = clamp(state.popularity + 3, 0, 100)
    else if (successRate >= 0.25) state.popularity = clamp(state.popularity + 1, 0, 100)
    else state.popularity = clamp(state.popularity - 2, 0, 100)
  }
  const maxMissedDemandPenalty = 2
  const excessPenalty = Math.max(0, (currentDay.missedDemandCount || 0) - maxMissedDemandPenalty)
  if (excessPenalty > 0) state.popularity = clamp(state.popularity + excessPenalty, 0, 100)
  return { ok: true, state }
}

export function continueAfterSettlement(gameState) {
  if (
    !gameState ||
    gameState.phase !== 'SETTLEMENT' ||
    !gameState.currentDay ||
    !gameState.currentDay.settlementApplied
  ) {
    return { ok: false, code: ERROR_CODES.INVALID_PHASE, message: '请先完成结算' }
  }

  if (gameState.day >= gameState.maxDay) {
    const transition = advancePhase(gameState, 'ENDING')
    return transition.ok ? { ok: true, state: transition.state } : transition
  }

  const prevShelf = gameState.currentDay && Array.isArray(gameState.currentDay.shelfProductIds)
    ? gameState.currentDay.shelfProductIds
    : (gameState.previousShelfProductIds || [])
  const transition = advancePhase(
    { ...gameState, day: gameState.day + 1, currentDay: null, previousShelfProductIds: prevShelf },
    'DAY_PREPARE'
  )
  return transition.ok ? { ok: true, state: transition.state } : transition
}

export function getStockSummary(gameState, editionConfig = defaultEditionConfig) {
  return getUnlockedProductIds(editionConfig, gameState.upgrades).map((productId) => ({
    id: productId,
    name: products[productId].name,
    quantity: Number(gameState.inventory[productId]) || 0
  }))
}
