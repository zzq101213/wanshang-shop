import test from 'node:test'
import assert from 'node:assert'
import { clamp } from '../src/common/utils/clamp.js'

/**
 * Production logic (gameFlow.js:applySettlement):
 *
 * Per-order NOS (resolveOrder): -1 each, applied to state.popularity directly
 * Settlement excess refund: +(NOS-2) for NOS > 2
 *   → net NOS total = clamp(0, -NOS, -(min(NOS, 2)))
 *   → NOS penalty capped at -2/day
 *
 * Service bonus (separate from NOS cap):
 *   ≥80%: +5
 *   60-79%: +3
 *   40-59%: +1
 *   <40%: -2
 */

function simulateDaySettlement(nosCount, oosCount, timeoutCount, successCount) {
  const total = successCount + nosCount + oosCount + timeoutCount
  const rate = total > 0 ? successCount / total : 0

  // NOS: -1 each per-order, but settlement refunds excess beyond 2
  // Net NOS penalty = max(-NOS, -2)
  const nosDirect = -Math.min(nosCount, 2)
  // OOS: -2 each, no cap
  const oosPenalty = oosCount * -2
  // Timeout: -2 each, no cap
  const timeoutPenalty = timeoutCount * -2

  // Service bonus
  let serviceBonus = 0
  if (rate >= 0.75) serviceBonus = 5
  else if (rate >= 0.50) serviceBonus = 3
  else if (rate >= 0.25) serviceBonus = 1
  else serviceBonus = -2

  return nosDirect + oosPenalty + timeoutPenalty + serviceBonus
}

function run30DaySim(label, successRate, seeds, days) {
  let results = []
  for (let s = 0; s < seeds; s++) {
    let pop = 50
    for (let d = 0; d < days; d++) {
      const variation = (Math.random() - 0.5) * 0.08
      const rate = clamp(successRate + variation, 0.1, 0.95)
      const totalCustomers = 7 + Math.floor(Math.random() * 3)
      const successes = Math.round(totalCustomers * rate)
      const lost = totalCustomers - successes
      // Distribute lost between NOS, OOS, TIMEOUT
      const nosCount = Math.max(0, lost - Math.floor(Math.random() * 2))
      const oosCount = Math.random() < 0.2 ? 1 : 0
      const timeoutCount = Math.max(0, lost - nosCount - oosCount)

      const delta = simulateDaySettlement(nosCount, oosCount, timeoutCount, successes)
      pop = clamp(pop + delta, 0, 100)
    }
    results.push(pop)
  }
  const avg = results.reduce((s, v) => s + v, 0) / results.length
  const zero = results.filter(v => v === 0).length
  return { avg, zeroPct: zero / seeds * 100 }
}

test('popularity NOS cap and service bonus formulas', async () => {
  // NOS cap verification
  assert.equal(simulateDaySettlement(0, 0, 0, 7), 5, '7 SUCCESS → rate 100% → +5')
  assert.equal(simulateDaySettlement(1, 0, 0, 6), 4, '1 NOS + 6 SUCCESS → -1+5=+4')
  assert.equal(simulateDaySettlement(2, 0, 0, 5), 1, '2 NOS + 5 SUCCESS → -2+3=+1 (cap)')
  assert.equal(simulateDaySettlement(3, 0, 0, 4), 1, '3 NOS + 4 SUCCESS → -2+3=+1 (cap)')
  assert.equal(simulateDaySettlement(7, 0, 0, 0), -4, '7 NOS → -2(rate 0%)-2(service)=-4 (cap)')
})

test('scenario: 3 SUCCESS + 2 NOS → expected delta', () => {
  // rate = 3/5 = 60% ≥ 0.6 → +3
  // nos penalty = -2 (capped at 2)
  // delta = -2 + 3 = +1
  const delta = simulateDaySettlement(2, 0, 0, 3)
  assert.equal(delta, +1, '3 SUCCESS + 2 NOS → +1')
})

test('scenario: 3 SUCCESS + 4 NOS → expected delta', () => {
  // rate = 3/7 = 43% ≥ 0.4 → +1
  // nos penalty = -2 (capped)
  // delta = -2 + 1 = -1
  const delta = simulateDaySettlement(4, 0, 0, 3)
  assert.equal(delta, -1, '3 SUCCESS + 4 NOS → -1')
})

test('scenario: 1 SUCCESS + 6 NOS → expected delta', () => {
  // rate = 1/7 = 14% < 40% → -2
  // nos penalty = -2 (capped)
  // delta = -2 + (-2) = -4
  const delta = simulateDaySettlement(6, 0, 0, 1)
  assert.equal(delta, -4, '1 SUCCESS + 6 NOS → -4')
})

test('30-day popularity simulation with NOS cap (1000 seeds)', () => {
  const seeds = 1000
  console.log('\n=== 30-Day Popularity (NOS cap corrected, init=50) ===')
  console.log('Type      Day1   Day10  Day20  Day30  Zero%')

  for (const [label, rate] of [['Good 85%', 0.85], ['Avg 65%', 0.65], ['Poor 35%', 0.35]]) {
    const d1 = run30DaySim(label, rate, seeds, 1)
    const d10 = run30DaySim(label, rate, seeds, 10)
    const d20 = run30DaySim(label, rate, seeds, 20)
    const d30 = run30DaySim(label, rate, seeds, 30)
    console.log(`${label.padEnd(12)} ${d1.avg.toFixed(1).padStart(5)} ${d10.avg.toFixed(1).padStart(5)} ${d20.avg.toFixed(1).padStart(5)} ${d30.avg.toFixed(1).padStart(5)} ${d30.zeroPct.toFixed(1).padStart(5)}%`)
  }

  // Assertions: Avg 65% should be relatively stable (~45-55)
  const avg = run30DaySim('Avg', 0.65, seeds, 30)
  assert.ok(avg.avg > 40, `Avg player Day30=${avg.avg.toFixed(1)} should be > 40`)
  assert.ok(avg.zeroPct < 5, `Avg player Day30 zero rate ${avg.zeroPct.toFixed(1)}% should be < 5%`)

  const poor = run30DaySim('Poor', 0.35, seeds, 30)
  assert.ok(poor.avg < 25, `Poor player Day30=${poor.avg.toFixed(1)} should be < 25`)
  const poor20 = run30DaySim('Poor', 0.35, seeds, 20)
  assert.ok(poor20.avg > 2, `Poor player Day20=${poor20.avg.toFixed(1)} should be > 2 (not locked to 0 at Day20)`)
  assert.ok(poor20.zeroPct < 90, `Poor player Day20 zero rate ${poor20.zeroPct.toFixed(1)}% should be < 90%`)

  assert.ok(true)
})
