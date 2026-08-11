import test from 'node:test'
import assert from 'node:assert/strict'

import { SAVE_KEYS } from '../src/constants/saveKeys.js'
import { resolveLicenseDestination } from '../src/common/license/licenseGate.js'
import { createLicenseManager } from '../src/common/license/licenseManager.js'
import { createDevLicenseManager } from '../src/common/license/devLicenseManager.js'
import {
  createLicenseStorage,
  LICENSE_STORAGE_KEY
} from '../src/common/license/licenseStorage.js'
import {
  generateActivationCode,
  generateDeviceCode,
  seedLicenseBackend
} from '../src/common/license/seedLicenseBackend.js'
import { createSaveService } from '../src/common/services/saveService.js'

const RAW_DEVICE_ID = 'BAND10PRO-COMMERCIAL-STORAGE-CHAOS-2026'
const GENERATED_LICENSE_FUZZ_COUNT = 16_384
const OVERLAY_FIELDS = Object.freeze([
  'coins',
  'inventory',
  'storeExp',
  'shopLevel',
  'currentDay',
  'upgrades'
])

function requireValue(result, label) {
  if (!result || result.ok !== true) {
    throw new Error(`${label} setup failed: ${result && result.code}`)
  }
  return result.value
}

const VALID_DEVICE_CODE = requireValue(generateDeviceCode(RAW_DEVICE_ID), 'device code')
const VALID_ACTIVATION_CODE = requireValue(
  generateActivationCode(VALID_DEVICE_CODE),
  'activation code'
)
const VALID_LICENSE_RECORD = Object.freeze({
  schemaVersion: 1,
  backendId: seedLicenseBackend.id,
  licenseType: seedLicenseBackend.licenseType,
  versionDomain: seedLicenseBackend.versionDomain,
  deviceCode: VALID_DEVICE_CODE,
  activationCode: VALID_ACTIVATION_CODE
})
const VALID_LICENSE_RAW = JSON.stringify(VALID_LICENSE_RECORD)

const fixedDeviceIdentity = Object.freeze({
  async getDeviceCode() {
    return { ok: true, value: VALID_DEVICE_CODE }
  }
})

function createTrackedStorageAdapter(initialValues = {}) {
  const values = new Map(Object.entries(initialValues))
  const mutations = []

  return {
    mutations,

    async get(key) {
      return values.has(key) ? values.get(key) : ''
    },

    async set(key, value) {
      values.set(key, value)
      mutations.push({ operation: 'set', key })
    },

    async delete(key) {
      values.delete(key)
      mutations.push({ operation: 'delete', key })
    },

    peek(key) {
      return values.has(key) ? values.get(key) : ''
    },

    has(key) {
      return values.has(key)
    },

    clearMutationLog() {
      mutations.length = 0
    }
  }
}

function createManager(adapter, options = {}) {
  const factory = options.allowDevReset === true
    ? createDevLicenseManager
    : createLicenseManager
  return factory({
    deviceIdentityService: fixedDeviceIdentity,
    storageAdapter: adapter
  })
}

function nextFuzzWord(state) {
  state.value = (Math.imul(state.value, 1_664_525) + 1_013_904_223) >>> 0
  return state.value
}

function randomToken(state, length) {
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
  let output = ''
  for (let index = 0; index < length; index += 1) {
    output += alphabet[nextFuzzWord(state) % alphabet.length]
  }
  return output
}

function alteredActivationCode() {
  const compact = VALID_ACTIVATION_CODE.replace(/-/g, '')
  const replacement = compact[0] === '2' ? '3' : '2'
  const altered = replacement + compact.slice(1)
  return `${altered.slice(0, 4)}-${altered.slice(4, 8)}-${altered.slice(8, 12)}`
}

function generatedMalformedLicenseRaw(index, state) {
  const token = randomToken(state, 8 + (nextFuzzWord(state) % 24))
  const record = { ...VALID_LICENSE_RECORD }

  switch (index % 20) {
    case 0:
      return `{"unterminated":"${token}`
    case 1:
      return JSON.stringify([record])
    case 2:
      return JSON.stringify(nextFuzzWord(state))
    case 3:
      record.schemaVersion = 2 + (nextFuzzWord(state) % 1_000)
      return JSON.stringify(record)
    case 4:
      record.backendId = `WRONG-${token}`
      return JSON.stringify(record)
    case 5:
      record.deviceCode = `WRONG-${token}`
      return JSON.stringify(record)
    case 6:
      record.activationCode = alteredActivationCode()
      return JSON.stringify(record)
    case 7:
      record.versionDomain = `WRONG-${token}`
      return JSON.stringify(record)
    case 8:
      record.licenseType = `WRONG-${token}`
      return JSON.stringify(record)
    case 9:
      record.schemaVersion = '1'
      return JSON.stringify(record)
    case 10:
      record.deviceCode = null
      return JSON.stringify(record)
    case 11:
      record.activationCode = [VALID_ACTIVATION_CODE]
      return JSON.stringify(record)
    case 12: {
      const required = [
        'schemaVersion',
        'backendId',
        'licenseType',
        'versionDomain',
        'deviceCode',
        'activationCode'
      ]
      delete record[required[nextFuzzWord(state) % required.length]]
      return JSON.stringify(record)
    }
    case 13:
      record.activationCode = `授权-${token}-😀-\u0000`
      return JSON.stringify(record)
    case 14:
      record.activationCode = token.repeat(64 + (nextFuzzWord(state) % 64))
      return JSON.stringify(record)
    case 15:
      record.activationCode = alteredActivationCode()
      record.untrustedExtra = { nested: token }
      return JSON.stringify(record)
    case 16:
      return `\ufeff${VALID_LICENSE_RAW}`
    case 17:
      return `${VALID_LICENSE_RAW.slice(0, -1)},"schemaVersion":999}`
    case 18:
      return JSON.stringify({ license: record, token })
    default:
      return `\t\r\n\u0000${token}`
  }
}

function buildCuratedMalformedValues() {
  const circular = {}
  circular.self = circular
  const nullPrototype = Object.create(null)
  const coercionThrows = {
    [Symbol.toPrimitive]() {
      throw new Error('coercion denied')
    }
  }
  const deeplyNestedJson = `${'{"nested":'.repeat(256)}null${'}'.repeat(256)}`

  return [
    { label: 'undefined', raw: undefined },
    { label: 'null', raw: null },
    { label: 'empty string', raw: '' },
    { label: 'whitespace only', raw: ' \t\r\n ' },
    { label: 'empty object', raw: '{}' },
    { label: 'empty array', raw: '[]' },
    { label: 'json null', raw: 'null' },
    { label: 'json boolean', raw: 'true' },
    { label: 'json number', raw: '123' },
    { label: 'json string', raw: '"license"' },
    { label: 'truncated opener', raw: '{' },
    { label: 'truncated property', raw: '{"schemaVersion":' },
    { label: 'truncated valid record', raw: VALID_LICENSE_RAW.slice(0, -1) },
    { label: 'unicode garbage', raw: '授权信息😀🚫' },
    { label: 'nul-prefixed json', raw: `\u0000${VALID_LICENSE_RAW}` },
    { label: 'deep object', raw: deeplyNestedJson },
    { label: 'native false', raw: false },
    { label: 'native number', raw: 7 },
    { label: 'native bigint', raw: 7n },
    { label: 'native symbol', raw: Symbol('license') },
    { label: 'native array', raw: [] },
    { label: 'native object', raw: {} },
    { label: 'native null-prototype object', raw: nullPrototype },
    { label: 'native circular object', raw: circular },
    { label: 'native typed array', raw: new Uint8Array([1, 2, 3]) },
    { label: 'native function', raw: () => VALID_LICENSE_RAW },
    { label: 'throwing primitive coercion', raw: coercionThrows },
    {
      label: 'wrong schema',
      raw: JSON.stringify({ ...VALID_LICENSE_RECORD, schemaVersion: 999 })
    },
    {
      label: 'wrong backend',
      raw: JSON.stringify({ ...VALID_LICENSE_RECORD, backendId: 'UNKNOWN' })
    },
    {
      label: 'wrong device',
      raw: JSON.stringify({ ...VALID_LICENSE_RECORD, deviceCode: 'WS-2222-2222' })
    },
    {
      label: 'wrong activation',
      raw: JSON.stringify({ ...VALID_LICENSE_RECORD, activationCode: alteredActivationCode() })
    },
    {
      label: 'wrong version domain',
      raw: JSON.stringify({ ...VALID_LICENSE_RECORD, versionDomain: 'WRIST_SHOP_OTHER' })
    },
    {
      label: 'wrong license type',
      raw: JSON.stringify({ ...VALID_LICENSE_RECORD, licenseType: 'TRIAL' })
    },
    {
      label: 'overlong activation field',
      raw: JSON.stringify({ ...VALID_LICENSE_RECORD, activationCode: 'A'.repeat(65_536) })
    },
    {
      label: 'object-valued required fields',
      raw: JSON.stringify({
        ...VALID_LICENSE_RECORD,
        deviceCode: { value: VALID_DEVICE_CODE },
        activationCode: { value: VALID_ACTIVATION_CODE }
      })
    }
  ]
}

function makeM3GameOnlySave(variant) {
  const base = {
    schemaVersion: 3,
    edition: 'full',
    phase: 'HOME',
    day: 1,
    maxDay: 30,
    coins: 60,
    popularity: 50,
    storeExp: 0,
    shopLevel: 1,
    inventory: { candy: 0, water: 0, spicyStrip: 0, soda: 0 },
    upgrades: {
      extendedShelf: false,
      newSign: false,
      refrigerator: false,
      fastCheckout: false
    },
    currentDay: null
  }

  if (variant === 'midgame') {
    return {
      ...base,
      phase: 'DAILY_BRIEFING',
      day: 7,
      coins: 321,
      storeExp: 350,
      shopLevel: 4,
      inventory: { ...base.inventory, candy: 5, water: 4, bread: 2, stationery: 3 },
      upgrades: { ...base.upgrades, extendedShelf: true, newSign: true },
      currentDay: {
        dayNumber: 7,
        eventId: 'luckyDay',
        customerPlan: [
          {
            index: 0,
            customerType: 'student',
            productId: 'water',
            items: [{ productId: 'water', quantity: 1 }]
          }
        ],
        settlementApplied: false
      }
    }
  }

  if (variant === 'business') {
    return {
      ...base,
      phase: 'BUSINESS',
      day: 12,
      coins: 777,
      storeExp: 620,
      shopLevel: 5,
      inventory: { ...base.inventory, candy: 8, water: 6, bread: 4, chocolate: 2 },
      upgrades: {
        ...base.upgrades,
        extendedShelf: true,
        newSign: true,
        refrigerator: true
      },
      currentDay: {
        dayNumber: 12,
        eventId: 'sportsDay',
        customerPlan: [
          {
            index: 0,
            customerType: 'athlete',
            productId: 'water',
            items: [
              { productId: 'water', quantity: 1 },
              { productId: 'bread', quantity: 1 }
            ]
          }
        ],
        settlementApplied: false
      }
    }
  }

  return base
}

function assertOverlayFieldsPreserved(actual, expected, context) {
  for (const field of OVERLAY_FIELDS) {
    assert.deepEqual(actual[field], expected[field], `${context}: ${field} changed`)
  }
}

test('license storage fuzz: 16,419 malformed values fail closed without crashing or mutation', async (t) => {
  const curated = buildCuratedMalformedValues()
  const fuzzState = { value: 0xc0ffee42 }
  const cases = curated.concat(
    Array.from({ length: GENERATED_LICENSE_FUZZ_COUNT }, (_, index) => ({
      label: `generated-${index}-class-${index % 20}`,
      raw: generatedMalformedLicenseRaw(index, fuzzState)
    }))
  )
  const unexpectedActive = []
  const unexpectedDestinations = []

  for (const fuzzCase of cases) {
    const adapter = createTrackedStorageAdapter({
      [LICENSE_STORAGE_KEY]: fuzzCase.raw
    })
    const loaded = await createLicenseStorage(adapter).load()
    assert.equal(typeof loaded.ok, 'boolean', `${fuzzCase.label}: load result missing ok`)

    const status = await createManager(adapter).getLicenseStatus()
    if (status && status.activated === true) unexpectedActive.push(fuzzCase.label)
    if (resolveLicenseDestination(status) !== 'ACTIVATION') {
      unexpectedDestinations.push(fuzzCase.label)
    }
    assert.equal(
      Object.is(adapter.peek(LICENSE_STORAGE_KEY), fuzzCase.raw),
      true,
      `${fuzzCase.label}: read path mutated persisted input`
    )
    assert.deepEqual(adapter.mutations, [], `${fuzzCase.label}: read path wrote storage`)
  }

  t.diagnostic(
    `actual license-storage fuzz count: ${cases.length} ` +
    `(${GENERATED_LICENSE_FUZZ_COUNT} generated + ${curated.length} curated)`
  )
  assert.deepEqual(unexpectedActive, [])
  assert.deepEqual(unexpectedDestinations, [])
})

test('wrong storage value types cannot coerce a valid license into an active session', async (t) => {
  const probes = [
    { label: 'boxed String object', raw: new String(VALID_LICENSE_RAW) },
    { label: 'object toString coercion', raw: { toString: () => VALID_LICENSE_RAW } },
    {
      label: 'Symbol.toPrimitive coercion',
      raw: { [Symbol.toPrimitive]: () => VALID_LICENSE_RAW }
    }
  ]
  const failOpen = []

  for (const probe of probes) {
    const adapter = createTrackedStorageAdapter({ [LICENSE_STORAGE_KEY]: probe.raw })
    const status = await createManager(adapter).getLicenseStatus()
    if (status.activated === true || resolveLicenseDestination(status) === 'HOME') {
      failOpen.push(probe.label)
    }
  }

  t.diagnostic(`wrong-type fail-closed probes executed: ${probes.length}`)
  assert.deepEqual(failOpen, [], 'non-string storage values must never activate')
})

test('unknown extra fields make a persisted license record fail closed', async (t) => {
  const probes = [
    JSON.stringify({ ...VALID_LICENSE_RECORD, activated: true }),
    JSON.stringify({
      ...VALID_LICENSE_RECORD,
      untrustedExtra: { role: 'admin', source: 'fuzz' }
    })
  ]
  const failOpenIndexes = []

  for (let index = 0; index < probes.length; index += 1) {
    const adapter = createTrackedStorageAdapter({ [LICENSE_STORAGE_KEY]: probes[index] })
    const status = await createManager(adapter).getLicenseStatus()
    if (status.activated === true || resolveLicenseDestination(status) === 'HOME') {
      failOpenIndexes.push(index)
    }
  }

  t.diagnostic(`extra-field fail-closed probes executed: ${probes.length}`)
  assert.deepEqual(failOpenIndexes, [], 'noncanonical license records must not activate')
})

test('license serialization failures preserve the previous persisted record', async () => {
  const circular = { ...VALID_LICENSE_RECORD }
  circular.self = circular
  const unserializable = [
    circular,
    { ...VALID_LICENSE_RECORD, debugCounter: 1n }
  ]

  for (const record of unserializable) {
    const adapter = createTrackedStorageAdapter({ [LICENSE_STORAGE_KEY]: VALID_LICENSE_RAW })
    const result = await createLicenseStorage(adapter).save(record)
    assert.equal(result.ok, false)
    assert.equal(result.code, 'LICENSE_STORAGE_WRITE_FAILED')
    assert.equal(adapter.peek(LICENSE_STORAGE_KEY), VALID_LICENSE_RAW)
    assert.deepEqual(adapter.mutations, [])
  }
})

test('game save/license six-case cross-damage matrix never mutates the sibling key', async (t) => {
  const validGame = makeM3GameOnlySave('midgame')
  const validGameRaw = JSON.stringify(validGame)
  const matrix = [
    { name: 'valid game + valid license', game: validGameRaw, license: VALID_LICENSE_RAW, gameKind: 'valid', active: true },
    { name: 'valid game + bad license', game: validGameRaw, license: '{broken', gameKind: 'valid', active: false },
    { name: 'bad game + valid license', game: '{broken', license: VALID_LICENSE_RAW, gameKind: 'bad', active: true },
    { name: 'bad game + bad license', game: '{broken', license: '{broken', gameKind: 'bad', active: false },
    { name: 'missing game + valid license', license: VALID_LICENSE_RAW, gameKind: 'missing', active: true },
    { name: 'valid game + missing license', game: validGameRaw, gameKind: 'valid', active: false }
  ]

  for (const scenario of matrix) {
    await t.test(scenario.name, async () => {
      const initial = {}
      if (Object.hasOwn(scenario, 'game')) initial[SAVE_KEYS.GAME_STATE] = scenario.game
      if (Object.hasOwn(scenario, 'license')) initial[LICENSE_STORAGE_KEY] = scenario.license
      const adapter = createTrackedStorageAdapter(initial)
      const gameResult = await createSaveService(adapter).loadGame()
      const licenseStatus = await createManager(adapter).getLicenseStatus()

      if (scenario.gameKind === 'valid') {
        assert.equal(gameResult.ok, true)
        assert.deepEqual(gameResult.value, validGame)
      } else if (scenario.gameKind === 'bad') {
        assert.equal(gameResult.ok, false)
        assert.equal(gameResult.code, 'INVALID_SAVE_DATA')
      } else {
        assert.equal(gameResult.ok, true)
        assert.equal(gameResult.value, null)
      }
      assert.equal(licenseStatus.activated, scenario.active)
      assert.equal(
        resolveLicenseDestination(licenseStatus),
        scenario.active ? 'HOME' : 'ACTIVATION'
      )
      assert.equal(
        adapter.peek(SAVE_KEYS.GAME_STATE),
        Object.hasOwn(scenario, 'game') ? scenario.game : ''
      )
      assert.equal(
        adapter.peek(LICENSE_STORAGE_KEY),
        Object.hasOwn(scenario, 'license') ? scenario.license : ''
      )
      assert.deepEqual(adapter.mutations, [])
    })
  }

  t.diagnostic('game/license isolation matrix executed: 6/6 combinations')
})

test('activated license survives 50/50 manager restarts without storage churn', async (t) => {
  const adapter = createTrackedStorageAdapter()
  const activated = await createManager(adapter).activate(VALID_ACTIVATION_CODE)
  assert.equal(activated.ok, true)
  const persisted = adapter.peek(LICENSE_STORAGE_KEY)
  adapter.clearMutationLog()

  let activeRestarts = 0
  for (let restart = 1; restart <= 50; restart += 1) {
    const status = await createManager(adapter).getLicenseStatus()
    if (status.activated === true) activeRestarts += 1
    assert.equal(status.code, 'LICENSE_ACTIVE', `restart ${restart}`)
    assert.equal(adapter.peek(LICENSE_STORAGE_KEY), persisted, `restart ${restart}`)
  }

  t.diagnostic(`activated restart persistence: ${activeRestarts}/50`)
  assert.equal(activeRestarts, 50)
  assert.deepEqual(adapter.mutations, [])
})

test('game reset preserves license and DEV license reset preserves game save', async (t) => {
  await t.test('game reset preserves license', async () => {
    const game = makeM3GameOnlySave('business')
    const adapter = createTrackedStorageAdapter({
      [SAVE_KEYS.GAME_STATE]: JSON.stringify(game),
      [LICENSE_STORAGE_KEY]: VALID_LICENSE_RAW
    })
    const licenseBefore = adapter.peek(LICENSE_STORAGE_KEY)

    assert.equal((await createSaveService(adapter).deleteGame()).ok, true)
    assert.equal(adapter.peek(SAVE_KEYS.GAME_STATE), '')
    assert.equal(adapter.peek(LICENSE_STORAGE_KEY), licenseBefore)
    assert.equal((await createManager(adapter).getLicenseStatus()).activated, true)
    assert.deepEqual(adapter.mutations, [
      { operation: 'delete', key: SAVE_KEYS.GAME_STATE }
    ])
  })

  await t.test('DEV license reset preserves game save', async () => {
    const game = makeM3GameOnlySave('midgame')
    const gameRaw = JSON.stringify(game)
    const adapter = createTrackedStorageAdapter({
      [SAVE_KEYS.GAME_STATE]: gameRaw,
      [LICENSE_STORAGE_KEY]: VALID_LICENSE_RAW
    })

    const reset = await createManager(adapter, { allowDevReset: true }).clearActivationForDev()
    assert.equal(reset.ok, true)
    assert.equal(adapter.peek(LICENSE_STORAGE_KEY), '')
    assert.equal(adapter.peek(SAVE_KEYS.GAME_STATE), gameRaw)
    assert.deepEqual((await createSaveService(adapter).loadGame()).value, game)
    assert.deepEqual(adapter.mutations, [
      { operation: 'delete', key: LICENSE_STORAGE_KEY }
    ])
  })
})

test('M3 GAME-ONLY to Commercial DEV overlay storage harness preserves 3x3x6 data matrix', async (t) => {
  const variants = ['fresh', 'midgame', 'business']
  const actions = ['first gated startup', 'activation write', 'activated restart']
  let fieldAssertions = 0

  for (const variant of variants) {
    await t.test(variant, async () => {
      const original = makeM3GameOnlySave(variant)
      const adapter = createTrackedStorageAdapter()
      const saveService = createSaveService(adapter)

      assert.equal((await saveService.saveGame(original)).ok, true)
      const gameRawBeforeCommercial = adapter.peek(SAVE_KEYS.GAME_STATE)
      adapter.clearMutationLog()

      const firstStartup = await createManager(adapter).getLicenseStatus()
      assert.equal(firstStartup.activated, false)
      assert.equal(resolveLicenseDestination(firstStartup), 'ACTIVATION')
      let loaded = await saveService.loadGame()
      assert.equal(loaded.ok, true)
      assertOverlayFieldsPreserved(loaded.value, original, `${variant}/${actions[0]}`)
      fieldAssertions += OVERLAY_FIELDS.length
      assert.equal(adapter.peek(SAVE_KEYS.GAME_STATE), gameRawBeforeCommercial)
      assert.deepEqual(adapter.mutations, [])

      const activation = await createManager(adapter).activate(VALID_ACTIVATION_CODE)
      assert.equal(activation.ok, true)
      loaded = await saveService.loadGame()
      assertOverlayFieldsPreserved(loaded.value, original, `${variant}/${actions[1]}`)
      fieldAssertions += OVERLAY_FIELDS.length
      assert.equal(adapter.peek(SAVE_KEYS.GAME_STATE), gameRawBeforeCommercial)
      assert.deepEqual(adapter.mutations, [
        { operation: 'set', key: LICENSE_STORAGE_KEY }
      ])
      adapter.clearMutationLog()

      const restarted = await createManager(adapter).getLicenseStatus()
      assert.equal(restarted.activated, true)
      loaded = await saveService.loadGame()
      assertOverlayFieldsPreserved(loaded.value, original, `${variant}/${actions[2]}`)
      fieldAssertions += OVERLAY_FIELDS.length
      assert.equal(adapter.peek(SAVE_KEYS.GAME_STATE), gameRawBeforeCommercial)
      assert.deepEqual(adapter.mutations, [])
    })
  }

  t.diagnostic(
    `overlay retention matrix: ${variants.length} states x ${actions.length} actions x ` +
    `${OVERLAY_FIELDS.length} fields = ${fieldAssertions} field assertions`
  )
  assert.equal(fieldAssertions, 54)
})

test.todo(
  'MANUAL DEVICE: install M3 GAME-ONLY package, create a real on-device save, then overlay the ' +
  'Commercial DEV package without uninstalling; verify installer/app-sandbox retention and all six fields'
)
