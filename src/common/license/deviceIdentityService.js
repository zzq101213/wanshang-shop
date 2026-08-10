import { seedLicenseBackend } from './seedLicenseBackend.js'

export function createDeviceIdentityService(deviceIdProvider, backend = seedLicenseBackend) {
  if (!deviceIdProvider || typeof deviceIdProvider.getDeviceId !== 'function') {
    throw new Error('deviceIdProvider.getDeviceId is required')
  }
  if (!backend || typeof backend.generateDeviceCode !== 'function') {
    throw new Error('license backend is required')
  }

  return {
    async getDeviceCode() {
      let response
      try {
        response = await deviceIdProvider.getDeviceId()
      } catch (error) {
        return {
          ok: false,
          code: 'DEVICE_ID_UNAVAILABLE',
          message: '设备信息读取失败',
          cause: String(error && error.message ? error.message : error)
        }
      }
      const rawDeviceId = typeof response === 'string'
        ? response
        : response && response.deviceId
      const generated = backend.generateDeviceCode(rawDeviceId)
      if (!generated.ok) {
        return {
          ok: false,
          code: 'DEVICE_ID_UNAVAILABLE',
          message: '当前设备无法生成设备码'
        }
      }
      return generated
    }
  }
}

export function createStaticDeviceIdProvider(rawDeviceId) {
  return {
    async getDeviceId() {
      return rawDeviceId
    }
  }
}
