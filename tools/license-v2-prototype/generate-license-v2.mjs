#!/usr/bin/env node
import { generateLicenseV2Code } from './sellerSigner.js'

const deviceCode = process.argv.slice(2).join(' ').trim()
if (!deviceCode) {
  console.error('Usage: WRIST_SHOP_LICENSE_PRIVATE_KEY_PATH=<external.pem> node generate-license-v2.mjs WS-XXXX-XXXX')
  process.exitCode = 2
} else {
  const result = generateLicenseV2Code(deviceCode)
  if (!result.ok) {
    console.error(`Activation generation failed: ${result.code}`)
    process.exitCode = 1
  } else {
    console.log(`Activation Code: ${result.value.activationCode}`)
  }
}
