import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

import { generateActivationCode, generateDeviceCode } from '../src/common/license/seedLicenseBackend.js'

const projectRoot = new URL('..', import.meta.url)
const cliPath = 'tools/license-generator/generate-license.mjs'

function fixture(rawDeviceId = 'COMMERCIAL-QA-SELLER-DEVICE') {
  const device = generateDeviceCode(rawDeviceId)
  assert.equal(device.ok, true)
  const activation = generateActivationCode(device.value)
  assert.equal(activation.ok, true)
  return { deviceCode: device.value, activationCode: activation.value }
}

function runCli(args) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd: projectRoot,
    encoding: 'utf8'
  })
}

function withTempDirectory(callback) {
  const directory = mkdtempSync(join(tmpdir(), 'wrist-shop-license-'))
  try {
    return callback(directory)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

test('--verify prints VALID only for the matching device', () => {
  const first = fixture('COMMERCIAL-QA-SELLER-A')
  const second = fixture('COMMERCIAL-QA-SELLER-B')

  const valid = runCli(['--verify', first.deviceCode, first.activationCode])
  assert.equal(valid.status, 0, valid.stderr)
  assert.equal(valid.stdout.trim(), 'VALID')

  for (const args of [
    ['--verify', second.deviceCode, first.activationCode],
    ['--verify', first.deviceCode, 'OOOO-OOOO-OOOO'],
    ['--verify', first.deviceCode, `${first.activationCode}X`]
  ]) {
    const invalid = runCli(args)
    assert.equal(invalid.status, 1)
    assert.equal(invalid.stdout.trim(), 'INVALID')
  }
})

test('--json emits the exact public machine-readable fields', () => {
  const { deviceCode, activationCode } = fixture()
  const result = runCli(['--json', deviceCode.toLowerCase()])
  assert.equal(result.status, 0, result.stderr)
  const output = JSON.parse(result.stdout)
  assert.deepEqual(Object.keys(output), [
    'deviceCode',
    'licenseType',
    'versionDomain',
    'activationCode'
  ])
  assert.equal(output.deviceCode, deviceCode)
  assert.equal(output.licenseType, 'PERMANENT_FULL')
  assert.equal(output.versionDomain, 'WRIST_SHOP_FULL_V1')
  assert.equal(output.activationCode, activationCode)
  assert.equal(JSON.stringify(output).toLowerCase().includes('seed'), false)
  assert.equal(JSON.stringify(output).toLowerCase().includes('key'), false)
})

test('--batch preserves order and deterministic duplicate results', () => {
  withTempDirectory((directory) => {
    const first = fixture('COMMERCIAL-QA-BATCH-A')
    const second = fixture('COMMERCIAL-QA-BATCH-B')
    const input = join(directory, 'devices.txt')
    const output = join(directory, 'licenses.csv')
    writeFileSync(
      input,
      `\uFEFF${first.deviceCode}\r\n${second.deviceCode}\r\n${first.deviceCode.toLowerCase().replace(/-/g, ' ')}\r\n`,
      'utf8'
    )

    const result = runCli(['--batch', input, output])
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /^WROTE 3 /)
    const lines = readFileSync(output, 'utf8').trimEnd().split('\n')
    assert.equal(lines[0], 'deviceCode,licenseType,activationCode')
    assert.equal(lines.length, 4)
    assert.equal(lines[1].split(',')[0], first.deviceCode)
    assert.equal(lines[2].split(',')[0], second.deviceCode)
    assert.equal(lines[3], lines[1])
  })
})

test('--batch reports every invalid line and never overwrites output', () => {
  withTempDirectory((directory) => {
    const valid = fixture()
    const input = join(directory, 'devices.txt')
    const output = join(directory, 'licenses.csv')
    writeFileSync(input, `${valid.deviceCode}\n\nWS-OOOO-OOOO\n`, 'utf8')
    writeFileSync(output, 'KEEP-EXISTING', 'utf8')

    const result = runCli(['--batch', input, output])
    assert.equal(result.status, 1)
    assert.match(result.stderr, /ERROR line 2: INVALID_DEVICE_CODE/)
    assert.match(result.stderr, /ERROR line 3: INVALID_DEVICE_CODE/)
    assert.match(result.stderr, /ERROR: CSV_NOT_WRITTEN/)
    assert.equal(readFileSync(output, 'utf8'), 'KEEP-EXISTING')
  })
})

test('empty batch and conflicting or incomplete modes are rejected', () => {
  withTempDirectory((directory) => {
    const input = join(directory, 'empty.txt')
    const output = join(directory, 'licenses.csv')
    writeFileSync(input, '', 'utf8')
    const empty = runCli(['--batch', input, output])
    assert.equal(empty.status, 1)
    assert.match(empty.stderr, /EMPTY_DEVICE_FILE/)

    for (const args of [
      ['--verify'],
      ['--batch', input],
      ['--json', '--verify', 'x', 'y'],
      ['--unknown']
    ]) {
      const invalid = runCli(args)
      assert.equal(invalid.status, 2)
      assert.match(invalid.stderr, /^Usage:/)
    }
  })
})
