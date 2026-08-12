export const LICENSE_MODE = Object.freeze({
  TRIAL: 'TRIAL',
  FULL: 'FULL'
})

export function createTrialEntitlement(code = 'LICENSE_NOT_ACTIVATED') {
  return {
    ok: true,
    mode: LICENSE_MODE.TRIAL,
    activated: false,
    code
  }
}

export function createFullEntitlement(record) {
  return {
    ok: true,
    mode: LICENSE_MODE.FULL,
    activated: true,
    code: 'LICENSE_ACTIVE',
    deviceCode: record.deviceCode,
    licenseType: record.licenseType,
    versionDomain: record.versionDomain,
    backendId: record.backendId
  }
}
