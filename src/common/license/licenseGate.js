export const LICENSE_DESTINATIONS = Object.freeze({
  HOME: 'HOME',
  ACTIVATION: 'ACTIVATION'
})

export function resolveLicenseDestination(status) {
  return status && status.ok === true && status.activated === true
    ? LICENSE_DESTINATIONS.HOME
    : LICENSE_DESTINATIONS.ACTIVATION
}
