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
  assert.equal(manifest.router.entry, 'pages/home')
  assert.equal(manifest.router.pages['pages/device-diagnostic'].component, 'index')
  assert.equal(manifest.router.pages['pages/activation'].component, 'index')
  assert.equal(manifest.router.pages['pages/trial-gate'].component, 'index')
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

test('commercial diagnostic keeps retry separate from activation continuation', () => {
  const source = readFileSync(
    new URL('../src/pages/device-diagnostic/index.ux', import.meta.url),
    'utf8'
  )
  assert.match(source, /createVelaDeviceIdProvider/)
  assert.match(source, /getLicenseStatus/)
  assert.match(source, /rawDeviceIdLength/)
  assert.match(source, />重新读取设备码<\/text>/)
  assert.match(source, /primaryActionLabel = '重试'/)
  assert.match(source, /primaryActionLabel = '继续验证'/)
  assert.match(source, /handlePrimaryAction/)
  assert.match(source, /ROUTES\.ACTIVATION/)
  assert.match(source, /this\.navigate\(ROUTES\.ACTIVATION\)/)
  assert.match(source, /this\.navigate\(ROUTES\.HOME\)/)
  assert.equal((source.match(/router\.replace\s*\(/g) || []).length, 1)
  assert.match(source, /resolveLicenseDestination\(licenseResult\)/)
  assert.doesNotMatch(source, /\{\{rawDeviceId\}\}/)
  assert.doesNotMatch(source, /Math\.random/)
})

test('activation page uses licenseManager only and keeps the commercial dev label', () => {
  const source = readFileSync(
    new URL('../src/pages/activation/index.ux', import.meta.url),
    'utf8'
  )
  assert.match(source, /游戏激活/)
  assert.match(source, /commercialDevLabel/)
  const modeSource = readFileSync(
    new URL('../src/common/config/activeCommercialMode.js', import.meta.url),
    'utf8'
  )
  assert.match(modeSource, /COMMERCIAL DEV ONLY/)
  assert.match(source, /\$app\.\$def\.licenseManager/)
  assert.match(source, /createActivationFlow/)
  assert.match(source, /router\.replace\(\{ uri: ROUTES\.HOME \}\)/)
  assert.match(source, /returnHome/)
  assert.match(source, /正式版已激活/)
  assert.doesNotMatch(source, /@system\.device/)
  assert.doesNotMatch(source, /getDeviceId/)
  assert.doesNotMatch(source, /type="text"/)
  assert.match(source, /\.page\s*\{[\s\S]*?width:\s*336px;[\s\S]*?height:\s*480px;/)
  assert.match(source, /\.viewport\s*\{[\s\S]*?left:\s*0px;[\s\S]*?width:\s*336px;/)
  assert.match(source, /\.key\s*\{[\s\S]*?width:\s*48px;[\s\S]*?height:\s*36px;/)
  for (const symbol of '2346789ABCDEFGHJKMNPQRTUVWXYZ') {
    assert.match(source, new RegExp(`appendSymbol\\('${symbol}'\\)`))
  }
})

test('commercial app exposes only an explicit dev reset and does not change game save schema', () => {
  const appSource = readFileSync(new URL('../src/app.ux', import.meta.url), 'utf8')
  const activeManagerSource = readFileSync(
    new URL('../src/common/license/activeLicenseManager.js', import.meta.url),
    'utf8'
  )
  const saveKeysSource = readFileSync(new URL('../src/constants/saveKeys.js', import.meta.url), 'utf8')
  assert.match(appSource, /createActiveLicenseManager/)
  assert.match(activeManagerSource, /createDevLicenseManager/)
  assert.doesNotMatch(appSource, /allowDevReset:\s*true/)
  assert.match(appSource, /licenseManager/)
  assert.doesNotMatch(saveKeysSource, /license/i)
})
