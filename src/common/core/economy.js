import { products } from '../config/products.js'
import { events } from '../config/events.js'
import { upgrades as upgradeConfig } from '../config/upgrades.js'
import { ERROR_CODES } from '../../constants/errorCodes.js'
import { toNonNegativeInteger } from '../utils/numberUtils.js'
import { balanceConfig } from '../config/balance.js'

export function getMaxShelfProducts(ownedUpgrades) {
  let slots = Number(balanceConfig.maxShelfProducts) || 4
  for (const upgradeId of Object.keys(upgradeConfig || {})) {
    const bonus = upgradeConfig[upgradeId] && upgradeConfig[upgradeId].shelfSlotsBonus
    if (ownedUpgrades && ownedUpgrades[upgradeId] === true && Number(bonus) > 0) {
      slots += Number(bonus)
    }
  }
  return slots
}

export function deriveInventoryCapacity(ownedUpgrades) {
  let capacity = Number(balanceConfig.initialShelfWeight) || 12
  if (ownedUpgrades && ownedUpgrades.extendedShelf === true) {
    capacity += Number(balanceConfig.extendedShelfWeightBonus) || 0
  }
  if (ownedUpgrades && ownedUpgrades.capacityII === true && ownedUpgrades.extendedShelf === true) {
    const bonus = upgradeConfig.capacityII && upgradeConfig.capacityII.inventoryWeightBonus
    capacity += Number(bonus) || 0
  }
  if (
    ownedUpgrades && ownedUpgrades.capacityIII === true &&
    ownedUpgrades.capacityII === true && ownedUpgrades.extendedShelf === true
  ) {
    const bonus = upgradeConfig.capacityIII && upgradeConfig.capacityIII.inventoryWeightBonus
    capacity += Number(bonus) || 0
  }
  return capacity
}

export function calcInventoryWeight(inventory) {
  let weight = 0
  for (const productId of Object.keys(inventory || {})) {
    const product = products[productId]
    if (!product) continue
    weight += Math.max(0, toNonNegativeInteger(inventory[productId])) * (product.capacityCost || 1)
  }
  return weight
}

export function getPurchasePrice(product, eventId) {
  if (!product) return 0
  const basePrice = Math.max(0, Number(product.buyPrice) || 0)
  const discount = Math.max(0, Number(events[eventId] && events[eventId].purchasePriceDiscount) || 0)
  return Math.max(discount > 0 ? 1 : 0, basePrice - discount)
}

export function getEffectiveSellPrice(product, eventId) {
  if (!product) return 0
  const basePrice = Math.max(0, Number(product.sellPrice) || 0)
  const bonuses = events[eventId] && events[eventId].productPriceBonuses
  return basePrice + Math.max(0, Number(bonuses && bonuses[product.id]) || 0)
}

export function validateStockPlan(input) {
  const inventory = input && input.inventory ? input.inventory : {}
  const purchasePlan = input && input.purchasePlan ? input.purchasePlan : {}
  const available = input && Array.isArray(input.availableProductIds)
    ? input.availableProductIds
    : []
  const normalizedPlan = {}
  let cost = 0

  for (const productId of Object.keys(purchasePlan)) {
    const quantity = toNonNegativeInteger(purchasePlan[productId])
    if (quantity === 0) continue
    if (!available.includes(productId) || !products[productId]) {
      return { ok: false, code: ERROR_CODES.PRODUCT_LOCKED, message: '该商品体验版未开放' }
    }
    normalizedPlan[productId] = quantity
    cost += quantity * getPurchasePrice(products[productId], input.eventId)
  }

  const currentWeight = calcInventoryWeight(inventory)
  const planWeight = calcInventoryWeight(normalizedPlan)
  const totalWeight = currentWeight + planWeight
  const capacity = toNonNegativeInteger(input.shelfCapacity)
  if (totalWeight > capacity) {
    return { ok: false, code: ERROR_CODES.CAPACITY_EXCEEDED, message: '超过货架容量' }
  }

  const coins = Math.max(0, Number(input && input.coins) || 0)
  if (cost > coins) {
    return { ok: false, code: ERROR_CODES.INSUFFICIENT_COINS, message: '金币不足' }
  }

  return { ok: true, cost, normalizedPlan, totalWeight }
}

export function applyStockPlan(input) {
  const validation = validateStockPlan(input)
  if (!validation.ok) return validation

  const inventory = { ...(input.inventory || {}) }
  for (const productId of Object.keys(validation.normalizedPlan)) {
    inventory[productId] = toNonNegativeInteger(inventory[productId]) + validation.normalizedPlan[productId]
  }

  return {
    ok: true,
    cost: validation.cost,
    coins: Math.max(0, Number(input.coins) || 0) - validation.cost,
    inventory,
    totalWeight: validation.totalWeight
  }
}

export function createYesterdayPlan(input) {
  if (!input.previousTargetInventory) {
    return { ok: false, code: 'NO_PREVIOUS_PLAN', message: '暂无昨日方案' }
  }
  const availableIds = input.availableProductIds || []
  const desired = {}
  for (const productId of availableIds) {
    desired[productId] = Math.max(
      0,
      toNonNegativeInteger(input.previousTargetInventory[productId]) -
        toNonNegativeInteger(input.inventory[productId])
    )
  }

  const purchasePlan = {}
  for (const productId of availableIds) purchasePlan[productId] = 0
  let slots = Math.max(0, toNonNegativeInteger(input.shelfCapacity) - calcInventoryWeight(input.inventory))
  let coins = Math.max(0, Number(input.coins) || 0)
  let cost = 0
  const purchasePriority = balanceConfig.yesterdayPurchasePriority

  for (const productId of purchasePriority) {
    if (!availableIds.includes(productId)) continue
    const price = getPurchasePrice(products[productId], input.eventId)
    const capacityCost = (products[productId] && products[productId].capacityCost) || 1
    while (purchasePlan[productId] < desired[productId] && slots >= capacityCost && coins >= price) {
      purchasePlan[productId] += 1
      slots -= capacityCost
      coins -= price
      cost += price
    }
  }

  return { ok: true, purchasePlan, cost }
}
