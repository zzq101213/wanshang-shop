import { createLicenseStorage } from './licenseStorage.js'
import { normalizeActivationCode, seedLicenseBackend } from './seedLicenseBackend.js'

const LICENSE_SCHEMA_VERSION = 1

function inactive(code, message, extra = {}) {
  return { ok: true, activated: false, code, message, ...extra }
}

function validateRecord(record, backend) {
  if (
    !record ||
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
  if (!deviceIdentityService || typeof deviceIdentityService.getDeviceCode !== 'function') {
    throw new Error('deviceIdentityService is required')
  }
  if (!backend || typeof backend.verifyActivationCode !== 'function') {
    throw new Error('verification backend is required')
  }
  const storage = createLicenseStorage(config.storageAdapter)

  async function getDeviceCode() {
    return deviceIdentityService.getDeviceCode()
  }

  async function verifyCode(code) {
    const deviceResult = await getDeviceCode()
    if (!deviceResult.ok) return deviceResult
    return backend.verifyActivationCode(deviceResult.value, code)
  }

  async function getLicenseStatus() {
    const deviceResult = await getDeviceCode()
    if (!deviceResult.ok) {
      return { ...deviceResult, activated: false }
    }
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

  return {
    getDeviceCode,

    async isActivated() {
      const status = await getLicenseStatus()
      return status.ok === true && status.activated === true
    },

    async verifyActivationCode(code) {
      return verifyCode(code)
    },

    async activate(code) {
      const verified = await verifyCode(code)
      if (!verified.ok) return verified
      const normalized = normalizeActivationCode(code)
      if (!normalized.ok) return normalized
      const record = {
        schemaVersion: LICENSE_SCHEMA_VERSION,
        backendId: backend.id,
        licenseType: backend.licenseType,
        versionDomain: backend.versionDomain,
        deviceCode: verified.value.deviceCode,
        activationCode: normalized.value
      }
      const saved = await storage.save(record)
      if (!saved.ok) return saved
      return {
        ok: true,
        value: {
          activated: true,
          deviceCode: record.deviceCode,
          licenseType: record.licenseType
        }
      }
    },

    getLicenseStatus,

    async clearActivationForDev() {
      if (config.allowDevReset !== true) {
        return { ok: false, code: 'LICENSE_RESET_DISABLED', message: '开发重置未启用' }
      }
      return storage.clear()
    }
  }
}
