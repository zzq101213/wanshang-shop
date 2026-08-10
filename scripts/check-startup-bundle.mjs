import { access, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const appBundlePath = resolve(projectRoot, 'build', 'app.js')
const homeBundlePath = resolve(projectRoot, 'build', 'pages', 'home', 'index.js')

await Promise.all([access(appBundlePath), access(homeBundlePath)])

const storage = new Map()
let storageReadFailure = false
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
  '@app-module/system.router': {
    push() {}
  }
}

globalThis.$app_require$ = (id) => {
  if (systemModules[id]) return systemModules[id]
  throw new Error(`UNPACKAGED_RUNTIME_MODULE: ${id}`)
}

const loadBundle = async (path, label) => {
  const exports = {}
  const source = await readFile(path, 'utf8')
  const url = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}#${label}`
  const module = await import(url)
  module.default(globalThis, globalThis, globalThis, exports, () => {})
  if (exports.default) return exports.default
  if (typeof exports.entry === 'function') {
    const componentExports = {}
    exports.entry(componentExports)
    if (componentExports.default) return componentExports.default
  }
  throw new Error(`${label} bundle did not export a component`)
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

  console.log(`STARTUP_BUNDLE_OK scenarios=${scenarios.map((item) => item.label).join(',')}`)
} catch (error) {
  console.error(`STARTUP_BUNDLE_FAILED ${error.name}: ${error.message}`)
  process.exitCode = 1
} finally {
  delete globalThis.$app_require$
}
