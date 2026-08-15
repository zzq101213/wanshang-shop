import { LICENSE_MODE, isEntitlementDegraded } from './entitlement.js'

export const TRIAL_MAX_DAY = 3

export const GAMEPLAY_ENTRY = Object.freeze({
  BRIEFING: 'BRIEFING',
  STOCKING: 'STOCKING',
  BUSINESS: 'BUSINESS',
  BUSINESS_RESTART: 'BUSINESS_RESTART',
  SETTLEMENT: 'SETTLEMENT'
})

const GAMEPLAY_ENTRY_IDS = new Set([
  GAMEPLAY_ENTRY.BRIEFING,
  GAMEPLAY_ENTRY.STOCKING,
  GAMEPLAY_ENTRY.BUSINESS,
  GAMEPLAY_ENTRY.BUSINESS_RESTART,
  GAMEPLAY_ENTRY.SETTLEMENT
])

function isCanonicalGameDay(day) {
  return typeof day === 'number' && Number.isFinite(day) && Number.isInteger(day) && day >= 1
}

export function canPlayDay(day, entitlement) {
  if (!isCanonicalGameDay(day)) return false
  if (entitlement && entitlement.mode === LICENSE_MODE.FULL) return true
  return day <= TRIAL_MAX_DAY
}

export function requiresFullLicenseForSave(state, entitlement) {
  return Boolean(state) && !canPlayDay(state.day, entitlement)
}

export function requiresEntitlementConfirmationForSave(state, entitlement) {
  return Boolean(
    state &&
    isCanonicalGameDay(state.day) &&
    state.day > TRIAL_MAX_DAY &&
    isEntitlementDegraded(entitlement)
  )
}

export function canContinueAfterSettlement(state, entitlement) {
  if (!state || !isCanonicalGameDay(state.day)) return false
  return canPlayDay(state.day + 1, entitlement)
}

export function guardCommercialGameplayEntry(input) {
  const context = input || {}
  if (!GAMEPLAY_ENTRY_IDS.has(context.entryId)) {
    return {
      allowed: false,
      code: 'INVALID_GAMEPLAY_ENTRY'
    }
  }

  if (requiresEntitlementConfirmationForSave(context.state, context.entitlement)) {
    if (typeof context.onUnconfirmed === 'function') context.onUnconfirmed()
    return {
      allowed: false,
      entryId: context.entryId,
      code: 'LICENSE_STATUS_UNCONFIRMED'
    }
  }

  if (!requiresFullLicenseForSave(context.state, context.entitlement)) {
    return {
      allowed: true,
      entryId: context.entryId
    }
  }

  if (typeof context.onBlocked === 'function') context.onBlocked()
  return {
    allowed: false,
    entryId: context.entryId,
    code: 'FULL_LICENSE_REQUIRED'
  }
}
