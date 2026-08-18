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
import { createYesterdayPlan, getMaxShelfProducts, validateStockPlan } from './economy.js'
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
import { ERROR_CODES } from '../../constants/errorCodes.js'
import {
  SAVE_LOAD_STATUS,
  SAVE_WRITE_STATUS
} from '../services/saveService.js'

export const SAVE_SESSION_STATE = Object.freeze({
  READY: 'READY',
  COMMIT_UNKNOWN: 'COMMIT_UNKNOWN'
})

const INITIAL_SAVE_LOAD_STATUS = 'UNKNOWN'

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
  let saveLoadStatus = INITIAL_SAVE_LOAD_STATUS
  let saveSessionState = SAVE_SESSION_STATE.READY
  let loadInFlight = null

  function getLoadStatus(result) {
    if (result && Object.values(SAVE_LOAD_STATUS).includes(result.status)) return result.status
    if (result && result.ok) {
      return result.value === null || result.value === undefined
        ? SAVE_LOAD_STATUS.NOT_FOUND
        : SAVE_LOAD_STATUS.FOUND
    }
    return result && result.timedOut
      ? SAVE_LOAD_STATUS.READ_TIMEOUT
      : SAVE_LOAD_STATUS.READ_ERROR
  }

  function getWriteStatus(result) {
    if (result && Object.values(SAVE_WRITE_STATUS).includes(result.commitStatus)) {
      return result.commitStatus
    }
    if (result && result.ok) return SAVE_WRITE_STATUS.SUCCESS
    return result && result.timedOut
      ? SAVE_WRITE_STATUS.COMMIT_UNKNOWN
      : SAVE_WRITE_STATUS.CONFIRMED_FAILURE
  }

  function sessionLockedResult() {
    return {
      ok: false,
      code: ERROR_CODES.SAVE_SESSION_LOCKED,
      message: '存档状态需要重新确认，请重新打开游戏。',
      commitStatus: SAVE_WRITE_STATUS.COMMIT_UNKNOWN
    }
  }

  function ensureWritableSession() {
    if (saveSessionState === SAVE_SESSION_STATE.COMMIT_UNKNOWN) {
      const result = sessionLockedResult()
      lastError = result
      return result
    }
    return { ok: true }
  }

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
    const writable = ensureWritableSession()
    if (!writable.ok) return writable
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
    const commitStatus = getWriteStatus(result)
    if (commitStatus === SAVE_WRITE_STATUS.COMMIT_UNKNOWN) {
      saveSessionState = SAVE_SESSION_STATE.COMMIT_UNKNOWN
      const unknown = {
        ...result,
        ok: false,
        code: ERROR_CODES.SAVE_COMMIT_UNKNOWN,
        message: '存档状态需要重新确认，请重新打开游戏。',
        commitStatus
      }
      lastError = unknown
      return unknown
    }
    const normalized = { ...result, commitStatus }
    lastError = normalized.ok ? null : normalized
    return normalized
  }

  async function acceptAndPersist(nextState) {
    const writable = ensureWritableSession()
    if (!writable.ok) return writable
    const previousState = state
    const accepted = acceptState(nextState)
    if (!accepted.ok) return accepted
    const saved = await persist()
    if (!saved.ok) {
      if (saved.commitStatus !== SAVE_WRITE_STATUS.COMMIT_UNKNOWN) state = previousState
      return saved
    }
    return { ok: true }
  }

  async function loadAuthoritativeGame() {
    const loaded = await saveService.loadGame()
    const status = getLoadStatus(loaded)
    saveLoadStatus = status
    if (!loaded.ok) {
      lastError = { ...loaded, status }
      hasSavedGame = false
      state = createDefaultGameState(editionConfig)
      return lastError
    }
    if (status === SAVE_LOAD_STATUS.NOT_FOUND) {
      state = createDefaultGameState(editionConfig)
      hasSavedGame = false
      lastError = null
      vibrationService.setEnabled(state.settings.vibrationEnabled)
      return { ok: true, status, state: deepClone(state) }
    }

    const validated = validateAndMigrateSave(loaded.value, editionConfig)
    if (!validated.ok) {
      saveLoadStatus = SAVE_LOAD_STATUS.READ_ERROR
      lastError = { ...validated, status: SAVE_LOAD_STATUS.READ_ERROR }
      hasSavedGame = false
      state = createDefaultGameState(editionConfig)
      return lastError
    }
    hasSavedGame = true
    state = validated.value.phase === 'BUSINESS'
      ? restoreBusinessSnapshot(validated.value)
      : validated.value
    lastError = null
    if (validated.migrated) {
      const migrated = await persist()
      if (!migrated.ok) return migrated
    }
    vibrationService.setEnabled(state.settings.vibrationEnabled)
    return { ok: true, status, state: deepClone(state) }
  }

  async function runAuthoritativeLoad() {
    if (loadInFlight) return loadInFlight
    loadInFlight = loadAuthoritativeGame()
    try {
      return await loadInFlight
    } finally {
      loadInFlight = null
    }
  }

  async function createNewGame(replaceExisting) {
    const writable = ensureWritableSession()
    if (!writable.ok) return writable
    const requiredStatus = replaceExisting
      ? SAVE_LOAD_STATUS.FOUND
      : SAVE_LOAD_STATUS.NOT_FOUND
    if (saveLoadStatus !== requiredStatus) {
      const result = {
        ok: false,
        code: ERROR_CODES.SAVE_LOAD_NOT_CONFIRMED,
        message: saveLoadStatus === SAVE_LOAD_STATUS.READ_TIMEOUT
          ? '存档读取超时，请重新读取'
          : '存档读取失败，请重试'
      }
      lastError = result
      return result
    }
    if (blockedByConfig) {
      return { ok: false, code: 'INVALID_CONFIG_REFERENCE', message: '配置错误，无法开始游戏' }
    }
    const initialState = createDefaultGameState(editionConfig)
    const seed = deriveSessionSeed(initialState.day, now())
    const prepared = beginBasicDay(initialState, seed, editionConfig)
    if (!prepared.ok) return prepared
    const committed = await acceptAndPersist(prepared.state)
    if (!committed.ok) return committed
    saveLoadStatus = SAVE_LOAD_STATUS.FOUND
    hasSavedGame = true
    return { ok: true, state: deepClone(state) }
  }

  return {
    async boot() {
      const writable = ensureWritableSession()
      if (!writable.ok) return writable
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
      return runAuthoritativeLoad()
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

    getMaxShelfProducts() {
      return getMaxShelfProducts(state.upgrades)
    },

    getProductAvailability(productId) {
      return getProductAvailability(editionConfig, state.upgrades, productId, state.shopLevel)
    },

    setShelfProductIds(shelfIds) {
      const writable = ensureWritableSession()
      if (!writable.ok) return writable
      if (state.currentDay) {
        state.currentDay.shelfProductIds = Array.isArray(shelfIds) ? shelfIds : []
      }
      return { ok: true }
    },

    getCurrentOrderRemaining() {
      return state.currentDay ? state.currentDay.currentOrderRemaining || null : null
    },

    setCurrentOrderRemaining(remaining) {
      const writable = ensureWritableSession()
      if (!writable.ok) return writable
      if (state.currentDay) {
        state.currentDay.currentOrderRemaining = remaining ? JSON.parse(JSON.stringify(remaining)) : null
      }
      return { ok: true }
    },

    getLastError() {
      return lastError
    },

    getSaveSafetyStatus() {
      return {
        loadStatus: saveLoadStatus,
        sessionState: saveSessionState,
        canCreateNewGame: saveSessionState === SAVE_SESSION_STATE.READY &&
          saveLoadStatus === SAVE_LOAD_STATUS.NOT_FOUND,
        canReplaceExistingGame: saveSessionState === SAVE_SESSION_STATE.READY &&
          saveLoadStatus === SAVE_LOAD_STATUS.FOUND,
        commitUnknown: saveSessionState === SAVE_SESSION_STATE.COMMIT_UNKNOWN,
        canRetryLoad: saveSessionState === SAVE_SESSION_STATE.READY && (
          saveLoadStatus === SAVE_LOAD_STATUS.READ_ERROR ||
          saveLoadStatus === SAVE_LOAD_STATUS.READ_TIMEOUT
        )
      }
    },

    async retryLoadGame() {
      const writable = ensureWritableSession()
      if (!writable.ok) return writable
      if (
        saveLoadStatus !== SAVE_LOAD_STATUS.READ_ERROR &&
        saveLoadStatus !== SAVE_LOAD_STATUS.READ_TIMEOUT
      ) {
        return {
          ok: false,
          code: ERROR_CODES.SAVE_LOAD_NOT_CONFIRMED,
          message: '当前不需要重新读取存档'
        }
      }
      return runAuthoritativeLoad()
    },

    hasSavedGame() {
      return hasSavedGame
    },

    async startNewGame() {
      return createNewGame(false)
    },

    async restartGame() {
      return createNewGame(true)
    },

    async goToStock() {
      const writable = ensureWritableSession()
      if (!writable.ok) return writable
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
      const writable = ensureWritableSession()
      if (!writable.ok) return writable
      const result = startBusiness(state, purchasePlan, editionConfig)
      if (!result.ok) return result
      const committed = await acceptAndPersist(result.state)
      if (!committed.ok) return committed
      return { ok: true, state: deepClone(state) }
    },

    async restartBusiness() {
      const writable = ensureWritableSession()
      if (!writable.ok) return writable
      if (state.phase !== 'BUSINESS_RESTART' || !state.businessSnapshot) {
        return { ok: false, code: 'INVALID_PHASE', message: '没有可恢复的营业' }
      }
      const committed = await acceptAndPersist({ ...restoreBusinessSnapshot(state), phase: 'BUSINESS' })
      if (!committed.ok) return committed
      return { ok: true, state: deepClone(state) }
    },

    prepareBusinessRestart() {
      const writable = ensureWritableSession()
      if (!writable.ok) return writable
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
      const writable = ensureWritableSession()
      if (!writable.ok) return writable
      if (state.phase !== 'BUSINESS' || !state.businessSnapshot) {
        return { ok: false, code: 'INVALID_PHASE', message: '当前没有可保存的营业' }
      }
      const committed = await acceptAndPersist({ ...restoreBusinessSnapshot(state), phase: 'BUSINESS_RESTART' })
      if (!committed.ok) return committed
      return { ok: true, state: deepClone(state) }
    },

    forceBusinessAbandon() {
      const writable = ensureWritableSession()
      if (!writable.ok) return writable
      if (state.phase === 'BUSINESS') {
        state = { ...state, phase: 'HOME', currentDay: null }
      }
      return { ok: true, state: deepClone(state) }
    },

    async restartCurrentBusiness() {
      const writable = ensureWritableSession()
      if (!writable.ok) return writable
      if ((state.phase !== 'BUSINESS' && state.phase !== 'BUSINESS_RESTART') || !state.businessSnapshot) {
        return { ok: false, code: 'INVALID_PHASE', message: '当前没有可重新开始的营业' }
      }
      const committed = await acceptAndPersist({ ...restoreBusinessSnapshot(state), phase: 'BUSINESS' })
      if (!committed.ok) return committed
      return { ok: true, state: deepClone(state) }
    },

    resolveCurrentOrder(orderIndex, selectedProductId, elapsedSeconds, timedOut = false, failureCause = null) {
      const writable = ensureWritableSession()
      if (!writable.ok) return writable
      if (state.phase !== 'BUSINESS' || !state.currentDay) {
        return { ok: false, code: 'INVALID_PHASE', message: '当前没有顾客' }
      }
      const order = state.currentDay.customerPlan[orderIndex]
      if (!order) return { ok: false, code: 'ORDER_NOT_FOUND', message: '订单不存在' }
      const outcome = resolveOrder({
        selectedProductId,
        timedOut,
        failureCause,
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
      const writable = ensureWritableSession()
      if (!writable.ok) return writable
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
      const writable = ensureWritableSession()
      if (!writable.ok) return writable
      const result = completeBusiness(state)
      if (!result.ok) return result
      const committed = await acceptAndPersist(result.state)
      if (!committed.ok) return committed
      return { ok: true, state: deepClone(state) }
    },

    async ensureSettlement() {
      const writable = ensureWritableSession()
      if (!writable.ok) return writable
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
      const writable = ensureWritableSession()
      if (!writable.ok) return writable
      const result = purchaseUpgrade(state, upgradeId, editionConfig)
      if (!result.ok) return result
      const committed = await acceptAndPersist(result.state)
      if (!committed.ok) return committed
      return { ok: true, state: deepClone(state) }
    },

    async continueAfterSettlement() {
      const writable = ensureWritableSession()
      if (!writable.ok) return writable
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
      const writable = ensureWritableSession()
      if (!writable.ok) return writable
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
