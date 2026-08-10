# Offline license generator

Seller-only Node.js CLI. It is outside `src/` and is not included in the RPK.

```text
node tools/license-generator/generate-license.mjs WS-XXXX-XXXX
```

The output is a 12-character activation code grouped as `XXXX-XXXX-XXXX`.
Device and activation codes ignore spaces, hyphens, and letter case.

Verify a device/code pair locally:

```text
node tools/license-generator/generate-license.mjs --verify WS-XXXX-XXXX XXXX-XXXX-XXXX
```

The command prints only `VALID` or `INVALID`. A valid pair exits with code 0;
an invalid pair exits with code 1; invalid CLI usage exits with code 2.

Generate a machine-readable record:

```text
node tools/license-generator/generate-license.mjs --json WS-XXXX-XXXX
```

The JSON output contains only `deviceCode`, `licenseType`, `versionDomain`, and
`activationCode`. It never includes private seed or internal key material.

Generate a CSV in input order, with one device code per input line:

```text
node tools/license-generator/generate-license.mjs --batch devices.txt licenses.csv
```

The CSV columns are `deviceCode,licenseType,activationCode`. Duplicate device
codes are preserved and deterministically receive the same activation code.
The tool accepts UTF-8 BOM and CRLF. Blank or invalid lines are reported as
`ERROR line N: ...`; the command exits with code 1 and does not create, overwrite,
or partially write the output file when any input line is invalid.

Keep real seller input/output files outside the repository. This tool and its
documents are seller-only assets and must never be copied under `src/` or into an
RPK.
