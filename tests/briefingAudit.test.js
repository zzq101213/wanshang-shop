import test from 'node:test'
import assert from 'node:assert'
import { products } from '../src/common/config/products.js'
import { getBriefingHint } from '../src/common/core/demandEngine.js'

test('briefing audit: canonical summary comes from the final customer plan', () => {
  const plan = [
    { productId: 'water' },
    { productId: 'bread' },
    { productId: 'bread' },
    { productId: 'stationery' }
  ]

  assert.equal(
    getBriefingHint(plan),
    '主食 比较走俏 · 面包\n饮水 需求偏热 · 矿泉水\n文具 需求偏热 · 文具'
  )
})

test('briefing audit: no 病句, no undefined, max 3 lines', () => {
  const allPids = Object.keys(products)
  // Generate various plans and check hints
  for (let i = 0; i < 100; i++) {
    const plan = []
    const count = 5 + (i % 8)
    for (let j = 0; j < count; j++) {
      const pid = allPids[(i * 7 + j * 3) % allPids.length]
      plan.push({ customerType: 'student', items: [{ productId: pid, quantity: 1 }] })
    }
    const hint = getBriefingHint(plan)
    assert.ok(typeof hint === 'string', 'hint must be string')
    assert.ok(!hint.includes('undefined'), `hint contains undefined: "${hint}"`)
    assert.ok(!hint.includes('吃') && !hint.includes('喝'), `hint has verb mismatch: "${hint}"`)
    const lines = hint.split('\n')
    assert.ok(lines.length <= 3, `max 3 lines, got ${lines.length}: "${hint}"`)
  }
  assert.ok(true)
})

test('briefing audit: strong hint never produces 0-demand product', () => {
  // Manual check: if a product appears in hint, it must appear in plan
  for (let i = 0; i < 50; i++) {
    const allPids = Object.keys(products)
    const plan = []
    const chosen = new Set()
    for (let j = 0; j < 7; j++) {
      const pid = allPids[(i * 13 + j * 7) % allPids.length]
      plan.push({ items: [{ productId: pid, quantity: 1 }] })
      chosen.add(pid)
    }
    const hint = getBriefingHint(plan)
    // Extract product names from hint
    for (const pid of allPids) {
      const name = products[pid] ? products[pid].name : ''
      if (name && hint.includes(name)) {
        assert.ok(chosen.has(pid), `hint mentions ${name} but not in plan: "${hint}"`)
      }
    }
  }
  assert.ok(true)
})
