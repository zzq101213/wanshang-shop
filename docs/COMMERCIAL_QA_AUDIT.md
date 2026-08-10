# Parallel Commercial QA Audit

Audit base: `85be297be7892cdd2a8ce9adea33ed43ae4cb4b6` on the isolated `commercial-qa-tools` branch. Production source is read-only for this audit.

## License safety cases

All 15 requested behavioral gates pass in the current implementation and dedicated tests:

| # | Gate | Result |
|---:|---|---|
| 1 | Device-code domain is `DEVICE_CODE_V1` | PASS |
| 2 | License domain is `LICENSE_PERMANENT_FULL_V1` | PASS |
| 3 | Version domain is `WRIST_SHOP_FULL_V1` | PASS |
| 4 | Permanent license does not depend on `1.3.20`, Build44, or versionCode | PASS |
| 5 | Correct device and activation pair | PASS |
| 6 | Wrong device | FAIL CLOSED |
| 7 | One-symbol mutation | FAIL CLOSED |
| 8 | Illegal/ambiguous characters | FAIL CLOSED |
| 9 | Empty input | FAIL CLOSED |
| 10 | Corrupt or tampered license storage | FAIL CLOSED |
| 11 | Writing only `activated: true` | FAIL CLOSED |
| 12 | Wrong backend ID | FAIL CLOSED |
| 13 | Wrong license type | FAIL CLOSED |
| 14 | Wrong version domain | FAIL CLOSED |
| 15 | Corrupt checksum | FAIL CLOSED |

Primary evidence: `tests/licenseAlgorithm.test.js`, `tests/licenseManager.test.js`, `tests/licenseSecurityAudit.test.js`, and `tests/licenseRecordTampering.test.js`.

## Malformed-input contract

Case changes, surrounding/embedded whitespace, missing hyphens, and extra hyphens are accepted normalization variants. This is the pre-existing documented compatibility contract, not a bypass: all variants canonicalize to the same code before verification.

Unicode lookalikes, zero-width prefix data, excessive length, very short values, prefix/suffix garbage, two concatenated codes, invalid symbols, `null`, `undefined`, numbers, objects, arrays, booleans, symbols, and bigints return structured failure without throwing. A valid activation code with one changed symbol fails.

Evidence: `tests/licenseSecurityAudit.test.js`.

## Seller CLI and batch generation

The legacy command remains compatible. New seller-only modes are:

```text
node tools/license-generator/generate-license.mjs --verify <deviceCode> <activationCode>
node tools/license-generator/generate-license.mjs --json <deviceCode>
node tools/license-generator/generate-license.mjs --batch <devices.txt> <licenses.csv>
```

`--verify` prints only `VALID` or `INVALID`. JSON uses an explicit four-field allowlist. Batch output preserves order and duplicates, canonicalizes codes, is deterministic, accepts BOM/CRLF, and validates every line before writing. Any invalid or blank line produces `ERROR line N` and leaves the output untouched.

Seller inputs and generated CSV files must remain outside the repository.

## Seller-tool and RPK audit

Build packaging compiles from `src/`. The seller CLI, seller README, test vectors, QA scripts, and batch logic are outside `src/`; no production source imports or names them.

The two existing pre-B2 artifacts (`com.hunoi.wristshop.debug.1.3.20.rpk` and its `dist-commercial-dev` alias) are both 764,296 bytes and byte-identical, with SHA-256 `38258097f96534c449188b72ee84689f06066270eccdb8f051538c7b89f7a0ae`. Their internal manifest is package `com.hunoi.wristshop`, version `1.3.20`, versionCode `44`, with the diagnostic entry. Build metadata does not contain a source commit, so the filename is not sufficient provenance.

Current artifact verdict:

- `SELLER-TOOL LEAKAGE AUDIT: PASS`
- `RPK CONTENT AUDIT: FAIL`

Release blockers found in the existing artifact:

- `pages/device-diagnostic` is packaged and is the entry.
- The visible `COMMERCIAL DEV ONLY` marker is packaged.
- `clearActivationForDev` is compiled into the bundle.

No new RPK was built. Re-run `tools/commercial-qa/audit-rpk.mjs` against the exact post-B2 release candidate.

## Secret/material classification

Device-verifier material required by the current symmetric offline design:

- Device-code/license/version domains.
- Code normalization, checksums, HMAC verification, and the symmetric verifier material used to reproduce the expected activation code.
- The production verification backend and its activation derivation function.

Seller-only material that must never enter the RPK:

- Node seller CLI entry point and CLI parsing.
- JSON/CSV seller workflows and batch file handling.
- Seller README, test vectors, QA tooling, and seller input/output files.

The first category is not evidence that the seller CLI leaked. It is also not tamper-proof: because the current device verifier contains symmetric derivation material, an extractor can reproduce valid activation codes. No “unbreakable” claim is made. A public-key design is the appropriate future hardening path.

## License/game-save isolation

The storage keys are independent. Tests confirm:

- Clearing game save preserves the license.
- Clearing license preserves game save.
- Corrupt game save preserves a valid license.
- Corrupt license preserves game save.
- License write failure does not modify game save.

Evidence: `tests/licenseStorageIsolation.test.js` and existing manager/save tests. No M3 save schema change was made.

## Release-time development removal list

Do not remove these on the QA branch while B2 is active. Before release, the production owner must address:

1. `src/manifest.json`: replace the diagnostic entry and remove the diagnostic page from packaged routes.
2. `src/pages/device-diagnostic/index.ux`: remove the page and `COMMERCIAL DEV ONLY` marker from the release bundle.
3. `src/common/license/licenseManager.js`: remove or compile-exclude `clearActivationForDev`; prove `allowDevReset` is unreachable.
4. `tests/commercialDeviceBinding.test.js`: replace the assertion that currently requires the diagnostic entry with a release-manifest assertion.
5. Reconfirm no `devMode`, debug route, or test route. None were found at this base.
6. Keep debug disabled and 45-second business duration; review production `logLevel`.

## Future public-key backend coupling

Reusable seams already exist: startup/UI consume license status, storage has a separate shell and backend metadata, and the manager accepts a verification backend option.

The replacement is not currently backend-only. Technical debt to resolve in a future version:

- `licenseManager` directly uses the seed activation-code normalizer during activation.
- Verification and device-code calls assume synchronous backend methods.
- Successful verification assumes a seed-shaped result containing `deviceCode`.
- There is no trusted backend registry or migration policy for existing stored licenses.
- The current seller CLI imports the production symmetric backend; a public-key signer must instead keep the private key exclusively in the seller environment.

Activation UI, startup gate, storage shell, and the seller/user interaction can remain conceptually stable, but the backend contract and record migration need a deliberate versioned change. No RSA/ECDSA implementation or production refactor is included in this QA branch.
