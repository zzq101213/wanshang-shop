import test from 'node:test'
import assert from 'node:assert'
import { products } from '../src/common/config/products.js'
import { fullEditionConfig } from '../src/common/config/edition.js'
import { createDefaultGameState } from '../src/common/core/gameState.js'
import { getUnlockedProductIds, isProductUnlocked } from '../src/common/core/editionEngine.js'
import { getEligibleProductIds } from '../src/common/core/demandEngine.js'

test('Eligible golden: Day1 new game = exactly [candy, water, spicyStrip, biscuit]', () => {
  const st = createDefaultGameState(fullEditionConfig)
  console.log('Day1 shopLevel:', st.shopLevel, 'storeExp:', st.storeExp)
  console.log('Upgrades:', JSON.stringify(st.upgrades))

  // Audit every product
  console.log('\nPer-product unlock audit:')
  for (const pid of Object.keys(products)) {
    const p = products[pid]
    const result = isProductUnlocked(pid, fullEditionConfig, st.upgrades, st.shopLevel)
    console.log(`  ${pid.padEnd(14)} level=${p.unlockLevel||'-'} upgrade=${p.requiredUpgrade||'-'} default=${p.unlockedByDefault||false} unlocked=${result}`)
  }

  const unlocked = getUnlockedProductIds(fullEditionConfig, st.upgrades, st.shopLevel)
  console.log('\nUnlocked IDs:', JSON.stringify(unlocked.sort()))
  const eligible = getEligibleProductIds(unlocked)
  console.log('Eligible IDs:', JSON.stringify(eligible.sort()))

  assert.deepEqual(eligible.sort(), ['biscuit', 'candy', 'spicyStrip', 'water'], 'Day1 eligible must be exactly 4 default products')
})

test('Eligible golden: Lv2, no upgrades', () => {
  const st = createDefaultGameState(fullEditionConfig)
  st.shopLevel = 2
  st.storeExp = 80
  const unlocked = getUnlockedProductIds(fullEditionConfig, st.upgrades, st.shopLevel)
  const eligible = getEligibleProductIds(unlocked).sort()
  // Lv2 adds: cola (ul2), bread (ul2)
  assert.ok(eligible.includes('cola'), 'cola must be eligible at Lv2')
  assert.ok(eligible.includes('bread'), 'bread must be eligible at Lv2')
  assert.equal(eligible.length, 6)
})

test('Eligible golden: with refrigerator', () => {
  const st = createDefaultGameState(fullEditionConfig)
  st.upgrades.refrigerator = true
  st.shopLevel = 2
  const unlocked = getUnlockedProductIds(fullEditionConfig, st.upgrades, st.shopLevel)
  const eligible = getEligibleProductIds(unlocked).sort()
  assert.ok(eligible.includes('soda'), 'soda requires refrigerator')
  assert.ok(eligible.includes('milk'), 'milk requires refrigerator')
  assert.ok(eligible.includes('juice'), 'juice requires refrigerator')
})

test('Eligible golden: Lv3', () => {
  const st = createDefaultGameState(fullEditionConfig)
  st.shopLevel = 3
  st.storeExp = 200
  const unlocked = getUnlockedProductIds(fullEditionConfig, st.upgrades, st.shopLevel)
  const eligible = getEligibleProductIds(unlocked).sort()
  assert.ok(eligible.includes('sportsDrink'), 'sportsDrink at Lv3')
  assert.ok(eligible.includes('noodles'), 'noodles at Lv3')
  assert.ok(eligible.includes('stationery'), 'stationery at Lv3')
})

test('Eligible golden: Lv4', () => {
  const st = createDefaultGameState(fullEditionConfig)
  st.shopLevel = 4
  st.storeExp = 350
  const unlocked = getUnlockedProductIds(fullEditionConfig, st.upgrades, st.shopLevel)
  const eligible = getEligibleProductIds(unlocked).sort()
  assert.ok(eligible.includes('chocolate'), 'chocolate at Lv4')
  assert.ok(eligible.includes('energyDrink'), 'energyDrink at Lv4')
})

test('Eligible golden: Lv5', () => {
  const st = createDefaultGameState(fullEditionConfig)
  st.shopLevel = 5
  st.storeExp = 550
  const unlocked = getUnlockedProductIds(fullEditionConfig, st.upgrades, st.shopLevel)
  const eligible = getEligibleProductIds(unlocked).sort()
  assert.ok(eligible.includes('smallToy'), 'smallToy at Lv5')
  assert.ok(eligible.includes('limitedSnack'), 'limitedSnack at Lv5')
})
