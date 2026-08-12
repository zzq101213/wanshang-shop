import { LICENSE_MODE } from './entitlement.js'

export const TRIAL_MAX_DAY = 3

export function canPlayDay(day, entitlement) {
  if (entitlement && entitlement.mode === LICENSE_MODE.FULL) return true
  const normalizedDay = Math.max(1, Math.floor(Number(day) || 1))
  return normalizedDay <= TRIAL_MAX_DAY
}

export function requiresFullLicenseForSave(state, entitlement) {
  return Boolean(state) && !canPlayDay(state.day, entitlement)
}

export function canContinueAfterSettlement(state, entitlement) {
  if (!state) return false
  return canPlayDay((Number(state.day) || 1) + 1, entitlement)
}
