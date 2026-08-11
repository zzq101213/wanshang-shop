import { performance } from 'node:perf_hooks'
import { readFileSync } from 'node:fs'
import { createLicenseV2Verifier } from './deviceVerifier.js'

const vectors = JSON.parse(readFileSync(new URL('./fixed-vectors.json', import.meta.url), 'utf8'))
const publicKey = new Uint8Array(Buffer.from(vectors.publicKeyHex, 'hex'))
const verifier = createLicenseV2Verifier(publicKey)
const runs = 100
const startedAt = performance.now()
let valid = true
for (let index = 0; index < runs; index += 1) {
  const vector = vectors.vectors[index % vectors.vectors.length]
  valid = verifier.verifyActivationCode(vector.deviceCode, vector.activationCode).ok && valid
}
const elapsedMs = performance.now() - startedAt
console.log(JSON.stringify({
  runtime: `Node ${process.version}`,
  valid,
  runs,
  elapsedMs: Number(elapsedMs.toFixed(3)),
  averageMs: Number((elapsedMs / runs).toFixed(3))
}))
