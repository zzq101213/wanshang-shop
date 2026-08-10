import storage from '@system.storage'

export function createVelaStorageAdapter() {
  return {
    get(key) {
      return new Promise((resolve, reject) => {
        storage.get({
          key,
          default: '',
          success: resolve,
          fail(data, code) {
            reject(new Error(`storage.get ${code}: ${data}`))
          }
        })
      })
    },
    set(key, value) {
      return new Promise((resolve, reject) => {
        storage.set({
          key,
          value,
          success: resolve,
          fail(data, code) {
            reject(new Error(`storage.set ${code}: ${data}`))
          }
        })
      })
    },
    delete(key) {
      return new Promise((resolve, reject) => {
        storage.delete({
          key,
          success: resolve,
          fail(data, code) {
            reject(new Error(`storage.delete ${code}: ${data}`))
          }
        })
      })
    }
  }
}
