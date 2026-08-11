import { normalizeActivationCode } from './seedLicenseBackend.js'

const ACTIVATION_ALPHABET = '2346789ABCDEFGHJKMNPQRTUVWXYZ'

function failure(code, message, extra = {}) {
  return { ok: false, code, message, ...extra }
}

export function normalizeActivationInput(value) {
  const compact = typeof value === 'string'
    ? value.trim().toUpperCase().replace(/[\s-]+/g, '')
    : ''

  if (!compact) return failure('ACTIVATION_CODE_REQUIRED', '请输入激活码')
  for (const symbol of compact) {
    if (!ACTIVATION_ALPHABET.includes(symbol)) {
      return failure('INVALID_ACTIVATION_INPUT', '激活码错误')
    }
  }

  const normalized = normalizeActivationCode(compact)
  if (!normalized.ok) {
    return failure('INVALID_ACTIVATION_INPUT', '激活码错误', {
      causeCode: normalized.code
    })
  }
  return {
    ok: true,
    value: normalized.value,
    compact: normalized.compact
  }
}

export function createActivationFlow(options) {
  const config = options || {}
  const licenseManager = config.licenseManager
  if (
    !licenseManager ||
    typeof licenseManager.activate !== 'function' ||
    typeof licenseManager.getLicenseStatus !== 'function'
  ) {
    throw new Error('licenseManager activate/getLicenseStatus is required')
  }

  let activating = false
  let completed = false

  return {
    isActivating() {
      return activating
    },

    isCompleted() {
      return completed
    },

    async activate(value) {
      if (completed) {
        return failure('ACTIVATION_ALREADY_COMPLETED', '激活已经完成')
      }
      if (activating) {
        return failure('ACTIVATION_IN_PROGRESS', '正在激活，请稍候')
      }

      const normalized = normalizeActivationInput(value)
      if (!normalized.ok) return normalized

      activating = true
      try {
        const activated = await licenseManager.activate(normalized.value)
        if (!activated || activated.ok !== true) {
          return activated || failure('ACTIVATION_BACKEND_ERROR', '激活失败，请重试')
        }

        const status = await licenseManager.getLicenseStatus()
        const activatedDeviceCode = activated.value && activated.value.deviceCode
        if (
          !status ||
          status.ok !== true ||
          status.activated !== true ||
          (activatedDeviceCode && status.deviceCode !== activatedDeviceCode)
        ) {
          return failure(
            'LICENSE_PERSISTENCE_VERIFICATION_FAILED',
            '保存激活信息失败',
            { causeCode: status && status.code }
          )
        }

        completed = true
        if (typeof config.onActivated === 'function') config.onActivated(status)
        return { ok: true, status }
      } catch (error) {
        return failure('ACTIVATION_BACKEND_ERROR', '激活失败，请重试', {
          cause: String(error && error.message ? error.message : error)
        })
      } finally {
        activating = false
      }
    }
  }
}
