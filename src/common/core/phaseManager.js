import { ERROR_CODES } from '../../constants/errorCodes.js'

export const PHASE_TRANSITIONS = Object.freeze({
  BOOT: ['HOME'],
  HOME: ['DAY_PREPARE', 'DAILY_BRIEFING', 'STOCKING', 'BUSINESS_RESTART', 'SETTLEMENT', 'ENDING'],
  DAY_PREPARE: ['DAILY_BRIEFING'],
  DAILY_BRIEFING: ['STOCKING', 'HOME'],
  STOCKING: ['BUSINESS', 'HOME'],
  BUSINESS_RESTART: ['BUSINESS', 'HOME'],
  BUSINESS: ['SETTLEMENT', 'ENDING'],
  SETTLEMENT: ['DAY_PREPARE', 'ENDING', 'HOME'],
  ENDING: ['HOME', 'DAY_PREPARE']
})

export function canTransition(currentPhase, nextPhase) {
  const allowed = PHASE_TRANSITIONS[currentPhase] || []
  return allowed.includes(nextPhase)
}

export function advancePhase(gameState, nextPhase) {
  if (!gameState || !canTransition(gameState.phase, nextPhase)) {
    return {
      ok: false,
      code: ERROR_CODES.INVALID_PHASE,
      message: `不允许从${gameState ? gameState.phase : '未知阶段'}进入${nextPhase}`
    }
  }

  return {
    ok: true,
    state: { ...gameState, phase: nextPhase }
  }
}
