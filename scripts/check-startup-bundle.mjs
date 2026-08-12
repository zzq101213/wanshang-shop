import { access, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const appBundlePath = resolve(projectRoot, 'build', 'app.js')
const homeBundlePath = resolve(projectRoot, 'build', 'pages', 'home', 'index.js')
const diagnosticBundlePath = resolve(projectRoot, 'build', 'pages', 'device-diagnostic', 'index.js')
const activationBundlePath = resolve(projectRoot, 'build', 'pages', 'activation', 'index.js')
const startupActivationCode = process.env.WRIST_SHOP_STARTUP_ACTIVATION_CODE || 'AT7N-G8ED-VXZ8'
const compactStartupActivationCode = startupActivationCode.replace(/-/g, '')

const hasDiagnosticBundle = await access(diagnosticBundlePath).then(
  () => true,
  () => false
)

await Promise.all([
  access(appBundlePath),
  access(homeBundlePath),
  access(activationBundlePath)
])

const storage = new Map()
let storageReadFailure = false
let storageWriteFailureKey = ''
let deviceIdAvailable = true
const routerActions = []
const systemModules = {
  '@app-module/system.storage': {
    get(options) {
      if (storageReadFailure) {
        options.fail('forced startup read failure', 1)
        return
      }
      const value = storage.has(options.key) ? storage.get(options.key) : options.default || ''
      options.success(value)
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
  const source = await readFile(path, 'utf8')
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

const createReadyApp = async (label) => {
  storageReadFailure = false
  storageWriteFailureKey = ''
  deviceIdAvailable = true
  const app = await loadBundle(appBundlePath, `commercial-app-${label}`)
  app.onCreate.call(app)
  const boot = await app.whenReady.call(app)
  expect(boot && boot.ok === true, `${label}: game boot failed`)
  return app
}

const loadGatePage = async (app, label) => {
  const page = await loadBundle(
    hasDiagnosticBundle ? diagnosticBundlePath : activationBundlePath,
    `${hasDiagnosticBundle ? 'diagnostic' : 'activation'}-${label}`
  )
  page.$app = { $def: app }
  page.onShow.call(page)
  return page
}

const waitForGateDevice = (page, label) => waitFor(
  () => hasDiagnosticBundle
    ? page.deviceReady || page.deviceApiStatus === 'FAIL'
    : page.deviceReady || (!page.loadingDevice && page.statusClass === 'failed'),
  `${label}: gate lifecycle did not settle`
)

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
  const inactiveApp = await createReadyApp('inactive')
  const inactiveDiagnostic = await loadGatePage(inactiveApp, 'inactive')
  await waitForGateDevice(inactiveDiagnostic, 'inactive')
  expect(
    inactiveDiagnostic.deviceCode === 'WS-4CPM-G9YE',
    `inactive: device code mismatch (${JSON.stringify({
      deviceCode: inactiveDiagnostic.deviceCode,
      deviceApiStatus: inactiveDiagnostic.deviceApiStatus,
      errorMessage: inactiveDiagnostic.errorMessage,
      rawDeviceIdLength: inactiveDiagnostic.rawDeviceIdLength
    })})`
  )
  expect(routerActions.length === 0, 'inactive: gate bypassed to another page')
  if (hasDiagnosticBundle) {
    expect(inactiveDiagnostic.showContinueButton === true, 'inactive: continue action missing')
    inactiveDiagnostic.continueVerification.call(inactiveDiagnostic)
    expect(
      routerActions.length === 1 &&
        routerActions[0].method === 'replace' &&
        routerActions[0].uri === '/pages/activation',
      'inactive: continue did not replace diagnostic with activation'
    )
  }

  storage.clear()
  routerActions.length = 0
  const activeApp = await createReadyApp('active')
  const activated = await activeApp.licenseManager.activate(startupActivationCode)
  expect(activated.ok === true, 'active: fixture activation failed')
  const activeDiagnostic = await loadGatePage(activeApp, 'active')
  await waitFor(
    () => routerActions.length > 0 || activeDiagnostic.deviceApiStatus === 'FAIL',
    'active: diagnostic lifecycle did not settle'
  )
  expect(
    routerActions.length === 1 && routerActions[0].uri === '/pages/home',
    'active: cold start did not replace gate with home'
  )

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
  const corruptApp = await createReadyApp('corrupt-license')
  const corruptDiagnostic = await loadGatePage(corruptApp, 'corrupt')
  await waitForGateDevice(corruptDiagnostic, 'corrupt license')
  if (hasDiagnosticBundle) {
    expect(corruptDiagnostic.showContinueButton === true, 'corrupt license: no recovery action')
  } else {
    expect(corruptDiagnostic.deviceReady === true, 'corrupt license: activation recovery missing')
  }
  expect(routerActions.length === 0, 'corrupt license: gate failed open')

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
  const unavailableApp = await createReadyApp('device-unavailable')
  deviceIdAvailable = false
  const unavailableDiagnostic = await loadGatePage(unavailableApp, 'unavailable')
  await waitFor(
    () => hasDiagnosticBundle
      ? unavailableDiagnostic.showRetryButton
      : (!unavailableDiagnostic.loadingDevice && unavailableDiagnostic.statusClass === 'failed'),
    'device unavailable: gate lifecycle did not settle'
  )
  if (hasDiagnosticBundle) {
    expect(unavailableDiagnostic.showRetryButton === true, 'device unavailable: retry missing')
  } else {
    expect(unavailableDiagnostic.deviceReady === false, 'device unavailable: activation failed open')
  }
  expect(routerActions.length === 0, 'device unavailable: gate failed open')
  deviceIdAvailable = true

  console.log(
    `STARTUP_BUNDLE_OK gate=${hasDiagnosticBundle ? 'diagnostic' : 'activation'} scenarios=${scenarios.map((item) => item.label).join(',')},` +
    'license-inactive,license-active,activation,save-license-isolation,corrupt-license,' +
    'license-write-failure,device-unavailable'
  )
} catch (error) {
  console.error(`STARTUP_BUNDLE_FAILED ${error.name}: ${error.message}`)
  process.exitCode = 1
} finally {
  delete globalThis.$app_require$
}
