import test from 'node:test'
import assert from 'node:assert/strict'

import { create } from '../src/common/services/randomService.js'

test('same seed reproduces the same sequence and different seed differs', () => {
  const first = create(42)
  const second = create(42)
  const other = create(43)
  const firstSequence = [first.next(), first.next(), first.next()]
  const secondSequence = [second.next(), second.next(), second.next()]
  const otherSequence = [other.next(), other.next(), other.next()]

  assert.deepEqual(firstSequence, secondSequence)
  assert.notDeepEqual(firstSequence, otherSequence)
})

test('weighted pick supports decimals and ignores zero or negative weights', () => {
  const random = create(7)
  for (let index = 0; index < 20; index += 1) {
    const result = random.weightedPick([
      { value: 'never-negative', weight: -2 },
      { value: 'never-zero', weight: 0 },
      { value: 'decimal', weight: 0.25 }
    ])
    assert.equal(result.value, 'decimal')
  }
})

test('all-zero weight pool and invalid seed return structured errors', () => {
  const random = create(1)
  assert.equal(random.weightedPick([{ value: 'x', weight: 0 }]).code, 'INVALID_WEIGHT_POOL')
  assert.equal(create(Number.NaN).code, 'INVALID_RANDOM_SEED')
})
