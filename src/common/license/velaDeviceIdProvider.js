import device from '@system.device'

export function createVelaDeviceIdProvider(deviceApi = device) {
  return {
    getDeviceId() {
      return new Promise((resolve, reject) => {
        deviceApi.getDeviceId({
          success(data) {
            resolve(data)
          },
          fail(data, code) {
            reject(new Error(`device.getDeviceId ${code}: ${data}`))
          }
        })
      })
    }
  }
}
