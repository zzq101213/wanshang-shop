import test from 'node:test'
import assert from 'node:assert/strict'

import { create as createRandom } from '../src/common/services/randomService.js'
import {
  estimateCustomerCount,
  getCustomerSpawnIntervalSeconds,
  selectEvent,
  selectProductHeat
} from '../src/common/core/dayGenerator.js'

test('event selection excludes yesterday and all earlier events on day three', () => {
  const day2 = selectEvent({
    day: 2,
    previousEventIds: ['sportsDay'],
    availableEventIds: ['sportsDay', 'hotWeather', 'rainyDay', 'supplierSale'],
    random: createRandom(10)
  })
  const day3 = selectEvent({
    day: 3,
    previousEventIds: ['sportsDay', 'hotWeather'],
    availableEventIds: ['sportsDay', 'hotWeather', 'rainyDay', 'supplierSale'],
    random: createRandom(10)
  })

  assert.notEqual(day2, 'sportsDay')
  assert.ok(['rainyDay', 'supplierSale'].includes(day3))
})

test('product heat starts on day two and excludes event-affected products', () => {
  const day1 = selectProductHeat({
    day: 1,
    eventId: null,
    availableProductIds: ['candy', 'water', 'spicyStrip'],
    random: createRandom(1)
  })
  const sportsDay = selectProductHeat({
    day: 2,
    eventId: 'sportsDay',
    availableProductIds: ['candy', 'water', 'spicyStrip'],
    random: createRandom(2)
  })

  assert.deepEqual(day1, { hotProductId: null, coldProductId: null })
  assert.notEqual(sportsDay.hotProductId, 'water')
  assert.notEqual(sportsDay.coldProductId, 'water')
  assert.notEqual(sportsDay.hotProductId, sportsDay.coldProductId)
})

test('customer estimate and spawn interval use explicit multipliers and clamp', () => {
  assert.equal(estimateCustomerCount({
    businessDurationSeconds: 45,
    dayMultiplier: 1,
    popularityMultiplier: 1,
    eventMultiplier: 1,
    upgradeMultiplier: 1
  }), 8)
  assert.equal(getCustomerSpawnIntervalSeconds({
    baseIntervalSeconds: 7,
    dayMultiplier: 1,
    popularityMultiplier: 1.2,
    eventMultiplier: 1.2,
    upgradeMultiplier: 1
  }), 8)
  assert.equal(getCustomerSpawnIntervalSeconds({
    baseIntervalSeconds: 4,
    dayMultiplier: 0.95,
    popularityMultiplier: 0.9,
    eventMultiplier: 1,
    upgradeMultiplier: 0.85
  }), 2.907)
})
