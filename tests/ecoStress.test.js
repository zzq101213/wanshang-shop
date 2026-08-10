import test from 'node:test'
import assert from 'node:assert/strict'

import { balanceConfig } from '../src/common/config/balance.js'
import { fullEditionConfig } from '../src/common/config/edition.js'
import { products } from '../src/common/config/products.js'
import { upgrades } from '../src/common/config/upgrades.js'
import { getEligibleProductIds } from '../src/common/core/demandEngine.js'
import { getUnlockedProductIds } from '../src/common/core/editionEngine.js'
import { calcInventoryWeight } from '../src/common/core/economy.js'
import {
  applyOrderOutcome,
  applySettlement,
  beginBasicDay,
  completeBusiness,
  continueAfterSettlement,
  startBusiness
} from '../src/common/core/gameFlow.js'
import { createDefaultGameState } from '../src/common/core/gameState.js'
import { resolveOrder } from '../src/common/core/orderResolver.js'
import { purchaseUpgrade } from '../src/common/core/upgradeEngine.js'

function getCapacity(state) {
  return state.upgrades.extendedShelf
    ? balanceConfig.initialShelfWeight + balanceConfig.extendedShelfWeightBonus
    : balanceConfig.initialShelfWeight
}

function selectShelf(state) {
  const unlocked = getUnlockedProductIds(fullEditionConfig, state.upgrades, state.shopLevel)
  const eligible = getEligibleProductIds(unlocked)
  const hint = state.currentDay.dailyFocusHint || ''
  const hinted = eligible.filter((productId) => hint.includes(products[productId].name))
  const stocked = eligible.filter((productId) => (state.inventory[productId] || 0) > 0)
  return [...new Set([...hinted, ...stocked, ...eligible])].slice(0, 4)
}

function createPurchasePlan(state, shelfProductIds) {
  const plan = {}
  let usedWeight = calcInventoryWeight(state.inventory)
  let remainingCoins = state.coins
  const capacity = getCapacity(state)

  for (const productId of shelfProductIds) {
    const product = products[productId]
    const target = 2
    let targetBuy = Math.max(0, target - (state.inventory[productId] || 0))
    while (
      targetBuy > 0 &&
      usedWeight + product.capacityCost <= capacity &&
      remainingCoins >= product.buyPrice
    ) {
      plan[productId] = (plan[productId] || 0) + 1
      targetBuy -= 1
      usedWeight += product.capacityCost
      remainingCoins -= product.buyPrice
    }
  }
  return plan
}

function buyAffordableUpgrade(state) {
  for (const upgradeId of ['extendedShelf', 'refrigerator', 'newSign', 'fastCheckout']) {
    const upgrade = upgrades[upgradeId]
    if (!state.upgrades[upgradeId] && state.coins >= upgrade.price + 30) {
      const purchased = purchaseUpgrade(state, upgradeId, fullEditionConfig)
      if (purchased.ok) return purchased.state
    }
  }
  return state
}

test('30-day economy uses production progression without softlock or invalid state', () => {
  let state = createDefaultGameState(fullEditionConfig)

  for (let day = 1; day <= 30; day += 1) {
    const prepared = beginBasicDay(state, 90000 + day, fullEditionConfig)
    assert.equal(prepared.ok, true)
    state = prepared.state

    const shelfProductIds = selectShelf(state)
    state.currentDay.shelfProductIds = shelfProductIds
    const opened = startBusiness(state, createPurchasePlan(state, shelfProductIds), fullEditionConfig)
    assert.equal(opened.ok, true)
    state = opened.state
    assert.ok(calcInventoryWeight(state.inventory) <= getCapacity(state))

    for (const order of state.currentDay.customerPlan) {
      const outcome = resolveOrder({
        selectedProductId: null,
        order,
        inventory: state.inventory,
        shelfProductIds,
        context: {
          day,
          eventId: state.currentDay.eventId,
          elapsedSeconds: 1,
          popularity: state.popularity
        }
      })
      const applied = applyOrderOutcome(state, outcome)
      assert.equal(applied.ok, true)
      state = applied.state
      if (applied.businessShouldEnd) break
    }

    const completed = completeBusiness(state)
    assert.equal(completed.ok, true)
    const settled = applySettlement(completed.state)
    assert.equal(settled.ok, true)
    state = buyAffordableUpgrade(settled.state)

    const derivedLevel = balanceConfig.shopExpConfig.levels
      .filter((level) => level.expRequired <= state.storeExp)
      .reduce((best, level) => level.level > best.level ? level : best)
    assert.equal(state.shopLevel, derivedLevel.level)
    assert.ok(Number.isFinite(state.coins) && state.coins >= 0 && state.coins < 100000)
    assert.ok(state.popularity >= 0 && state.popularity <= 100)
    for (const quantity of Object.values(state.inventory)) {
      assert.ok(Number.isInteger(quantity) && quantity >= 0)
    }

    if (day < 30) {
      const next = continueAfterSettlement(state)
      assert.equal(next.ok, true)
      state = next.state
    }
  }

  assert.equal(state.day, 30)
  assert.equal(state.phase, 'SETTLEMENT')
})
