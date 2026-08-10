import { ERROR_CODES } from '../../constants/errorCodes.js'

export function nextSeed(seed) {
  return (seed * 1664525 + 1013904223) >>> 0
}

export function create(seed) {
  const numericSeed = Number(seed)
  if (!Number.isFinite(numericSeed)) {
    return {
      ok: false,
      code: ERROR_CODES.INVALID_RANDOM_SEED,
      message: '随机种子无效'
    }
  }

  let currentSeed = numericSeed >>> 0

  const api = {
    ok: true,
    next() {
      currentSeed = nextSeed(currentSeed)
      return currentSeed / 4294967296
    },
    nextInt(min, max) {
      const safeMin = Math.ceil(Number(min))
      const safeMax = Math.floor(Number(max))
      if (!Number.isFinite(safeMin) || !Number.isFinite(safeMax) || safeMax < safeMin) {
        return safeMin
      }
      return Math.floor(api.next() * (safeMax - safeMin + 1)) + safeMin
    },
    pick(list) {
      if (!Array.isArray(list) || list.length === 0) return undefined
      return list[api.nextInt(0, list.length - 1)]
    },
    weightedPick(items) {
      if (!Array.isArray(items)) {
        return { ok: false, code: ERROR_CODES.INVALID_WEIGHT_POOL, message: '权重池无效' }
      }
      const normalized = items.map((item) => ({
        value: item && item.value,
        weight: Math.max(0, Number(item && item.weight) || 0)
      }))
      const total = normalized.reduce((sum, item) => sum + item.weight, 0)
      if (!(total > 0) || !Number.isFinite(total)) {
        return { ok: false, code: ERROR_CODES.INVALID_WEIGHT_POOL, message: '权重池没有可选项' }
      }
      let cursor = api.next() * total
      for (const item of normalized) {
        if (item.weight <= 0) continue
        cursor -= item.weight
        if (cursor < 0) return { ok: true, value: item.value }
      }
      const fallback = normalized.filter((item) => item.weight > 0)
      return { ok: true, value: fallback[fallback.length - 1].value }
    },
    getSeed() {
      return currentSeed >>> 0
    }
  }

  return api
}
