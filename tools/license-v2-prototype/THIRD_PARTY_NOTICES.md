# Third-party notice for the V2-A prototype

The device verifier experiments use:

- Noble Ed25519 3.1.0 (`@noble/ed25519`), MIT License.
- Noble Hashes 2.3.0 (`@noble/hashes`), MIT License.
- TweetNaCl.js 1.0.3 (`tweetnacl`) for rejected comparison probes.

TweetNaCl.js is a JavaScript port of TweetNaCl and is released into the public
domain. The package also offers the Unlicense as an alternative. Source:
<https://github.com/dchest/tweetnacl-js>

These dependencies are confined to the V2-A prototype. They are not imported
by the production application source. Before V2-B, the device artifact must
contain a reviewed verifier-only build with signing and key-generation APIs
removed.
