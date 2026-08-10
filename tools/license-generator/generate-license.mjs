import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const toolRoot = dirname(fileURLToPath(import.meta.url))
const backendPath = resolve(toolRoot, '..', '..', 'src', 'common', 'license', 'seedLicenseBackend.js')
const backendSource = readFileSync(backendPath, 'utf8')
const backendUrl = `data:text/javascript;base64,${Buffer.from(backendSource).toString('base64')}`
const { generateActivationCode } = await import(backendUrl)

const deviceCode = process.argv.slice(2).join(' ').trim()
if (!deviceCode) {
  console.error('Usage: node tools/license-generator/generate-license.mjs WS-XXXX-XXXX')
  process.exitCode = 2
} else {
  const result = generateActivationCode(deviceCode)
  if (!result.ok) {
    console.error(`Activation generation failed: ${result.code} ${result.message}`)
    process.exitCode = 1
  } else {
    console.log(`Activation Code: ${result.value}`)
  }
}
