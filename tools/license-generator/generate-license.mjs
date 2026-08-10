import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const toolRoot = dirname(fileURLToPath(import.meta.url))
const backendPath = resolve(toolRoot, '..', '..', 'src', 'common', 'license', 'seedLicenseBackend.js')
const backendSource = readFileSync(backendPath, 'utf8')
const backendUrl = `data:text/javascript;base64,${Buffer.from(backendSource).toString('base64')}`
const {
  LICENSE_TYPE,
  LICENSE_VERSION_DOMAIN,
  generateActivationCode,
  normalizeDeviceCode,
  verifyActivationCode
} = await import(backendUrl)

const USAGE = [
  'Usage: node tools/license-generator/generate-license.mjs WS-XXXX-XXXX',
  '       node tools/license-generator/generate-license.mjs --json WS-XXXX-XXXX',
  '       node tools/license-generator/generate-license.mjs --verify WS-XXXX-XXXX XXXX-XXXX-XXXX',
  '       node tools/license-generator/generate-license.mjs --batch devices.txt licenses.csv'
].join('\n')

function usageError() {
  console.error(USAGE)
  process.exitCode = 2
}

function generationError(result) {
  console.error(`Activation generation failed: ${result.code} ${result.message}`)
  process.exitCode = 1
}

function generateSingle(deviceParts, jsonOutput) {
  const deviceCode = deviceParts.join(' ').trim()
  if (!deviceCode) {
    usageError()
    return
  }

  const normalized = normalizeDeviceCode(deviceCode)
  if (!normalized.ok) {
    generationError(normalized)
    return
  }
  const activation = generateActivationCode(normalized.value)
  if (!activation.ok) {
    generationError(activation)
    return
  }

  if (jsonOutput) {
    console.log(JSON.stringify({
      deviceCode: normalized.value,
      licenseType: LICENSE_TYPE,
      versionDomain: LICENSE_VERSION_DOMAIN,
      activationCode: activation.value
    }))
    return
  }
  console.log(`Activation Code: ${activation.value}`)
}

function verifySingle(args) {
  if (args.length !== 3 || args.slice(1).some((value) => value.startsWith('--'))) {
    usageError()
    return
  }
  const result = verifyActivationCode(args[1], args[2])
  console.log(result.ok ? 'VALID' : 'INVALID')
  if (!result.ok) process.exitCode = 1
}

function parseBatchLines(source) {
  const normalized = source
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
  const lines = normalized.split('\n')
  if (lines.at(-1) === '') lines.pop()
  return lines
}

function generateBatch(args) {
  if (args.length !== 3 || args.slice(1).some((value) => value.startsWith('--'))) {
    usageError()
    return
  }

  let source
  try {
    source = readFileSync(args[1], 'utf8')
  } catch {
    console.error('ERROR: BATCH_READ_FAILED')
    process.exitCode = 1
    return
  }

  const lines = parseBatchLines(source)
  if (lines.length === 0) {
    console.error('ERROR line 1: EMPTY_DEVICE_FILE')
    process.exitCode = 1
    return
  }

  const rows = []
  const errors = []
  for (let index = 0; index < lines.length; index += 1) {
    const normalized = normalizeDeviceCode(lines[index])
    if (!normalized.ok) {
      errors.push({ line: index + 1, code: normalized.code })
      continue
    }
    const activation = generateActivationCode(normalized.value)
    if (!activation.ok) {
      errors.push({ line: index + 1, code: activation.code })
      continue
    }
    rows.push([normalized.value, LICENSE_TYPE, activation.value])
  }

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`ERROR line ${error.line}: ${error.code}`)
    }
    console.error('ERROR: CSV_NOT_WRITTEN')
    process.exitCode = 1
    return
  }

  const csv = [
    'deviceCode,licenseType,activationCode',
    ...rows.map((row) => row.join(','))
  ].join('\n') + '\n'
  try {
    writeFileSync(args[2], csv, 'utf8')
  } catch {
    console.error('ERROR: BATCH_WRITE_FAILED')
    process.exitCode = 1
    return
  }
  console.log(`WROTE ${rows.length} ${args[2]}`)
}

const args = process.argv.slice(2)
if (args[0] === '--verify') {
  verifySingle(args)
} else if (args[0] === '--batch') {
  generateBatch(args)
} else {
  const jsonFlags = args.filter((value) => value === '--json')
  const unknownFlags = args.filter((value) => value.startsWith('--') && value !== '--json')
  if (jsonFlags.length > 1 || unknownFlags.length > 0) {
    usageError()
  } else {
    generateSingle(args.filter((value) => value !== '--json'), jsonFlags.length === 1)
  }
}
