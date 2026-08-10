import { products } from '../config/products.js'
import { events } from '../config/events.js'
import { challenges } from '../config/challenges.js'
import { upgrades } from '../config/upgrades.js'

function resolveCollection(value, registry) {
  if (value === 'all') return Object.keys(registry)
  return Array.isArray(value) ? value.slice() : []
}

export function resolveEditionConfig(config) {
  const source = config || {}
  return {
    ...source,
    availableProducts: resolveCollection(source.availableProducts, products),
    visibleLockedProducts: resolveCollection(source.visibleLockedProducts, products),
    availableEvents: resolveCollection(source.availableEvents, events),
    availableChallenges: resolveCollection(source.availableChallenges, challenges),
    availableUpgrades: resolveCollection(source.availableUpgrades, upgrades),
    visibleLockedUpgrades: resolveCollection(source.visibleLockedUpgrades, upgrades)
  }
}

export function getProductAvailability(config, ownedUpgrades, productId, shopLevel) {
  const edition = resolveEditionConfig(config)
  const product = products[productId]
  if (!product) {
    return { available: false, visible: false, code: 'PRODUCT_NOT_FOUND' }
  }
  if (!edition.availableProducts.includes(productId)) {
    return {
      available: false,
      visible: edition.visibleLockedProducts.includes(productId),
      code: 'EDITION_LOCKED'
    }
  }
  if (product.requiredUpgrade && (!ownedUpgrades || ownedUpgrades[product.requiredUpgrade] !== true)) {
    return {
      available: false,
      visible: true,
      code: 'UPGRADE_REQUIRED',
      requiredUpgrade: product.requiredUpgrade
    }
  }
  if (product.unlockLevel && (!shopLevel || shopLevel < product.unlockLevel)) {
    return {
      available: false,
      visible: true,
      code: 'LEVEL_REQUIRED',
      requiredLevel: product.unlockLevel
    }
  }
  return { available: true, visible: true, code: null }
}

export function getUnlockedProductIds(config, ownedUpgrades, shopLevel) {
  const edition = resolveEditionConfig(config)
  return edition.availableProducts.filter((productId) => (
    getProductAvailability(edition, ownedUpgrades, productId, shopLevel).available
  ))
}

export function isProductUnlocked(productId, config, ownedUpgrades, shopLevel) {
  const edition = resolveEditionConfig(config)
  const availability = getProductAvailability(edition, ownedUpgrades, productId, shopLevel)
  return availability.available
}
