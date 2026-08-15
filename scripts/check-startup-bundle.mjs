import { access, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseZipEntries } from './commercial-release-gate.mjs'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const appBundlePath = resolve(projectRoot, 'build', 'app.js')
const homeBundlePath = resolve(projectRoot, 'build', 'pages', 'home', 'index.js')
const diagnosticBundlePath = resolve(projectRoot, 'build', 'pages', 'device-diagnostic', 'index.js')
const activationBundlePath = resolve(projectRoot, 'build', 'pages', 'activation', 'index.js')
const trialGateBundlePath = resolve(projectRoot, 'build', 'pages', 'trial-gate', 'index.js')
const startupRpkPath = process.env.WRIST_SHOP_STARTUP_RPK || ''
const startupActivationCode = process.env.WRIST_SHOP_STARTUP_ACTIVATION_CODE || 'AT7N-G8ED-VXZ8'
const compactStartupActivationCode = startupActivationCode.replace(/-/g, '')
const productionVector = {
  deviceCode: process.env.WRIST_SHOP_PRODUCTION_TEST_DEVICE_CODE || '',
  activationCode: process.env.WRIST_SHOP_PRODUCTION_TEST_ACTIVATION_CODE || '',
  wrongCode: process.env.WRIST_SHOP_PRODUCTION_TEST_WRONG_CODE || '',
  wrongDeviceCode: process.env.WRIST_SHOP_PRODUCTION_TEST_WRONG_DEVICE_CODE || ''
}
const productionVectorValues = Object.values(productionVector)
const productionVectorConfigured = productionVectorValues.some(Boolean)
const productionVectorComplete = productionVectorValues.every(Boolean)
if (productionVectorConfigured && !productionVectorComplete) {
  throw new Error('production verifier vector incomplete')
}
if (startupRpkPath && !productionVectorComplete) {
  throw new Error('RPK startup check requires a complete production verifier vector')
}
const packedEntries = startupRpkPath
  ? parseZipEntries(await readFile(startupRpkPath))
  : null
const packedEntryMap = packedEntries
  ? new Map(packedEntries.map((entry) => [entry.name, entry]))
  : null
const bundleEntryByPath = new Map([
  [appBundlePath, 'app.js'],
  [homeBundlePath, 'pages/home/index.js'],
  [diagnosticBundlePath, 'pages/device-diagnostic/index.js'],
  [activationBundlePath, 'pages/activation/index.js'],
  [trialGateBundlePath, 'pages/trial-gate/index.js']
])

const readBundleSource = async (path) => {
  if (!packedEntryMap) return readFile(path, 'utf8')
  const entryName = bundleEntryByPath.get(path)
  const entry = packedEntryMap.get(entryName)
  if (!entry || !entry.data) throw new Error(`missing packed bundle: ${entryName}`)
  return entry.data.toString('utf8')
}

const hasDiagnosticBundle = packedEntryMap
  ? packedEntryMap.has(bundleEntryByPath.get(diagnosticBundlePath))
  : await access(diagnosticBundlePath).then(
      () => true,
      () => false
    )

if (packedEntryMap) {
  for (const path of [appBundlePath, homeBundlePath, activationBundlePath, trialGateBundlePath]) {
    const entryName = bundleEntryByPath.get(path)
    if (!packedEntryMap.has(entryName)) throw new Error(`missing packed bundle: ${entryName}`)
  }
} else {
  await Promise.all([
    access(appBundlePath),
    access(homeBundlePath),
    access(activationBundlePath),
    access(trialGateBundlePath)
  ])
}

const storage = new Map()
let storageReadFailure = false
let storageWriteFailureKey = ''
let storageGetDelayMs = 0
let rejectConcurrentStorageGets = false
let activeStorageGets = 0
let maxConcurrentStorageGets = 0
let licenseReadFailuresRemaining = 0
let licenseStorageReadCount = 0
let deviceIdAvailable = true
let deviceIdCalls = 0
const routerActions = []
const systemModules = {
  '@app-module/system.storage': {
    get(options) {
      activeStorageGets += 1
      maxConcurrentStorageGets = Math.max(maxConcurrentStorageGets, activeStorageGets)
      const concurrentFailure = rejectConcurrentStorageGets && activeStorageGets > 1

      const settle = () => {
        activeStorageGets -= 1
        if (concurrentFailure) {
          options.fail('forced concurrent storage read failure', 4)
          return
        }
        if (storageReadFailure) {
          options.fail('forced startup read failure', 1)
          return
        }
        if (options.key === 'wrist_shop_license_v1') {
          licenseStorageReadCount += 1
          if (licenseReadFailuresRemaining > 0) {
            licenseReadFailuresRemaining -= 1
            options.fail('forced transient license read failure', 5)
            return
          }
        }
        const value = storage.has(options.key) ? storage.get(options.key) : options.default || ''
        options.success(value)
      }

      if (storageGetDelayMs > 0) {
        setTimeout(settle, storageGetDelayMs)
      } else {
        settle()
      }
    },
    set(options) {
      if (storageWriteFailureKey === options.key) {
        options.fail('forced startup write failure', 2)
        return
      }
      storage.set(options.key, options.value)
      options.success()
    },
    delete(options) {
      storage.delete(options.key)
      options.success()
    }
  },
  '@app-module/system.vibrator': {
    vibrate() {}
  },
  '@app-module/system.device': {
    getDeviceId(options) {
      deviceIdCalls += 1
      if (!deviceIdAvailable) {
        options.fail('forced device failure', 3)
        return
      }
      options.success({ deviceId: 'STARTUP-BUNDLE-DEVICE-2026' })
    }
  },
  '@app-module/system.router': {
    push(options) { routerActions.push({ method: 'push', uri: options.uri }) },
    replace(options) { routerActions.push({ method: 'replace', uri: options.uri }) }
  }
}

globalThis.$app_require$ = (id) => {
  if (systemModules[id]) return systemModules[id]
  throw new Error(`UNPACKAGED_RUNTIME_MODULE: ${id}`)
}

const cloneComponentState = (value) => {
  if (Array.isArray(value)) return value.map(cloneComponentState)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, cloneComponentState(item)])
    )
  }
  return value
}

const materializeComponent = (component) => {
  if (component && component.private && typeof component.private === 'object') {
    Object.assign(component, cloneComponentState(component.private))
  }
  return component
}

const loadBundle = async (path, label) => {
  const exports = {}
  const source = await readBundleSource(path)
  const url = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}#${label}`
  const module = await import(url)
  module.default(globalThis, globalThis, globalThis, exports, () => {})
  if (exports.default) return materializeComponent(exports.default)
  if (typeof exports.entry === 'function') {
    const componentExports = {}
    exports.entry(componentExports)
    if (componentExports.default) return materializeComponent(componentExports.default)
  }
  throw new Error(`${label} bundle did not export a component`)
}

const expect = (condition, message) => {
  if (!condition) throw new Error(message)
}

const waitFor = async (predicate, message, timeoutMs = 1000) => {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() >= deadline) {
      throw new Error(typeof message === 'function' ? message() : message)
    }
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

const createReadyApp = async (label, options = {}) => {
  storageReadFailure = false
  storageWriteFailureKey = ''
  if (!options.preserveDeviceAvailability) deviceIdAvailable = true
  const app = await loadBundle(appBundlePath, `commercial-app-${label}`)
  app.onCreate.call(app)
  const boot = await app.whenReady.call(app)
  expect(boot && boot.ok === true, `${label}: game boot failed`)
  return app
}

const loadHomePage = async (app, label) => {
  const page = await loadBundle(homeBundlePath, `home-${label}`)
  page.$app = { $def: app }
  await page.onShow.call(page)
  await app.whenEntitlementReady.call(app)
  page.refresh.call(page)
  return page
}

try {
  const scenarios = [
    { label: 'empty-save', value: null, expectedCode: null, readFailure: false },
    { label: 'malformed-save', value: '{broken', expectedCode: 'INVALID_SAVE_DATA', readFailure: false },
    { label: 'read-failure', value: null, expectedCode: 'SAVE_READ_FAILED', readFailure: true }
  ]

  for (const scenario of scenarios) {
    storage.clear()
    storageReadFailure = scenario.readFailure
    if (scenario.value !== null) storage.set('wrist_shop_game_state', scenario.value)

    const app = await loadBundle(appBundlePath, `app-${scenario.label}`)
    app.onCreate.call(app)
    const boot = await app.whenReady.call(app)
    if (!boot) throw new Error(`${scenario.label}: boot returned no result`)
    if (scenario.expectedCode && boot.code !== scenario.expectedCode) {
      throw new Error(`${scenario.label}: expected ${scenario.expectedCode}, got ${boot.code}`)
    }
    if (!scenario.expectedCode && boot.ok !== true) {
      throw new Error(`${scenario.label}: app boot failed: ${JSON.stringify(boot)}`)
    }

    const state = app.game.getState()
    if (!state || state.phase !== 'HOME') {
      throw new Error(`${scenario.label}: unexpected boot phase: ${state && state.phase}`)
    }

    const home = await loadBundle(homeBundlePath, `home-${scenario.label}`)
    home.$app = { $def: app }
    home.refresh.call(home)
    if (!home.primaryLabel) throw new Error(`${scenario.label}: home page did not initialize`)
  }

  storage.clear()
  routerActions.length = 0
  deviceIdCalls = 0
  const inactiveApp = await createReadyApp('inactive')
  const inactiveHome = await loadHomePage(inactiveApp, 'inactive')
  expect(inactiveHome.licenseMode === 'TRIAL', 'inactive: HOME did not enter TRIAL mode')
  expect(deviceIdCalls === 0, 'inactive: startup called the device API')
  expect(routerActions.length === 0, 'inactive: startup forced another page')

  storage.clear()
  routerActions.length = 0
  const activationSeedApp = await createReadyApp('active-seed')
  const activated = await activationSeedApp.licenseManager.activate(startupActivationCode)
  expect(activated.ok === true, 'active: fixture activation failed')
  deviceIdCalls = 0
  const activeApp = await createReadyApp('active-restart')
  const activeHome = await loadHomePage(activeApp, 'active')
  expect(activeHome.licenseMode === 'FULL', 'active: cold start did not restore FULL mode')
  expect(deviceIdCalls === 0, 'active: cold start called the device API')
  expect(routerActions.length === 0, 'active: HOME-first startup redirected unexpectedly')

  storageGetDelayMs = 10
  rejectConcurrentStorageGets = true
  activeStorageGets = 0
  maxConcurrentStorageGets = 0
  licenseStorageReadCount = 0
  deviceIdCalls = 0
  const serializedApp = await createReadyApp('storage-serialized')
  const serializedHome = await loadHomePage(serializedApp, 'storage-serialized')
  expect(serializedHome.licenseMode === 'FULL', 'serialized startup: valid license was not restored')
  expect(maxConcurrentStorageGets === 1, `serialized startup: max concurrent gets was ${maxConcurrentStorageGets}`)
  expect(deviceIdCalls === 0, 'serialized startup: startup called the device API')
  storageGetDelayMs = 0
  rejectConcurrentStorageGets = false
  activeStorageGets = 0

  licenseReadFailuresRemaining = 1
  licenseStorageReadCount = 0
  deviceIdCalls = 0
  const retryApp = await createReadyApp('license-transient-retry')
  const retryHome = await loadHomePage(retryApp, 'license-transient-retry')
  expect(retryHome.licenseMode === 'FULL', 'transient retry: HOME did not recover FULL mode')
  expect(licenseStorageReadCount === 2, `transient retry: expected 2 license reads, got ${licenseStorageReadCount}`)
  expect(deviceIdCalls === 0, 'transient retry: startup called the device API')
  licenseReadFailuresRemaining = 0

  if (productionVectorComplete) {
    const record = (deviceCode, activationCode) => JSON.stringify({
      schemaVersion: 1,
      backendId: 'SEED-HMAC-SHA256-V1',
      licenseType: 'PERMANENT_FULL',
      versionDomain: 'WRIST_SHOP_FULL_V1',
      deviceCode,
      activationCode
    })
    const verifyPackedEntitlement = async (label, deviceCode, activationCode, expectedMode) => {
      storage.clear()
      storage.set('wrist_shop_license_v1', record(deviceCode, activationCode))
      const app = await createReadyApp(`production-vector-${label}`)
      const entitlement = await app.licenseManager.getEntitlement()
      expect(
        entitlement.mode === expectedMode,
        `production vector ${label}: expected ${expectedMode}, got ${entitlement.mode}`
      )
    }
    await verifyPackedEntitlement(
      'valid',
      productionVector.deviceCode,
      productionVector.activationCode,
      'FULL'
    )
    await verifyPackedEntitlement(
      'wrong-code',
      productionVector.deviceCode,
      productionVector.wrongCode,
      'TRIAL'
    )
    await verifyPackedEntitlement(
      'wrong-device',
      productionVector.wrongDeviceCode,
      productionVector.activationCode,
      'TRIAL'
    )
  }

  storage.clear()
  routerActions.length = 0
  const activationApp = await createReadyApp('activation')
  const activationPage = await loadBundle(activationBundlePath, 'activation-page')
  activationPage.$app = { $def: activationApp }
  activationPage.onShow.call(activationPage)
  await waitFor(
    () => activationPage.deviceReady || activationPage.statusClass === 'error',
    'activation: page lifecycle did not settle'
  )
  expect(activationPage.deviceCode === 'WS-4CPM-G9YE', 'activation: device code missing')
  await activationPage.activateLicense.call(activationPage)
  expect(activationPage.statusMessage === '请输入激活码', 'activation: empty code was not rejected')
  activationPage.compactCode = 'AAAA-AAAA-AAAA'
  await activationPage.activateLicense.call(activationPage)
  expect(activationPage.statusMessage === '激活码错误', 'activation: wrong code was not rejected')
  expect(routerActions.length === 0, 'activation: wrong code navigated home')
  activationPage.compactCode = compactStartupActivationCode
  await activationPage.activateLicense.call(activationPage)
  await new Promise((resolve) => setTimeout(resolve, 650))
  expect(
    routerActions.length === 1 && routerActions[0].uri === '/pages/home',
    'activation: valid persisted code did not navigate home once'
  )

  const savedGame = JSON.stringify({ marker: 'game-save-kept' })
  storage.set('wrist_shop_game_state', savedGame)
  storage.delete('wrist_shop_game_state')
  expect(await activationApp.licenseManager.isActivated(), 'isolation: game clear removed license')
  storage.set('wrist_shop_game_state', savedGame)
  if (hasDiagnosticBundle) {
    expect((await activationApp.licenseManager.clearActivationForDev()).ok, 'isolation: dev reset failed')
  } else {
    expect(
      typeof activationApp.licenseManager.clearActivationForDev === 'undefined',
      'release: development activation reset leaked into runtime'
    )
    storage.delete('wrist_shop_license_v1')
  }
  expect(storage.get('wrist_shop_game_state') === savedGame, 'isolation: license clear removed game save')

  storage.clear()
  storage.set('wrist_shop_license_v1', '{broken')
  routerActions.length = 0
  deviceIdCalls = 0
  const corruptApp = await createReadyApp('corrupt-license')
  const corruptHome = await loadHomePage(corruptApp, 'corrupt')
  expect(corruptHome.licenseMode === 'TRIAL', 'corrupt license: HOME did not fail closed to TRIAL')
  expect(deviceIdCalls === 0, 'corrupt license: startup called the device API')
  expect(routerActions.length === 0, 'corrupt license: startup redirected unexpectedly')

  storage.clear()
  routerActions.length = 0
  const writeFailApp = await createReadyApp('write-failure')
  storageWriteFailureKey = 'wrist_shop_license_v1'
  const writeFailPage = await loadBundle(activationBundlePath, 'activation-write-failure')
  writeFailPage.$app = { $def: writeFailApp }
  writeFailPage.onShow.call(writeFailPage)
  await waitFor(
    () => writeFailPage.deviceReady || writeFailPage.statusClass === 'error',
    'write failure: activation lifecycle did not settle'
  )
  writeFailPage.compactCode = compactStartupActivationCode
  await writeFailPage.activateLicense.call(writeFailPage)
  expect(writeFailPage.statusMessage === '保存激活信息失败', 'write failure: wrong status')
  expect(routerActions.length === 0, 'write failure: navigated home')
  storageWriteFailureKey = ''

  storage.clear()
  routerActions.length = 0
  deviceIdCalls = 0
  deviceIdAvailable = false
  const unavailableApp = await createReadyApp('device-unavailable', {
    preserveDeviceAvailability: true
  })
  const unavailableHome = await loadHomePage(unavailableApp, 'unavailable')
  expect(unavailableHome.licenseMode === 'TRIAL', 'device unavailable: startup did not enter TRIAL')
  expect(deviceIdCalls === 0, 'device unavailable: startup touched the unavailable device API')
  expect(routerActions.length === 0, 'device unavailable: startup redirected unexpectedly')
  deviceIdAvailable = true

  const trialGatePage = await loadBundle(trialGateBundlePath, 'trial-gate')
  trialGatePage.$app = { $def: unavailableApp }
  trialGatePage.onShow.call(trialGatePage)
  expect(typeof trialGatePage.message === 'string' && trialGatePage.message.length > 0, 'trial gate: message missing')

  console.log(
    `STARTUP_BUNDLE_OK entry=home scenarios=${scenarios.map((item) => item.label).join(',')},` +
    'license-inactive,license-active,startup-storage-serialized,license-transient-retry,' +
    'activation,save-license-isolation,corrupt-license,' +
    'license-write-failure,device-unavailable,trial-gate' +
    (productionVectorComplete
      ? ',production-vector-valid,production-vector-wrong-code,production-vector-wrong-device'
      : '')
  )
} catch (error) {
  console.error(`STARTUP_BUNDLE_FAILED ${error.name}: ${error.message}`)
  process.exitCode = 1
} finally {
  delete globalThis.$app_require$
}
