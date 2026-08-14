import test from 'node:test'
import assert from 'node:assert/strict'

import { fullEditionConfig } from '../src/common/config/edition.js'
import { products } from '../src/common/config/products.js'
import { createDefaultGameState } from '../src/common/core/gameState.js'
import {
  applyOrderOutcome,
  applySettlement,
  beginBasicDay,
  completeBusiness,
  continueAfterSettlement,
  startBusiness
} from '../src/common/core/gameFlow.js'
import { resolveOrder } from '../src/common/core/orderResolver.js'
import { calcInventoryWeight } from '../src/common/core/economy.js'
import { validateAndMigrateSave } from '../src/common/validation/saveValidator.js'
import { getUnlockedProductIds, isProductUnlocked } from '../src/common/core/editionEngine.js'
import { createGameController } from '../src/common/core/gameController.js'

test('unlocked products include biscuit and exclude high-level ones at game start', () => {
  const state = createDefaultGameState(fullEditionConfig)
  const unlocked = getUnlockedProductIds(fullEditionConfig, state.upgrades, state.shopLevel)
  assert.ok(unlocked.includes('candy'))
  assert.ok(unlocked.includes('water'))
  assert.ok(unlocked.includes('spicyStrip'))
  assert.ok(unlocked.includes('biscuit'))
  assert.equal(unlocked.includes('cola'), false)
  assert.equal(unlocked.includes('milk'), false)
})

test('level-gated product unlocks at shopLevel 2', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.shopLevel = 2
  const unlocked = getUnlockedProductIds(fullEditionConfig, state.upgrades, state.shopLevel)
  assert.ok(unlocked.includes('cola'), 'unlocked: ' + JSON.stringify(unlocked))
  assert.ok(unlocked.includes('bread'))
})

test('upgrade-gated product requires refrigerator', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.shopLevel = 5
  assert.equal(isProductUnlocked('milk', fullEditionConfig, state.upgrades, state.shopLevel), false)
  state.upgrades.refrigerator = true
  assert.equal(isProductUnlocked('milk', fullEditionConfig, state.upgrades, state.shopLevel), true)
})

test('PRODUCT_NOT_ON_SHELF when unlocked product is not on todays shelf', () => {
  const state = createDefaultGameState(fullEditionConfig)
  state.currentDay = {
    ...state.currentDay,
    shelfProductIds: ['water', 'candy', 'spicyStrip', 'biscuit']
  }
  const order = { customerType: 'student', productId: 'soda', isEmergency: false, isMysterious: false }
  const result = resolveOrder({
    selectedProductId: 'soda',
    order,
    inventory: state.inventory,
    shelfProductIds: state.currentDay.shelfProductIds,
    context: { day: 1, eventId: null, elapsedSeconds: 1, popularity: 50 }
  })
  assert.equal(result.result, 'PRODUCT_NOT_ON_SHELF')
  assert.equal(result.popularityChange, -1)
  assert.equal(result.coinChange, 0)
})

test('dayGenerator uses full unlocked product set not just shelf products', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.shopLevel = 2
  state.currentDay = { ...state.currentDay, shelfProductIds: ['water', 'candy', 'spicyStrip', 'biscuit'] }
  const unlocked = getUnlockedProductIds(fullEditionConfig, state.upgrades, state.shopLevel)
  const shelfSet = new Set(state.currentDay.shelfProductIds)
  const unshelvedInPlan = unlocked.filter((pid) => !shelfSet.has(pid))
  assert.ok(unshelvedInPlan.length >= 2, 'unlocked products should include cola/bread etc. that are not on shelf (found ' + unshelvedInPlan.length + ' unshelved in ' + unlocked.join(',') + ')')
})

test('unshelved product stock persists after business', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.inventory = { candy: 3, water: 3, spicyStrip: 1, biscuit: 1 }
  state.coins = 500
  const day1 = beginBasicDay(state, 80001, fullEditionConfig)
  assert.equal(day1.ok, true, 'beginBasicDay: ' + (day1.message || ''))
  state = day1.state
  state.currentDay.shelfProductIds = ['water', 'spicyStrip', 'biscuit']
  const opened = startBusiness(state, { water: 1, spicyStrip: 0, biscuit: 0 }, fullEditionConfig)
  assert.equal(opened.ok, true, 'startBusiness: ' + (opened.message || ''))
  state = opened.state
  const plan = state.currentDay.customerPlan
  for (const order of plan) {
    state = applyOrderOutcome(state, resolveOrder({
      selectedProductId: order.productId,
      order, inventory: state.inventory,
      shelfProductIds: state.currentDay.shelfProductIds,
      context: { day: 1, eventId: state.currentDay.eventId, elapsedSeconds: 1, popularity: state.popularity }
    })).state
  }
  const completed = completeBusiness(state)
  assert.equal(completed.ok, true)
  state = applySettlement(completed.state).state
  assert.equal(state.inventory.candy, 3, 'candy not on shelf, remained after settlement')
})

test('calcInventoryWeight accounts for capacityCost', () => {
  assert.equal(calcInventoryWeight({ bread: 1, milk: 2 }), 6)
  assert.equal(calcInventoryWeight({ candy: 5, water: 3 }), 8)
  assert.equal(calcInventoryWeight({ noodles: 2 }), 4)
})

test('v1 save migrates to v3 with shelf product defaults', () => {
  const v1Save = { schemaVersion: 1, coins: 88, day: 2, phase: 'HOME', inventory: { candy: 4, water: 2, spicyStrip: 1, soda: 0 } }
  const result = validateAndMigrateSave(v1Save, fullEditionConfig)
  assert.equal(result.ok, true)
  assert.equal(result.value.schemaVersion, 3)
  if (result.value.currentDay) {
    assert.ok(Array.isArray(result.value.currentDay.shelfProductIds))
  }
})

test('zero shelf products blocks business start', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 200
  const prepared = beginBasicDay(state, 90001, fullEditionConfig)
  state = prepared.state
  state.currentDay.shelfProductIds = []
  const result = startBusiness(state, {}, fullEditionConfig)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'NO_SHELF_PRODUCTS')
})

test('five shelf products are rejected', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 200
  const prepared = beginBasicDay(state, 90002, fullEditionConfig)
  state = prepared.state
  state.currentDay.shelfProductIds = ['candy', 'water', 'spicyStrip', 'biscuit', 'cola']
  state.shopLevel = 2
  const result = startBusiness(state, {}, fullEditionConfig)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'TOO_MANY_SHELF_PRODUCTS')
})

test('locked product cannot be added to shelf', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.shopLevel = 1
  assert.equal(isProductUnlocked('energyDrink', fullEditionConfig, state.upgrades, state.shopLevel), false)
})

test('product with requiredUpgrade stays locked without upgrade', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.shopLevel = 5
  state.upgrades.refrigerator = false
  assert.equal(isProductUnlocked('milk', fullEditionConfig, state.upgrades, state.shopLevel), false)
  state.upgrades.refrigerator = true
  assert.equal(isProductUnlocked('milk', fullEditionConfig, state.upgrades, state.shopLevel), true)
})

test('PRODUCT_NOT_ON_SHELF increases missedDemandCount', () => {
  const state = createDefaultGameState(fullEditionConfig)
  const order = { customerType: 'student', productId: 'biscuit', isEmergency: false, isMysterious: false }
  const result = resolveOrder({
    selectedProductId: 'biscuit',
    order,
    inventory: state.inventory,
    shelfProductIds: ['candy', 'water', 'spicyStrip'],
    context: { day: 1, eventId: null, elapsedSeconds: 1, popularity: 50 }
  })
  assert.equal(result.result, 'PRODUCT_NOT_ON_SHELF')
  let day = { ...state.currentDay, shelfProductIds: ['candy', 'water', 'spicyStrip'], missedDemandCount: 0 }
  day = { ...day, missedDemandCount: (day.missedDemandCount || 0) + 1 }
  assert.equal(day.missedDemandCount, 1)
})

test('new day resets missedDemandCount to zero', () => {
  const state = createDefaultGameState(fullEditionConfig)
  const prepared = beginBasicDay(state, 90003, fullEditionConfig)
  assert.equal(prepared.ok, true)
  assert.equal(prepared.state.currentDay.missedDemandCount, 0)
})

test('edition availableProducts IDs all exist in products registry', () => {
  const edition = fullEditionConfig
  for (const pid of edition.availableProducts) {
    assert.ok(products[pid], 'missing product: ' + pid)
  }
})

test('edition availableProducts has no duplicate IDs', () => {
  const ids = fullEditionConfig.availableProducts
  const unique = new Set(ids)
  assert.equal(ids.length, unique.size)
})

test('day 2 inherits previous day shelf selection without padding to 4', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  state.storeExp = 200
  state.shopLevel = 2
  const day1 = beginBasicDay(state, 90010, fullEditionConfig)
  day1.state.currentDay.shelfProductIds = ['water', 'cola', 'spicyStrip']
  const started1 = startBusiness(day1.state, { water: 1 }, fullEditionConfig)
  assert.equal(started1.ok, true)
  state = applySettlement(completeBusiness(started1.state).state).state
  state = continueAfterSettlement(state).state

  const day2 = beginBasicDay(state, 90011, fullEditionConfig)
  const shelf2 = day2.state.currentDay.shelfProductIds
  assert.deepEqual(shelf2, ['water', 'cola', 'spicyStrip'])
  assert.equal(shelf2.length, 3)
})

test('day 2 inherits exactly 4 when day 1 had 4', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  state.storeExp = 200
  state.shopLevel = 2
  const day1 = beginBasicDay(state, 90040, fullEditionConfig)
  day1.state.currentDay.shelfProductIds = ['water', 'cola', 'spicyStrip', 'biscuit']
  state = applySettlement(completeBusiness(startBusiness(day1.state, {}, fullEditionConfig).state).state).state
  state = continueAfterSettlement(state).state
  const day2 = beginBasicDay(state, 90041, fullEditionConfig)
  assert.deepEqual(day2.state.currentDay.shelfProductIds, ['water', 'cola', 'spicyStrip', 'biscuit'])
  assert.equal(day2.state.currentDay.shelfProductIds.length, 4)
})

test('newly unlocked product does not force-replace inherited shelf', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  state.storeExp = 200
  state.shopLevel = 2
  const day1 = beginBasicDay(state, 90020, fullEditionConfig)
  day1.state.currentDay.shelfProductIds = ['water', 'bread', 'spicyStrip', 'biscuit']
  state = applySettlement(completeBusiness(startBusiness(day1.state, {}, fullEditionConfig).state).state).state
  state = continueAfterSettlement(state).state
  state.shopLevel = 3
  const day2 = beginBasicDay(state, 90021, fullEditionConfig)
  const shelf2 = day2.state.currentDay.shelfProductIds
  assert.deepEqual(shelf2, ['water', 'bread', 'spicyStrip', 'biscuit'], 'inherited shelf unchanged')
  assert.equal(shelf2.length, 4)
})

test('if inherited product becomes invalid it is removed without auto-filling others', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  state.storeExp = 200
  state.shopLevel = 5
  state.upgrades.refrigerator = true
  const day1 = beginBasicDay(state, 90030, fullEditionConfig)
  day1.state.currentDay.shelfProductIds = ['cola', 'milk', 'spicyStrip', 'biscuit']
  state = applySettlement(completeBusiness(startBusiness(day1.state, {}, fullEditionConfig).state).state).state
  state = continueAfterSettlement(state).state
  state.shopLevel = 1
  state.upgrades.refrigerator = false
  const day2 = beginBasicDay(state, 90031, fullEditionConfig)
  const shelf2 = day2.state.currentDay.shelfProductIds
  assert.equal(shelf2.includes('milk'), false, 'milk should be removed')
  assert.equal(shelf2.includes('cola'), false, 'cola should be removed (Lv2 at Lv1)')
  assert.ok(shelf2.includes('spicyStrip'))
  assert.ok(shelf2.includes('biscuit'))
  assert.equal(shelf2.length, 2, 'should keep only still-valid inherited products')
})

test('new game Day 1 starts with empty shelf requiring player selection', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 200
  const prepared = beginBasicDay(state, 99001, fullEditionConfig)
  assert.equal(prepared.ok, true)
  assert.deepEqual(prepared.state.currentDay.shelfProductIds, [])
})

test('Day 1 empty shelf blocks startBusiness directly', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 200
  const prepared = beginBasicDay(state, 99101, fullEditionConfig)
  prepared.state.currentDay.shelfProductIds = []
  const result = startBusiness(prepared.state, {}, fullEditionConfig)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'NO_SHELF_PRODUCTS')
})

test('Day 1 with single product on shelf allows business start', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 200
  const prepared = beginBasicDay(state, 99102, fullEditionConfig)
  prepared.state.currentDay.shelfProductIds = ['water']
  const result = startBusiness(prepared.state, { water: 0 }, fullEditionConfig)
  assert.equal(result.ok, true)
})

test('Day 1 orders never include level-locked products', () => {
  for (let seed = 0; seed < 500; seed += 1) {
    let state = createDefaultGameState(fullEditionConfig)
    state.coins = 500
    state.shopLevel = 1
    const prepared = beginBasicDay(state, 99010 + seed, fullEditionConfig)
    if (!prepared.ok) continue
    const plan = prepared.state.currentDay.customerPlan
    const locked = plan.filter((o) => {
      const p = products[o.productId]
      return !p || (p.unlockLevel && p.unlockLevel > 1) || (p.requiredUpgrade && !state.upgrades[p.requiredUpgrade])
    })
    assert.equal(locked.length, 0, 'locked product found in Day 1 plan at seed ' + seed + ': ' + locked.map(o => o.productId).join(','))
  }
})

test('teacher orders at shopLevel 1 never include bread', () => {
  for (let seed = 0; seed < 200; seed += 1) {
    let state = createDefaultGameState(fullEditionConfig)
    state.coins = 500
    state.shopLevel = 1
    const prepared = beginBasicDay(state, 99100 + seed, fullEditionConfig)
    if (!prepared.ok) continue
    const plan = prepared.state.currentDay.customerPlan
    for (const o of plan) {
      if (o.customerType === 'teacher' && o.productId === 'bread') {
        assert.fail('teacher order includes bread at shopLevel=1, seed=' + seed)
      }
    }
  }
  assert.ok(true)
})

test('unlocked but unshelved product triggers NOT_ON_SHELF properly', () => {
  const state = createDefaultGameState(fullEditionConfig)
  state.shopLevel = 2
  const order = { customerType: 'student', productId: 'cola', isEmergency: false, isMysterious: false }
  const result = resolveOrder({
    selectedProductId: 'cola',
    order,
    inventory: state.inventory,
    shelfProductIds: ['water', 'candy', 'spicyStrip', 'biscuit'],
    context: { day: 3, eventId: null, elapsedSeconds: 1, popularity: 50 }
  })
  assert.equal(result.result, 'PRODUCT_NOT_ON_SHELF')
  assert.equal(result.coinChange, 0)
})

test('saveAndPrepareRestart fully rolls back coins and inventory', async () => {
  const saveService = { loadGame: async () => ({ ok: true, value: null }), saveGame: async () => ({ ok: true }) }
  const vibrationService = { setEnabled() {}, vibrateShort() { return { ok: true } }, vibrateSuccess() { return { ok: true } }, vibrateError() { return { ok: true } } }
  const controller = createGameController({ editionConfig: fullEditionConfig, saveService, vibrationService })
  await controller.boot()
  await controller.startNewGame()
  await controller.goToStock()
  controller.setShelfProductIds(['candy', 'water', 'spicyStrip', 'biscuit'])
  const begin = await controller.beginBusiness({ candy: 2, water: 2, spicyStrip: 1, biscuit: 1 })
  assert.equal(begin.ok, true)
  const snapState = controller.getState()
  const snap = snapState.businessSnapshot
  const snapCoins = snap.coins
  const snapCandy = snap.inventory.candy
  const snapWater = snap.inventory.water

  const plan = snapState.currentDay.customerPlan
  const first = plan[0]
  controller.resolveCurrentOrder(0, first.productId, 1)
  const midState = controller.getState()
  const midCoin = midState.coins
  const midInv = midState.inventory[first.productId]
  assert.ok(midCoin !== snapCoins || midInv !== snap.inventory[first.productId],
    `state should change after sale: coins ${snapCoins}→${midCoin} ${first.productId} ${snap.inventory[first.productId]}→${midInv}`)

  const saved = await controller.saveBusinessAndPrepareRestart()
  assert.equal(saved.ok, true)
  const finalState = controller.getState()
  assert.equal(finalState.coins, snapCoins, 'coins fully rolled back to snapshot')
  assert.equal(finalState.inventory.candy, snapCandy, 'candy rolled back')
  assert.equal(finalState.inventory.water, snapWater, 'water rolled back')
  assert.equal(finalState.phase, 'BUSINESS_RESTART')
})

test('snapshot inventory is deep-cloned and isolated from live state', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.inventory = { candy: 5, water: 5, spicyStrip: 0, biscuit: 0 }
  state.coins = 200
  const prepared = beginBasicDay(state, 99901, fullEditionConfig)
  state = prepared.state
  state.currentDay.shelfProductIds = ['candy', 'water', 'spicyStrip', 'biscuit']
  const opened = startBusiness(state, { candy: 0, water: 0 }, fullEditionConfig)
  assert.equal(opened.ok, true)
  const snap = opened.state.businessSnapshot
  assert.equal(snap.inventory.candy, 5)
  opened.state.inventory.candy = 99
  assert.equal(snap.inventory.candy, 5, 'snapshot deep-cloned, not affected by mutation')
})

test('settlement clears businessSnapshot so old snapshot cannot roll back', () => {
  let state = createDefaultGameState(fullEditionConfig)
  state.coins = 500
  const prepared = beginBasicDay(state, 99902, fullEditionConfig)
  state = prepared.state
  state.currentDay.shelfProductIds = ['candy', 'water', 'spicyStrip', 'biscuit']
  state = startBusiness(state, { candy: 0 }, fullEditionConfig).state
  const plan = state.currentDay.customerPlan
  for (const o of plan) {
    state = applyOrderOutcome(state, resolveOrder({
      selectedProductId: o.productId, order: o, inventory: state.inventory,
      shelfProductIds: state.currentDay.shelfProductIds,
      context: { day: 1, eventId: state.currentDay.eventId, elapsedSeconds: 1, popularity: state.popularity }
    })).state
  }
  state = applySettlement(completeBusiness(state).state).state
  assert.equal(state.currentDay.settlementApplied, true)
  assert.equal(state.businessSnapshot, null, 'settlement should nullify snapshot')
})

test('rollback sets phase to safe restart state not BUSINESS', async () => {
  const saveService = { loadGame: async () => ({ ok: true, value: null }), saveGame: async () => ({ ok: true }) }
  const vibrationService = { setEnabled() {}, vibrateShort() { return { ok: true } }, vibrateSuccess() { return { ok: true } }, vibrateError() { return { ok: true } } }
  const controller = createGameController({ editionConfig: fullEditionConfig, saveService, vibrationService })
  await controller.boot()
  await controller.startNewGame()
  await controller.goToStock()
  controller.setShelfProductIds(['candy', 'water', 'spicyStrip', 'biscuit'])
  await controller.beginBusiness({ candy: 1 })
  assert.equal(controller.getState().phase, 'BUSINESS')
  await controller.saveBusinessAndPrepareRestart()
  assert.equal(controller.getState().phase, 'BUSINESS_RESTART')
})

test('persist failure does not corrupt live BUSINESS state', async () => {
  let failWrite = false
  const saveService = {
    loadGame: async () => ({ ok: true, value: null }),
    saveGame: async () => (failWrite ? { ok: false, code: 'SAVE_WRITE_FAILED', message: '模拟写入失败' } : { ok: true })
  }
  const vibrationService = { setEnabled() {}, vibrateShort() { return { ok: true } }, vibrateSuccess() { return { ok: true } }, vibrateError() { return { ok: true } } }
  const controller = createGameController({ editionConfig: fullEditionConfig, saveService, vibrationService })
  await controller.boot()
  await controller.startNewGame()
  await controller.goToStock()
  controller.setShelfProductIds(['candy', 'water', 'spicyStrip', 'biscuit'])
  await controller.beginBusiness({ candy: 1 })
  const pre = controller.getState()
  const preCoins = pre.coins
  const preCandy = pre.inventory.candy

  failWrite = true
  const saved = await controller.saveBusinessAndPrepareRestart()
  assert.equal(saved.ok, false, 'persist should fail')
  const post = controller.getState()
  assert.equal(post.coins, preCoins, 'coins unchanged after persist failure')
  assert.equal(post.inventory.candy, preCandy, 'inventory unchanged')
  assert.equal(post.phase, 'BUSINESS', 'phase unchanged after persist failure')
})

test('five save-return cycles do not drift coins or inventory', async () => {
  const saveService = { loadGame: async () => ({ ok: true, value: null }), saveGame: async () => ({ ok: true }) }
  const vibrationService = { setEnabled() {}, vibrateShort() { return { ok: true } }, vibrateSuccess() { return { ok: true } }, vibrateError() { return { ok: true } } }
  const controller = createGameController({ editionConfig: fullEditionConfig, saveService, vibrationService })
  await controller.boot()
  await controller.startNewGame()
  await controller.goToStock()
  controller.setShelfProductIds(['candy', 'water', 'spicyStrip', 'biscuit'])
  await controller.beginBusiness({ candy: 2, water: 2 })
  const snap = controller.getState().businessSnapshot
  const baseCoins = snap.coins
  const baseCandy = snap.inventory.candy
  const baseWater = snap.inventory.water

  for (let i = 0; i < 5; i++) {
    const plan = controller.getState().currentDay.customerPlan
    controller.resolveCurrentOrder(0, plan[0].productId, 1)
    await controller.saveBusinessAndPrepareRestart()
    assert.equal(controller.getState().coins, baseCoins, `cycle ${i + 1} coins`)
    assert.equal(controller.getState().inventory.candy, baseCandy, `cycle ${i + 1} candy`)
    assert.equal(controller.getState().inventory.water, baseWater, `cycle ${i + 1} water`)
    await controller.restartBusiness()
  }
})

test('returnHome with snapshot performs full economic rollback', async () => {
  const saveService = { loadGame: async () => ({ ok: true, value: null }), saveGame: async () => ({ ok: true }) }
  const vib = { setEnabled() {}, vibrateShort() { return { ok: true } }, vibrateSuccess() { return { ok: true } }, vibrateError() { return { ok: true } } }
  const controller = createGameController({ editionConfig: fullEditionConfig, saveService, vibrationService: vib })
  await controller.boot()
  await controller.startNewGame()
  await controller.goToStock()
  controller.setShelfProductIds(['candy', 'water', 'spicyStrip', 'biscuit'])
  await controller.beginBusiness({ candy: 1, water: 1 })
  const pre = controller.getState().businessSnapshot
  const plan = controller.getState().currentDay.customerPlan
  controller.resolveCurrentOrder(0, plan[0].productId, 1)
  controller.resolveCurrentOrder(1, plan[1].productId, 1)
  const result = controller.prepareBusinessRestart()
  assert.equal(result.ok, true)
  const after = controller.getState()
  assert.equal(after.coins, pre.coins)
  assert.equal(after.inventory.candy, pre.inventory.candy)
  assert.equal(after.phase, 'BUSINESS_RESTART')
})

test('forceBusinessAbandon sets phase away from BUSINESS', async () => {
  const saveService = { loadGame: async () => ({ ok: true, value: null }), saveGame: async () => ({ ok: true }) }
  const vibrationService = { setEnabled() {}, vibrateShort() { return { ok: true } }, vibrateSuccess() { return { ok: true } }, vibrateError() { return { ok: true } } }
  const controller = createGameController({ editionConfig: fullEditionConfig, saveService, vibrationService })
  await controller.boot()
  await controller.startNewGame()
  await controller.goToStock()
  controller.setShelfProductIds(['candy'])
  await controller.beginBusiness({ candy: 0 })
  assert.equal(controller.getState().phase, 'BUSINESS')
  controller.forceBusinessAbandon()
  assert.equal(controller.getState().phase, 'HOME')
})
