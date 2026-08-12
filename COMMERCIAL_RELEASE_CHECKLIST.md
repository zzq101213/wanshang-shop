# Commercial Release Checklist

Scope: Phase B2 commercial release only. This checklist does not authorize M4 work.

## Frozen references

- Expected M3 commit: `4fdd2d6a6fcf54b570f8bfbe7209e8ad55650604`
- Expected M3 tag: `m3-game-only-final-1.3.20-build44`
- Expected M3 RPK SHA-256: `EF8E7EADB6EAFD738BB069EFEB45B2563F5D1FAED39FF158212279984BFA6612`
- Commercial QA base: `85be297be7892cdd2a8ce9adea33ed43ae4cb4b6`
- Note: the expected M3 commit exists locally, but the expected tag ref is absent from this repository clone. Verify/import the tag before release.

## Source and tests

- [ ] The M3 tag exists and points to the expected frozen commit.
- [ ] The final commercial commit is recorded and contains the reviewed B2 changes.
- [ ] License algorithm, manager, tamper, malformed-input, and storage-isolation tests pass.
- [ ] Startup gate tests pass with no game-save field able to bypass activation.
- [ ] Startup CommonJS/bundle validation passes.
- [ ] Debug configuration is disabled and business duration is 45 seconds.
- [ ] The 336×480 simulator flow passes activation, cold start, resume, restart, and normal gameplay entry.

## Device binding and activation

- [ ] The 25-row B1 device sheet is complete; no result is fabricated or inferred.
- [ ] `device-binding-report.mjs` prints `DEVICE BINDING VERIFIED` for the final device/RPK pair.
- [ ] The real device code is stable across 10 cold boots and 5 runs of each restart/resume case.
- [ ] A seller-generated activation code verifies and activates on the bound device.
- [ ] Activation persists after app restart and band restart.
- [ ] Recorded timings for `getDeviceCode`, verify, and activate are finite and non-negative.

## RPK release gate

- [x] `SYMMETRIC DRM RISK: ACCEPTED FOR V1` is recorded as an architectural decision, not an implementation P0.
- [ ] `SELLER TOOL LEAK: MUST PASS` for the exact release artifact.

- [ ] Audit the exact release candidate, not a filename alias or a stale debug artifact.
- [ ] `audit-rpk.mjs` prints `SELLER-TOOL LEAKAGE AUDIT: PASS`.
- [ ] `audit-rpk.mjs` prints `RPK CONTENT AUDIT: PASS`.
- [ ] `pages/device-diagnostic` is neither the entry nor a packaged page.
- [ ] `COMMERCIAL DEV ONLY` and all Device Diagnostic UI are absent.
- [ ] `clearActivationForDev` and `allowDevReset` are removed or compile-excluded and unreachable.
- [ ] No `devMode`, debug route, test route, temporary diagnostic marker, or seller workflow is packaged.
- [ ] `tools/`, `tests/`, seller docs, test vectors, `devices.txt`, and `licenses.csv` are absent.
- [ ] The internal manifest has the intended package, version, versionCode, route, and signing identity.
- [ ] The production logging policy is reviewed; temporary `logLevel: log` is not retained unintentionally.
- [ ] A repository-external `PRODUCTION_LICENSE_SECRET_V1` file is supplied to both the seller generator and Release build; its contents are absent from source, docs, logs, and reports.
- [ ] `DEVICE_CODE_V1` fixed vectors remain unchanged after the License activation secret is replaced.
- [ ] Final RPK size and SHA-256 are recorded together with the exact source commit.

## Final manual acceptance

- [ ] Activation UI and startup gate pass on the 336×480 simulator.
- [ ] Cold boot, foreground resume, app restart, and band restart pass on Smart Band 10 Pro.
- [ ] License persistence and game-save persistence remain independent.
- [ ] No new “final commercial RPK” was produced from a stale pre-B2 branch.
- [ ] Release owner signs off after all unchecked items above are complete.

## Signing material

- [ ] Provide the production RPK private key and certificate as either `sign/private.pem` + `sign/certificate.pem` or the legacy `sign/release/private.pem` + `sign/release/certificate.pem` pair.
- [ ] Do not use the toolkit development certificate as a production-store signature.
- [ ] Keep RPK/App signing material separate from `PRODUCTION_LICENSE_SECRET_V1`.
