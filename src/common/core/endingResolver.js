import { clamp } from '../utils/clamp.js'
import { balanceConfig } from '../config/balance.js'
import { upgrades as defaultUpgradeConfig } from '../config/upgrades.js'

function calcInventoryRefund(inventory, productConfig) {
  let inventoryRefund = 0
  for (const productId of Object.keys(inventory || {})) {
    const product = productConfig[productId]
    if (!product) continue
    const quantity = Math.max(0, Math.floor(Number(inventory[productId]) || 0))
    inventoryRefund += quantity * Math.max(0, Number(product.buyPrice) || 0)
  }
  return inventoryRefund
}

function calcConfiguredUpgradeRefund(ownedUpgrades, upgradeConfig, refundField) {
  let upgradeRefund = 0
  for (const upgradeId of Object.keys(upgradeConfig || {})) {
    if (!ownedUpgrades || ownedUpgrades[upgradeId] !== true) continue
    upgradeRefund += Math.max(0, Number(upgradeConfig[upgradeId][refundField]) || 0)
  }
  return upgradeRefund
}

export function calcTrialTotalValue(coins, inventory, ownedUpgrades, productConfig) {
  const safeCoins = Math.max(0, Number(coins) || 0)
  const inventoryRefund = calcInventoryRefund(inventory, productConfig)
  const upgradeRefund = calcConfiguredUpgradeRefund(ownedUpgrades, defaultUpgradeConfig, 'trialRefund')
  return {
    totalValue: safeCoins + inventoryRefund + upgradeRefund,
    inventoryRefund,
    upgradeRefund
  }
}

export function calcFullTotalValue(
  coins,
  inventory,
  ownedUpgrades,
  productConfig,
  upgradeConfig = defaultUpgradeConfig
) {
  const safeCoins = Math.max(0, Number(coins) || 0)
  const inventoryRefund = calcInventoryRefund(inventory, productConfig)
  const upgradeRefund = calcConfiguredUpgradeRefund(ownedUpgrades, upgradeConfig, 'fullRefund')
  return {
    totalValue: safeCoins + inventoryRefund + upgradeRefund,
    inventoryRefund,
    upgradeRefund
  }
}

export function resolveTrialRating(trialValue, popularity) {
  const safeValue = Math.max(0, Number(trialValue) || 0)
  const safePopularity = clamp(popularity, 0, 100)
  if (
    safeValue >= balanceConfig.trialRatings.famous.value &&
    safePopularity >= balanceConfig.trialRatings.famous.popularity
  ) {
    return { id: 'FAMOUS', text: '你的店已经在校园里出名了！' }
  }
  if (
    safeValue >= balanceConfig.trialRatings.stable.value &&
    safePopularity >= balanceConfig.trialRatings.stable.popularity
  ) {
    return { id: 'STABLE', text: '小卖部已经顺利站稳脚跟。' }
  }
  return { id: 'TRY_AGAIN', text: '再调整一次进货方案会更好。' }
}

export function resolveFullRating(totalValue, popularity, completedChallenges, ratings = balanceConfig.fullRatings) {
  const safeValue = Math.max(0, Number(totalValue) || 0)
  const safePopularity = clamp(popularity, 0, 100)
  const safeCompletedChallenges = Math.max(0, Math.floor(Number(completedChallenges) || 0))
  const orderedRatings = Array.isArray(ratings) ? ratings : []
  const rating = orderedRatings.find((item) => (
    safeValue >= Number(item.value) &&
    safePopularity >= Number(item.popularity) &&
    safeCompletedChallenges >= (Number(item.completedChallenges) || 0)
  )) || orderedRatings[orderedRatings.length - 1]
  if (!rating) return { id: 'NEW_START', text: '再调一调进货与服务节奏，下次会更好。' }
  return { id: rating.id, text: rating.text }
}
