import test from 'node:test'
import assert from 'node:assert/strict'

import { validateConfigReferences } from '../src/common/validation/configValidator.js'
import { editionConfig } from '../src/common/config/edition.js'
import { products } from '../src/common/config/products.js'

test('shipped configuration has no invalid IDs or references', () => {
  const result = validateConfigReferences()
  assert.equal(result.ok, true)
  assert.deepEqual(result.errors, [])
})

test('validator reports case mismatch, locked trial content and invalid references together', () => {
  const brokenProducts = {
    ...products,
    candy: { ...products.candy, id: 'Candy', requiredUpgrade: 'missingUpgrade' }
  }
  const brokenEdition = {
    ...editionConfig,
    availableProducts: ['candy', 'soda', 'spicystrip'],
    availableUpgrades: ['extendedShelf', 'refrigerator']
  }
  const result = validateConfigReferences({
    products: brokenProducts,
    editionConfig: brokenEdition
  })

  assert.equal(result.ok, false)
  assert.ok(result.errors.some((error) => error.message.includes('大小写')))
  assert.ok(result.errors.some((error) => error.id === 'soda'))
  assert.ok(result.errors.some((error) => error.id === 'refrigerator'))
  assert.ok(result.errors.some((error) => error.id === 'missingUpgrade'))
})

test('validator identifies a cross-category reference as the wrong type', () => {
  const result = validateConfigReferences({
    products: {
      ...products,
      soda: { ...products.soda, requiredUpgrade: 'candy' }
    }
  })

  assert.equal(result.ok, false)
  assert.ok(result.errors.some((error) => error.message.includes('错误类型')))
})
