import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const SELLER_ENTRY_PATTERNS = [
  { label: 'tools directory', pattern: /(^|\/)tools\//i },
  { label: 'tests directory', pattern: /(^|\/)tests?\//i },
  { label: 'docs directory', pattern: /(^|\/)docs?\//i },
  { label: 'Node seller source', pattern: /\.mjs$/i },
  { label: 'test source', pattern: /\.test\.[cm]?js$/i },
  { label: 'seller test vectors', pattern: /test[-_]?vectors?/i },
  { label: 'batch device input', pattern: /(^|\/)devices\.txt$/i },
  { label: 'batch license output', pattern: /(^|\/)licenses\.csv$/i }
]

const SELLER_CONTENT_NEEDLES = [
  ['seller CLI path', 'tools/license-generator'],
  ['seller CLI filename', 'generate-license.mjs'],
  ['seller test vectors', 'test-vectors.json'],
  ['batch device input', 'devices.txt'],
  ['batch license output', 'licenses.csv']
]

const RELEASE_ENTRY_PATTERNS = [
  { label: 'device diagnostic page', pattern: /(^|\/)pages\/device-diagnostic(\/|$)/i }
]

const RELEASE_CONTENT_NEEDLES = [
  ['COMMERCIAL DEV ONLY marker', 'COMMERCIAL DEV ONLY'],
  ['device diagnostic route', 'pages/device-diagnostic'],
  ['development activation reset', 'clearActivationForDev']
]

const VERIFIER_CONTENT_NEEDLES = [
  ['seed verifier module', 'seedLicenseBackend'],
  ['permanent license domain', 'LICENSE_PERMANENT_FULL_V1'],
  ['activation derivation function', 'generateActivationCode']
]

function unique(values) {
  return [...new Set(values)]
}

function entryMatches(entries, rules) {
  return unique(rules.flatMap((rule) => (
    entries.some((entry) => rule.pattern.test(entry)) ? [rule.label] : []
  )))
}

function contentMatches(content, rules) {
  return unique(rules.flatMap(([label, needle]) => (
    content.includes(needle) ? [label] : []
  )))
}

export function auditRpkSnapshot(entries, content) {
  const sellerFindings = unique([
    ...entryMatches(entries, SELLER_ENTRY_PATTERNS),
    ...contentMatches(content, SELLER_CONTENT_NEEDLES)
  ])
  const releaseBlockers = unique([
    ...entryMatches(entries, RELEASE_ENTRY_PATTERNS),
    ...contentMatches(content, RELEASE_CONTENT_NEEDLES),
    ...sellerFindings
  ])
  const verifierMaterial = contentMatches(content, VERIFIER_CONTENT_NEEDLES)
  return {
    sellerToolLeakagePass: sellerFindings.length === 0,
    rpkContentAuditPass: releaseBlockers.length === 0,
    sellerFindings,
    releaseBlockers,
    verifierMaterial
  }
}

function readArchive(artifactPath) {
  const listing = spawnSync('tar', ['-tf', artifactPath], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024
  })
  if (listing.status !== 0) {
    return { ok: false, code: 'RPK_LIST_FAILED' }
  }
  const extracted = spawnSync('tar', ['-xOf', artifactPath], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024
  })
  if (extracted.status !== 0) {
    return { ok: false, code: 'RPK_READ_FAILED' }
  }
  return {
    ok: true,
    entries: listing.stdout.split(/\r?\n/).filter(Boolean),
    content: extracted.stdout
  }
}

export function auditRpkFile(artifactPath) {
  const archive = readArchive(artifactPath)
  if (!archive.ok) return archive
  return { ok: true, ...auditRpkSnapshot(archive.entries, archive.content) }
}

function printLabels(title, values) {
  if (values.length === 0) return
  console.log(title)
  for (const value of values) console.log(`- ${value}`)
}

function runCli() {
  const artifactPath = process.argv[2]
  if (!artifactPath || process.argv.length !== 3) {
    console.error('Usage: node tools/commercial-qa/audit-rpk.mjs <artifact.rpk>')
    process.exitCode = 2
    return
  }

  const result = auditRpkFile(artifactPath)
  if (!result.ok) {
    console.error(`RPK CONTENT AUDIT ERROR: ${result.code}`)
    process.exitCode = 2
    return
  }

  console.log(`SELLER-TOOL LEAKAGE AUDIT: ${result.sellerToolLeakagePass ? 'PASS' : 'FAIL'}`)
  console.log(`RPK CONTENT AUDIT: ${result.rpkContentAuditPass ? 'PASS' : 'FAIL'}`)
  printLabels('SELLER-ONLY FINDINGS:', result.sellerFindings)
  printLabels('RELEASE BLOCKERS:', result.releaseBlockers)
  printLabels('DEVICE VERIFIER MATERIAL (INFORMATIONAL):', result.verifierMaterial)
  if (!result.rpkContentAuditPass) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runCli()
}
