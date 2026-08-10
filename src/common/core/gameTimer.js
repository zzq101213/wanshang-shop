export function createGameTimer(options = {}) {
  const now = typeof options.now === 'function' ? options.now : () => Date.now()
  const startInterval = options.setInterval || setInterval
  const stopInterval = options.clearInterval || clearInterval
  const startTimeout = options.setTimeout || setTimeout
  const stopTimeout = options.clearTimeout || clearTimeout
  const refreshMs = Math.max(50, Number(options.refreshMs) || 100)

  let business = null
  let customer = null
  let delayed = null
  let pausedAt = null

  function stopBusinessInterval() {
    if (business && business.intervalId !== null) {
      stopInterval(business.intervalId)
      business.intervalId = null
    }
  }

  function stopCustomerInterval() {
    if (customer && customer.intervalId !== null) {
      stopInterval(customer.intervalId)
      customer.intervalId = null
    }
  }

  function tickBusiness() {
    if (!business || pausedAt !== null) return
    const remainingMs = Math.max(0, business.targetEndTime - now())
    business.onTick(remainingMs)
    if (remainingMs <= 0 && !business.ended) {
      business.ended = true
      stopBusinessInterval()
      business.onEnd()
    }
  }

  function tickCustomer() {
    if (!customer || pausedAt !== null) return
    const remainingMs = Math.max(0, customer.targetEndTime - now())
    customer.onTick(remainingMs)
    if (remainingMs <= 0 && !customer.preventTimeout && !customer.ended) {
      customer.ended = true
      stopCustomerInterval()
      customer.onTimeout()
    }
  }

  function restartBusinessInterval() {
    if (!business || business.ended) return
    stopBusinessInterval()
    business.intervalId = startInterval(tickBusiness, refreshMs)
    tickBusiness()
  }

  function restartCustomerInterval() {
    if (!customer || customer.ended) return
    stopCustomerInterval()
    customer.intervalId = startInterval(tickCustomer, refreshMs)
    tickCustomer()
  }

  function armDelayed() {
    if (!delayed || pausedAt !== null) return
    const remainingMs = Math.max(0, delayed.targetTime - now())
    delayed.id = startTimeout(() => {
      const callback = delayed && delayed.callback
      delayed = null
      if (callback) callback()
    }, remainingMs)
  }

  return {
    startBusiness(durationMs, callbacks) {
      stopBusinessInterval()
      business = {
        targetEndTime: now() + Math.max(1, Number(durationMs) || 1),
        onTick: callbacks.onTick || (() => {}),
        onEnd: callbacks.onEnd || (() => {}),
        intervalId: null,
        ended: false
      }
      restartBusinessInterval()
    },

    startCustomer(waitMs, callbacks = {}) {
      stopCustomerInterval()
      customer = {
        targetEndTime: now() + Math.max(1, Number(waitMs) || 1),
        onTick: callbacks.onTick || (() => {}),
        onTimeout: callbacks.onTimeout || (() => {}),
        preventTimeout: callbacks.preventTimeout === true,
        intervalId: null,
        ended: false
      }
      restartCustomerInterval()
    },

    clearCustomer() {
      stopCustomerInterval()
      customer = null
    },

    schedule(delayMs, callback) {
      if (delayed && delayed.id !== null) stopTimeout(delayed.id)
      delayed = {
        id: null,
        targetTime: now() + Math.max(0, Number(delayMs) || 0),
        callback
      }
      armDelayed()
    },

    clearSchedule() {
      if (delayed && delayed.id !== null) stopTimeout(delayed.id)
      delayed = null
    },

    pause() {
      if (pausedAt !== null) return
      pausedAt = now()
      stopBusinessInterval()
      stopCustomerInterval()
      if (delayed && delayed.id !== null) {
        stopTimeout(delayed.id)
        delayed.id = null
      }
    },

    resume() {
      if (pausedAt === null) return
      const pauseDuration = Math.max(0, now() - pausedAt)
      if (business) business.targetEndTime += pauseDuration
      if (customer) customer.targetEndTime += pauseDuration
      if (delayed) delayed.targetTime += pauseDuration
      pausedAt = null
      restartBusinessInterval()
      restartCustomerInterval()
      armDelayed()
    },

    destroy() {
      stopBusinessInterval()
      stopCustomerInterval()
      if (delayed && delayed.id !== null) stopTimeout(delayed.id)
      business = null
      customer = null
      delayed = null
      pausedAt = null
    }
  }
}
