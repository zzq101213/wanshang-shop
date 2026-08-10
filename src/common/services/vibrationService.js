export function createVibrationService(adapter, options = {}) {
  const now = typeof options.now === 'function' ? options.now : () => Date.now()
  const throttleMs = Math.max(100, Number(options.throttleMs) || 350)
  let enabled = options.enabled !== false
  let lastVibrationAt = 0

  function vibrate() {
    if (!enabled || !adapter || typeof adapter.vibrate !== 'function') return { ok: true, skipped: true }
    const currentTime = now()
    if (currentTime - lastVibrationAt < throttleMs) return { ok: true, skipped: true }
    lastVibrationAt = currentTime
    try {
      adapter.vibrate({ mode: 'short' })
      return { ok: true }
    } catch (error) {
      return { ok: false, code: 'VIBRATION_FAILED', message: '振动不可用' }
    }
  }

  return {
    setEnabled(value) {
      enabled = value === true
    },
    isEnabled() {
      return enabled
    },
    vibrateShort: vibrate,
    vibrateSuccess: vibrate,
    vibrateError: vibrate
  }
}
