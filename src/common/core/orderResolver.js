import { products } from '../config/products.js'
import { customers } from '../config/customers.js'
import { getEffectiveSellPrice } from './economy.js'
import { balanceConfig } from '../config/balance.js'

function createFailure(result, popularityChange, message) {
  return { ok: true, result, coinChange: 0, popularityChange, inventoryChange: {}, comboAction: 'RESET', vibration: 'ERROR', message }
}

export function calcOrderIncome(order, eventId) {
  const product = products[order && order.productId]
  if (!product) return 0
  const multiplier = order.isEmergency ? balanceConfig.emergencyPriceMultiplier
    : order.isMysterious ? customers.mysterious.priceMultiplier : 1
  const customer = customers[order.customerType]
  const bonus = customer && customer.successBonusCoins ? customer.successBonusCoins : 0
  return getEffectiveSellPrice(product, eventId) * multiplier + bonus
}

export function resolveOrder(input) {
  const order = input && input.order ? input.order : {}
  const inventory = input && input.inventory ? input.inventory : {}
  const context = input && input.context ? input.context : {}
  const shelfProductIds = input && Array.isArray(input.shelfProductIds) ? input.shelfProductIds : []

  if (input && input.failureCause === 'PRODUCT_NOT_ON_SHELF') {
    return createFailure('PRODUCT_NOT_ON_SHELF', -1, '没上架')
  }
  if (input && input.failureCause === 'OUT_OF_STOCK') {
    return createFailure('OUT_OF_STOCK', -2, '缺货')
  }
  if (input && input.timedOut === true) {
    return createFailure('TIMEOUT', -2, '超时')
  }

  const items = Array.isArray(order.items) ? order.items : [{ productId: order.productId || 'candy', quantity: 1 }]
  if (items.length === 0) return createFailure('WRONG_PRODUCT', -1, '订单异常')

  if (shelfProductIds.length > 0) {
    for (const item of items) {
      if (!shelfProductIds.includes(item.productId)) {
        return createFailure('PRODUCT_NOT_ON_SHELF', -1, '没上架')
      }
    }
  }

  if (input.selectedProductId !== undefined && input.selectedProductId !== null) {
    const pid = input.selectedProductId
    const hasItem = items.some((it) => it.productId === pid)
    if (!hasItem) {
      const customer = customers[order.customerType]
      const penalty = Math.min(3, 1 + (customer && customer.wrongClickExtraPenalty ? customer.wrongClickExtraPenalty : 0))
      return createFailure('WRONG_PRODUCT', -penalty, '拿错了')
    }
    const totalQty = items.reduce((s, it) => it.productId === pid ? s + (it.quantity || 1) : s, 0)
    if (items.length === 1 && totalQty <= 1) {
      return commitSuccess(order, items, inventory, context)
    }
    return { ok: true, result: 'CORRECT_CLICK', coinChange: 0, popularityChange: 0, inventoryChange: {}, comboAction: 'NONE', vibration: 'SUCCESS', message: '' }
  }

  for (const item of items) {
    if ((Number(inventory[item.productId]) || 0) < (item.quantity || 1)) {
      return createFailure('OUT_OF_STOCK', -2, '缺货')
    }
  }

  return commitSuccess(order, items, inventory, context)
}

function commitSuccess(order, items, inventory, context) {
  for (const item of items) {
    if ((Number(inventory[item.productId]) || 0) < (item.quantity || 1)) {
      return createFailure('OUT_OF_STOCK', -2, '缺货')
    }
  }
  const elapsedSeconds = Number(context.elapsedSeconds)
  let popularityChange = order.isEmergency ? balanceConfig.emergencyPopularityBonus : 0
  const customer = customers[order.customerType]
  if (order.customerType === 'teacher' && customer && elapsedSeconds <= Number(customer.quickServiceSeconds)) {
    popularityChange += customer.quickServicePopularity
  }

  const income = items.reduce((sum, item) => {
    const product = products[item.productId]
    if (!product) return sum
    const multiplier = order.isEmergency ? balanceConfig.emergencyPriceMultiplier : order.isMysterious ? customers.mysterious.priceMultiplier : 1
    return sum + getEffectiveSellPrice(product, context.eventId) * multiplier * (item.quantity || 1)
  }, 0)
  const bonus = customer && customer.successBonusCoins ? customer.successBonusCoins : 0

  const inventoryChange = {}
  for (const item of items) {
    inventoryChange[item.productId] = -(item.quantity || 1)
  }

  const result = { ok: true, result: 'SUCCESS', coinChange: income + bonus, popularityChange, inventoryChange, comboAction: 'INCREASE', vibration: 'SUCCESS', message: '+' + (income + bonus) + '金币' }
  if (Number.isFinite(elapsedSeconds)) result.elapsedSeconds = Math.max(0, elapsedSeconds)
  return result
}
