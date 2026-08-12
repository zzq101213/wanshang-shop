export const ROUTES = Object.freeze({
  HOME: '/pages/home',
  BRIEFING: '/pages/briefing',
  STOCK: '/pages/stock',
  BUSINESS: '/pages/business',
  SETTLEMENT: '/pages/settlement',
  ENDING: '/pages/ending',
  RULES: '/pages/rules',
  SETTINGS: '/pages/settings',
  FULL_VERSION_INFO: '/pages/full-version-info',
  DEVICE_DIAGNOSTIC: '/pages/device-diagnostic',
  ACTIVATION: '/pages/activation',
  TRIAL_GATE: '/pages/trial-gate'
})

export function getRouteForPhase(phase) {
  const routes = {
    DAILY_BRIEFING: ROUTES.BRIEFING,
    STOCKING: ROUTES.STOCK,
    BUSINESS_RESTART: ROUTES.BUSINESS,
    BUSINESS: ROUTES.BUSINESS,
    SETTLEMENT: ROUTES.SETTLEMENT,
    ENDING: ROUTES.ENDING
  }
  return routes[phase] || ROUTES.HOME
}
