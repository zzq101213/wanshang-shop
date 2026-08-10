import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  createDeviceIdentityService,
  createStaticDeviceIdProvider
} from '../src/common/license/deviceIdentityService.js'

const manifest = JSON.parse(readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8'))

test('commercial manifest declares the real device API and permission', () => {
  assert.equal(manifest.features.some((item) => item.name === 'system.device'), true)
  assert.equal(
    manifest.permissions.some((item) => item.name === 'hapjs.permission.DEVICE_INFO'),
    true
  )
  assert.equal(manifest.router.entry, 'pages/device-diagnostic')
  assert.equal(manifest.router.pages['pages/device-diagnostic'].component, 'index')
})

test('invalid device API results fail closed without fallback identifiers', async () => {
  for (const rawDeviceId of [undefined, null, '', '   ', {}, { deviceId: null }, { deviceId: '' }]) {
    const service = createDeviceIdentityService(createStaticDeviceIdProvider(rawDeviceId))
    const result = await service.getDeviceCode()
    assert.equal(result.ok, false)
    assert.equal(result.code, 'DEVICE_ID_UNAVAILABLE')
    assert.equal(Object.hasOwn(result, 'value'), false)
  }

  const throwing = createDeviceIdentityService({
    async getDeviceId() { throw new Error('permission denied') }
  })
  const result = await throwing.getDeviceCode()
  assert.equal(result.ok, false)
  assert.equal(result.code, 'DEVICE_ID_UNAVAILABLE')
  assert.equal(Object.hasOwn(result, 'value'), false)
})

test('commercial diagnostic page exposes retry and never renders the raw device id', () => {
  const source = readFileSync(
    new URL('../src/pages/device-diagnostic/index.ux', import.meta.url),
    'utf8'
  )
  assert.match(source, /createVelaDeviceIdProvider/)
  assert.match(source, /getLicenseStatus/)
  assert.match(source, /rawDeviceIdLength/)
  assert.match(source, /onclick="retry"/)
  assert.doesNotMatch(source, /\{\{rawDeviceId\}\}/)
  assert.doesNotMatch(source, /Math\.random/)
})
