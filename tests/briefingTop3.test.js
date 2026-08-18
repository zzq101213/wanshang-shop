import test from 'node:test'
import assert from 'node:assert/strict'

import { products } from '../src/common/config/products.js'
import { getBriefingHint, getCustomerHint } from '../src/common/core/demandEngine.js'

function plan(entries) {
  return entries.map((entry, index) => ({
    index,
    customerType: entry.customerType || 'student',
    productId: entry.productId,
    items: [{ productId: entry.productId, quantity: 1 }],
    isMysterious: entry.customerType === 'mysterious'
  }))
}

test('briefing hint derives deterministically from the final customer plan', () => {
  const customerPlan = plan([
    { productId: 'water' },
    { productId: 'bread' },
    { productId: 'bread' },
    { productId: 'stationery' },
    { productId: 'cola' }
  ])
  const first = getBriefingHint(customerPlan)
  const second = getBriefingHint(customerPlan)
  assert.equal(first, second, 'same plan always produces the same hint')
  assert.equal(
    first,
    '主食 比较走俏 · 面包\n饮水 需求偏热 · 矿泉水\n文具 需求偏热 · 文具'
  )
})

test('briefing hint never exceeds 3 lines and never reads shelf or rerolls', () => {
  const allPids = Object.keys(products)
  for (let i = 0; i < 300; i++) {
    const entries = []
    for (let j = 0; j < 5 + (i % 9); j++) {
      entries.push({ productId: allPids[(i * 7 + j * 5) % allPids.length] })
    }
    const hint = getBriefingHint(plan(entries))
    assert.ok(!hint.includes('undefined'))
    assert.ok(hint.split('\n').length <= 3)
  }
  // explicit maxLines cap respected
  const twoLines = getBriefingHint(plan([
    { productId: 'water' }, { productId: 'bread' }, { productId: 'stationery' }, { productId: 'cola' }, { productId: 'milk' }
  ]), 2)
  assert.ok(twoLines.split('\n').length <= 2)
})

test('customer hint is deterministic and silent when no signal exists', () => {
  const silent = plan([
    { productId: 'candy' }, { productId: 'water' }, { productId: 'spicyStrip' },
    { productId: 'biscuit' }, { customerType: 'athlete', productId: 'water' }
  ])
  assert.equal(getCustomerHint(silent), '', 'no non-student type reaches 2 appearances')

  const signal = plan([
    { productId: 'candy' },
    { customerType: 'snackFan', productId: 'spicyStrip' },
    { customerType: 'snackFan', productId: 'biscuit' },
    { productId: 'water' }
  ])
  assert.equal(getCustomerHint(signal), '今天小吃货比较多')
  assert.equal(getCustomerHint(signal), getCustomerHint(signal), 'deterministic')
})

test('customer hint prefers the rarest strong signal and never hints plain student', () => {
  const mixed = plan([
    { customerType: 'athlete', productId: 'water' },
    { customerType: 'athlete', productId: 'water' },
    { customerType: 'richStudent', productId: 'smallToy' },
    { customerType: 'richStudent', productId: 'smallToy' },
    { productId: 'candy' }
  ])
  assert.equal(getCustomerHint(mixed), '土豪学生今天可能会来', 'rarer type wins ties')

  const studentHeavy = plan([
    { productId: 'candy' }, { productId: 'candy' }, { productId: 'water' },
    { productId: 'water' }, { productId: 'spicyStrip' }
  ])
  assert.equal(getCustomerHint(studentHeavy), '', 'student majority never produces a default hint')
})

test('mysterious customer always produces the mysterious hint', () => {
  const withMysterious = plan([
    { productId: 'candy' },
    { customerType: 'mysterious', productId: 'spicyStrip' },
    { productId: 'water' }
  ])
  assert.equal(getCustomerHint(withMysterious), '今天有神秘顾客光临')
})

test('briefing hints only mention products that exist in the plan', () => {
  const allPids = Object.keys(products)
  for (let i = 0; i < 100; i++) {
    const entries = []
    const chosen = new Set()
    for (let j = 0; j < 7; j++) {
      const pid = allPids[(i * 13 + j * 7) % allPids.length]
      entries.push({ productId: pid })
      chosen.add(pid)
    }
    const hint = getBriefingHint(plan(entries))
    for (const pid of allPids) {
      const name = products[pid] ? products[pid].name : ''
      if (name && hint.includes(name)) {
        assert.ok(chosen.has(pid), `hint mentions ${name} but it is not in the plan`)
      }
    }
  }
})
