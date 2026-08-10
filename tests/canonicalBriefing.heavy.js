import test from 'node:test'
import assert from 'node:assert/strict'

import { fullEditionConfig } from '../src/common/config/edition.js'
import { beginBasicDay, startBusiness, completeBusiness, applySettlement, continueAfterSettlement } from '../src/common/core/gameFlow.js'
import { createDefaultGameState } from '../src/common/core/gameState.js'
import { getBriefingHint } from '../src/common/core/demandEngine.js'
import { getUnlockedProductIds } from '../src/common/core/editionEngine.js'

test('HEAVY canonical: 100 complete seven-day progressions keep briefing tied to the final plan', () => {
  for (let runSeed = 1; runSeed <= 100; runSeed += 1) {
    let state = createDefaultGameState(fullEditionConfig)

    for (let day = 1; day <= 7; day += 1) {
      const prepared = beginBasicDay(state, runSeed * 1000 + day, fullEditionConfig)
      assert.equal(prepared.ok, true)
      state = prepared.state

      const savedPlan = structuredClone(state.currentDay.customerPlan)
      assert.equal(state.currentDay.dailyFocusHint, getBriefingHint(savedPlan))
      assert.ok(state.currentDay.dailyFocusHint.split('\n').length <= 2)

      const shelfProductIds = getUnlockedProductIds(
        fullEditionConfig,
        state.upgrades,
        state.shopLevel
      ).slice(0, 4)
      state = {
        ...state,
        currentDay: { ...state.currentDay, shelfProductIds }
      }

      const opened = startBusiness(state, {}, fullEditionConfig)
      assert.equal(opened.ok, true)
      const completed = completeBusiness(opened.state)
      assert.equal(completed.ok, true)
      const settled = applySettlement(completed.state)
      assert.equal(settled.ok, true)
      assert.deepEqual(settled.state.currentDay.customerPlan, savedPlan)
      state = settled.state

      if (day < 7) {
        const next = continueAfterSettlement(state)
        assert.equal(next.ok, true)
        assert.equal(next.state.day, day + 1)
        assert.equal(next.state.currentDay, null)
        state = next.state
      }
    }
  }
})
