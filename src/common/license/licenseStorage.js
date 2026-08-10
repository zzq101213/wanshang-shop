export const LICENSE_STORAGE_KEY = 'wrist_shop_license_v1'

function storageError(code, message, cause) {
  return {
    ok: false,
    code,
    message,
    cause: cause ? String(cause && cause.message ? cause.message : cause) : undefined
  }
}

export function createLicenseStorage(adapter) {
  if (!adapter || typeof adapter.get !== 'function' || typeof adapter.set !== 'function') {
    throw new Error('license storage adapter is required')
  }

  return {
    async load() {
      let raw
      try {
        raw = await adapter.get(LICENSE_STORAGE_KEY)
      } catch (error) {
        return storageError('LICENSE_STORAGE_READ_FAILED', '授权信息读取失败', error)
      }
      if (raw === '' || raw === undefined || raw === null) return { ok: true, value: null }
      try {
        const value = JSON.parse(raw)
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          return storageError('INVALID_LICENSE_STORAGE', '授权信息损坏')
        }
        return { ok: true, value }
      } catch (error) {
        return storageError('INVALID_LICENSE_STORAGE', '授权信息损坏', error)
      }
    },

    async save(record) {
      try {
        await adapter.set(LICENSE_STORAGE_KEY, JSON.stringify(record))
        return { ok: true }
      } catch (error) {
        return storageError('LICENSE_STORAGE_WRITE_FAILED', '授权信息保存失败', error)
      }
    },

    async clear() {
      if (typeof adapter.delete !== 'function') {
        return storageError('LICENSE_STORAGE_WRITE_FAILED', '授权信息无法清除')
      }
      try {
        await adapter.delete(LICENSE_STORAGE_KEY)
        return { ok: true }
      } catch (error) {
        return storageError('LICENSE_STORAGE_WRITE_FAILED', '授权信息清除失败', error)
      }
    }
  }
}
