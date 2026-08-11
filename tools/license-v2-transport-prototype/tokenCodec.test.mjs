import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { decodeTransportToken, encodeTransportToken, transportTokenContract } from './tokenCodec.mjs'

const vectors = JSON.parse(readFileSync(resolve('tools/license-v2-prototype/fixed-vectors.json'), 'utf8'))
const vector = vectors.vectors[0]
const signature = Buffer.from(vector.signatureHex, 'hex')
const encoded = encodeTransportToken(signature)

assert.equal(encoded.ok, true)
assert.equal(encoded.binary.length, 73)
assert.equal(encoded.text.length, 103)
assert.equal(encoded.text.startsWith('WSL2.'), true)

const decoded = decodeTransportToken(encoded.text)
assert.equal(decoded.ok, true)
assert.deepEqual(decoded.value.signature, signature)
assert.equal(transportTokenContract.canonicalPayload(vector.deviceCode), vector.payload)

const truncated = encodeTransportToken(signature.subarray(0, 12))
assert.equal(truncated.ok, false)
assert.equal(truncated.code, 'INVALID_SIGNATURE_LENGTH')

const tamperedHeader = Buffer.from(encoded.binary)
tamperedHeader[7] = 99
const rejected = decodeTransportToken('WSL2.' + tamperedHeader.toString('base64url'))
assert.equal(rejected.ok, false)
assert.equal(rejected.code, 'WRONG_TOKEN_PRODUCT')

console.log(JSON.stringify({
  binaryBytes: encoded.binary.length,
  textCharacters: encoded.text.length,
  completeSignatureBytes: decoded.value.signature.length,
  canonicalPayload: vector.payload
}))

