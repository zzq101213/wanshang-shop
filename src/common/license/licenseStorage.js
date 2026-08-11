import { DEFAULT_LICENSE_OPERATION_TIMEOUT_MS, runAsyncOperation } from './asyncOperation.js'

export const LICENSE_STORAGE_KEY = 'wrist_shop_license_v1'

function storageError(code, message, cause) {
  return {
    ok: false,
    code,
    message,
    cause: cause ? String(cause && cause.message ? cause.message : cause) : undefined
  }
}

export function createLicenseStorage(adapter, options = {}) {
  if (!adapter || typeof adapter.get !== 'function' || typeof adapter.set !== 'function') {
    throw new Error('license storage adapter is required')
  }
  const timeoutMs = options.timeoutMs || DEFAULT_LICENSE_OPERATION_TIMEOUT_MS

  return {
    async load() {
      const read = await runAsyncOperation(
        () => adapter.get(LICENSE_STORAGE_KEY),
        timeoutMs
      )
      if (read.timedOut) {
        return storageError('LICENSE_STORAGE_READ_TIMEOUT', '授权信息读取超时')
      }
      if (!read.ok) {
        return storageError('LICENSE_STORAGE_READ_FAILED', '授权信息读取失败', read.error)
      }

      const raw = read.value
      if (raw === '' || raw === undefined || raw === null) return { ok: true, value: null }
      if (typeof raw !== 'string') {
        return storageError('INVALID_LICENSE_STORAGE', '授权信息损坏')
      }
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
      let serialized
      try {
        serialized = JSON.stringify(record)
      } catch (error) {
        return storageError('LICENSE_STORAGE_WRITE_FAILED', '授权信息保存失败', error)
      }
      if (typeof serialized !== 'string') {
        return storageError('LICENSE_STORAGE_WRITE_FAILED', '授权信息保存失败')
      }

      const write = await runAsyncOperation(
        () => adapter.set(LICENSE_STORAGE_KEY, serialized),
        timeoutMs
      )
      if (write.timedOut) {
        return storageError('LICENSE_STORAGE_WRITE_TIMEOUT', '授权信息保存超时')
      }
      if (!write.ok) {
        return storageError('LICENSE_STORAGE_WRITE_FAILED', '授权信息保存失败', write.error)
      }
      return { ok: true }
    },

    async clear() {
      if (typeof adapter.delete !== 'function') {
        return storageError('LICENSE_STORAGE_WRITE_FAILED', '授权信息无法清除')
      }
      const removed = await runAsyncOperation(
        () => adapter.delete(LICENSE_STORAGE_KEY),
        timeoutMs
      )
      if (removed.timedOut) {
        return storageError('LICENSE_STORAGE_WRITE_TIMEOUT', '授权信息清除超时')
      }
      if (!removed.ok) {
        return storageError('LICENSE_STORAGE_WRITE_FAILED', '授权信息清除失败', removed.error)
      }
      return { ok: true }
    }
  }
}
