import test from 'node:test'
import assert from 'node:assert/strict'

import {
  DEVICE_BINDING_CASES,
  evaluateDeviceBinding,
  parseDeviceBindingCsv
} from '../tools/commercial-qa/device-binding-report.mjs'

const EXPECTED_DEVICE_CODE = 'WS-RE33-BVFD'

function completeRows() {
  return DEVICE_BINDING_CASES.flatMap((testCase) => (
    Array.from({ length: testCase.runs }, (_, index) => ({
      case: testCase.name,
      run: String(index + 1),
      deviceCode: EXPECTED_DEVICE_CODE,
      result: 'PASS',
      getDeviceCodeMs: '12.5',
      verifyMs: '3',
      activateMs: '8.25'
    }))
  ))
}

test('all 25 complete and identical samples verify device binding', () => {
  const result = evaluateDeviceBinding(completeRows(), EXPECTED_DEVICE_CODE)
  assert.equal(result.verified, true)
  assert.equal(result.sampleCount, 25)
  assert.deepEqual(result.uniqueDeviceCodes, [EXPECTED_DEVICE_CODE])
  assert.deepEqual(result.errors, [])
})

test('a changed device code or failed row fails binding', () => {
  const rows = completeRows()
  rows[7] = { ...rows[7], deviceCode: 'WS-CHANGED-CODE', result: 'FAIL' }
  const result = evaluateDeviceBinding(rows, EXPECTED_DEVICE_CODE)
  assert.equal(result.verified, false)
  assert.match(result.errors.join('\n'), /device code mismatch/)
  assert.match(result.errors.join('\n'), /non-PASS result/)
})

test('missing, duplicate, or incomplete timing rows fail binding', () => {
  const rows = completeRows()
  rows[1] = { ...rows[1], activateMs: '' }
  rows.pop()
  rows.push({ ...rows[0], activateMs: '' })
  const result = evaluateDeviceBinding(rows, EXPECTED_DEVICE_CODE)
  assert.equal(result.verified, false)
  assert.match(result.errors.join('\n'), /duplicate row/)
  assert.match(result.errors.join('\n'), /missing row/)
  assert.match(result.errors.join('\n'), /invalid activateMs/)
})

test('CSV parser accepts BOM and CRLF but requires the exact header', () => {
  const valid = parseDeviceBindingCsv(
    '\uFEFFcase,run,deviceCode,result,getDeviceCodeMs,verifyMs,activateMs\r\n' +
    'Cold Boot,1,WS-RE33-BVFD,PASS,1,2,3\r\n'
  )
  assert.equal(valid.ok, true)
  assert.equal(valid.rows.length, 1)

  const invalid = parseDeviceBindingCsv('case,run,deviceCode\n')
  assert.equal(invalid.ok, false)
})
