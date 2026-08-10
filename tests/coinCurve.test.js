import test from 'node:test'
import assert from 'node:assert'
import { products } from '../src/common/config/products.js'
import { balanceConfig } from '../src/common/config/balance.js'
import { fullEditionConfig } from '../src/common/config/edition.js'
import { createDefaultGameState } from '../src/common/core/gameState.js'
import { beginBasicDay, startBusiness, applyOrderOutcome, completeBusiness, applySettlement, continueAfterSettlement } from '../src/common/core/gameFlow.js'
import { resolveOrder } from '../src/common/core/orderResolver.js'
import { calcInventoryWeight } from '../src/common/core/economy.js'
import { getBriefingHint } from '../src/common/core/demandEngine.js'

function getCap(state) { return state.upgrades.extendedShelf ? balanceConfig.extendedShelfCapacity : balanceConfig.initialShelfCapacity }

function processOneDay(st, seed, buyQty) {
  // Step 1: begin day
  const prep = beginBasicDay(st, seed, fullEditionConfig)
  if (!prep.ok) return { state: st, coins: st.coins, blocked: true }
  st = prep.state

  // Step 2: pick shelf using briefing (public info only)
  const plan = st.currentDay.customerPlan
  const hint = getBriefingHint(plan)
  const hintedNames = new Set()
  if (hint) for (const line of hint.split('\n')) {
    const m = line.match(/·\s*(\S+)/)
    if (m) hintedNames.add(m[1])
  }
  const shelf = []
  for (const pid of Object.keys(products)) {
    if (shelf.length >= 4) break
    if (hintedNames.has(products[pid].name)) shelf.push(pid)
  }
  // Fallback: keep existing inventory on shelf
  for (const pid of Object.keys(st.inventory)) {
    if (shelf.length >= 4) break
    if (st.inventory[pid] > 0 && !shelf.includes(pid)) shelf.push(pid)
  }
  while (shelf.length < 4) {
    for (const pid of Object.keys(products)) { if (shelf.length >= 4) break; if (!shelf.includes(pid)) shelf.push(pid) }
  }
  st.currentDay.shelfProductIds = shelf.slice(0, 4)

  // Step 3: stock (buy up to buyQty per product, within coins and capacity)
  const cap = getCap(st)
  const used = calcInventoryWeight(st.inventory)
  const pp = {}
  let alloc = 0
  for (const pid of shelf) {
    const cost = products[pid] ? (products[pid].capacityCost || 1) : 1
    const price = products[pid] ? (products[pid].buyPrice || 3) : 3
    const affordable = Math.floor(st.coins / price)
    const maxBuy = Math.min(buyQty, Math.floor((cap - used - alloc) / cost), affordable)
    if (maxBuy < 1) continue
    pp[pid] = maxBuy
    alloc += maxBuy * cost
  }

  const biz = startBusiness(st, pp, fullEditionConfig)
  if (!biz.ok) {
    // Minimal fallback
    const mp = {}
    for (const pid of shelf.slice(0, 2)) mp[pid] = 1
    const r2 = startBusiness(st, mp, fullEditionConfig)
    st = r2.ok ? r2.state : st
    if (!r2.ok) return { state: st, coins: st.coins, blocked: true }
  } else { st = biz.state }

  // Step 4: process all customers
  let successCount = 0, nosCount = 0
  for (const order of plan) {
    const out = resolveOrder({
      selectedProductId: null, order, inventory: st.inventory,
      shelfProductIds: st.currentDay.shelfProductIds,
      context: { day: st.day, eventId: st.currentDay.eventId, elapsedSeconds: 1, popularity: st.popularity }
    })
    if (out.result === 'SUCCESS') {
      const applied = applyOrderOutcome(st, out)
      if (applied.ok && applied.state) { st = applied.state; successCount++ }
    } else if (out.result === 'PRODUCT_NOT_ON_SHELF') nosCount++
  }

  // Step 5: settle
  const c1 = completeBusiness(st); st = c1.ok && c1.state ? c1.state : st
  const s1 = applySettlement(st); st = s1.ok && s1.state ? s1.state : st

  const coins = st.coins || 0
  const invW = calcInventoryWeight(st.inventory)
  const util = invW / Math.max(1, getCap(st)) * 100

  // Step 6: advance to next day
  if (st.day < st.maxDay) {
    const nxt = continueAfterSettlement(st)
    if (nxt.ok) st = nxt.state
  }

  return { state: st, coins, util, successCount, nosCount, blocked: false }
}

function percentile(values, percent) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted.length > 0 ? sorted[Math.floor(sorted.length * percent / 100)] : 0
}

function average(values) {
  return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0
}

test('economy+inventory 100 seeds (corrected: coins=60, no plan peek)', () => {
  const SEEDS = 100
  console.log('\n=== Corrected Economy 100 seeds (init=60 coins) ===')
  console.log('Type          D1    D5    D10   D15   D20   D25   D30   P50   P90   Blk%')

  for (const [label, buyQty] of [['Conservative',1],['Normal',2],['Optimizer',3]]) {
    const coins1=[],coins5=[],coins10=[],coins15=[],coins20=[],coins25=[],coins30=[]
    let blocked = 0

    for (let s = 0; s < SEEDS; s++) {
      let st = createDefaultGameState(fullEditionConfig)
      let blk = false
      for (let d = 1; d <= 30; d++) {
        const r = processOneDay(st, s*1000+d, buyQty)
        if (r.blocked) { blk = true; break }
        st = r.state
        if (d===1) coins1.push(r.coins)
        if (d===5) coins5.push(r.coins)
        if (d===10) coins10.push(r.coins)
        if (d===15) coins15.push(r.coins)
        if (d===20) coins20.push(r.coins)
        if (d===25) coins25.push(r.coins)
        if (d===30) coins30.push(r.coins)
      }
      if (blk) blocked++
    }
    console.log(`${label.padEnd(14)} ${average(coins1).toFixed(0).padStart(4)} ${average(coins5).toFixed(0).padStart(4)} ${average(coins10).toFixed(0).padStart(4)} ${average(coins15).toFixed(0).padStart(4)} ${average(coins20).toFixed(0).padStart(4)} ${average(coins25).toFixed(0).padStart(4)} ${average(coins30).toFixed(0).padStart(4)} ${percentile(coins30,50).toFixed(0).padStart(4)} ${percentile(coins30,90).toFixed(0).padStart(4)} ${(blocked/SEEDS*100).toFixed(1).padStart(4)}`)
  }
  assert.ok(true)
})
