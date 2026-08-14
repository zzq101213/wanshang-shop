import { createDefaultGameState } from './gameState.js'
import {
  applyOrderOutcome,
  applySettlement,
  beginBasicDay,
  completeBusiness,
  continueAfterSettlement,
  enterStocking,
  registerCustomerAppearance,
  startBusiness
} from './gameFlow.js'
import { resolveOrder } from './orderResolver.js'
import { createYesterdayPlan, validateStockPlan } from './economy.js'
import { editionConfig as defaultEditionConfig } from '../config/edition.js'
import { balanceConfig } from '../config/balance.js'
import { purchaseUpgrade } from './upgradeEngine.js'
import {
  calcFullTotalValue,
  calcTrialTotalValue,
  resolveFullRating,
  resolveTrialRating
} from './endingResolver.js'
import { products } from '../config/products.js'
import { validateConfigReferences } from '../validation/configValidator.js'
import { validateAndMigrateSave } from '../validation/saveValidator.js'
import { validateGameState } from '../validation/stateValidator.js'
import { deepClone } from '../utils/deepClone.js'
import {
  getProductAvailability,
  getUnlockedProductIds,
  resolveEditionConfig
} from './editionEngine.js'

function deriveSessionSeed(day, timestamp) {
  return ((Number(timestamp) >>> 0) + day * 2654435761) >>> 0
}

export function restoreBusinessSnapshot(savedState) {
  const snapshot = savedState && savedState.businessSnapshot
  if (!snapshot) return savedState
  return {
    ...savedState,
    phase: 'BUSINESS_RESTART',
    coins: snapshot.coins,
    popularity: snapshot.popularity,
    inventory: deepClone(snapshot.inventory),
    upgrades: deepClone(snapshot.upgrades),
    currentDay: deepClone(snapshot.currentDay)
  }
}

export function createGameController(options) {
  const editionConfig = resolveEditionConfig(options.editionConfig || defaultEditionConfig)
  const saveService = options.saveService
  const vibrationService = options.vibrationService
  const now = typeof options.now === 'function' ? options.now : () => Date.now()
  let state = { ...createDefaultGameState(editionConfig), phase: 'BOOT' }
  let lastError = null
  let hasSavedGame = false
  let lockedProductNoticeShown = false
  let blockedByConfig = false

  function acceptState(nextState) {
    const validation = validateGameState(nextState)
    if (!validation.ok) {
      const result = {
        ok: false,
        code: 'INVALID_GAME_STATE',
        message: '游戏状态校验失败',
        errors: validation.errors
      }
      lastError = result
      return result
    }
    state = nextState
    return { ok: true }
  }

  async function persist() {
    const validation = validateGameState(state)
    if (!validation.ok) {
      const result = {
        ok: false,
        code: 'INVALID_GAME_STATE',
        message: '游戏状态校验失败',
        errors: validation.errors
      }
      lastError = result
      return result
    }
    const result = await saveService.saveGame(state)
    lastError = result.ok ? null : result
    return result
  }

  async function acceptAndPersist(nextState) {
    const previousState = state
    const accepted = acceptState(nextState)
    if (!accepted.ok) return accepted
    const saved = await persist()
    if (!saved.ok) {
      state = previousState
      return saved
    }
    return { ok: true }
  }

  return {
    async boot() {
      const configValidation = validateConfigReferences()
      if (!configValidation.ok) {
        blockedByConfig = true
        lastError = {
          ok: false,
          code: 'INVALID_CONFIG_REFERENCE',
          message: '游戏配置校验失败',
          errors: configValidation.errors
        }
        state = createDefaultGameState(editionConfig)
        return lastError
      }
      blockedByConfig = false
      const loaded = await saveService.loadGame()
      if (!loaded.ok) {
        lastError = loaded
        state = createDefaultGameState(editionConfig)
        return loaded
      }
      if (loaded.value) {
        const validated = validateAndMigrateSave(loaded.value, editionConfig)
        if (!validated.ok) {
          lastError = validated
          state = createDefaultGameState(editionConfig)
          return validated
        }
        hasSavedGame = true
        state = validated.value.phase === 'BUSINESS'
          ? restoreBusinessSnapshot(validated.value)
          : validated.value
        if (validated.migrated) await saveService.saveGame(state)
      } else {
        state = createDefaultGameState(editionConfig)
      }
      vibrationService.setEnabled(state.settings.vibrationEnabled)
      return { ok: true, state: deepClone(state) }
    },

    getState() {
      return deepClone(state)
    },

    getEditionConfig() {
      return deepClone(editionConfig)
    },

    getUnlockedProductIds() {
      return getUnlockedProductIds(editionConfig, state.upgrades, state.shopLevel)
    },

    getProductAvailability(productId) {
      return getProductAvailability(editionConfig, state.upgrades, productId, state.shopLevel)
    },

    setShelfProductIds(shelfIds) {
      if (state.currentDay) {
        state.currentDay.shelfProductIds = Array.isArray(shelfIds) ? shelfIds : []
      }
    },

    getCurrentOrderRemaining() {
      return state.currentDay ? state.currentDay.currentOrderRemaining || null : null
    },

    setCurrentOrderRemaining(remaining) {
      if (state.currentDay) {
        state.currentDay.currentOrderRemaining = remaining ? JSON.parse(JSON.stringify(remaining)) : null
      }
    },

    getLastError() {
      return lastError
    },

    hasSavedGame() {
      return hasSavedGame
    },

    async startNewGame() {
      if (blockedByConfig) {
        return { ok: false, code: 'INVALID_CONFIG_REFERENCE', message: '配置错误，无法开始游戏' }
      }
      const initialState = createDefaultGameState(editionConfig)
      const seed = deriveSessionSeed(initialState.day, now())
      const prepared = beginBasicDay(initialState, seed, editionConfig)
      if (!prepared.ok) return prepared
      const committed = await acceptAndPersist(prepared.state)
      if (!committed.ok) return committed
      hasSavedGame = true
      return { ok: true, state: deepClone(state) }
    },

    async goToStock() {
      const result = enterStocking(state)
      if (!result.ok) return result
      const committed = await acceptAndPersist(result.state)
      if (!committed.ok) return committed
      return { ok: true, state: deepClone(state) }
    },

    previewStockPlan(purchasePlan) {
      const shelfCapacity = state.upgrades.extendedShelf
        ? balanceConfig.extendedShelfCapacity
        : balanceConfig.initialShelfCapacity
      return validateStockPlan({
        coins: state.coins,
        inventory: state.inventory,
        purchasePlan,
        shelfCapacity,
        eventId: state.currentDay ? state.currentDay.eventId : null,
        availableProductIds: getUnlockedProductIds(editionConfig, state.upgrades, state.shopLevel)
      })
    },

    getYesterdayPlan() {
      const shelfCapacity = state.upgrades.extendedShelf
        ? balanceConfig.extendedShelfCapacity
        : balanceConfig.initialShelfCapacity
      return createYesterdayPlan({
        previousTargetInventory: state.previousTargetInventory,
        inventory: state.inventory,
        coins: state.coins,
        shelfCapacity,
        eventId: state.currentDay ? state.currentDay.eventId : null,
        availableProductIds: getUnlockedProductIds(editionConfig, state.upgrades, state.shopLevel)
      })
    },

    getLockedProductNotice() {
      const availability = getProductAvailability(editionConfig, state.upgrades, 'soda')
      if (availability.available) return { ok: true, message: '' }
      if (availability.code === 'UPGRADE_REQUIRED') {
        return { ok: true, message: '先购买小冰柜解锁汽水' }
      }
      if (lockedProductNoticeShown) return { ok: true, message: '' }
      lockedProductNoticeShown = true
      return { ok: true, message: '汽水将在正式版解锁' }
    },

    async beginBusiness(purchasePlan) {
      const result = startBusiness(state, purchasePlan, editionConfig)
      if (!result.ok) return result
      const committed = await acceptAndPersist(result.state)
      if (!committed.ok) return committed
      return { ok: true, state: deepClone(state) }
    },

    async restartBusiness() {
      if (state.phase !== 'BUSINESS_RESTART' || !state.businessSnapshot) {
        return { ok: false, code: 'INVALID_PHASE', message: '没有可恢复的营业' }
      }
      const previousState = state
      const accepted = acceptState({ ...restoreBusinessSnapshot(state), phase: 'BUSINESS' })
      if (!accepted.ok) return accepted
      const saved = await persist()
      if (!saved.ok) {
        state = previousState
        return {
          ...saved,
          message: saved.code === 'SAVE_WRITE_FAILED' ? '保存失败，请重试' : saved.message
        }
      }
      return { ok: true, state: deepClone(state) }
    },

    prepareBusinessRestart() {
      if (state.phase === 'BUSINESS_RESTART' && state.businessSnapshot) {
        return { ok: true, state: deepClone(state) }
      }
      if (state.phase !== 'BUSINESS' || !state.businessSnapshot) {
        return { ok: false, code: 'INVALID_PHASE', message: '当前没有可重新开始的营业' }
      }
      const accepted = acceptState(restoreBusinessSnapshot(state))
      if (!accepted.ok) return accepted
      return { ok: true, state: deepClone(state) }
    },

    async saveBusinessAndPrepareRestart() {
      if (state.phase !== 'BUSINESS' || !state.businessSnapshot) {
        return { ok: false, code: 'INVALID_PHASE', message: '当前没有可保存的营业' }
      }
      const activeState = state
      const accepted = acceptState({ ...restoreBusinessSnapshot(state), phase: 'BUSINESS_RESTART' })
      if (!accepted.ok) return accepted
      const saved = await persist()
      if (!saved.ok) {
        state = activeState
        return {
          ...saved,
          message: saved.code === 'SAVE_WRITE_FAILED' ? '保存失败，请重试' : saved.message
        }
      }
      return { ok: true, state: deepClone(state) }
    },

    forceBusinessAbandon() {
      if (state.phase === 'BUSINESS') {
        state = { ...state, phase: 'HOME', currentDay: null }
      }
    },

    async restartCurrentBusiness() {
      if ((state.phase !== 'BUSINESS' && state.phase !== 'BUSINESS_RESTART') || !state.businessSnapshot) {
        return { ok: false, code: 'INVALID_PHASE', message: '当前没有可重新开始的营业' }
      }
      const previousState = state
      const accepted = acceptState({ ...restoreBusinessSnapshot(state), phase: 'BUSINESS' })
      if (!accepted.ok) return accepted
      const saved = await persist()
      if (!saved.ok) {
        state = previousState
        return {
          ...saved,
          message: saved.code === 'SAVE_WRITE_FAILED' ? '保存失败，请重试' : saved.message
        }
      }
      return { ok: true, state: deepClone(state) }
    },

    resolveCurrentOrder(orderIndex, selectedProductId, elapsedSeconds, timedOut = false) {
      if (state.phase !== 'BUSINESS' || !state.currentDay) {
        return { ok: false, code: 'INVALID_PHASE', message: '当前没有顾客' }
      }
      const order = state.currentDay.customerPlan[orderIndex]
      if (!order) return { ok: false, code: 'ORDER_NOT_FOUND', message: '订单不存在' }
      const outcome = resolveOrder({
        selectedProductId,
        timedOut,
        order,
        inventory: state.inventory,
        shelfProductIds: state.currentDay ? state.currentDay.shelfProductIds : [],
        context: {
          day: state.day,
          eventId: state.currentDay.eventId,
          elapsedSeconds,
          popularity: state.popularity
        }
      })
      const applied = applyOrderOutcome(state, outcome)
      if (!applied.ok) return applied
      const accepted = acceptState(applied.state)
      if (!accepted.ok) return accepted
      const feedback = applied.comboReward.coinChange > 0
        ? `${outcome.message} 连击奖+${applied.comboReward.coinChange}`
        : outcome.message
      return {
        ok: true,
        outcome: { ...outcome, message: feedback },
        comboReward: applied.comboReward,
        businessShouldEnd: applied.businessShouldEnd,
        state: deepClone(state)
      }
    },

    notifyCustomerAppeared(orderIndex) {
      const order = state.currentDay && state.currentDay.customerPlan[orderIndex]
      if (!order) return { ok: false, code: 'ORDER_NOT_FOUND', message: '订单不存在' }
      const result = registerCustomerAppearance(state, order)
      if (!result.ok) return result
      const accepted = acceptState(result.state)
      if (!accepted.ok) return accepted
      return { ok: true, state: deepClone(state) }
    },

    vibrate(kind) {
      if (kind === 'ERROR') return vibrationService.vibrateError()
      if (kind === 'SUCCESS') return vibrationService.vibrateSuccess()
      return vibrationService.vibrateShort()
    },

    async endBusiness() {
      const result = completeBusiness(state)
      if (!result.ok) return result
      const committed = await acceptAndPersist(result.state)
      if (!committed.ok) return committed
      return { ok: true, state: deepClone(state) }
    },

    async ensureSettlement() {
      if (state.currentDay && state.currentDay.settlementApplied) {
        return { ok: true, state: deepClone(state), alreadyApplied: true }
      }
      const result = applySettlement(state)
      if (!result.ok) return result
      const committed = await acceptAndPersist(result.state)
      if (!committed.ok) return committed
      return { ok: true, state: deepClone(state), alreadyApplied: false }
    },

    async buyUpgrade(upgradeId) {
      const result = purchaseUpgrade(state, upgradeId, editionConfig)
      if (!result.ok) return result
      const committed = await acceptAndPersist(result.state)
      if (!committed.ok) return committed
      return { ok: true, state: deepClone(state) }
    },

    async continueAfterSettlement() {
      const result = continueAfterSettlement(state)
      if (!result.ok) return result
      let nextState = result.state
      if (nextState.phase === 'DAY_PREPARE') {
        const seed = deriveSessionSeed(nextState.day, now())
        const prepared = beginBasicDay(nextState, seed, editionConfig)
        if (!prepared.ok) return prepared
        nextState = prepared.state
      }
      const committed = await acceptAndPersist(nextState)
      if (!committed.ok) return committed
      return { ok: true, state: deepClone(state) }
    },

    async setVibrationEnabled(enabled) {
      const nextState = {
        ...state,
        settings: { ...state.settings, vibrationEnabled: enabled === true }
      }
      const committed = await acceptAndPersist(nextState)
      if (!committed.ok) return committed
      vibrationService.setEnabled(enabled === true)
      return { ok: true, state: deepClone(state) }
    },

    getShopLevel() {
      const config = balanceConfig.shopExpConfig
      const exp = state.storeExp || 0
      return config.levels.filter((l) => l.expRequired <= exp).reduce((best, l) => (l.level > best.level ? l : best), config.levels[0])
    },

    getEndingSummary() {
      const statistics = deepClone(state.statistics)
      const upgradeCount = Object.keys(state.upgrades)
        .filter((id) => state.upgrades[id] === true)
        .length
      if (!editionConfig.isTrial) {
        const value = calcFullTotalValue(state.coins, state.inventory, state.upgrades, products)
        return {
          ...value,
          edition: editionConfig.id,
          isTrial: false,
          maxDay: editionConfig.maxDay,
          rating: resolveFullRating(
            value.totalValue,
            state.popularity,
            statistics.completedChallenges
          ),
          popularity: state.popularity,
          statistics,
          upgradeCount
        }
      }
      const value = calcTrialTotalValue(state.coins, state.inventory, state.upgrades, products)
      return {
        ...value,
        edition: editionConfig.id,
        isTrial: editionConfig.isTrial,
        maxDay: editionConfig.maxDay,
        rating: resolveTrialRating(value.totalValue, state.popularity),
        popularity: state.popularity,
        statistics,
        upgradeCount
      }
    }
  }
}
