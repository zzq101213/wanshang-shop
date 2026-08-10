export function clamp(value, min, max) {
  const safeValue = Number(value)
  if (!Number.isFinite(safeValue)) return min
  return Math.min(max, Math.max(min, safeValue))
}
