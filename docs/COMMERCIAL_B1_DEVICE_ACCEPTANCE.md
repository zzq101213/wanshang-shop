# Commercial B1 Device Acceptance

Expected initial device code: `WS-RE33-BVFD`.

Record before testing: source commit, RPK SHA-256, band model, firmware, date, and operator. Do not infer or prefill any real-device result.

Use the 25-row sheet at `tools/commercial-qa/device-binding-template.csv`:

- Cold Boot: runs 1–10
- Foreground Resume: runs 1–5
- App Restart: runs 1–5
- Band Restart: runs 1–5

For every row, record the observed device code, `PASS`/`FAIL`, and measured milliseconds for `getDeviceCode`, verify, and activate. Copy the template outside the repository before entering seller or device records.

Run the automatic verdict against the completed copy:

```text
node tools/commercial-qa/device-binding-report.mjs <results.csv> WS-RE33-BVFD
```

The gate is fail-closed:

- Exactly 25 complete `PASS` rows, all with `WS-RE33-BVFD` and valid timings: `DEVICE BINDING VERIFIED`.
- Any changed code, failed/missing/duplicate row, or missing timing: `DEVICE BINDING FAIL`.

An unfilled template is not a device result and must never be reported as a pass.
