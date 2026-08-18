import { createDefaultDayState, createDefaultGameState } from '../core/gameState.js'
import { PHASE_TRANSITIONS } from '../core/phaseManager.js'
import { deepClone } from '../utils/deepClone.js'
import { ERROR_CODES } from '../../constants/errorCodes.js'
import { validateGameState } from './stateValidator.js'
import { editionConfig as defaultEditionConfig } from '../config/edition.js'
import { products } from '../config/products.js'
import { customers } from '../config/customers.js'
import { balanceConfig } from '../config/balance.js'
import { getBriefingHint } from '../core/demandEngine.js'

function mergeObject(defaultValue, savedValue) {
  return { ...defaultValue, ...(savedValue && typeof savedValue === 'object' ? savedValue : {}) }
}

function isRecoverableCustomerPlan(customerPlan) {
  if (!Array.isArray(customerPlan) || customerPlan.length === 0) return false
  return customerPlan.every((order) => {
    if (!order || typeof order !== 'object' || Array.isArray(order)) return false
    if (typeof order.customerType !== 'string' || !customers[order.customerType]) return false
    if (Array.isArray(order.items) && order.items.length > 0) {
      return order.items.every((item) => (
        item &&
        typeof item === 'object' &&
        typeof item.productId === 'string' &&
        Object.prototype.hasOwnProperty.call(products, item.productId)
      ))
    }
    if (order.items !== undefined && !Array.isArray(order.items)) return false
    return (
      typeof order.productId === 'string' &&
      Object.prototype.hasOwnProperty.call(products, order.productId)
    )
  })
}

function refreshDerivedBriefing(dayState) {
  if (!dayState) return dayState
  let dailyFocusHint = ''
  if (isRecoverableCustomerPlan(dayState.customerPlan)) {
    try {
      dailyFocusHint = getBriefingHint(dayState.customerPlan)
    } catch (error) {
      dailyFocusHint = ''
    }
  }
  return { ...dayState, dailyFocusHint }
}

function mergeDayState(dayNumber, savedDay) {
  if (!savedDay || typeof savedDay !== 'object' || Array.isArray(savedDay)) return null
  const defaults = createDefaultDayState(dayNumber)
  const merged = {
    ...defaults,
    ...savedDay,
    generation: mergeObject(defaults.generation, savedDay.generation),
    comboRewardsClaimed: mergeObject(defaults.comboRewardsClaimed, savedDay.comboRewardsClaimed),
    productSales: mergeObject(defaults.productSales, savedDay.productSales),
    customerPlan: Array.isArray(savedDay.customerPlan) ? savedDay.customerPlan : defaults.customerPlan,
    emergencyCustomerIndexes: Array.isArray(savedDay.emergencyCustomerIndexes)
      ? savedDay.emergencyCustomerIndexes
      : defaults.emergencyCustomerIndexes
  }
  // customerPlan is persisted source data; briefing text is always re-derived and never rerolled.
  return refreshDerivedBriefing(merged)
}

function mergeBusinessSnapshot(savedSnapshot, defaults, dayNumber) {
  if (!savedSnapshot || typeof savedSnapshot !== 'object' || Array.isArray(savedSnapshot)) return savedSnapshot
  return {
    ...savedSnapshot,
    inventory: mergeObject(defaults.inventory, savedSnapshot.inventory),
    upgrades: mergeObject(defaults.upgrades, savedSnapshot.upgrades),
    currentDay: mergeDayState(dayNumber, savedSnapshot.currentDay)
  }
}

export function validateAndMigrateSave(savedValue, editionConfig = defaultEditionConfig) {
  if (!savedValue || typeof savedValue !== 'object' || Array.isArray(savedValue)) {
    return { ok: false, code: ERROR_CODES.INVALID_SAVE_DATA, message: '存档格式无效' }
  }
  const input = deepClone(savedValue)
  const version = input.schemaVersion === undefined ? 0 : input.schemaVersion
  if (!Number.isInteger(version) || version < 0 || version > 3) {
    return { ok: false, code: ERROR_CODES.INVALID_SAVE_VERSION, message: '存档版本不支持' }
  }
  const numericFields = ['coins', 'popularity', 'day', 'maxDay', 'shopLevel']
  for (const field of numericFields) {
    if (input[field] !== undefined && !Number.isFinite(input[field])) {
      return { ok: false, code: ERROR_CODES.INVALID_SAVE_DATA, message: `存档字段${field}无效` }
    }
  }
  if (input.phase !== undefined && !Object.prototype.hasOwnProperty.call(PHASE_TRANSITIONS, input.phase)) {
    return { ok: false, code: ERROR_CODES.INVALID_SAVE_DATA, message: '存档阶段无效' }
  }

  const defaults = createDefaultGameState(editionConfig)
  const value = {
    ...defaults,
    ...input,
    schemaVersion: 3,
    edition: defaults.edition,
    maxDay: defaults.maxDay,
    storeExp: version < 2 ? 0 : (Number.isFinite(input.storeExp) ? input.storeExp : 0),
    inventory: mergeObject(defaults.inventory, input.inventory),
    upgrades: mergeObject(defaults.upgrades, input.upgrades),
    statistics: mergeObject(defaults.statistics, input.statistics),
    settings: mergeObject(defaults.settings, input.settings),
    dayHistory: Array.isArray(input.dayHistory) ? input.dayHistory : [],
    currentDay: mergeDayState(Number(input.day) || defaults.day, input.currentDay),
    businessSnapshot: mergeBusinessSnapshot(input.businessSnapshot, defaults, Number(input.day) || defaults.day)
  }
  if (value.currentDay && !isRecoverableCustomerPlan(value.currentDay.customerPlan)) {
    return { ok: false, code: ERROR_CODES.INVALID_SAVE_DATA, message: '存档顾客计划无效' }
  }
  if (
    value.businessSnapshot &&
    value.businessSnapshot.currentDay &&
    !isRecoverableCustomerPlan(value.businessSnapshot.currentDay.customerPlan)
  ) {
    return { ok: false, code: ERROR_CODES.INVALID_SAVE_DATA, message: '营业快照顾客计划无效' }
  }
  // V1.1 shelfSlot6 prerequisite compatibility: a save that owns shelfSlot6
  // without shelfSlot5 (pre-prerequisite-fix purchase) is normalized additively.
  // The player already paid for the 6th slot; never degrade their capability.
  if (value.upgrades.shelfSlot6 === true && value.upgrades.shelfSlot5 !== true) {
    value.upgrades.shelfSlot5 = true
  }
  if (
    value.businessSnapshot &&
    value.businessSnapshot.upgrades &&
    value.businessSnapshot.upgrades.shelfSlot6 === true &&
    value.businessSnapshot.upgrades.shelfSlot5 !== true
  ) {
    value.businessSnapshot.upgrades.shelfSlot5 = true
  }
  if (!value.currentDay && !['HOME', 'ENDING', 'BOOT'].includes(value.phase)) {
    value.phase = 'HOME'
    value.currentDay = null
  }
  // Recover shopLevel from storeExp (fix 1.3.19 upgradeEngine bug)
  if (Number.isFinite(value.storeExp)) {
    const levels = balanceConfig.shopExpConfig.levels
    const derived = levels.filter(l => l.expRequired <= value.storeExp).reduce((best, l) => (l.level > best.level ? l : best), levels[0])
    if (derived) value.shopLevel = derived.level
  }
  if (version < 3 && value.currentDay && (!Array.isArray(value.currentDay.shelfProductIds) || value.currentDay.shelfProductIds.length === 0)) {
    const unlocked = Object.keys(products).filter((pid) => {
      const p = products[pid]
      if (!p || !editionConfig.availableProducts.includes(pid)) return false
      if (p.unlockedByDefault === true) return true
      if (p.requiredUpgrade && value.upgrades[p.requiredUpgrade] === true) return true
      if (p.unlockLevel && value.shopLevel >= p.unlockLevel) return true
      return false
    })
    value.currentDay.shelfProductIds = unlocked.slice(0, 4)
  }
  if (value.currentDay && value.currentDay.missedDemandCount === undefined) {
    value.currentDay.missedDemandCount = 0
  }
  if (['BUSINESS', 'BUSINESS_RESTART'].includes(value.phase) && !value.businessSnapshot) {
    return { ok: false, code: ERROR_CODES.INVALID_SAVE_DATA, message: '营业存档缺少快照' }
  }
  const stateValidation = validateGameState(value)
  if (!stateValidation.ok) {
    return {
      ok: false,
      code: ERROR_CODES.INVALID_SAVE_DATA,
      message: '存档状态无效',
      errors: stateValidation.errors
    }
  }
  if (value.businessSnapshot) {
    const snapshot = value.businessSnapshot
    const snapshotValidation = validateGameState({
      ...value,
      phase: 'BUSINESS_RESTART',
      coins: snapshot.coins,
      popularity: snapshot.popularity,
      inventory: snapshot.inventory,
      upgrades: snapshot.upgrades,
      currentDay: snapshot.currentDay
    })
    if (!snapshotValidation.ok || snapshot.dayNumber !== value.day) {
      return {
        ok: false,
        code: ERROR_CODES.INVALID_SAVE_DATA,
        message: '营业快照无效',
        errors: snapshotValidation.errors
      }
    }
  }
  return { ok: true, value, migrated: version !== 3 || JSON.stringify(value) !== JSON.stringify(input) }
}
