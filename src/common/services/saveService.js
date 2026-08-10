import { SAVE_KEYS } from '../../constants/saveKeys.js'
import { ERROR_CODES } from '../../constants/errorCodes.js'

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

export function createSaveService(adapter) {
  if (!adapter || typeof adapter.get !== 'function' || typeof adapter.set !== 'function') {
    throw new Error('save adapter is required')
  }

  return {
    async saveGame(gameState) {
      try {
        await adapter.set(SAVE_KEYS.GAME_STATE, JSON.stringify(gameState))
        return { ok: true }
      } catch (error) {
        return {
          ok: false,
          code: ERROR_CODES.SAVE_WRITE_FAILED,
          message: '保存失败，请重试',
          cause: String(error && error.message ? error.message : error)
        }
      }
    },

    async loadGame() {
      let raw
      try {
        raw = await adapter.get(SAVE_KEYS.GAME_STATE)
      } catch (error) {
        return {
          ok: false,
          code: ERROR_CODES.SAVE_READ_FAILED,
          message: '存档读取失败',
          cause: String(error && error.message ? error.message : error)
        }
      }

      if (raw === '' || raw === undefined || raw === null) {
        return { ok: true, value: null }
      }

      try {
        return { ok: true, value: JSON.parse(raw) }
      } catch (error) {
        return {
          ok: false,
          code: ERROR_CODES.INVALID_SAVE_DATA,
          message: '存档内容损坏',
          raw
        }
      }
    },

    async deleteGame() {
      try {
        await adapter.delete(SAVE_KEYS.GAME_STATE)
        return { ok: true }
      } catch (error) {
        return {
          ok: false,
          code: ERROR_CODES.SAVE_WRITE_FAILED,
          message: '存档删除失败'
        }
      }
    }
  }
}
