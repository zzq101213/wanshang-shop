import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { fullEditionConfig } from '../src/common/config/edition.js'
import { createGameController } from '../src/common/core/gameController.js'
import { createDefaultDayState, createDefaultGameState } from '../src/common/core/gameState.js'
import { getBriefingHint } from '../src/common/core/demandEngine.js'
import { validateAndMigrateSave } from '../src/common/validation/saveValidator.js'

function plan(productIds) {
  return productIds.map((productId, index) => ({
    index,
    customerType: 'student',
    productId,
    items: [{ productId, quantity: 1 }]
  }))
}

function saveForDay(day, customerPlan, dailyFocusHint = '') {
  return {
    ...createDefaultGameState(fullEditionConfig),
    schemaVersion: 3,
    phase: 'DAILY_BRIEFING',
    day,
    currentDay: {
      ...createDefaultDayState(day),
      customerPlan,
      dailyFocusHint
    }
  }
}

test('DAY-TO-DAY BRIEFING REFRESH: Day B never reuses Day A hint or representative product', () => {
  const dayAPlan = plan(['water', 'water', 'candy'])
  const dayBPlan = plan(['bread', 'stationery', 'cola'])
  const dayA = validateAndMigrateSave(saveForDay(2, dayAPlan), fullEditionConfig)
  assert.equal(dayA.ok, true)
  const dayAHint = dayA.value.currentDay.dailyFocusHint

  const dayB = validateAndMigrateSave(saveForDay(3, dayBPlan, dayAHint), fullEditionConfig)
  assert.equal(dayB.ok, true)
  assert.deepEqual(dayB.value.currentDay.customerPlan, dayBPlan)
  assert.equal(dayB.value.currentDay.dailyFocusHint, getBriefingHint(dayBPlan))
  assert.equal(dayB.value.currentDay.dailyFocusHint, '主食 需求偏热 · 面包\n文具 需求偏热 · 文具\n汽水 需求偏热 · 可乐')
  assert.notEqual(dayB.value.currentDay.dailyFocusHint, dayAHint)
  assert.doesNotMatch(dayB.value.currentDay.dailyFocusHint, /矿泉水|糖果/)
})

test('save recovery briefing refresh never calls demand generation or rerolls the plan', () => {
  const source = readFileSync(new URL('../src/common/validation/saveValidator.js', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /\bbeginBasicDay\s*\(/)
  assert.doesNotMatch(source, /\bgenerateDayContent\s*\(/)
  assert.doesNotMatch(source, /\bcreateBaseCustomerPlan\s*\(/)
  assert.doesNotMatch(source, /\bpickDemandProduct\s*\(/)
})

test('BOOT refreshes a stale Day7 briefing and persists the same customerPlan', async () => {
  const customerPlan = plan(['water', 'bread', 'bread', 'stationery'])
  const saved = saveForDay(7, customerPlan, '饮水走俏')
  let persisted = null
  const controller = createGameController({
    editionConfig: fullEditionConfig,
    now: () => 123456,
    saveService: {
      async loadGame() { return { ok: true, value: structuredClone(saved) } },
      async saveGame(state) {
        persisted = structuredClone(state)
        return { ok: true }
      }
    },
    vibrationService: {
      setEnabled() {},
      vibrateShort() { return { ok: true } },
      vibrateSuccess() { return { ok: true } },
      vibrateError() { return { ok: true } }
    }
  })

  const result = await controller.boot()
  const expected = getBriefingHint(customerPlan)
  assert.equal(result.ok, true)
  assert.deepEqual(result.state.currentDay.customerPlan, customerPlan)
  assert.equal(result.state.currentDay.dailyFocusHint, expected)
  assert.deepEqual(persisted.currentDay.customerPlan, customerPlan)
  assert.equal(persisted.currentDay.dailyFocusHint, expected)
})

test('BOOT rejects a structurally damaged plan without saving or rerolling it', async () => {
  const saved = saveForDay(7, [{ index: 0, customerType: 'student', items: [null] }], '旧文本')
  const before = structuredClone(saved)
  let saveCalls = 0
  const controller = createGameController({
    editionConfig: fullEditionConfig,
    now: () => 123456,
    saveService: {
      async loadGame() { return { ok: true, value: structuredClone(saved) } },
      async saveGame() {
        saveCalls += 1
        return { ok: true }
      }
    },
    vibrationService: {
      setEnabled() {},
      vibrateShort() { return { ok: true } },
      vibrateSuccess() { return { ok: true } },
      vibrateError() { return { ok: true } }
    }
  })

  const result = await controller.boot()
  assert.equal(result.ok, false)
  assert.equal(result.code, 'INVALID_SAVE_DATA')
  assert.equal(controller.getState().phase, 'HOME')
  assert.equal(controller.getState().currentDay, null)
  assert.equal(saveCalls, 0)
  assert.deepEqual(saved, before)
})
