import test from 'node:test'
import assert from 'node:assert/strict'

import { createGameController } from '../src/common/core/gameController.js'

function createHarness() {
  const values = {}
  let failWrites = false
  let writeCount = 0
  const adapter = {
    async get(key) { return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : '' },
    async set(key, value) {
      if (failWrites) throw new Error('forced write failure')
      writeCount += 1
      values[key] = value
    },
    async delete(key) { delete values[key] }
  }
  const saveService = {
    async loadGame() {
      const raw = await adapter.get('wrist_shop_game_state')
      return { ok: true, value: raw ? JSON.parse(raw) : null }
    },
    async saveGame(state) {
      try {
        await adapter.set('wrist_shop_game_state', JSON.stringify(state))
        return { ok: true }
      } catch (error) {
        return { ok: false, code: 'SAVE_WRITE_FAILED', message: '保存失败，请重试' }
      }
    }
  }
  const vibrationService = {
    setEnabled() {},
    vibrateShort() { return { ok: true } },
    vibrateSuccess() { return { ok: true } },
    vibrateError() { return { ok: true } }
  }
  const controller = createGameController({ saveService, vibrationService, now: () => 123456 })
  return {
    controller,
    failNextWrites() { failWrites = true },
    getWriteCount() { return writeCount },
    getSavedState() { return JSON.parse(values.wrist_shop_game_state) }
  }
}

async function enterBusiness(harness) {
  const { controller } = harness
  assert.equal((await controller.boot()).ok, true)
  assert.equal((await controller.startNewGame()).ok, true)
  assert.equal((await controller.goToStock()).ok, true)
  controller.setShelfProductIds(['candy', 'water', 'spicyStrip'])
  assert.equal((await controller.beginBusiness({ candy: 1, water: 1, spicyStrip: 1 })).ok, true)
  assert.equal(controller.getState().phase, 'BUSINESS')
}

test('saving during business restores the existing snapshot and persists BUSINESS_RESTART', async () => {
  const harness = createHarness()
  await enterBusiness(harness)
  const before = harness.controller.getState()
  assert.equal(harness.controller.resolveCurrentOrder(0, null, 1, true).ok, true)

  const result = await harness.controller.saveBusinessAndPrepareRestart()

  assert.equal(result.ok, true)
  assert.equal(result.state.phase, 'BUSINESS_RESTART')
  assert.equal(result.state.coins, before.businessSnapshot.coins)
  assert.deepEqual(result.state.currentDay.customerPlan, before.businessSnapshot.currentDay.customerPlan)
  assert.equal(harness.getSavedState().phase, 'BUSINESS_RESTART')
})

test('a failed business save keeps the active state and reports the required message', async () => {
  const harness = createHarness()
  await enterBusiness(harness)
  assert.equal(harness.controller.resolveCurrentOrder(0, null, 1, true).ok, true)
  const before = harness.controller.getState()
  harness.failNextWrites()

  const result = await harness.controller.saveBusinessAndPrepareRestart()

  assert.equal(result.ok, false)
  assert.equal(result.code, 'SAVE_WRITE_FAILED')
  assert.equal(result.message, '保存失败，请重试')
  assert.deepEqual(harness.controller.getState(), before)
})

test('restarting the day restores the snapshot without charging stock twice', async () => {
  const harness = createHarness()
  await enterBusiness(harness)
  const opened = harness.controller.getState()
  assert.equal(harness.controller.resolveCurrentOrder(0, null, 1, true).ok, true)
  const writesBeforeRestart = harness.getWriteCount()

  const result = await harness.controller.restartCurrentBusiness()

  assert.equal(result.ok, true)
  assert.equal(result.state.phase, 'BUSINESS')
  assert.equal(result.state.coins, opened.businessSnapshot.coins)
  assert.deepEqual(result.state.inventory, opened.businessSnapshot.inventory)
  assert.equal(result.state.currentDay.purchaseCost, opened.businessSnapshot.currentDay.purchaseCost)
  assert.equal(harness.getWriteCount(), writesBeforeRestart + 1)
})
