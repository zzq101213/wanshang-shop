import { SAVE_KEYS } from '../../constants/saveKeys.js'
import { ERROR_CODES } from '../../constants/errorCodes.js'
import {
  DEFAULT_LICENSE_OPERATION_TIMEOUT_MS,
  runAsyncOperation
} from '../license/asyncOperation.js'

export const SAVE_LOAD_STATUS = Object.freeze({
  FOUND: 'FOUND',
  NOT_FOUND: 'NOT_FOUND',
  READ_ERROR: 'READ_ERROR',
  READ_TIMEOUT: 'READ_TIMEOUT'
})

export const SAVE_WRITE_STATUS = Object.freeze({
  SUCCESS: 'SUCCESS',
  CONFIRMED_FAILURE: 'CONFIRMED_FAILURE',
  COMMIT_UNKNOWN: 'COMMIT_UNKNOWN'
})

export function createMemoryStorageAdapter(initialValues = {}) {
  const values = { ...initialValues }
  return {
    async get(key) {
      return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : ''
    },
    async set(key, value) {
      values[key] = value
    },
    async delete(key) {
      delete values[key]
    }
  }
}

export function createSaveService(adapter, options = {}) {
  if (!adapter || typeof adapter.get !== 'function' || typeof adapter.set !== 'function') {
    throw new Error('save adapter is required')
  }
  const timeoutMs = options.timeoutMs || DEFAULT_LICENSE_OPERATION_TIMEOUT_MS

  return {
    async saveGame(gameState) {
      const write = await runAsyncOperation(
        () => adapter.set(SAVE_KEYS.GAME_STATE, JSON.stringify(gameState)),
        timeoutMs
      )
      if (write.timedOut) {
        // Vela storage.set has no verified cancellation API. A timeout means
        // acknowledgement is missing; the platform write may still complete.
        return {
          ok: false,
          code: ERROR_CODES.SAVE_COMMIT_UNKNOWN,
          message: '存档状态需要重新确认，请重新打开游戏。',
          commitStatus: SAVE_WRITE_STATUS.COMMIT_UNKNOWN,
          timedOut: true
        }
      }
      if (!write.ok) {
        return {
          ok: false,
          code: ERROR_CODES.SAVE_WRITE_FAILED,
          message: '保存失败，请重试',
          commitStatus: SAVE_WRITE_STATUS.CONFIRMED_FAILURE,
          cause: String(write.error && write.error.message ? write.error.message : write.error)
        }
      }
      return { ok: true, commitStatus: SAVE_WRITE_STATUS.SUCCESS }
    },

    async loadGame() {
      const read = await runAsyncOperation(
        () => adapter.get(SAVE_KEYS.GAME_STATE),
        timeoutMs
      )
      if (read.timedOut) {
        return {
          ok: false,
          code: ERROR_CODES.SAVE_READ_FAILED,
          message: '存档读取超时',
          status: SAVE_LOAD_STATUS.READ_TIMEOUT,
          timedOut: true
        }
      }
      if (!read.ok) {
        return {
          ok: false,
          code: ERROR_CODES.SAVE_READ_FAILED,
          message: '存档读取失败',
          status: SAVE_LOAD_STATUS.READ_ERROR,
          cause: String(read.error && read.error.message ? read.error.message : read.error)
        }
      }

      const raw = read.value
      if (raw === '' || raw === undefined || raw === null) {
        return { ok: true, status: SAVE_LOAD_STATUS.NOT_FOUND, value: null }
      }

      try {
        return { ok: true, status: SAVE_LOAD_STATUS.FOUND, value: JSON.parse(raw) }
      } catch (error) {
        return {
          ok: false,
          code: ERROR_CODES.INVALID_SAVE_DATA,
          message: '存档内容损坏',
          status: SAVE_LOAD_STATUS.READ_ERROR,
          raw
        }
      }
    },

    async deleteGame() {
      if (typeof adapter.delete !== 'function') {
        return {
          ok: false,
          code: ERROR_CODES.SAVE_WRITE_FAILED,
          message: '存档删除失败'
        }
      }
      const removed = await runAsyncOperation(
        () => adapter.delete(SAVE_KEYS.GAME_STATE),
        timeoutMs
      )
      if (removed.timedOut) {
        return {
          ok: false,
          code: ERROR_CODES.SAVE_COMMIT_UNKNOWN,
          message: '存档状态需要重新确认，请重新打开游戏。',
          commitStatus: SAVE_WRITE_STATUS.COMMIT_UNKNOWN,
          timedOut: true
        }
      }
      if (!removed.ok) {
        return {
          ok: false,
          code: ERROR_CODES.SAVE_WRITE_FAILED,
          message: '存档删除失败',
          commitStatus: SAVE_WRITE_STATUS.CONFIRMED_FAILURE,
          cause: String(removed.error && removed.error.message ? removed.error.message : removed.error)
        }
      }
      return { ok: true, commitStatus: SAVE_WRITE_STATUS.SUCCESS }
    }
  }
}
