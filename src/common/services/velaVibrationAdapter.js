import vibrator from '@system.vibrator'

export function createVelaVibrationAdapter() {
  return {
    vibrate(options) {
      vibrator.vibrate({ mode: options && options.mode === 'long' ? 'long' : 'short' })
    }
  }
}
