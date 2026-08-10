import test from 'node:test'
import assert from 'node:assert'
import { products } from '../src/common/config/products.js'
import { fullEditionConfig } from '../src/common/config/edition.js'
import { createDefaultGameState } from '../src/common/core/gameState.js'
import { beginBasicDay, continueAfterSettlement } from '../src/common/core/gameFlow.js'
import { getBriefingHint } from '../src/common/core/demandEngine.js'

function advanceDay(st) { st.currentDay = st.currentDay || {}; st.currentDay.settlementApplied = true; st.phase = 'SETTLEMENT'; const nxt = continueAfterSettlement(st); if (nxt.ok && nxt.state) return nxt.state; st.day += 1; st.phase = 'DAY_PREPARE'; st.currentDay = null; return st }
function fisherYates(arr, seed) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = ((seed + i * 73) >>> 0) % (i + 1); [a[i], a[j]] = [a[j], a[i]] } return a }

function parseBreifing(hint) {
  const cats = []; const prods = []
  if (hint) for (const line of hint.split('\n')) {
    const cm = line.match(/^(\S+)/); if (cm) cats.push(cm[1])
    const pm = line.match(/·\s*(\S+)/); if (pm) prods.push(pm[1])
  }
  return { cats, prods, catKey: cats.slice(0, 2).sort().join(','), prodKey: prods.slice(0, 2).sort().join(',') }
}

function overlap(a, b) { return a.length > 0 && b.length > 0 && (a.some(x => b.includes(x)) || b.some(x => a.includes(x))) }

test('M3 Final Acceptance Metrics (5000 seeds, corrected day progression)', () => {
  const S = 5000

  // Multi-item by day
  const multiByDay = {}; for (let d = 1; d <= 30; d++) multiByDay[d] = { m1: 0, m2: 0, m3p: 0, tot: 0 }
  // Briefing repeat
  let bfCat2 = 0; let bfCat3 = 0; let bfCat5 = 0; let bfCatN = 0; let bfCatCur = 0
  let bfProd2 = 0; let bfProd3 = 0; let bfProd5 = 0; let bfProdN = 0; let bfProdCur = 0
  let bfOvl2 = 0; let bfOvl3 = 0; let bfOvl5 = 0; let bfOvlN = 0; let bfOvlCur = 0
  let prevCats = []; let prevProds = []

  // NOS
  let nB = 0; let nR = 0; let nBT = 0; let nRT = 0

  // Seed 42 trace
  let traceBF = []

  for (let s = 0; s < S; s++) {
    let st = createDefaultGameState(fullEditionConfig); st.coins = 300; let lv = 1
    prevCats = []; prevProds = []; bfCatCur = 0; bfProdCur = 0; bfOvlCur = 0

    for (let d = 1; d <= 30; d++) {
      if (d >= 2) st = advanceDay(st)
      if (st.storeExp >= 60 && lv < 2) { st.shopLevel = 2; lv = 2 }
      if (st.storeExp >= 150 && lv < 3) { st.shopLevel = 3; lv = 3 }
      if (st.storeExp >= 300 && lv < 4) { st.shopLevel = 4; lv = 4 }
      if (st.storeExp >= 500 && lv < 5) { st.shopLevel = 5; lv = 5 }
      for (const u of [{ id: 'refrigerator', price: 100, ml: 2 }, { id: 'extendedShelf', price: 40, ml: 3 }]) {
        if (!st.upgrades[u.id] && st.shopLevel >= u.ml && st.coins >= u.price + 30) { st.upgrades[u.id] = true; st.coins -= u.price }
      }
      const prep = beginBasicDay(st, s * 100 + d, fullEditionConfig)
      if (!prep.ok) assert.fail(`seed ${s} day ${d}: ${prep.code || prep.message}`)
      st = prep.state
      const plan = st.currentDay.customerPlan

      // Multi-item
      for (const o of plan) {
        const items = o.items?.length ? o.items : (o.productId ? [{ productId: o.productId, quantity: 1 }] : [])
        const totalQuantity = items.reduce((sum, item) => sum + (item.quantity || 1), 0)
        multiByDay[d].tot++
        if (totalQuantity === 1) multiByDay[d].m1++
        else if (totalQuantity === 2) multiByDay[d].m2++
        else multiByDay[d].m3p++
      }

      // Briefing
      const hint = getBriefingHint(plan)
      const bf = parseBreifing(hint)
      if (s === 42) traceBF.push({ d, hint })

      // Category pair repeat
      if (prevCats.length > 0 && bf.cats.length > 0) {
        bfCatN++
        const catEq = prevCats.join(',') === bf.cats.join(',')
        if (catEq) { bfCatCur++; if (bfCatCur >= 1) { bfCat2++; if (bfCatCur >= 2) bfCat3++; if (bfCatCur >= 4) bfCat5++ } } else bfCatCur = 0
      }
      // Product pair repeat
      if (prevProds.length > 0 && bf.prods.length > 0) {
        bfProdN++
        const prodEq = prevProds.join(',') === bf.prods.join(',')
        if (prodEq) { bfProdCur++; if (bfProdCur >= 1) { bfProd2++; if (bfProdCur >= 2) bfProd3++; if (bfProdCur >= 4) bfProd5++ } } else bfProdCur = 0
      }
      // At-least-one overlap
      if (prevCats.length > 0 && bf.cats.length > 0) {
        bfOvlN++
        if (overlap(prevCats, bf.cats)) { bfOvlCur++; if (bfOvlCur >= 1) { bfOvl2++; if (bfOvlCur >= 2) bfOvl3++; if (bfOvlCur >= 4) bfOvl5++ } } else bfOvlCur = 0
      }
      prevCats = [...bf.cats]; prevProds = [...bf.prods]

      // NOS
      const el = Object.keys(products)
      const hn = new Set(); for (const line of (hint || '').split('\n')) { const m = line.match(/·\s*(\S+)/); if (m) hn.add(m[1]) }
      const bS = new Set(); for (const pid of el) { if (bS.size >= 4) break; if (hn.has(products[pid]?.name)) bS.add(pid) }
      while (bS.size < 4) for (const pid of el) { if (bS.size >= 4) break; if (!bS.has(pid)) bS.add(pid) }
      const rS = new Set(fisherYates(el, s * 100 + d).slice(0, 4))
      for (const o of plan) {
        let ob = false, or_ = false
        for (const it of (o.items?.length ? o.items : (o.productId ? [{ productId: o.productId }] : []))) { if (it?.productId && !bS.has(it.productId)) ob = true; if (it?.productId && !rS.has(it.productId)) or_ = true }
        nBT++; nRT++; if (ob) nB++; if (or_) nR++
      }

      st.storeExp = (st.storeExp || 0) + 20
    }
  }

  console.log('\n=== M3 FINAL ACCEPTANCE METRICS (5000 seeds) ===')

  console.log('\n--- Briefing repeat (separate definitions) ---')
  console.log(`Category pair exact:  2d=${(bfCat2/bfCatN*100).toFixed(1)}%  3d=${(bfCat3/bfCatN*100).toFixed(1)}%  5d=${(bfCat5/bfCatN*100).toFixed(1)}%`)
  console.log(`Product pair exact:   2d=${(bfProd2/bfProdN*100).toFixed(1)}%  3d=${(bfProd3/bfProdN*100).toFixed(1)}%  5d=${(bfProd5/bfProdN*100).toFixed(1)}%`)
  console.log(`At-least-1 overlap:   2d=${(bfOvl2/bfOvlN*100).toFixed(1)}%  3d=${(bfOvl3/bfOvlN*100).toFixed(1)}%  5d=${(bfOvl5/bfOvlN*100).toFixed(1)}%`)

  console.log('\n--- Multi-item by day ---')
  console.log('Day    1-item%   2-item%   3+-item%')
  for (const day of [1, 5, 10, 15, 20, 30]) {
    const m = multiByDay[day]; const t = m.tot || 1
    console.log(`D${String(day).padStart(2)}    ${(m.m1/t*100).toFixed(0).padStart(5)}    ${(m.m2/t*100).toFixed(0).padStart(5)}    ${(m.m3p/t*100).toFixed(0).padStart(5)}`)
  }
  // Ranges
  for (const [lo, hi, label] of [[1, 5, 'D1-5'], [6, 10, 'D6-10'], [11, 20, 'D11-20'], [21, 30, 'D21-30']]) {
    let m1 = 0, m2 = 0, m3 = 0, tot = 0
    for (let d = lo; d <= hi; d++) { const m = multiByDay[d] || { m1: 0, m2: 0, m3p: 0, tot: 0 }; m1 += m.m1; m2 += m.m2; m3 += m.m3p; tot += m.tot }
    console.log(`${label.padEnd(8)} ${(m1/Math.max(1,tot)*100).toFixed(0).padStart(5)}    ${(m2/Math.max(1,tot)*100).toFixed(0).padStart(5)}    ${(m3/Math.max(1,tot)*100).toFixed(0).padStart(5)}`)
  }

  console.log('\n--- NOS ---')
  console.log(`Briefing NOS: ${(nB/nBT*100).toFixed(1)}%  Random NOS: ${(nR/nRT*100).toFixed(1)}%  Advantage: ${((nR/nRT*100)-(nB/nBT*100)).toFixed(1)}pp`)

  console.log('\n--- Seed 42 30-day Briefing trace ---')
  console.log('Day  Briefing')
  for (const t of traceBF) console.log(`D${String(t.d).padStart(2)}  ${t.hint.replace(/\n/g, ' | ')}`)

  assert.equal(multiByDay[1].m1, multiByDay[1].tot)
  assert.equal(multiByDay[5].m1, multiByDay[5].tot)
  assert.ok(multiByDay[10].m2 > 0)
  assert.ok(multiByDay[15].m3p > 0)
  assert.ok(multiByDay[30].m2 > 0 && multiByDay[30].m3p > 0)
})
