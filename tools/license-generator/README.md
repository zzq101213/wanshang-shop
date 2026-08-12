# Offline license generator

默认模式只用于内部开发包与既有固定向量。正式 Release 必须从仓库外提供独立的
`PRODUCTION_LICENSE_SECRET_V1` 文件；不得把该文件、内容或生成日志提交到仓库。

```powershell
node tools/license-generator/create-production-secret.mjs D:\secure\wrist-shop-license-v1.json
$env:WRIST_SHOP_LICENSE_SECRET_FILE = 'D:\secure\wrist-shop-license-v1.json'
node tools/license-generator/generate-license.mjs WS-XXXX-XXXX
```

同一份外部文件必须同时用于卖家 Generator 与正式 Release 构建。它只影响 Activation
Code，不参与 `DEVICE_CODE_V1`，因此不会改变已部署设备的 Device Code。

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
