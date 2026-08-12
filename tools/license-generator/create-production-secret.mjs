import { resolve } from 'node:path'
import { createProductionLicenseSecret } from '../../scripts/license-secret.mjs'

if (process.argv.length !== 3) {
  console.error('Usage: node tools/license-generator/create-production-secret.mjs <external-output.json>')
  process.exitCode = 2
} else {
  try {
    const result = createProductionLicenseSecret(resolve(process.argv[2]))
    console.log(`PRODUCTION LICENSE SECRET CREATED: ${result.path}`)
    console.log('Keep this file outside the repository and do not print its contents.')
  } catch (error) {
    console.error(`PRODUCTION LICENSE SECRET ERROR: ${error.message}`)
    process.exitCode = 1
  }
}
