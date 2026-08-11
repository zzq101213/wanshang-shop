import { createLicenseManager } from './licenseManager.js'
import { createLicenseStorage } from './licenseStorage.js'

export function createDevLicenseManager(options) {
  const config = options || {}
  const manager = createLicenseManager(config)
  const storage = createLicenseStorage(config.storageAdapter, {
    timeoutMs: config.operationTimeoutMs
  })
  return {
    ...manager,
    clearActivationForDev() {
      return storage.clear()
    }
  }
}
