import { editionConfig as trialDefaults, fullEditionConfig as fullDefaults } from '../config/edition.js'
import { products as productDefaults } from '../config/products.js'
import { customers as customerDefaults } from '../config/customers.js'
import { events as eventDefaults } from '../config/events.js'
import { challenges as challengeDefaults } from '../config/challenges.js'
import { upgrades as upgradeDefaults } from '../config/upgrades.js'

function findCaseMatch(id, keys) {
  const normalized = String(id).toLowerCase()
  return keys.find((key) => key.toLowerCase() === normalized)
}

function checkCategory(categoryName, values, errors) {
  const seen = new Map()
  for (const key of Object.keys(values)) {
    const item = values[key]
    if (!item || item.id !== key) {
      errors.push({
        path: `${categoryName}.${key}.id`,
        id: item && item.id,
        expected: key,
        message: item && String(item.id).toLowerCase() === key.toLowerCase()
          ? `${categoryName} ID大小写不一致`
          : `${categoryName}对象键与内部ID不一致`
      })
    }
    if (item && seen.has(item.id)) {
      errors.push({ path: `${categoryName}.${key}.id`, id: item.id, message: `${categoryName}存在重复ID` })
    }
    if (item) seen.set(item.id, key)
  }
}

function checkIds(path, ids, values, errors) {
  if (ids === 'all') return
  const keys = Object.keys(values)
  ids.forEach((id, index) => {
    if (values[id]) return
    const expected = findCaseMatch(id, keys)
    errors.push({
      path: `${path}[${index}]`,
      id,
      expected,
      message: expected ? `${path} ID大小写不一致` : `${path}引用不存在的ID`
    })
  })
}

export function validateConfigReferences(overrides = {}) {
  const trial = overrides.editionConfig || trialDefaults
  const full = overrides.fullEditionConfig || fullDefaults
  const products = overrides.products || productDefaults
  const customers = overrides.customers || customerDefaults
  const events = overrides.events || eventDefaults
  const challenges = overrides.challenges || challengeDefaults
  const upgrades = overrides.upgrades || upgradeDefaults
  const errors = []

  checkCategory('products', products, errors)
  checkCategory('customers', customers, errors)
  checkCategory('events', events, errors)
  checkCategory('challenges', challenges, errors)
  checkCategory('upgrades', upgrades, errors)

  checkIds('editionConfig.availableProducts', trial.availableProducts, products, errors)
  checkIds('editionConfig.visibleLockedProducts', trial.visibleLockedProducts, products, errors)
  checkIds('editionConfig.availableEvents', trial.availableEvents, events, errors)
  checkIds('editionConfig.availableChallenges', trial.availableChallenges, challenges, errors)
  checkIds('editionConfig.availableUpgrades', trial.availableUpgrades, upgrades, errors)
  checkIds('editionConfig.visibleLockedUpgrades', trial.visibleLockedUpgrades, upgrades, errors)
  checkIds('fullEditionConfig.availableProducts', full.availableProducts, products, errors)
  checkIds('fullEditionConfig.availableEvents', full.availableEvents, events, errors)
  checkIds('fullEditionConfig.availableChallenges', full.availableChallenges, challenges, errors)
  checkIds('fullEditionConfig.availableUpgrades', full.availableUpgrades, upgrades, errors)

  for (const id of trial.availableProducts) {
    if (trial.visibleLockedProducts.includes(id)) {
      errors.push({ path: 'editionConfig', id, message: '商品不能同时开放和锁定' })
    }
  }
  for (const id of trial.availableUpgrades) {
    if (trial.visibleLockedUpgrades.includes(id)) {
      errors.push({ path: 'editionConfig', id, message: '升级不能同时开放和锁定' })
    }
  }
  if (trial.availableProducts.includes('soda')) {
    errors.push({ path: 'editionConfig.availableProducts', id: 'soda', message: '体验版不能开放汽水' })
  }
  for (const id of ['refrigerator', 'fastCheckout']) {
    if (trial.availableUpgrades.includes(id)) {
      errors.push({ path: 'editionConfig.availableUpgrades', id, message: '体验版不能开放锁定升级' })
    }
  }

  for (const productId of Object.keys(products)) {
    const required = products[productId].requiredUpgrade
    if (required && !upgrades[required]) {
      errors.push({
        path: `products.${productId}.requiredUpgrade`,
        id: required,
        message: products[required] || customers[required] || events[required] || challenges[required]
          ? '商品升级引用存在错误类型'
          : '商品引用无效升级ID'
      })
    }
  }
  for (const customerId of Object.keys(customers)) {
    for (const field of ['allowedProducts', 'preferredProducts']) {
      for (const productId of customers[customerId][field] || []) {
        if (!products[productId]) {
          errors.push({ path: `customers.${customerId}.${field}`, id: productId, message: '顾客引用无效商品ID' })
        }
      }
    }
  }
  for (const eventId of Object.keys(events)) {
    const event = events[eventId]
    for (const field of ['productDemandMultipliers', 'productPriceBonuses']) {
      for (const productId of Object.keys(event[field] || {})) {
        if (!products[productId]) errors.push({ path: `events.${eventId}.${field}`, id: productId, message: '事件引用无效商品ID' })
      }
    }
    for (const customerId of Object.keys(event.customerWeightMultipliers || {})) {
      if (!customers[customerId]) errors.push({ path: `events.${eventId}.customerWeightMultipliers`, id: customerId, message: '事件引用无效顾客ID' })
    }
    const excludedProductId = event.heatExcludedProductId
    if (excludedProductId && !products[excludedProductId]) {
      errors.push({ path: `events.${eventId}.heatExcludedProductId`, id: excludedProductId, message: '事件引用无效商品ID' })
    }
  }
  for (const challengeId of Object.keys(challenges)) {
    const productId = challenges[challengeId].productId
    if (productId && !products[productId]) {
      errors.push({ path: `challenges.${challengeId}.productId`, id: productId, message: '挑战引用无效商品ID' })
    }
  }

  return { ok: errors.length === 0, errors }
}
