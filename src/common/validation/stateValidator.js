import { sumInventory } from '../utils/numberUtils.js'
import { deriveInventoryCapacity, getMaxShelfProducts } from '../core/economy.js'

const PHASES_REQUIRING_DAY = Object.freeze([
  'DAILY_BRIEFING',
  'STOCKING',
  'BUSINESS_RESTART',
  'BUSINESS',
  'SETTLEMENT'
])

export function validateGameState(state) {
  const errors = []
  if (!state || typeof state !== 'object') {
    return { ok: false, errors: [{ path: '', message: '游戏状态无效' }] }
  }
  if (!Number.isFinite(state.coins) || state.coins < 0) {
    errors.push({ path: 'coins', message: '金币必须为非负数' })
  }
  if (!Number.isFinite(state.popularity) || state.popularity < 0 || state.popularity > 100) {
    errors.push({ path: 'popularity', message: '人气必须在0到100之间' })
  }
  const inventory = state.inventory || {}
  for (const productId of Object.keys(inventory)) {
    if (!Number.isInteger(inventory[productId]) || inventory[productId] < 0) {
      errors.push({ path: `inventory.${productId}`, message: '库存必须为非负整数' })
    }
  }
  const capacity = deriveInventoryCapacity(state.upgrades)
  if (sumInventory(inventory) > capacity) {
    errors.push({ path: 'inventory', message: '库存超过货架容量' })
  }
  if (!Number.isInteger(state.day) || state.day < 1 || state.day > state.maxDay) {
    errors.push({ path: 'day', message: '营业日无效' })
  }
  if (PHASES_REQUIRING_DAY.includes(state.phase) && !state.currentDay) {
    errors.push({ path: 'currentDay', message: '当前阶段缺少营业日数据' })
  }
  if (state.currentDay) {
    const dayState = state.currentDay
    if (!Number.isInteger(dayState.dayNumber) || dayState.dayNumber !== state.day) {
      errors.push({ path: 'currentDay.dayNumber', message: '当前营业日与游戏日期不一致' })
    }
    if (PHASES_REQUIRING_DAY.includes(state.phase) && (!Array.isArray(dayState.customerPlan) || dayState.customerPlan.length === 0)) {
      errors.push({ path: 'currentDay.customerPlan', message: '当前营业日缺少顾客计划' })
    }
    const maxShelfProducts = getMaxShelfProducts(state.upgrades)
    if (
      Array.isArray(dayState.shelfProductIds) &&
      new Set(dayState.shelfProductIds).size > maxShelfProducts
    ) {
      errors.push({ path: 'currentDay.shelfProductIds', message: '上架商品数量超过货架槽位' })
    }
    if (dayState.productSales && typeof dayState.productSales === 'object') {
      for (const productId of Object.keys(dayState.productSales)) {
        if (!Number.isInteger(dayState.productSales[productId]) || dayState.productSales[productId] < 0) {
          errors.push({ path: `currentDay.productSales.${productId}`, message: '商品成交数必须为非负整数' })
        }
      }
    }
  }
  if (['BUSINESS', 'BUSINESS_RESTART'].includes(state.phase) && !state.businessSnapshot) {
    errors.push({ path: 'businessSnapshot', message: '营业阶段缺少快照' })
  }
  return { ok: errors.length === 0, errors }
}
