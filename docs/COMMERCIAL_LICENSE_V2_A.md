# Commercial License Backend V2-A audit

Status: **PROTOCOL PROTOTYPE PASS / VELA VERIFIER BLOCKED**

Scope is isolated to `tools/license-v2-prototype` and its tests. Production
`src` still uses the accepted B2 backend and UI; V2-A does not replace it.

1. **Algorithm and reason** — Select Ed25519 for the V2 protocol. It provides
   deterministic 64-byte signatures, 32-byte public keys, approximately
   128-bit security, and a simpler verification construction than a DER-encoded
   P-256 signature. P-256 has no proven native Vela API and its pure-JS options
   have the same BigInt/size risks.
2. **Vela implementation** — No built-in Vela WebCrypto, Ed25519, P-256, or
   `system.crypto` API was found in the installed SDK. TweetNaCl full-package
   probes stalled; Noble compiled but failed at runtime and contains BigInt.
   V2-B therefore requires an audited verifier-only, no-BigInt implementation.
3. **Third-party code** — TweetNaCl.js 1.0.3 (public domain/Unlicense) and Noble
   Ed25519 3.1.0 + Noble Hashes 2.3.0 (MIT) were evaluated. None is approved for
   release bundling as-is. Notices are in `THIRD_PARTY_NOTICES.md`.
4. **Verifier bundle increment** — Isolated 336x480 debug probe baseline was
   70,723 bytes. Noble verifier probe was 82,265 bytes: +11,542 bytes. Earlier
   rejected probes measured +14,907 bytes (`nacl-fast.js`) and +10,031 bytes
   (`nacl.js`). These are prototype figures, not a verifier-only release budget.
5. **Simulator verify timing** — No valid verification timing is reportable.
   TweetNaCl did not finish the probe in the observation window. Noble spent
   about 10 seconds creating modules, then failed with `TypeError: not a
   function`; its built page contains `BigInt`. Treat performance as FAIL, not
   zero or unknown-success.
6. **Canonical payload** — Exact ASCII/UTF-8 bytes, no JSON or locale rules:
   `WRIST_SHOP_LICENSE_V2|WRIST_SHOP_FULL_V1|PERMANENT_FULL|WS-XXXX-XXXX`.
   Field order and separators are immutable. The Device Code is normalized and
   checksum-validated before serialization.
7. **Key isolation** — Device code contains only a pinned 32-byte public key.
   Seller private key must never enter `src`, tests, build output, RPK, logs, or
   fixed vectors. The committed vectors contain a disposable public key and
   signatures only.
8. **Seller private-key loading** — Node seller prototype reads an external
   PKCS#8 Ed25519 PEM from `WRIST_SHOP_LICENSE_PRIVATE_KEY_PATH`. Missing,
   unreadable, malformed, or non-Ed25519 keys fail closed. There is no fallback
   key and the CLI never prints the key.
9. **Device Code change** — No. `WS-RE33-BVFD` remains unchanged. V2-B should
   split/rename the current device-code material so it is not confused with a
   license signing secret, while preserving its exact derivation. It remains
   identifier obfuscation, not an authorization security boundary.
10. **Recommended Activation Code length** — 106 base-29 symbols for the full
    64-byte Ed25519 signature; formatted in 4-character groups it displays as
    27 groups (132 characters including 26 separators).
11. **Security bits** — Ed25519 targets about 128-bit forgery security. The
    encoding carries all 512 signature bits. The current 12-symbol base-29 code
    has only `12 * log2(29) = 58.30` bits of total capacity and cannot encode a
    standards-compatible Ed25519 signature.
12. **Input UX plan** — Do not change UI in V2-A. If band-only entry is retained,
    use nine guarded pages: eight pages of 12 symbols and a last page of 10,
    with 4-symbol visual groups, page progress, back/delete, and final signature
    validation. Preferred commercial UX is an approved offline companion-device
    transfer because manual entry of 106 symbols is error-prone.
13. **Storage/backend migration** — Add `wrist_shop_license_v2`, schema version 2,
    and backend ID `PUBLIC-KEY-ED25519-V2`. Release must ignore/fail closed on
    V1 symmetric records; the old 12-character code remains DEV-only and cannot
    auto-migrate. Game save is untouched. A valid V2 activation is persisted,
    read back, and reverified through the existing B2 transaction flow.
14. **Release Gate additions** — Require the V2 backend ID and pinned public-key
    fingerprint; reject legacy HMAC backend reachability, seller paths, PEM
    private keys, private-key environment names, signing/keygen/from-seed APIs,
    and generator functions in the release RPK. Verify that only verifier code
    is reachable, then rerun wrong-device, tamper, storage, timeout, race,
    CommonJS, size, and signed-RPK gates.
15. **Ready for V2-B?** — **NO.** Protocol, codec, seller key loading, Node
    interoperability, and failure vectors pass. The Vela verifier implementation
    and 106-symbol UX decision are blocking. Do not replace the production
    backend until both receive evidence and approval.

## Fixed vector A

- Device Code: `WS-RE33-BVFD`
- Payload: `WRIST_SHOP_LICENSE_V2|WRIST_SHOP_FULL_V1|PERMANENT_FULL|WS-RE33-BVFD`
- Public key and complete signature/activation encoding are stored in
  `tools/license-v2-prototype/fixed-vectors.json`.

The production Ed25519 key pair has not been created and must not be created in
the repository.
