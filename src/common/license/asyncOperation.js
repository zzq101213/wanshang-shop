export const DEFAULT_LICENSE_OPERATION_TIMEOUT_MS = 5000

function normalizeTimeout(value) {
  const timeoutMs = Number(value)
  return Number.isFinite(timeoutMs) && timeoutMs > 0
    ? timeoutMs
    : DEFAULT_LICENSE_OPERATION_TIMEOUT_MS
}

export async function runAsyncOperation(operation, timeoutMs) {
  if (typeof operation !== 'function') {
    return { ok: false, error: new Error('async operation is required') }
  }

  let timer = null
  try {
    return await Promise.race([
      Promise.resolve()
        .then(operation)
        .then((value) => ({ ok: true, value }))
        .catch((error) => ({ ok: false, error })),
      new Promise((resolve) => {
        timer = setTimeout(
          () => resolve({ ok: false, timedOut: true }),
          normalizeTimeout(timeoutMs)
        )
      })
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}
