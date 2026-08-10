export function createLifecycleService(options = {}) {
  const now = typeof options.now === 'function' ? options.now : () => Date.now()
  const listeners = []
  let pausedAt = null

  return {
    subscribe(listener) {
      listeners.push(listener)
      return () => {
        const index = listeners.indexOf(listener)
        if (index >= 0) listeners.splice(index, 1)
      }
    },
    pause() {
      if (pausedAt !== null) return
      pausedAt = now()
      listeners.slice().forEach((listener) => {
        if (typeof listener.onPause === 'function') listener.onPause(pausedAt)
      })
    },
    resume() {
      if (pausedAt === null) return
      const resumedAt = now()
      const durationMs = Math.max(0, resumedAt - pausedAt)
      pausedAt = null
      listeners.slice().forEach((listener) => {
        if (typeof listener.onResume === 'function') listener.onResume(durationMs)
      })
    },
    isPaused() {
      return pausedAt !== null
    }
  }
}
