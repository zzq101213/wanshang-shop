# Commercial License V2-A2 offline transport feasibility

Status: **OFFLINE PUBLIC-KEY UX BLOCKED / V2-B NOT READY**

Scope is limited to documentation, local SDK/toolkit inspection, a Node token
format prototype, and three isolated Vela probe packages. Production `src/`,
M3 GAME-ONLY, and the stable Commercial B2 backend are unchanged.

## 1. Actual data-transfer capabilities

| Candidate | Evidence-backed capability | Current product verdict |
|---|---|---|
| `@system.interconnect` | Documented bidirectional watch-app/phone-app channel. Watch sends an Object with `send`; phone data arrives through `onmessage`; `diagnosis` reports connection state. | Best architectural candidate, but not consumer-ready. The simulator loads the module and exposes `send`, but its connection object lacks `diagnosis`; no phone peer or phone-side SDK was available for a round trip. Xiaomi's FAQ routes third-party integration through business coordination. |
| `@system.bluetooth.ble` | Documented BLE GATT client API. A phone could theoretically act as a GATT server. | Not a ready companion channel. Toolkit 2.0.5 warns that the manifest feature is unknown and the simulator cannot render the probe. It would still require a phone app, pairing, permissions, framing, retransmission, and real-device validation. |
| `@system.file` | Local file metadata and file operations using application URIs. | No user file picker, phone import, or consumer handoff mechanism was found. Local file access is not transport. |
| QR/barcode | Vela provides QR and barcode display components. | Display/generation only. No scan API was found; the configured target simulator has no front or back camera. It can help a phone capture the Device Code, but cannot deliver a token from phone to band. |
| AIoT IDE / ADB | Can build, install, start, and debug RPKs on development devices. | Development-only. It is not a consumer activation mechanism and must not be presented as one. |

## 2. Evidence locations

VelaDev's installed documentation index returned these source documents:

- `/home/WaiJade/Documents/vela/vela-dev-skill/docs/docs/en/features/network/interconnect.md`
  — `instance`, `send({data:Object})`, `onmessage`, `diagnosis`, and errors 204/1006.
- `/home/WaiJade/Documents/vela/vela-dev-skill/docs/docs/en/guide/best-practice/start.md`
  — explicitly describes communication between a watch app and a phone app.
- `/home/WaiJade/Documents/vela/vela-dev-skill/docs/docs/en/guide/other/faq.md`
  — Mi Fitness third-party use is currently provided through business-group coordination.
- `/home/WaiJade/Documents/vela/vela-dev-skill/docs/docs/en/features/system/bluetooth.md`
  — `@system.bluetooth.ble` and GATT client/scanning APIs.
- `/home/WaiJade/Documents/vela/vela-dev-skill/docs/docs/en/features/data/file.md`
  — local URI-based file operations; no consumer picker/import flow.
- `/home/WaiJade/Documents/vela/vela-dev-skill/docs/docs/en/components/basic/qrcode.md`
  and `components/basic/barcode.md` — generation/display components.
- `/home/WaiJade/Documents/vela/vela-dev-skill/docs/docs/en/features/security/crypto.md`
  — native signature verification lists RSA-MD5/SHA1/SHA256/SHA512 only.

Local implementation evidence:

- `node_modules/@aiot-toolkit/parser/lib/ux/config/FeatureConfig.js` accepts
  `system.interconnect`, `system.bluetooth`, `system.file`, and `system.crypto`;
  this is parser acceptance, not runtime proof.
- `C:/Users/Administrator/.vela/vvd/Vela_WristShop_Band10Pro_336x480.vvd/config.ini`
  identifies the 336x480 band image and declares both cameras `None`.
- `tools/license-v2-transport-prototype/probe-results.json` records the separated
  simulator results. Interconnect reaches `MODULE_OK` with `send yes` but no
  `diagnosis`; native RSA passes a valid and tampered pair; BLE remains blocked.
- `tools/license-v2-transport-prototype/interconnect-result.png` and
  `crypto-result.png` are the captured 336x480 runtime evidence.

## 3. Consumer phone-to-band channel verdict

The Vela documentation describes the required architecture, but the current
project environment does not yet contain a verified consumer channel. The
missing evidence is a supported phone-side companion interface, delivery access
through Mi Fitness or another approved companion, a Smart Band 10 Pro receive
test, and a documented or measured payload limit.

`interconnect` should be the first route to validate with Xiaomi. Raw BLE is a
higher-complexity fallback, not an equivalent ready-made channel.

## 4. Token carrying capacity

The proposed Ed25519 transport token is 73 bytes in binary:

| Bytes | Field |
|---:|---|
| 4 | ASCII magic `WSL2` |
| 1 | transport format version |
| 1 | signature algorithm ID |
| 1 | public-key ID for rotation |
| 1 | product ID |
| 1 | entitlement/license type ID |
| 64 | complete Ed25519 signature |

The unpadded Base64url representation is `WSL2.` plus 98 characters, 103
characters total. The band already knows its Device Code and reconstructs the
canonical payload locally, so the Device Code is not duplicated in the token.

The interconnect API accepts an Object and should easily fit a roughly 100-byte
token, but its documentation does not publish a maximum payload. Capacity is
therefore plausible, not proven. A real-device gate must round-trip at least
128, 256, and 512 byte messages and confirm exact byte equality.

If the protocol later changes to native RSA-2048, the same header plus a
256-byte signature would be 265 binary bytes or 359 Base64url characters with
the `WSL2.` prefix. This is still suitable for machine transport, not manual
entry.

## 5. Companion and network requirements

- Interconnect: requires an approved phone companion or Mi Fitness integration.
- Raw BLE: requires a custom phone app acting as the peer/GATT server.
- Internet: not required for the final phone-to-band hop or verification. The
  seller can put the token on the phone by local QR scan, local file, USB, or
  other offline transfer. Internet may be offered for convenience but is not a
  cryptographic requirement.

## 6. Verifier result

No new Ed25519 runtime path was found. Native `@system.crypto.verify` documents
RSA signatures only, not Ed25519.

A new alternate public-key path did pass the simulator: RSA-SHA256 accepted the
valid fixed signature, rejected the same signature against a tampered payload,
returned booleans, and completed both operations in 56 ms total. This proves a
usable simulator primitive, not Smart Band 10 Pro firmware support. A real-device
probe, key-format check, release availability check, RSA key-size policy, and
bundle audit remain mandatory.

Native RSA is a possible alternate V2 protocol, not an Ed25519 implementation.
It increases the signature from 64 to 256 bytes at RSA-2048 and requires a new
protocol/security review. No production change should be made from this evidence.

## 7. Target user flow if interconnect becomes available

1. Band displays stable Device Code `WS-RE33-BVFD`.
2. Seller PC signs the immutable canonical payload with the seller-only private key.
3. Seller outputs the complete `WSL2.<base64url>` machine token.
4. User moves the token to the approved phone companion; a phone scanning a QR
   displayed by the seller PC is a convenient fully offline option.
5. Phone sends the token to the paired band through interconnect.
6. Band validates header/key ID, reconstructs the payload using its local Device
   Code, verifies the complete signature with the pinned public key, persists,
   reads back, reverifies, and enters HOME.

The Device Code remains `WS-RE33-BVFD`. In the V2 design its derivation is
independent of the seller signature private key; the signing key never
participates in Device Code generation.

## 8. Complexity estimate

- Xiaomi companion-side access and real-device interconnect spike: external
  dependency; elapsed time cannot be committed until access is granted.
- Band receiver, framing, validation, persistence integration: about 3–5 dev days
  after a working channel and verifier exist.
- Native RSA protocol/tooling review, fixed vectors, key rotation, and real-device
  verification: about 3–5 dev days before integration work.
- Companion UX and transport handling: about 1–3 weeks depending on Xiaomi SDK
  and distribution path.
- Reconnect, duplicate delivery, corruption, wrong-device, upgrade, and real-device
  acceptance: about 1–2 weeks.
- Raw BLE alternative: at least 4–8 weeks and materially higher maintenance.

These estimates exclude an Ed25519 verifier implementation. Choosing native RSA
would be a protocol decision, not a drop-in verifier swap.

## 9. Fallback commercial strategies

### Current 12-character symmetric offline seed

Security provides device binding, deters ordinary copying, and raises casual
sharing cost. It is not strong DRM: symmetric verifier material exists in the
client and can be extracted to reproduce valid activation codes.

Remaining release gates are operational, not another symmetric-code redesign:

- complete Device Code stability on real hardware (cold start x10, foreground
  x5, app restart x5, band restart x5);
- run the full seller-code -> activation -> persistence -> restart loop;
- verify M3 GAME-ONLY -> Commercial overlay installation preserves coins,
  inventory, storeExp, shopLevel, upgrades, and currentDay;
- build the exact release RPK, remove/compile-exclude DEV diagnostic/reset paths,
  audit its contents and signing, then repeat the release startup gate.

### Online activation

A server retains signing/authorization secrets, supports revocation, telemetry,
rate limits, and device/license recovery. Costs include backend development,
TLS/key operations, hosting, monitoring, privacy/compliance, uptime support, and
ongoing incident response. First activation needs connectivity (directly or via
a phone companion); later play can remain offline with a signed cached grant.

## 10. Decision matrix

| Criterion | A. Ed25519 + offline transfer | B. 12-char symmetric offline seed | C. Online activation |
|---|---|---|---|
| Security | GOOD | POOR | GOOD |
| User experience | GOOD if companion works; currently BLOCKED | GOOD | ACCEPTABLE |
| Vela feasibility | BLOCKED | GOOD | ACCEPTABLE |
| Implementation effort | POOR | GOOD | POOR |
| Maintenance | ACCEPTABLE after platform approval | GOOD | POOR |
| Offline capability | GOOD | GOOD | POOR for first activation |
| Time to release | BLOCKED | ACCEPTABLE | POOR |

## 11. Recommendation and gate

For the current release, retain stable Commercial B2 and make an explicit
business choice: ship the symmetric scheme with its weak-DRM disclosure after
closing the remaining release gates, or delay release for public-key hardening.

For public-key V2, contact Xiaomi for supported phone-companion/interconnect
access and run a real Smart Band 10 Pro 128/256/512-byte round-trip probe before
any production work. In parallel, request approval to evaluate a protocol pivot
from Ed25519 to native RSA-SHA256, then reproduce the valid/tampered 56 ms
simulator result on the exact real device and release firmware.

**OFFLINE PUBLIC-KEY UX BLOCKED. V2-B NOT READY.**
