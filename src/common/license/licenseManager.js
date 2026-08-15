import { DEFAULT_LICENSE_OPERATION_TIMEOUT_MS, runAsyncOperation } from './asyncOperation.js'
import { createLicenseStorage } from './licenseStorage.js'
import {
  createDegradedTrialEntitlement,
  createFullEntitlement,
  createTrialEntitlement
} from './entitlement.js'
import { normalizeActivationCode, seedLicenseBackend } from './seedLicenseBackend.js'

const LICENSE_SCHEMA_VERSION = 1
const LICENSE_RECORD_FIELDS = Object.freeze([
  'activationCode',
  'backendId',
  'deviceCode',
  'licenseType',
  'schemaVersion',
  'versionDomain'
])

function inactive(code, message, extra = {}) {
  return { ok: true, activated: false, code, message, ...extra }
}

function validateRecord(record, backend) {
  const fields = record && typeof record === 'object' && !Array.isArray(record)
    ? Object.keys(record).sort()
    : []
  if (
    !record ||
    fields.length !== LICENSE_RECORD_FIELDS.length ||
    fields.some((field, index) => field !== LICENSE_RECORD_FIELDS[index]) ||
    record.schemaVersion !== LICENSE_SCHEMA_VERSION ||
    record.backendId !== backend.id ||
    record.licenseType !== backend.licenseType ||
    record.versionDomain !== backend.versionDomain ||
    typeof record.deviceCode !== 'string' ||
    typeof record.activationCode !== 'string'
  ) {
    return { ok: false, code: 'INVALID_LICENSE_RECORD', message: '授权记录无效' }
  }
  return { ok: true }
}

export function createLicenseManager(options) {
  const config = options || {}
  const deviceIdentityService = config.deviceIdentityService
  const backend = config.verificationBackend || seedLicenseBackend
  const operationTimeoutMs = config.operationTimeoutMs || DEFAULT_LICENSE_OPERATION_TIMEOUT_MS
  if (!deviceIdentityService || typeof deviceIdentityService.getDeviceCode !== 'function') {
    throw new Error('deviceIdentityService is required')
  }
  if (!backend || typeof backend.verifyActivationCode !== 'function') {
    throw new Error('verification backend is required')
  }

  const storage = createLicenseStorage(config.storageAdapter, { timeoutMs: operationTimeoutMs })
  let activationInFlight = null

  async function getDeviceCode() {
    const result = await runAsyncOperation(
      () => deviceIdentityService.getDeviceCode(),
      operationTimeoutMs
    )
    if (result.timedOut) {
      return { ok: false, code: 'DEVICE_ID_TIMEOUT', message: '设备码读取超时' }
    }
    if (!result.ok) {
      return {
        ok: false,
        code: 'DEVICE_ID_UNAVAILABLE',
        message: '设备信息读取失败',
        cause: String(result.error && result.error.message ? result.error.message : result.error)
      }
    }
    return result.value
  }

  async function verifyCode(code) {
    const deviceResult = await getDeviceCode()
    if (!deviceResult.ok) return deviceResult
    return backend.verifyActivationCode(deviceResult.value, code)
  }

  async function getLicenseStatus() {
    const deviceResult = await getDeviceCode()
    if (!deviceResult.ok) return { ...deviceResult, activated: false }

    const loaded = await storage.load()
    if (!loaded.ok) return { ...loaded, activated: false, deviceCode: deviceResult.value }
    if (!loaded.value) {
      return inactive('LICENSE_NOT_ACTIVATED', '尚未激活', { deviceCode: deviceResult.value })
    }

    const recordValidation = validateRecord(loaded.value, backend)
    if (!recordValidation.ok) {
      return inactive(recordValidation.code, recordValidation.message, { deviceCode: deviceResult.value })
    }
    if (loaded.value.deviceCode !== deviceResult.value) {
      return inactive('LICENSE_DEVICE_MISMATCH', '授权与当前设备不匹配', {
        deviceCode: deviceResult.value
      })
    }

    const verified = backend.verifyActivationCode(deviceResult.value, loaded.value.activationCode)
    if (!verified.ok) {
      return inactive(verified.code, verified.message, { deviceCode: deviceResult.value })
    }
    return {
      ok: true,
      activated: true,
      code: 'LICENSE_ACTIVE',
      message: '已永久激活',
      deviceCode: deviceResult.value,
      licenseType: backend.licenseType,
      versionDomain: backend.versionDomain,
      backendId: backend.id
    }
  }

  // Startup entitlement is intentionally storage-only. Device identity remains
  // an explicit Activation-page concern, so an unavailable device API can never
  // prevent the game from opening in trial mode.
  async function getEntitlement() {
    const loaded = await storage.load()
    if (!loaded.ok) {
      if (
        loaded.code === 'LICENSE_STORAGE_READ_FAILED' ||
        loaded.code === 'LICENSE_STORAGE_READ_TIMEOUT'
      ) {
        return createDegradedTrialEntitlement(loaded.code)
      }
      return createTrialEntitlement(loaded.code)
    }
    if (!loaded.value) return createTrialEntitlement()

    const recordValidation = validateRecord(loaded.value, backend)
    if (!recordValidation.ok) return createTrialEntitlement(recordValidation.code)
    const verified = backend.verifyActivationCode(
      loaded.value.deviceCode,
      loaded.value.activationCode
    )
    if (!verified.ok) return createTrialEntitlement(verified.code)
    return createFullEntitlement(loaded.value)
  }

  function activeValue(record) {
    return {
      ok: true,
      value: {
        activated: true,
        deviceCode: record.deviceCode,
        licenseType: record.licenseType
      }
    }
  }

  function validatePersistedRecord(record, expected, deviceCode) {
    const recordValidation = validateRecord(record, backend)
    if (!recordValidation.ok) return recordValidation
    if (
      record.deviceCode !== deviceCode ||
      record.activationCode !== expected.activationCode ||
      record.backendId !== expected.backendId ||
      record.licenseType !== expected.licenseType ||
      record.versionDomain !== expected.versionDomain
    ) {
      return {
        ok: false,
        code: 'LICENSE_PERSISTENCE_VERIFICATION_FAILED',
        message: '保存激活信息失败'
      }
    }
    return backend.verifyActivationCode(deviceCode, record.activationCode)
  }

  async function activateOnce(code) {
    const normalized = normalizeActivationCode(code)
    if (!normalized.ok) return normalized

    const deviceResult = await getDeviceCode()
    if (!deviceResult.ok) return deviceResult
    const verified = backend.verifyActivationCode(deviceResult.value, normalized.value)
    if (!verified.ok) return verified

    const record = {
      schemaVersion: LICENSE_SCHEMA_VERSION,
      backendId: backend.id,
      licenseType: backend.licenseType,
      versionDomain: backend.versionDomain,
      deviceCode: verified.value.deviceCode,
      activationCode: normalized.value
    }

    const existing = await storage.load()
    if (!existing.ok) return existing
    if (existing.value) {
      const existingValidation = validatePersistedRecord(
        existing.value,
        record,
        deviceResult.value
      )
      if (existingValidation.ok) return activeValue(record)
    }

    const saved = await storage.save(record)
    if (!saved.ok) return saved
    const readBack = await storage.load()
    if (!readBack.ok) return readBack
    const persistedValidation = validatePersistedRecord(
      readBack.value,
      record,
      deviceResult.value
    )
    if (!persistedValidation.ok) {
      return {
        ok: false,
        code: 'LICENSE_PERSISTENCE_VERIFICATION_FAILED',
        message: '保存激活信息失败',
        causeCode: persistedValidation.code
      }
    }
    return activeValue(record)
  }

  return {
    getDeviceCode,
    getEntitlement,

    async isActivated() {
      const status = await getLicenseStatus()
      return status.ok === true && status.activated === true
    },

    async verifyActivationCode(code) {
      return verifyCode(code)
    },

    activate(code) {
      if (activationInFlight) return activationInFlight
      activationInFlight = activateOnce(code).finally(() => {
        activationInFlight = null
      })
      return activationInFlight
    },

    getLicenseStatus
  }
}
