export const LICENSE_MODE = Object.freeze({
  TRIAL: 'TRIAL',
  FULL: 'FULL'
})

export const LICENSE_RESULT_STATE = Object.freeze({
  FULL: 'FULL',
  TRIAL_CONFIRMED: 'TRIAL_CONFIRMED',
  TRIAL_DEGRADED: 'TRIAL_DEGRADED'
})

export function createTrialEntitlement(
  code = 'LICENSE_NOT_ACTIVATED',
  resultState = LICENSE_RESULT_STATE.TRIAL_CONFIRMED
) {
  return {
    ok: true,
    mode: LICENSE_MODE.TRIAL,
    activated: false,
    code,
    resultState
  }
}

export function createDegradedTrialEntitlement(code) {
  return createTrialEntitlement(
    code || 'LICENSE_ENTITLEMENT_UNAVAILABLE',
    LICENSE_RESULT_STATE.TRIAL_DEGRADED
  )
}

export function isEntitlementDegraded(entitlement) {
  return Boolean(
    entitlement &&
    entitlement.mode === LICENSE_MODE.TRIAL &&
    entitlement.resultState === LICENSE_RESULT_STATE.TRIAL_DEGRADED
  )
}

export function createFullEntitlement(record) {
  return {
    ok: true,
    mode: LICENSE_MODE.FULL,
    activated: true,
    code: 'LICENSE_ACTIVE',
    resultState: LICENSE_RESULT_STATE.FULL,
    deviceCode: record.deviceCode,
    licenseType: record.licenseType,
    versionDomain: record.versionDomain,
    backendId: record.backendId
  }
}
