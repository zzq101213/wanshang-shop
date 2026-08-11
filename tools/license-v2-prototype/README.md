# Commercial License Backend V2-A prototype

This directory is an isolated feasibility prototype. Nothing here is imported
by `src/`, and the existing production HMAC backend remains unchanged.

## Selected construction

- Signature: Ed25519, complete 64-byte signature (no truncation).
- Canonical payload:
  `WRIST_SHOP_LICENSE_V2|WRIST_SHOP_FULL_V1|PERMANENT_FULL|WS-XXXX-XXXX`
- Device verifier candidate: Noble Ed25519 3.1.0 with Noble Hashes 2.3.0
  pure-JS SHA-512. This ESM path allows the bundle to retain verification only.
  The TweetNaCl `nacl-fast.js` and compact `nacl.js` full-package probes were
  rejected after they stalled the Vela simulator during module initialization
  or verification.
- Encoding: fixed-width base-29 using the existing activation alphabet,
  106 symbols grouped by four for display.
- Seller signing: Node.js `crypto.sign`, with an external Ed25519 PEM path supplied
  by `WRIST_SHOP_LICENSE_PRIVATE_KEY_PATH`.

## Key isolation

The repository contains only a disposable test-vector public key and signatures.
It does not contain a production key pair or any test private key. The prototype
generator fails closed when the external private-key path is absent, unreadable,
or not an Ed25519 private key.

## Prototype limitation

The V2-A bundle must still be audited after tree-shaking. V2-B requires a
reviewed verifier-only device artifact and a Release Gate check proving that the
device bundle has zero signing/key-generation capability.
