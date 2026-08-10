import test from 'node:test'
import assert from 'node:assert'
import { products } from '../src/common/config/products.js'
import { getDemandWeight, getDailyFocusMultipliers, getBriefingHint } from '../src/common/core/demandEngine.js'

test('daily focus: theoretical impact analysis', () => {
  const fullPids = Object.keys(products)
  const seed = 42

  const modes = ['noFocus', 'withFocus']
  for (const mode of modes) {
    const focus = mode === 'noFocus' ? {} : getDailyFocusMultipliers(11, fullPids, null, seed)
    const ctx = { eventId: null }
    if (mode === 'withFocus') { ctx.dailyFocusMultiplier = focus; ctx.dailyNonFocusMultiplier = 0.2 }
    const shares = {}
    let total = 0
    for (const pid of fullPids) {
      const w = getDemandWeight(pid, 'student', ctx)
      const cat = (products[pid] && products[pid].category) || '?'
      shares[cat] = (shares[cat] || 0) + w
      total += w
    }
    const sorted = Object.entries(shares).sort((a, b) => b[1] - a[1])
    console.log(`\n--- Category shares (student, ${mode}, seed=${seed}) ---`)
    for (const [cat, v] of sorted) {
      console.log(`  ${cat.padEnd(16)} ${(v / total * 100).toFixed(1)}%`)
    }
  }

  const focus = getDailyFocusMultipliers(11, fullPids, null, seed)
  const fPids = Object.keys(focus)
  const nonFPids = fullPids.filter(p => !focus[p])
  const focusAvg = fPids.reduce((s, p) => s + getDemandWeight(p, 'student', { eventId: null, dailyFocusMultiplier: focus, dailyNonFocusMultiplier: 0.2 }), 0) / fPids.length
  const nonFocusAvg = nonFPids.reduce((s, p) => s + getDemandWeight(p, 'student', { eventId: null, dailyFocusMultiplier: focus, dailyNonFocusMultiplier: 0.2 }), 0) / nonFPids.length
  console.log(`\nFocus products (${fPids.length}): avg weight=${focusAvg.toFixed(1)}`)
  console.log(`Non-focus (${nonFPids.length}): avg weight=${nonFocusAvg.toFixed(1)}`)
  console.log(`Ratio: ${(focusAvg / nonFocusAvg).toFixed(2)}x`)
  console.log(`Focus demand share (estimate): ${(focusAvg * fPids.length / (focusAvg * fPids.length + nonFocusAvg * nonFPids.length) * 100).toFixed(1)}%`)

  // Briefing hint from a sample plan
  const samplePlan = [
    { customerType: 'student', items: [{ productId: 'water', quantity: 1 }] },
    { customerType: 'student', items: [{ productId: 'water', quantity: 1 }, { productId: 'water', quantity: 1 }] },
    { customerType: 'snackFan', items: [{ productId: 'spicyStrip', quantity: 1 }] },
    { customerType: 'student', items: [{ productId: 'candy', quantity: 1 }] },
    { customerType: 'athlete', items: [{ productId: 'water', quantity: 1 }] },
    { customerType: 'student', items: [{ productId: 'spicyStrip', quantity: 1 }] },
    { customerType: 'teacher', items: [{ productId: 'candy', quantity: 2 }] },
  ]
  const hint = getBriefingHint(samplePlan)
  console.log(`\nBriefing hint (sample plan): "${hint}"`)
  assert.ok(hint.length > 0)

  assert.ok(true)
})
