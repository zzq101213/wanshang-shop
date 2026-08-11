# Commercial License V2-A2 transport probe

This directory is an isolated Xiaomi Vela capability probe. It is not imported
by `src/` and does not change the stable Commercial B2 implementation.

Three separate probe packages check only these runtime facts:

- whether `@system.interconnect` loads and exposes the documented watch/phone
  connection object in the 336x480 Vela simulator;
- whether the documented `@system.bluetooth.ble` GATT client module loads in
  the same simulator (without starting discovery or changing radio state);
- whether native `@system.crypto.verify` accepts a complete RSA-SHA256 test
  signature. The disposable test private key is not stored in this repository.

Observed results are recorded in `probe-results.json`. Interconnect loads and
exposes `send`, but this simulator connection object has no `diagnosis` method
and there is no paired phone application. Native RSA-SHA256 accepts the valid
signature and rejects a tampered payload in 56 ms total. BLE remains blocked by
an unknown-feature warning and a failed runtime launch. None of these results
proves consumer phone-to-band delivery; a real companion and real-device test
are still required.

The probes are separated so a module-initialization stall cannot hide another
result. Build all three with:

```text
node tools/license-v2-transport-prototype/build-probe.mjs
```

## Proposed machine-transport token

`tokenCodec.mjs` is a Node-only format prototype. It uses a 9-byte fixed header
(`WSL2`, format, algorithm, key ID, product, entitlement) followed by the full
64-byte Ed25519 signature. The Device Code is already known by the band and is
used locally to reconstruct the canonical signed payload.

- Binary: 73 bytes.
- Base64url text: `WSL2.` plus 98 unpadded characters, 103 characters total.
- The format rejects truncated signatures and unknown metadata.

Run the codec check with:

```text
node tools/license-v2-transport-prototype/tokenCodec.test.mjs
```
