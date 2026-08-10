# Offline license generator

Seller-only Node.js CLI. It is outside `src/` and is not included in the RPK.

```text
node tools/license-generator/generate-license.mjs WS-XXXX-XXXX
```

The output is a 12-character activation code grouped as `XXXX-XXXX-XXXX`.
Device and activation codes ignore spaces, hyphens, and letter case.
