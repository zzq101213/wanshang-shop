import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const DEVICE_BINDING_CASES = Object.freeze([
  Object.freeze({ name: 'Cold Boot', runs: 10 }),
  Object.freeze({ name: 'Foreground Resume', runs: 5 }),
  Object.freeze({ name: 'App Restart', runs: 5 }),
  Object.freeze({ name: 'Band Restart', runs: 5 })
])

export const DEVICE_BINDING_COLUMNS = Object.freeze([
  'case',
  'run',
  'deviceCode',
  'result',
  'getDeviceCodeMs',
  'verifyMs',
  'activateMs'
])

export function parseDeviceBindingCsv(source) {
  const lines = source
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
  while (lines.at(-1) === '') lines.pop()
  if (lines.length === 0) return { ok: false, errors: ['empty CSV'] }
  const header = lines.shift().split(',')
  if (header.length !== DEVICE_BINDING_COLUMNS.length ||
      header.some((value, index) => value !== DEVICE_BINDING_COLUMNS[index])) {
    return { ok: false, errors: ['invalid CSV header'] }
  }
  const rows = lines.map((line) => {
    const values = line.split(',')
    return Object.fromEntries(DEVICE_BINDING_COLUMNS.map((column, index) => [column, values[index] ?? '']))
  })
  return { ok: true, rows }
}

function validTiming(value) {
  if (typeof value !== 'string' || value.trim() === '') return false
  const number = Number(value)
  return Number.isFinite(number) && number >= 0
}

export function evaluateDeviceBinding(rows, expectedDeviceCode = 'WS-RE33-BVFD') {
  const expectedKeys = new Set()
  for (const testCase of DEVICE_BINDING_CASES) {
    for (let run = 1; run <= testCase.runs; run += 1) {
      expectedKeys.add(`${testCase.name}#${run}`)
    }
  }

  const errors = []
  const seen = new Set()
  for (const row of rows) {
    const run = Number(row.run)
    const key = `${row.case}#${run}`
    if (!expectedKeys.has(key)) {
      errors.push(`unexpected row ${row.case}#${row.run}`)
      continue
    }
    if (seen.has(key)) {
      errors.push(`duplicate row ${key}`)
      continue
    }
    seen.add(key)
    if (row.deviceCode !== expectedDeviceCode) errors.push(`device code mismatch at ${key}`)
    if (row.result !== 'PASS') errors.push(`non-PASS result at ${key}`)
    for (const timing of ['getDeviceCodeMs', 'verifyMs', 'activateMs']) {
      if (!validTiming(row[timing])) errors.push(`invalid ${timing} at ${key}`)
    }
  }

  for (const key of expectedKeys) {
    if (!seen.has(key)) errors.push(`missing row ${key}`)
  }
  return {
    verified: errors.length === 0,
    sampleCount: seen.size,
    uniqueDeviceCodes: [...new Set(rows.map((row) => row.deviceCode).filter(Boolean))],
    errors
  }
}

function runCli() {
  if (process.argv.length < 3 || process.argv.length > 4) {
    console.error('Usage: node tools/commercial-qa/device-binding-report.mjs <results.csv> [expected-device-code]')
    process.exitCode = 2
    return
  }
  let source
  try {
    source = readFileSync(process.argv[2], 'utf8')
  } catch {
    console.error('DEVICE BINDING ERROR: RESULTS_READ_FAILED')
    process.exitCode = 2
    return
  }
  const parsed = parseDeviceBindingCsv(source)
  if (!parsed.ok) {
    console.log('DEVICE BINDING FAIL')
    for (const error of parsed.errors) console.log(`- ${error}`)
    process.exitCode = 1
    return
  }
  const result = evaluateDeviceBinding(parsed.rows, process.argv[3] || 'WS-RE33-BVFD')
  console.log(result.verified ? 'DEVICE BINDING VERIFIED' : 'DEVICE BINDING FAIL')
  console.log(`Samples: ${result.sampleCount}/25`)
  console.log(`Unique device codes: ${result.uniqueDeviceCodes.length}`)
  if (!result.verified) {
    for (const error of result.errors) console.log(`- ${error}`)
    process.exitCode = 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runCli()
}
