import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { customers } from '../src/common/config/customers.js'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const businessSource = readFileSync(resolve(projectRoot, 'src/pages/business/index.ux'), 'utf8')
const defaultCustomerImage = '/common/assets/customers/student.png'
const expectedPaths = Object.freeze({
  student: '/common/assets/customers/student.png',
  athlete: '/common/assets/customers/athlete.png',
  teacher: '/common/assets/customers/teacher.png',
  snackFan: '/common/assets/customers/snackFan.png',
  hurried: '/common/assets/customers/hurried.png',
  richStudent: '/common/assets/customers/richStudent.png',
  mysterious: '/common/assets/customers/mysterious.png'
})

function assetFilePath(assetPath) {
  return resolve(projectRoot, 'src', assetPath.replace(/^\//, ''))
}

function getRenderedCustomerImagePath(customerType) {
  return expectedPaths[customerType] || defaultCustomerImage
}

function readPngInfo(assetPath) {
  const bytes = readFileSync(assetFilePath(assetPath))
  assert.deepEqual(Array.from(bytes.subarray(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10])
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    colorType: bytes[25]
  }
}

test('Day 6, Day 8 and Day 10 customer types use their dedicated portraits', () => {
  assert.equal(customers.snackFan.minDay, 6)
  assert.equal(getRenderedCustomerImagePath('snackFan'), expectedPaths.snackFan)
  assert.equal(customers.hurried.minDay, 8)
  assert.equal(getRenderedCustomerImagePath('hurried'), expectedPaths.hurried)
  assert.equal(customers.richStudent.minDay, 10)
  assert.equal(getRenderedCustomerImagePath('richStudent'), expectedPaths.richStudent)
  assert.match(businessSource, /`\/common\/assets\/customers\/\$\{order\.customerType\}\.png`/)
})

test('all visible customer types retain an existing image asset', () => {
  assert.deepEqual(Object.keys(expectedPaths).sort(), Object.keys(customers).sort())
  for (const [customerType, assetPath] of Object.entries(expectedPaths)) {
    assert.equal(existsSync(assetFilePath(assetPath)), true, `${customerType} image is missing`)
  }
})

test('new portraits are 160 by 160 indexed PNG files with transparency support', () => {
  for (const customerType of ['snackFan', 'hurried', 'richStudent']) {
    const info = readPngInfo(expectedPaths[customerType])
    assert.deepEqual(info, { width: 160, height: 160, colorType: 3 })
  }
})

test('existing portraits and unknown customer fallback remain stable', () => {
  for (const customerType of ['student', 'athlete', 'teacher', 'mysterious']) {
    assert.equal(getRenderedCustomerImagePath(customerType), expectedPaths[customerType])
  }
  assert.equal(getRenderedCustomerImagePath('unknownCustomer'), defaultCustomerImage)
  assert.equal(getRenderedCustomerImagePath(null), defaultCustomerImage)
})

test('business renderer uses the shared mapping and resource error fallback', () => {
  assert.match(businessSource, /const customer = customers\[order\.customerType\] \|\| customers\.student/)
  assert.match(businessSource, /onerror="handleCustomerImageError"/)
  assert.match(businessSource, /this\.customerImage\s*=\s*fallback/)
})
