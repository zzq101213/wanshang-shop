import test from 'node:test'
import assert from 'node:assert/strict'

import { createGameTimer } from '../src/common/core/gameTimer.js'

function createFakeClock() {
  let time = 0
  let nextId = 1
  const intervals = new Map()
  const timeouts = new Map()
  return {
    now: () => time,
    setTime: (value) => { time = value },
    setInterval(callback) { const id = nextId++; intervals.set(id, callback); return id },
    clearInterval(id) { intervals.delete(id) },
    setTimeout(callback, delay) { const id = nextId++; timeouts.set(id, { callback, target: time + delay }); return id },
    clearTimeout(id) { timeouts.delete(id) },
    tickIntervals() { for (const callback of [...intervals.values()]) callback() },
    runDueTimeouts() {
      for (const [id, item] of [...timeouts.entries()]) {
        if (item.target <= time) { timeouts.delete(id); item.callback() }
      }
    },
    activeCount: () => intervals.size + timeouts.size
  }
}

test('background pause preserves business and customer remaining time', () => {
  const clock = createFakeClock()
  const businessTicks = []
  const customerTicks = []
  const timer = createGameTimer({ ...clock, refreshMs: 100 })
  timer.startBusiness(10000, { onTick: (value) => businessTicks.push(value), onEnd() {} })
  timer.startCustomer(5000, { onTick: (value) => customerTicks.push(value), onTimeout() {} })
  clock.setTime(1000)
  clock.tickIntervals()
  timer.pause()
  clock.setTime(31000)
  timer.resume()
  clock.tickIntervals()

  assert.equal(businessTicks.at(-1), 9000)
  assert.equal(customerTicks.at(-1), 4000)
})

test('delayed callback resumes with its remaining delay and destroy clears all handles', () => {
  const clock = createFakeClock()
  let calls = 0
  const timer = createGameTimer({ ...clock, refreshMs: 100 })
  timer.schedule(5000, () => { calls += 1 })
  clock.setTime(2000)
  timer.pause()
  clock.setTime(32000)
  timer.resume()
  clock.setTime(34999)
  clock.runDueTimeouts()
  assert.equal(calls, 0)
  clock.setTime(35000)
  clock.runDueTimeouts()
  assert.equal(calls, 1)
  timer.destroy()
  assert.equal(clock.activeCount(), 0)
})

test('twenty create/destroy cycles leave no active timer handles', () => {
  const clock = createFakeClock()
  for (let index = 0; index < 20; index += 1) {
    const timer = createGameTimer({ ...clock })
    timer.startBusiness(1000, { onTick() {}, onEnd() {} })
    timer.startCustomer(1000, { onTick() {}, onTimeout() {} })
    timer.schedule(1000, () => {})
    timer.destroy()
  }
  assert.equal(clock.activeCount(), 0)
})
