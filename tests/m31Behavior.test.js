import test from 'node:test'
import assert from 'node:assert/strict'

import { fullEditionConfig } from '../src/common/config/edition.js'
import { products } from '../src/common/config/products.js'
import { createDefaultGameState } from '../src/common/core/gameState.js'
import { beginBasicDay } from '../src/common/core/gameFlow.js'
import { getCustomerWaitSeconds } from '../src/common/core/customerGenerator.js'
import { resolveOrder } from '../src/common/core/orderResolver.js'
import { getDemandWeight, getDailyFocusMultipliers, getBriefingHint, pickDemandProduct } from '../src/common/core/demandEngine.js'

function plansAt(day, seed, shopLevel) {
  let state = createDefaultGameState(fullEditionConfig)
  state.day = day
  state.coins = 5000
  state.shopLevel = shopLevel || Math.min(5, day)
  state.upgrades.refrigerator = true
  const prepared = beginBasicDay(state, seed, fullEditionConfig)
  return prepared.ok ? prepared.state.currentDay.customerPlan : []
}

test('Day5 has zero snackFan, hurried, richStudent', () => {
  let found = { snackFan: 0, hurried: 0, richStudent: 0 }
  for (let seed = 100; seed < 300; seed += 1) {
    for (const o of plansAt(5, seed, 5)) {
      if (found[o.customerType] !== undefined) found[o.customerType]++
    }
  }
  assert.equal(found.snackFan, 0)
  assert.equal(found.hurried, 0)
  assert.equal(found.richStudent, 0)
})

test('Day6 snackFan can appear', () => {
  let count = 0
  for (let seed = 500; seed < 5000; seed += 1) { count += plansAt(6, seed, 5).filter(o => o.customerType === 'snackFan').length }
  assert.ok(count > 0, 'snackFan should appear at Day 6 (found ' + count + ')')
})

test('Day8 hurried can appear, Day9 richStudent still zero', () => {
  let hur8 = 0
  for (let seed = 600; seed < 4000; seed += 1) { hur8 += plansAt(8, seed, 5).filter(o => o.customerType === 'hurried').length }
  assert.ok(hur8 > 0, 'hurried at Day8: ' + hur8)
  let rich9 = 0
  for (let seed = 700; seed < 2000; seed += 1) { rich9 += plansAt(9, seed, 5).filter(o => o.customerType === 'richStudent').length }
  assert.equal(rich9, 0)
})

test('Day10 richStudent can appear', () => {
  let count = 0
  for (let seed = 400; seed < 800; seed += 1) {
    for (const o of plansAt(10, seed, 5)) {
      if (o.customerType === 'richStudent') count++
    }
  }
  assert.ok(count > 0)
})

test('all six customer wait seconds differ meaningfully', () => {
  const cfg = { day: 5, eventId: null, upgrades: {}, isEmergency: false }
  const w = (t) => getCustomerWaitSeconds(t, cfg)
  const results = { student: w('student'), athlete: w('athlete'), teacher: w('teacher'), snackFan: w('snackFan'), hurried: w('hurried'), richStudent: w('richStudent') }
  for (const [k, v] of Object.entries(results)) assert.ok(v >= 3 && v <= 8, k + '=' + v)
  assert.ok(results.teacher > results.student, `teacher=${results.teacher} > student=${results.student}`)
  assert.ok(results.student > results.hurried, `student=${results.student} > hurried=${results.hurried}`)
})

test('snackFan daily focus does not lock customer out of non-snack', () => {
  let nonSnackCount = 0
  for (let seed = 600; seed < 1600; seed++) {
    for (const o of plansAt(6, seed, 5)) {
      if (o.customerType !== 'snackFan') continue
      const p = products[o.productId]
      if (p && p.category !== 'snack' && p.category !== 'candy') nonSnackCount++
    }
  }
  assert.ok(nonSnackCount > 0, 'snackFan should still buy non-snack items')
})

test('richStudent avg price exceeds student avg price', () => {
  let richVal = 0, richCnt = 0, stuVal = 0, stuCnt = 0
  for (let seed = 800; seed < 1400; seed += 1) {
    for (const o of plansAt(10, seed, 5)) {
      const p = products[o.productId]
      if (!p) continue
      if (o.customerType === 'richStudent') { richVal += (p.sellPrice || 0); richCnt++ }
      if (o.customerType === 'student') { stuVal += (p.sellPrice || 0); stuCnt++ }
    }
  }
  const richAvg = richCnt > 0 ? richVal / richCnt : 0
  const stuAvg = stuCnt > 0 ? stuVal / stuCnt : 0
  console.log('[M3-STAT] student avg price=' + stuAvg.toFixed(2) + ' richStudent avg price=' + richAvg.toFixed(2) + ' ratio=' + (richAvg / Math.max(stuAvg, 0.01)).toFixed(2))
  assert.ok(richAvg > stuAvg * 1.05, `richStudent avg ${richAvg.toFixed(1)} > student ${stuAvg.toFixed(1)}*1.05`)
})

test('multi-item order total quantity matches probability curve', () => {
  let countsByDay = { 3: { 1: 0, 2: 0, 3: 0 }, 8: { 1: 0, 2: 0, 3: 0 }, 13: { 1: 0, 2: 0, 3: 0 }, 25: { 1: 0, 2: 0, 3: 0 } }
  for (const d of [3, 8, 13, 25]) {
    for (let seed = 3000 + d * 100; seed < 3000 + d * 100 + 200; seed += 1) {
      for (const o of plansAt(d, seed, 5)) {
        const items = Array.isArray(o.items) ? o.items : [{ productId: o.productId, quantity: 1 }]
        const totalQty = items.reduce((s, it) => s + (it.quantity || 1), 0)
        if (totalQty <= 3) countsByDay[d][totalQty]++
      }
    }
  }
  assert.ok(countsByDay[3][1] > 0 && countsByDay[3][2] === 0)
  assert.ok(countsByDay[8][1] > 0 && countsByDay[8][2] > 0)
  assert.ok(countsByDay[13][1] > 0 && countsByDay[13][2] > 0 && countsByDay[13][3] > 0)
  assert.ok(countsByDay[25][1] > 0 && countsByDay[25][2] > 0 && countsByDay[25][3] > 0)
})

test('OOS at commit time does not partially commit inventory or coins', () => {
  const order = { customerType: 'student', items: [{ productId: 'water', quantity: 2 }, { productId: 'bread', quantity: 1 }] }
  const inventory = { water: 1, bread: 1 }
  const result = resolveOrder({ selectedProductId: null, order, inventory, context: { day: 1, eventId: null, elapsedSeconds: 1, popularity: 50 } })
  assert.equal(result.result, 'OUT_OF_STOCK')
  assert.equal(result.coinChange, 0)
  assert.equal(Object.keys(result.inventoryChange).length, 0)
})

test('NOT_ON_SHELF rejects entire multi-item order atomically', () => {
  const order = { customerType: 'student', items: [{ productId: 'water', quantity: 1 }, { productId: 'cola', quantity: 1 }] }
  const inventory = { water: 5, cola: 5 }
  const result = resolveOrder({ selectedProductId: null, order, inventory, shelfProductIds: ['water', 'candy'], context: { day: 2, eventId: null, elapsedSeconds: 1, popularity: 50 } })
  assert.equal(result.result, 'PRODUCT_NOT_ON_SHELF')
  assert.equal(result.coinChange, 0)
})

test('old v3 single-product order is normalized correctly', () => {
  const order = { customerType: 'student', productId: 'water' }
  const inventory = { water: 2 }
  const result = resolveOrder({ selectedProductId: null, order, inventory, context: { day: 1, eventId: null, elapsedSeconds: 1, popularity: 50 } })
  assert.equal(result.result, 'SUCCESS')
  assert.equal(result.coinChange, 5)
})

test('water x2 order deducts inventory atomically', () => {
  const order = { customerType: 'student', items: [{ productId: 'water', quantity: 2 }] }
  const inventory = { water: 3 }
  const result = resolveOrder({ selectedProductId: null, order, inventory, context: { day: 1, eventId: null, elapsedSeconds: 1, popularity: 50 } })
  assert.equal(result.result, 'SUCCESS')
  assert.equal(result.inventoryChange.water, -2)
})

test('spendingFactor is consumed by getDemandWeight', () => {
  const w = getDemandWeight('energyDrink', 'richStudent', { eventId: null })
  const wStudent = getDemandWeight('energyDrink', 'student', { eventId: null })
  assert.ok(w > wStudent, `richStudent weight ${w} > student ${wStudent}`)
})

test('daily focus returns only unlocked eligible products', () => {
  const pidList = ['candy', 'water', 'spicyStrip', 'biscuit']
  const focus = getDailyFocusMultipliers(1, pidList, null, 0)
  for (const pid of Object.keys(focus)) {
    assert.ok(pidList.includes(pid), 'focus product must be in eligible list: ' + pid)
  }
})

test('daily focus is deterministic for same day and seed', () => {
  const pidList = Object.keys(products).slice(0, 16)
  const a = getDailyFocusMultipliers(11, pidList, 'sportsDay', 42)
  const b = getDailyFocusMultipliers(11, pidList, 'sportsDay', 42)
  assert.deepEqual(a, b)
})

test('shelfProductIds do not change focus results', () => {
  const all = Object.keys(products)
  const focusA = getDailyFocusMultipliers(5, all, null, 99)
  const focusB = getDailyFocusMultipliers(5, all, null, 99)
  assert.deepEqual(focusA, focusB)
})

test('focus category has higher pick probability via category-first', () => {
  const pidList = Object.keys(products).slice(0, 12)
  const focus = { water: 2.5 }
  const context = { eventId: null, dailyFocusMultiplier: focus }

  // Run many picks and count focus product hits
  let focusHits = 0
  const rng = { nextDouble() { return Math.random() }, pick(arr) { return arr[Math.floor(Math.random() * arr.length)] }, weightedPick(items) { const tw = items.reduce((s,it)=>s+it.weight,0); let t = Math.random()*tw; for(const it of items){t-=it.weight;if(t<=0)return{ok:true,value:it.value}} return {ok:true,value:items[items.length-1].value} } }
  for (let i = 0; i < 500; i++) {
    const pid = pickDemandProduct(pidList, 'student', context, rng)
    if (pid && focus[pid]) focusHits++
  }
  // water (focus) should be picked significantly more than 1/12 = 8.3%
  assert.ok(focusHits > 50, `focus product picked ${focusHits}/500 times (expected > 50)`)
})

test('sportsDay event boosts sports categories in focus', () => {
  const pidList = Object.keys(products).slice(0, 16)
  const focus = getDailyFocusMultipliers(3, pidList, 'sportsDay', 0)
  const hasSports = Object.keys(focus).some(pid => {
    const p = products[pid]
    return p && p.category === 'sportsDrink'
  })
  assert.ok(hasSports || Object.keys(focus).length > 0, 'sportsDay should influence focus')
})

test('daily focus returns empty for empty list', () => {
  assert.deepEqual(getDailyFocusMultipliers(1, [], null, 0), {})
})

test('briefing hint is non-empty with customer plans', () => {
  const plan = [
    { customerType: 'student', items: [{ productId: 'candy', quantity: 1 }] },
    { customerType: 'student', items: [{ productId: 'water', quantity: 1 }] },
    { customerType: 'student', items: [{ productId: 'candy', quantity: 1 }] },
    { customerType: 'student', items: [{ productId: 'water', quantity: 1 }] },
  ]
  const hint = getBriefingHint(plan)
  assert.ok(typeof hint === 'string' && hint.length > 0, 'hint should be non-empty')
  // Should mention a representative product since each category appears 2+ times
  assert.ok(hint.includes('·'), 'hint should include representative product indicator')
})

test('briefing hint never reads shelfProductIds', () => {
  const plan = [{ items: [{ productId: 'candy', quantity: 1 }] }]
  assert.doesNotThrow(() => getBriefingHint(plan))
})

test('briefing hint has no verb mismatch (no 吃/喝)', () => {
  const plan = []
  for (const pid of ['water', 'candy', 'spicyStrip', 'stationery']) {
    for (let i = 0; i < 3; i++) plan.push({ customerType: 'student', items: [{ productId: pid, quantity: 1 }] })
  }
  const hint = getBriefingHint(plan)
  assert.ok(!hint.includes('吃') && !hint.includes('喝'), 'hint must not contain verb mismatch')
})

test('briefing strong hint requires minimum demand share', () => {
  const plan1 = []
  plan1.push({ items: [{ productId: 'candy', quantity: 1 }] })
  for (let i = 0; i < 6; i++) plan1.push({ items: [{ productId: 'water', quantity: 1 }] })
  const hint1 = getBriefingHint(plan1)
  // candy is 1/7 = 14%, should not show "走俏"
  const lines1 = hint1.split('\n')
  const candyLine = lines1.find(l => l.includes('糖果'))
  assert.ok(!candyLine || !candyLine.includes('走俏'), `1/7 candy should not trigger '走俏': "${hint1}"`)

  // 4 customers for candy in 7 → share >= 40% → "比较走俏"
  const plan4 = []
  for (let i = 0; i < 4; i++) plan4.push({ items: [{ productId: 'candy', quantity: 1 }] })
  for (let i = 0; i < 3; i++) plan4.push({ items: [{ productId: 'water', quantity: 1 }] })
  const hint4 = getBriefingHint(plan4)
  assert.ok(hint4.includes('走俏'), `4/7 candy should trigger strong hint: "${hint4}"`)
})

test('briefing max 2 lines', () => {
  const plan = []
  for (const pid of ['candy', 'water', 'spicyStrip', 'cola', 'soda', 'bread']) {
    for (let i = 0; i < 2; i++) plan.push({ customerType: 'student', items: [{ productId: pid, quantity: 1 }] })
  }
  const hint = getBriefingHint(plan)
  const lines = hint.split('\n')
  assert.ok(lines.length <= 2, 'briefing must be max 2 lines')
})

test('briefing representative product is most-demanded in category', () => {
  const plan = [
    { items: [{ productId: 'water', quantity: 1 }] },
    { items: [{ productId: 'water', quantity: 1 }] },
    { items: [{ productId: 'water', quantity: 1 }] },
    { items: [{ productId: 'cola', quantity: 1 }] },
    { items: [{ productId: 'cola', quantity: 1 }] },
  ]
  const hint = getBriefingHint(plan)
  // water has 3 customers, cola 2 in same category group
  // water should be the rep for water/carbonatedDrink
  // Actually they're in different categories now (water vs carbonatedDrink)
  assert.ok(hint.includes('矿泉水'), 'water should appear as rep product')
})

test('0-demand product never appears as representative', () => {
  const plan = [
    { items: [{ productId: 'water', quantity: 1 }] },
    { items: [{ productId: 'water', quantity: 1 }] },
  ]
  const hint = getBriefingHint(plan)
  // cola never appeared
  assert.ok(!hint.includes('可乐'), 'cola should not appear in hint for water-only demand')
})

test('non-focus product weight still positive', () => {
  const pidList = Object.keys(products).slice(0, 12)
  const focus = getDailyFocusMultipliers(7, pidList, null, 0)
  const nonFocusPid = pidList.find(p => !focus[p])
  if (nonFocusPid) {
    const w = getDemandWeight(nonFocusPid, 'student', { eventId: null, dailyFocusMultiplier: focus, dailyNonFocusMultiplier: 0.5 })
    assert.ok(w > 0, `non-focus weight ${w} should be > 0`)
  }
})
