import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync, copyFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { dirname, extname, join, normalize, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  PRODUCTION_LICENSE_SECRET_PROFILE,
  assertProductionLicenseMaterial,
  displayLicenseMaterialFingerprint,
  extractLicenseMaterialWordCopies,
  fingerprintLicenseMaterial,
  readProductionLicenseSecret,
  renderActiveLicenseSecretModule
} from './license-secret.mjs'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const baseline = JSON.parse(readFileSync(resolve(projectRoot, 'scripts/commercial-release-baseline.json'), 'utf8'))
const reportDir = resolve(projectRoot, 'artifacts/release-gate')
const textualExtensions = new Set(['.js', '.mjs', '.cjs', '.ux', '.json', '.md', '.txt', '.xml', '.css'])

function parseArgs(argv) {
  const modeIndex = argv.indexOf('--mode')
  const mode = modeIndex >= 0 ? argv[modeIndex + 1] : null
  const artifactIndex = argv.indexOf('--m3-final-artifact')
  const m3FinalArtifact = artifactIndex >= 0 ? argv[artifactIndex + 1] : process.env.M3_FINAL_ARTIFACT || null
  if (!['dev', 'release'].includes(mode)) throw new Error('usage: node scripts/commercial-release-gate.mjs --mode <dev|release> [--m3-final-artifact path]')
  return { mode, m3FinalArtifact }
}

function git(args) {
  const result = spawnSync('git', ['-c', `safe.directory=${projectRoot}`, '-C', projectRoot, ...args], { encoding: 'utf8' })
  if (result.status !== 0) throw new Error((result.stderr || result.stdout || `git ${args.join(' ')} failed`).trim())
  return result.stdout.trim()
}

function gitRaw(args) {
  const result = spawnSync('git', ['-c', `safe.directory=${projectRoot}`, '-C', projectRoot, ...args], { encoding: 'utf8' })
  if (result.status !== 0) throw new Error((result.stderr || result.stdout || `git ${args.join(' ')} failed`).trim())
  return result.stdout
}

function hashFile(path) {
  const digest = createHash('sha256')
  digest.update(readFileSync(path))
  return digest.digest('hex').toUpperCase()
}

function filesUnder(root, options = {}) {
  if (!existsSync(root)) return []
  const skip = new Set(options.skip || [])
  const result = []
  const visit = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (skip.has(entry.name)) continue
      const path = join(directory, entry.name)
      if (entry.isDirectory()) visit(path)
      else if (entry.isFile()) result.push(path)
    }
  }
  visit(root)
  return result
}

function relativePath(path) {
  return relative(projectRoot, path).split(sep).join('/')
}

function textualFiles(root) {
  return filesUnder(root, { skip: ['node_modules', '.git', 'build', 'dist', 'dist-commercial-dev', 'dist-commercial-release', 'artifacts'] })
    .filter((path) => textualExtensions.has(extname(path).toLowerCase()))
}

function changedPaths(prefix) {
  const tracked = git(['diff', '--name-only', baseline.baselineCommit, '--', prefix])
    .split(/\r?\n/).filter(Boolean)
  const untracked = git(['ls-files', '--others', '--exclude-standard', '--', prefix])
    .split(/\r?\n/).filter(Boolean)
  return [...new Set([...tracked, ...untracked])]
}

function isAllowedProductionPath(path) {
  return (baseline.approvedCustomerArtAssets || []).includes(path) ||
    baseline.productionAllowPrefixes.some((prefix) => path === prefix || path.startsWith(prefix))
}

function stripCommercialBoundaryHooks(source) {
  return source
    .replace(
      /^[ \t]*\/\/ COMMERCIAL_BOUNDARY_GUARD_START\r?\n[\s\S]*?^[ \t]*\/\/ COMMERCIAL_BOUNDARY_GUARD_END\r?\n/gm,
      ''
    )
    .replace(/^[ \t]*const entitlement = await this\.\$app\.\$def\.whenEntitlementReady\(\)\r?\n/gm, '')
    .replace(/^(\s*)async onShow\(\) \{/gm, '$1onShow() {')
    .replace(/ onerror="handleCustomerImageError"/g, '')
    .replace(/ \|\| customers\.student/g, '')
    .replace(
      /  },\r?\n\r?\n  handleCustomerImageError\(\) \{\r?\n    const fallback = '\/common\/assets\/customers\/student\.png'\r?\n    if \(this\.customerImage !== fallback\) \{\r?\n      this\.customerImage = fallback\r?\n    }\r?\n  }\r?\n(?=})/g,
      '  }\n'
    )
}

function commercialBoundaryMatchesBaseline(path) {
  if (!baseline.commercialBoundaryHookPaths.includes(path)) return false
  const currentPath = resolve(projectRoot, path)
  if (!existsSync(currentPath)) return false
  const current = stripCommercialBoundaryHooks(readFileSync(currentPath, 'utf8')).replace(/\r\n/g, '\n')
  const frozen = gitRaw(['show', `${baseline.baselineCommit}:${path}`]).replace(/\r\n/g, '\n')
  return current === frozen
}

function approvedCoreHotfixAudit(path) {
  const approved = (baseline.approvedCommercialCoreHotfixes || [])
    .find((entry) => entry.path === path)
  if (!approved) return null
  const diff = gitRaw(['diff', baseline.baselineCommit, '--', path]).replace(/\r\n/g, '\n')
  const actualDiffSha256 = hashFileFromBuffer(diff)
  return {
    ...approved,
    actualDiffSha256,
    status: diff && actualDiffSha256 === approved.diffSha256 ? 'PASS' : 'FAIL'
  }
}

function frozenCoreAudit() {
  const sourceChanges = changedPaths('src')
  const boundaryOnlyChanges = sourceChanges.filter(commercialBoundaryMatchesBaseline)
  const boundaryOnlySet = new Set(boundaryOnlyChanges)
  const approvedCommercialCoreHotfixes = sourceChanges
    .map(approvedCoreHotfixAudit)
    .filter(Boolean)
  const approvedHotfixSet = new Set(
    approvedCommercialCoreHotfixes
      .filter((entry) => entry.status === 'PASS')
      .map((entry) => entry.path)
  )
  const unexpected = sourceChanges.filter((path) => (
    !isAllowedProductionPath(path) &&
    !boundaryOnlySet.has(path) &&
    !approvedHotfixSet.has(path)
  ))
  const businessPath = resolve(projectRoot, baseline.businessPath)
  const businessSha = existsSync(businessPath) ? hashFile(businessPath) : null
  const normalizedSha = businessSha ? hashFileFromBuffer(
    stripCommercialBoundaryHooks(readFileSync(businessPath, 'utf8')).replace(/\r\n/g, '\n')
  ) : null
  const baselineBlob = gitRaw(['show', `${baseline.baselineCommit}:${baseline.businessPath}`])
  const baselineNormalizedSha = hashFileFromBuffer(baselineBlob.replace(/\r\n/g, '\n'))
  const businessApprovedHotfix = approvedCommercialCoreHotfixes
    .filter((entry) => entry.status === 'PASS')
    .some((entry) => entry.path === baseline.businessPath)
  const businessWorkingTreeShaMatch = businessApprovedHotfix || baselineNormalizedSha === normalizedSha
  return {
    baselineCommit: baseline.baselineCommit,
    sourceChanges,
    commercialBoundaryOnlyChanges: boundaryOnlyChanges,
    approvedCommercialCoreHotfixes,
    unapprovedCoreDiff: unexpected,
    unexpectedProductionChanges: unexpected,
    businessPath: baseline.businessPath,
    businessWorkingTreeSha256: businessSha,
    expectedBusinessWorkingTreeSha256: baseline.businessWorkingTreeSha256,
    businessWorkingTreeShaMatch,
    businessNormalizedSha256: normalizedSha,
    baselineBusinessNormalizedSha256: baselineNormalizedSha,
    status: unexpected.length ||
      approvedCommercialCoreHotfixes.some((entry) => entry.status !== 'PASS') ||
      !businessWorkingTreeShaMatch
      ? 'FAIL'
      : 'PASS'
  }
}

function hashFileFromBuffer(value) {
  return createHash('sha256').update(Buffer.isBuffer(value) ? value : Buffer.from(value)).digest('hex').toUpperCase()
}

function failedMaterialAudit(error, extra = {}) {
  return {
    status: 'FAIL',
    code: String(error && error.message ? error.message : error),
    sellerFingerprint: extra.sellerFingerprint || null,
    buildVerifierFingerprint: extra.buildVerifierFingerprint || null,
    materialMatch: false
  }
}

function auditProductionLicenseInput(
  secretPath,
  expectedFingerprint = baseline.productionLicenseMaterialSha256
) {
  let sellerFingerprint = null
  let buildVerifierFingerprint = null
  try {
    const secret = readProductionLicenseSecret(secretPath)
    sellerFingerprint = fingerprintLicenseMaterial(secret.words)
    const identity = assertProductionLicenseMaterial(secret, expectedFingerprint)
    const rendered = renderActiveLicenseSecretModule(secret)
    const copies = extractLicenseMaterialWordCopies(rendered)
    if (copies.length !== 1) {
      throw new Error('PRODUCTION_VERIFIER_MATERIAL_RENDER_INVALID')
    }
    buildVerifierFingerprint = fingerprintLicenseMaterial(copies[0])
    if (buildVerifierFingerprint !== identity.fingerprint) {
      throw new Error('PRODUCTION_VERIFIER_MATERIAL_RENDER_MISMATCH')
    }
    return {
      status: 'PASS',
      code: 'PRODUCTION_VERIFIER_MATERIAL_MATCH',
      sellerFingerprint: displayLicenseMaterialFingerprint(sellerFingerprint),
      buildVerifierFingerprint: displayLicenseMaterialFingerprint(buildVerifierFingerprint),
      materialMatch: true
    }
  } catch (error) {
    return failedMaterialAudit(error, {
      sellerFingerprint: sellerFingerprint
        ? displayLicenseMaterialFingerprint(sellerFingerprint)
        : null,
      buildVerifierFingerprint: buildVerifierFingerprint
        ? displayLicenseMaterialFingerprint(buildVerifierFingerprint)
        : null
    })
  }
}

function auditRpkVerifierEntries(
  entries,
  expectedFingerprint = baseline.productionLicenseMaterialSha256
) {
  let expectedDisplay = null
  let expectedNormalized = null
  try {
    expectedNormalized = String(expectedFingerprint || '').trim().toUpperCase()
    expectedDisplay = displayLicenseMaterialFingerprint(expectedNormalized)
  } catch (error) {
    return {
      status: 'FAIL',
      code: String(error.message || error),
      expectedFingerprint: null,
      rpkVerifierFingerprint: null,
      copyCount: 0,
      paths: [],
      materialMatch: false
    }
  }

  const copies = []
  for (const entry of entries || []) {
    if (!entry || !entry.data || extname(String(entry.name || '')).toLowerCase() !== '.js') continue
    const source = entry.data.toString('utf8')
    const profilePresent = source.includes(PRODUCTION_LICENSE_SECRET_PROFILE)
    for (const words of extractLicenseMaterialWordCopies(source)) {
      copies.push({
        path: entry.name,
        fingerprint: fingerprintLicenseMaterial(words),
        profilePresent
      })
    }
  }
  const fingerprints = [...new Set(copies.map((copy) => copy.fingerprint))]
  const profilesValid = copies.length > 0 && copies.every((copy) => copy.profilePresent)
  const materialMatch = fingerprints.length === 1 && fingerprints[0] === expectedNormalized
  const status = copies.length > 0 && profilesValid && materialMatch ? 'PASS' : 'FAIL'
  return {
    status,
    code: !copies.length
      ? 'RPK_VERIFIER_MATERIAL_MISSING'
      : !profilesValid
        ? 'RPK_VERIFIER_PROFILE_INVALID'
        : fingerprints.length !== 1
          ? 'RPK_VERIFIER_COPIES_MISMATCH'
          : !materialMatch
            ? 'RPK_VERIFIER_MATERIAL_MISMATCH'
            : 'RPK_VERIFIER_MATERIAL_MATCH',
    expectedFingerprint: expectedDisplay,
    rpkVerifierFingerprint: fingerprints.length === 1
      ? displayLicenseMaterialFingerprint(fingerprints[0])
      : null,
    copyCount: copies.length,
    paths: [...new Set(copies.map((copy) => copy.path))].sort(),
    materialMatch
  }
}

function isCompleteProductionTestVector(vector) {
  return Boolean(
    vector &&
    ['deviceCode', 'activationCode', 'wrongCode', 'wrongDeviceCode']
      .every((key) => typeof vector[key] === 'string' && vector[key].trim())
  )
}

function canRunSignedReleaseBuild(mode, signingStatus, productionPreflightPassed) {
  return mode === 'release' && signingStatus === 'PASS' && productionPreflightPassed
}

function commonJsAudit() {
  const path = resolve(projectRoot, 'src/package.json')
  let parsed = null
  try { parsed = JSON.parse(readFileSync(path, 'utf8')) } catch {}
  const exact = parsed && JSON.stringify(parsed) === JSON.stringify({ type: 'commonjs' })
  return { path: 'src/package.json', value: parsed, expected: { type: 'commonjs' }, status: exact ? 'PASS' : 'FAIL' }
}

function scanTerms(root, terms) {
  const hits = []
  for (const path of textualFiles(root)) {
    const source = readFileSync(path, 'utf8')
    const lines = source.split(/\r?\n/)
    lines.forEach((line, index) => {
      for (const term of terms) if (line.toLowerCase().includes(term.toLowerCase())) hits.push({ path: relativePath(path), line: index + 1, term })
    })
  }
  return hits
}

function devOnlyAudit(mode) {
  const hits = scanTerms(resolve(projectRoot, 'src'), baseline.devOnlyTerms)
  // Shared source intentionally retains DEV-only modules. Release safety is
  // decided from the built RPK reachability/content audit below.
  return { mode, hits, status: hits.length ? 'WARN' : 'PASS' }
}

function sourceSecretAudit() {
  const verifierHits = scanTerms(resolve(projectRoot, 'src/common/license'), baseline.sourceSecretTerms)
  const sellerHits = scanTerms(resolve(projectRoot, 'tools/license-generator'), baseline.sourceSecretTerms)
  const generatorHits = scanTerms(resolve(projectRoot, 'src/common/license'), ['generateActivationCode', 'LICENSE_ACTIVATION_SECRET_WORDS'])
  return {
    verifierRuntime: { classification: 'A_DEVICE_VERIFIER', hits: verifierHits.map(({ path, line, term }) => ({ path, line, term })) },
    sellerOnlySource: { classification: 'B_SELLER_ONLY_SOURCE', hits: sellerHits.map(({ path, line, term }) => ({ path, line, term })) },
    symmetricDrmRisk: baseline.symmetricDrmRisk,
    dualUseVerifierMaterial: generatorHits.map(({ path, line, term }) => ({ path, line, term })),
    status: 'PASS'
  }
}

function sellerSourceAudit() {
  const source = sourceSecretAudit()
  const forbiddenSourcePaths = filesUnder(resolve(projectRoot, 'src'), { skip: ['node_modules'] })
    .map(relativePath).filter((path) => baseline.sellerPathTerms.some((term) => path.toLowerCase().includes(term.toLowerCase())))
  return { sourceClassification: source, forbiddenSourcePaths, status: forbiddenSourcePaths.length ? 'FAIL' : 'PASS' }
}

function runProcess(command, args, extraEnv = {}) {
  const result = spawnSync(command, args, { cwd: projectRoot, encoding: 'utf8', env: { ...process.env, ...extraEnv } })
  const output = `${result.stdout || ''}${result.stderr || ''}`
  if (output) process.stdout.write(output)
  return { command: [command, ...args].join(' '), exitCode: result.status === null ? 1 : result.status, output, ok: result.status === 0 }
}

function runNodeTests(files, extraEnv = {}) {
  if (!files.length) return { ok: true, status: 'PENDING', note: 'no matching test files' }
  const result = runProcess(process.execPath, ['scripts/run-node-tests.mjs', ...files], extraEnv)
  return { ...result, status: result.ok ? 'PASS' : 'FAIL', files }
}

function runNpm(script, extraEnv = {}) {
  const npmCli = process.env.npm_execpath || (process.platform === 'win32'
    ? join(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')
    : 'npm')
  const command = npmCli === 'npm' ? npmCli : process.execPath
  const args = npmCli === 'npm' ? ['run', script] : [npmCli, 'run', script]
  const result = runProcess(command, args, extraEnv)
  return { ...result, status: result.ok ? 'PASS' : 'FAIL', script }
}

function classifyCommercialTests(names) {
  const sorted = [...new Set(names)].filter((name) => name.endsWith('.test.js')).sort()
  const license = sorted.filter((name) => /(license|activation|devicebinding)/i.test(name))
  const licenseSet = new Set(license)
  const commercialFast = sorted.filter((name) =>
    !licenseSet.has(name) && /(^commercial|fulledition|rpkcontentaudit|sellertoolisolation)/i.test(name)
  )
  return { license, commercialFast }
}

function parseZipEntries(buffer) {
  const eocdSignature = 0x06054b50
  let eocd = -1
  for (let index = buffer.length - 22; index >= Math.max(0, buffer.length - 65557); index--) {
    if (buffer.readUInt32LE(index) === eocdSignature) { eocd = index; break }
  }
  if (eocd < 0) throw new Error('RPK is not a ZIP archive (EOCD not found)')
  const count = buffer.readUInt16LE(eocd + 10)
  const centralSize = buffer.readUInt32LE(eocd + 12)
  const centralOffset = buffer.readUInt32LE(eocd + 16)
  const archiveShift = eocd - centralSize - centralOffset
  const entries = []
  let cursor = centralOffset + archiveShift
  for (let index = 0; index < count; index++) {
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) throw new Error('invalid ZIP central directory')
    const flags = buffer.readUInt16LE(cursor + 8)
    const method = buffer.readUInt16LE(cursor + 10)
    const compressedSize = buffer.readUInt32LE(cursor + 20)
    const uncompressedSize = buffer.readUInt32LE(cursor + 24)
    const nameLength = buffer.readUInt16LE(cursor + 28)
    const extraLength = buffer.readUInt16LE(cursor + 30)
    const commentLength = buffer.readUInt16LE(cursor + 32)
    const localOffset = buffer.readUInt32LE(cursor + 42)
    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString((flags & 0x800) ? 'utf8' : 'utf8')
    const local = localOffset + archiveShift
    if (buffer.readUInt32LE(local) !== 0x04034b50) throw new Error(`invalid ZIP local header: ${name}`)
    const localNameLength = buffer.readUInt16LE(local + 26)
    const localExtraLength = buffer.readUInt16LE(local + 28)
    const dataStart = local + 30 + localNameLength + localExtraLength
    const compressed = buffer.subarray(dataStart, dataStart + compressedSize)
    let data = null
    if (method === 0) data = compressed
    else if (method === 8) data = inflateRawSync(compressed)
    entries.push({ name, method, compressedSize, uncompressedSize, data })
    cursor += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

function extractRpkProvenance(entries) {
  const markerPattern = /WRIST_SHOP_BUILD_PROVENANCE\|gitCommit=([0-9a-f]{40})\|edition=([a-z0-9-]+)\|version=([0-9]+(?:\.[0-9]+){2})/gi
  const markers = []
  for (const entry of entries) {
    if (!entry.data) continue
    const source = entry.data.toString('latin1')
    let match = markerPattern.exec(source)
    while (match) {
      markers.push({
        path: entry.name,
        gitCommit: match[1].toLowerCase(),
        edition: match[2],
        version: match[3]
      })
      match = markerPattern.exec(source)
    }
    markerPattern.lastIndex = 0
  }
  const unique = [...new Map(markers.map((item) => [
    `${item.gitCommit}|${item.edition}|${item.version}`,
    item
  ])).values()]
  return {
    markers: unique,
    gitCommit: unique.length === 1 ? unique[0].gitCommit : null,
    edition: unique.length === 1 ? unique[0].edition : null,
    version: unique.length === 1 ? unique[0].version : null
  }
}

function verifyRpkProvenance(provenance, expected) {
  return Boolean(
    provenance &&
    provenance.markers.length === 1 &&
    expected &&
    provenance.gitCommit === String(expected.gitCommit || '').toLowerCase() &&
    provenance.edition === expected.edition &&
    provenance.version === expected.version
  )
}

const RPK_FINDING_CLASSES = [
  'RELEASE_REQUIRED_RUNTIME',
  'DEV_LEAK',
  'SELLER_TOOL_LEAK',
  'SECRET_LEAK',
  'NEEDS_REVIEW'
]

function countFindingClasses(findings) {
  return Object.fromEntries(RPK_FINDING_CLASSES.map((classification) => [
    classification,
    findings.filter((finding) => finding.classification === classification).length
  ]))
}

function classifyRpkEntries(entries) {
  const findings = []
  const seen = new Set()
  const add = (classification, entry, indicator, location = 'content') => {
    const key = `${classification}|${entry.name}|${indicator}|${location}`
    if (seen.has(key)) return
    seen.add(key)
    findings.push({ classification, path: entry.name, indicator, location })
  }

  for (const entry of entries) {
    const normalizedName = String(entry.name || '').replace(/\\/g, '/')
    const lowerName = normalizedName.toLowerCase()
    const extension = extname(lowerName)
    const source = entry.data ? entry.data.toString('latin1') : ''

    if (extension === '.map') add('DEV_LEAK', entry, 'source map file', 'path')
    if (['.pem', '.key', '.p12', '.pfx', '.jks', '.keystore'].includes(extension)) {
      add('SECRET_LEAK', entry, `private material ${extension}`, 'path')
    }
    if (/(^|\/)\.env(?:\.|$)/i.test(normalizedName) || /license[-_.]?secret/i.test(normalizedName)) {
      add('SECRET_LEAK', entry, 'secret-bearing filename', 'path')
    }
    if (/(^|\/)(?:tools\/license-generator|seller|batch)(?:\/|$)/i.test(normalizedName) ||
      /(?:generate-license\.mjs|licenses\.csv|devices\.txt|test[-_]?vectors?)/i.test(normalizedName)) {
      add('SELLER_TOOL_LEAK', entry, 'seller-generation path', 'path')
    }
    if (/(^|\/)tests?(?:\/|$)/i.test(normalizedName)) {
      add('DEV_LEAK', entry, 'test path', 'path')
    }
    if (/(^|\/)pages\/device-diagnostic(?:\/|$)/i.test(normalizedName)) {
      add('DEV_LEAK', entry, 'device diagnostic page', 'path')
    }

    const contentRules = [
      ['SELLER_TOOL_LEAK', /tools\/license-generator|generate-license\.mjs|seller[- ]only|batch generator|test[- ]?vectors?|licenses\.csv|devices\.txt/i, 'seller generation capability'],
      ['SECRET_LEAK', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|-----BEGIN PKCS12-----/i, 'private key material'],
      ['DEV_LEAK', /COMMERCIAL DEV ONLY|clearActivationForDev|pages\/device-diagnostic|mockDevice|mockDeviceId|bypassLicense|debugRoute|testRoute/i, 'development-only runtime'],
      ['NEEDS_REVIEW', /sourceMappingURL|source map/i, 'source map reference'],
      ['NEEDS_REVIEW', /[A-Za-z]:[\\/](?:Users|Documents)[\\/]|Users[\\/]Administrator[\\/]|[\\/]Codex[\\/]/i, 'absolute Windows path'],
      ['RELEASE_REQUIRED_RUNTIME', /generateActivationCode|LICENSE_ACTIVATION_SECRET_WORDS|seedLicenseBackend/i, 'accepted V1 verifier material']
    ]
    for (const [classification, pattern, indicator] of contentRules) {
      if (pattern.test(source)) add(classification, entry, indicator)
    }
  }

  return findings
}

function auditRpk(
  path,
  mode,
  expectedProvenance = null,
  expectedVerifierFingerprint = null
) {
  const buffer = readFileSync(path)
  const entries = parseZipEntries(buffer)
  const names = entries.map((entry) => entry.name)
  const classifiedFindings = classifyRpkEntries(entries)
  const releaseBlockers = classifiedFindings.filter((finding) => (
    finding.classification !== 'RELEASE_REQUIRED_RUNTIME'
  ))
  const devHits = classifiedFindings.filter((finding) => finding.classification === 'DEV_LEAK')
  const sellerContentHits = classifiedFindings.filter((finding) => finding.classification === 'SELLER_TOOL_LEAK')
  const secretHits = classifiedFindings.filter((finding) => finding.classification === 'SECRET_LEAK')
  const verifierMaterialHits = classifiedFindings.filter((finding) => finding.classification === 'RELEASE_REQUIRED_RUNTIME')
  const needsReviewHits = classifiedFindings.filter((finding) => finding.classification === 'NEEDS_REVIEW')
  const pathLeaks = sellerContentHits.filter((finding) => finding.location === 'path')
  const manifestEntry = entries.find((entry) => entry.name === 'manifest.json')
  const packageEntry = entries.find((entry) => entry.name === 'package.json')
  let manifest = null
  let packageJson = null
  try { manifest = manifestEntry?.data ? JSON.parse(manifestEntry.data.toString('utf8')) : null } catch {}
  try { packageJson = packageEntry?.data ? JSON.parse(packageEntry.data.toString('utf8')) : null } catch {}
  const versionOk = Boolean(manifest && manifest.package === baseline.version.package && manifest.versionName === baseline.version.versionName && manifest.versionCode === baseline.version.versionCode)
  const commonJsOk = Boolean(packageJson && packageJson.type === 'commonjs')
  const provenance = extractRpkProvenance(entries)
  const provenanceOk = mode !== 'release' || verifyRpkProvenance(
    provenance,
    expectedProvenance || {
      gitCommit: git(['rev-parse', 'HEAD']),
      edition: 'full-release',
      version: baseline.version.versionName
    }
  )
  const releaseManifestOk = mode !== 'release' || Boolean(
    manifest &&
    manifest.router &&
    manifest.router.entry === 'pages/home' &&
    !manifest.router.pages?.['pages/device-diagnostic'] &&
    manifest.config?.logLevel === 'error'
  )
  const verifierMaterialAudit = mode === 'release'
    ? auditRpkVerifierEntries(entries, expectedVerifierFingerprint)
    : { status: 'NOT_REQUIRED' }
  const devStatus = releaseBlockers.length ? (mode === 'release' ? 'FAIL' : 'WARN') : 'PASS'
  const status = !versionOk || !commonJsOk || !releaseManifestOk || !provenanceOk ||
    verifierMaterialAudit.status === 'FAIL'
    ? 'FAIL'
    : devStatus
  return {
    pathCount: names.length,
    entries: names,
    manifest,
    packageJson,
    versionOk,
    commonJsOk,
    releaseManifestOk,
    provenance,
    provenanceOk,
    symmetricDrmRisk: baseline.symmetricDrmRisk,
    classifiedFindings,
    classificationCounts: countFindingClasses(classifiedFindings),
    releaseBlockers,
    devOnlyHits: devHits,
    sellerContentHits,
    secretHits,
    needsReviewHits,
    verifierMaterialHits,
    verifierMaterialAudit,
    sellerPathLeaks: pathLeaks,
    status
  }
}

function signingAudit() {
  const candidates = [
    ['sign/private.pem', 'sign/certificate.pem'],
    ['sign/release/private.pem', 'sign/release/certificate.pem']
  ]
  const selected = candidates.find((pair) => pair.every((path) => existsSync(resolve(projectRoot, path)))) || null
  const certificateSha256 = selected ? hashFile(resolve(projectRoot, selected[1])) : null
  const expectedCertificateSha256 = baseline.productionSigningCertificateSha256 || null
  const fingerprintMatches = Boolean(
    selected && expectedCertificateSha256 && certificateSha256 === expectedCertificateSha256
  )
  return {
    required: candidates,
    selected,
    certificateSha256,
    expectedCertificateSha256,
    fingerprintMatches,
    artifactSignatureVerification: 'PARTIAL — toolkit signing only; no independent verifier configured',
    status: selected && expectedCertificateSha256 && !fingerprintMatches ? 'FAIL' : fingerprintMatches ? 'PASS' : 'PENDING',
    note: !selected
      ? 'APP SIGNING MATERIAL PENDING'
      : !expectedCertificateSha256
        ? 'SIGNING CERTIFICATE FINGERPRINT NOT PINNED'
        : fingerprintMatches
          ? 'production signing certificate fingerprint matched'
          : 'production signing certificate fingerprint mismatch'
  }
}

function deviceGateAudit() {
  return {
    status: 'PENDING',
    note: 'Smart Band 10/5/5/5 stability, persistence, M3 overlay and HOME pixel comparison require recorded real-device evidence'
  }
}

function listRpkFiles(root) {
  return filesUnder(root, { skip: ['node_modules', '.git'] }).filter((path) => extname(path).toLowerCase() === '.rpk' && !path.toLowerCase().endsWith('.diff.rpk'))
}

function discoverM3Artifact(override) {
  const candidates = []
  if (override) candidates.push(resolve(projectRoot, override))
  const common = git(['rev-parse', '--git-common-dir'])
  const commonRoot = resolve(projectRoot, common)
  const repositoryParent = dirname(dirname(commonRoot))
  candidates.push(resolve(repositoryParent, 'wrist-shop', 'dist', baseline.m3FinalArtifactName))
  candidates.push(resolve(projectRoot, 'artifacts', 'm3-game-only-final-1.3.20-build44.rpk'))
  const path = candidates.find((candidate) => existsSync(candidate)) || null
  if (!path) return { status: 'PENDING', path: null, sha256: null, expectedSha256: baseline.m3FinalArtifactSha256 }
  const sha256 = hashFile(path)
  return { status: sha256 === baseline.m3FinalArtifactSha256 ? 'PASS' : 'FAIL', path, sha256, expectedSha256: baseline.m3FinalArtifactSha256 }
}

function versionAudit() {
  const manifest = JSON.parse(readFileSync(resolve(projectRoot, 'src/manifest.json'), 'utf8'))
  const versionSource = readFileSync(resolve(projectRoot, 'src/common/config/version.js'), 'utf8')
  const versionName = /versionName:\s*['"]([^'"]+)/.exec(versionSource)?.[1] || null
  const versionCode = Number(/versionCode:\s*(\d+)/.exec(versionSource)?.[1] || 0)
  const rootPackage = JSON.parse(readFileSync(resolve(projectRoot, 'package.json'), 'utf8'))
  const configMatch = manifest.versionName === baseline.version.versionName && manifest.versionCode === baseline.version.versionCode && manifest.package === baseline.version.package && versionName === baseline.version.versionName && versionCode === baseline.version.versionCode
  return { manifest: { package: manifest.package, versionName: manifest.versionName, versionCode: manifest.versionCode }, config: { versionName, versionCode }, toolingPackageVersion: rootPackage.version, toolingPackageVersionNote: 'root package.json is tooling metadata, not the app version', status: configMatch ? 'PASS' : 'FAIL' }
}

function licenseProtocolAudit() {
  const source = readFileSync(resolve(projectRoot, 'src/common/license/seedLicenseBackend.js'), 'utf8')
  const values = {
    version: /LICENSE_VERSION_DOMAIN\s*=\s*['"]([^'"]+)/.exec(source)?.[1] || null,
    device: /DEVICE_CODE_HMAC_DOMAIN\s*=\s*['"]([^'"]+)/.exec(source)?.[1] || null,
    license: /LICENSE_HMAC_DOMAIN\s*=\s*['"]([^'"]+)/.exec(source)?.[1] || null
  }
  const status = values.version === baseline.licenseDomains.version && values.device === baseline.licenseDomains.device && values.license === baseline.licenseDomains.license ? 'PASS' : 'FAIL'
  return { expected: baseline.licenseDomains, actual: values, status }
}

function failClosedAudit() {
  const files = textualFiles(resolve(projectRoot, 'tests'))
  const source = files.map((path) => readFileSync(path, 'utf8')).join('\n').toLowerCase()
  const scenarios = {
    deviceUnavailable: /device.{0,40}(unavailable|failed|error)/.test(source),
    invalidLicense: /(invalid license|wrong code|invalid activation)/.test(source),
    corruptLicense: /(corrupt|malformed).{0,30}license/.test(source),
    storageWriteFailure: /storage.{0,50}(write|persist).{0,20}(fail|error)/.test(source)
  }
  const complete = Object.values(scenarios).every(Boolean)
  return { scenarios, status: complete ? 'PASS' : 'PENDING', note: complete ? 'static scenario coverage found' : 'awaiting account A activation-flow contract tests; no production behavior added by this gate' }
}

function captureTree(paths) {
  return Object.fromEntries(paths.map((path) => [path, existsSync(resolve(projectRoot, path)) ? hashFile(resolve(projectRoot, path)) : null]))
}

function compareTree(before, paths) {
  const after = captureTree(paths)
  const changed = paths.filter((path) => before[path] !== after[path])
  return { before, after, changed, status: changed.length ? 'FAIL' : 'PASS' }
}

function preserveLegacyDist() {
  return captureTree(listRpkFiles(resolve(projectRoot, 'dist')).map(relativePath))
}

function compareLegacyDist(before) {
  const paths = [...new Set([...Object.keys(before), ...listRpkFiles(resolve(projectRoot, 'dist')).map(relativePath)])]
  const after = captureTree(paths)
  const changed = paths.filter((path) => before[path] !== after[path])
  return { paths, changed, status: changed.length ? 'FAIL' : 'PASS' }
}

function atomicReport(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  const temporary = `${path}.${process.pid}.tmp`
  writeFileSync(temporary, value, 'utf8')
  renameSync(temporary, path)
}

function humanReport(report) {
  const lines = [
    `COMMERCIAL RELEASE GATE: ${report.overallStatus}`,
    `mode: ${report.mode}`,
    `timestamp: ${report.timestamp}`,
    `git: ${report.git.commit} dirty=${report.git.dirty}`,
    `version: ${report.version.manifest.versionName} / Build${report.version.manifest.versionCode}`,
    `SYMMETRIC DRM RISK: ${report.securityImplementationGate.symmetricDrmRisk}`,
    '',
    ...report.testResults.map((item) => `${item.id}: ${item.status}${item.note ? ` — ${item.note}` : ''}`),
    '',
    `frozen-core: ${report.frozenCoreAudit.status}`,
    `commonjs: ${report.commonJsAudit.status}`,
    `dev-only: ${report.devOnlyScan.status} (${report.devOnlyScan.hits.length} hits)`,
    `seller-tool-leakage: ${report.sellerLeakage.status}`,
    `license-domains: ${report.licenseProtocolAudit.status}`,
    `fail-closed-contract: ${report.failClosedContract.status}`,
    `artifact: ${report.artifact?.path || 'none'}`,
    `artifact-size: ${report.artifact?.bytes ?? 'n/a'} bytes`,
    `artifact-sha256: ${report.artifact?.sha256 || 'n/a'}`,
    `artifact-git: ${report.artifact?.embeddedGitCommit || 'n/a'}`,
    `seller-material-fingerprint: ${report.productionVerifierMaterial?.sellerFingerprint || 'n/a'}`,
    `build-verifier-fingerprint: ${report.productionVerifierMaterial?.buildVerifierFingerprint || 'n/a'}`,
    `rpk-verifier-fingerprint: ${report.artifact?.audit?.verifierMaterialAudit?.rpkVerifierFingerprint || 'n/a'}`,
    `m3-final-preservation: ${report.m3FinalPreservation.status}`,
    '',
    `CODE GATE: ${report.codeGate.status}`,
    `SECURITY IMPLEMENTATION GATE: ${report.securityImplementationGate.status}`,
    `DEVICE GATE: ${report.deviceGate.status}`,
    `SIGNING GATE: ${report.signingGate.status} — ${report.signingGate.note}`
  ]
  return `${lines.join('\n')}\n`
}

export {
  auditProductionLicenseInput,
  auditRpk,
  auditRpkVerifierEntries,
  canRunSignedReleaseBuild,
  classifyCommercialTests,
  classifyRpkEntries,
  commonJsAudit,
  devOnlyAudit,
  frozenCoreAudit,
  extractRpkProvenance,
  parseZipEntries,
  isCompleteProductionTestVector,
  sellerSourceAudit,
  verifyRpkProvenance,
  versionAudit
}

export async function runGate({ mode, m3FinalArtifact }) {
  const runId = `${new Date().toISOString().replace(/[-:.TZ]/g, '')}-${process.pid}`
  const stagingRoot = resolve(projectRoot, 'artifacts/release-gate/staging', runId)
  const startupDist = resolve(stagingRoot, 'startup-dist')
  const finalDist = resolve(projectRoot, `dist-commercial-${mode}`, runId)
  mkdirSync(startupDist, { recursive: true })
  mkdirSync(finalDist, { recursive: true })
  const preBuildSource = captureTree([
    'package.json',
    'src/manifest.json',
    'src/common/config/activeEdition.js',
    'src/common/config/activeCommercialMode.js',
    'src/common/config/buildProvenance.js',
    'src/common/license/activeLicenseManager.js',
    'src/common/license/activeLicenseSecret.js',
    'src/constants/routes.js',
    'src/package.json'
  ])
  const legacyBefore = preserveLegacyDist()
  const gitStatusText = git(['status', '--porcelain'])
  const dirtyFiles = gitStatusText.split(/\r?\n/).filter(Boolean).map((line) => line.slice(3))
  const report = {
    timestamp: new Date().toISOString(), mode,
    git: { commit: git(['rev-parse', 'HEAD']), dirty: dirtyFiles.length > 0, dirtyFiles },
    version: versionAudit(), testResults: [],
    frozenCoreAudit: frozenCoreAudit(), commonJsAudit: commonJsAudit(),
    devOnlyScan: devOnlyAudit(mode), sellerLeakage: sellerSourceAudit(),
    licenseProtocolAudit: licenseProtocolAudit(), failClosedContract: failClosedAudit(),
    m3FinalPreservation: discoverM3Artifact(m3FinalArtifact), artifact: null,
    deviceGate: deviceGateAudit(), signingGate: signingAudit()
  }
  const addStep = (id, label, result) => report.testResults.push({ id, label, ...result })
  const cleanTestEnv = { WRIST_SHOP_LICENSE_SECRET_FILE: '' }
  addStep('dirty-tree', 'Dirty working tree', {
    status: dirtyFiles.length ? 'FAIL' : 'PASS',
    note: dirtyFiles.length ? dirtyFiles.join(', ') : 'clean'
  })
  const testGroups = classifyCommercialTests(readdirSync(resolve(projectRoot, 'tests')))
  addStep('license-tests', 'License tests', runNodeTests(testGroups.license.map((name) => `tests/${name}`), cleanTestEnv))
  addStep('commercial-fast', 'Commercial FAST tests', runNodeTests(testGroups.commercialFast.map((name) => `tests/${name}`), cleanTestEnv))
  addStep('m3-regression', 'M3 regression tests', runNpm('test:fast', cleanTestEnv))
  const commercialBuildEnv = {
    WRIST_SHOP_RELEASE_PATH: relative(projectRoot, startupDist),
    WRIST_SHOP_OUTPUT_PATH: './build',
    WRIST_SHOP_COMMERCIAL_MODE: mode,
    ...(mode === 'release' ? {
      WRIST_SHOP_LICENSE_SECRET_FILE: process.env.WRIST_SHOP_LICENSE_SECRET_FILE || ''
    } : {})
  }
  const productionMaterialAudit = mode === 'release'
    ? auditProductionLicenseInput(process.env.WRIST_SHOP_LICENSE_SECRET_FILE)
    : { status: 'NOT_REQUIRED' }
  let sellerVectorAudit = { status: mode === 'release' ? 'FAIL' : 'NOT_REQUIRED' }
  const vector = baseline.productionLicenseTestVector
  const vectorComplete = isCompleteProductionTestVector(vector)
  if (mode === 'release' && productionMaterialAudit.status === 'PASS' && vectorComplete) {
    const sellerEnvironment = {
      WRIST_SHOP_LICENSE_SECRET_FILE: process.env.WRIST_SHOP_LICENSE_SECRET_FILE
    }
    const generated = runProcess(
      process.execPath,
      ['tools/license-generator/generate-license.mjs', vector.deviceCode],
      sellerEnvironment
    )
    const generatedCode = generated.output.match(/Activation Code:\s*([^\s]+)/)?.[1] || ''
    const verified = runProcess(
      process.execPath,
      [
        'tools/license-generator/generate-license.mjs',
        '--verify',
        vector.deviceCode,
        vector.activationCode
      ],
      sellerEnvironment
    )
    sellerVectorAudit = {
      status: generated.ok && verified.ok &&
        generatedCode === vector.activationCode && /\bVALID\b/.test(verified.output)
        ? 'PASS'
        : 'FAIL',
      generatedCodeMatches: generatedCode === vector.activationCode,
      verifyPassed: verified.ok && /\bVALID\b/.test(verified.output)
    }
  } else if (mode === 'release' && !vectorComplete) {
    sellerVectorAudit = {
      status: 'FAIL',
      code: 'PRODUCTION_LICENSE_TEST_VECTOR_INCOMPLETE',
      generatedCodeMatches: false,
      verifyPassed: false
    }
  }
  report.productionVerifierMaterial = {
    ...productionMaterialAudit,
    testVector: sellerVectorAudit
  }
  if (mode === 'release') {
    addStep('production-license-secret', 'Production License secret', {
      status: productionMaterialAudit.status,
      note: productionMaterialAudit.status === 'PASS'
        ? 'external Production material identity confirmed'
        : productionMaterialAudit.code
    })
    addStep('production-verifier-material', 'Production verifier material match', {
      status: productionMaterialAudit.status === 'PASS' && sellerVectorAudit.status === 'PASS'
        ? 'PASS'
        : 'FAIL',
      note: productionMaterialAudit.status === 'PASS'
        ? `seller=${productionMaterialAudit.sellerFingerprint} build=${productionMaterialAudit.buildVerifierFingerprint} vector=${sellerVectorAudit.status}`
        : productionMaterialAudit.code
    })
  }
  const productionPreflightPassed = mode !== 'release' || (
    productionMaterialAudit.status === 'PASS' && sellerVectorAudit.status === 'PASS'
  )
  const buildResult = productionPreflightPassed
    ? runProcess(
        process.execPath,
        ['scripts/build-edition.js', 'full', 'build'],
        commercialBuildEnv
      )
    : { ok: false, output: 'production verifier material preflight failed' }
  const startupBuildFiles = listRpkFiles(startupDist)
  const startupBuildOk = buildResult.ok && startupBuildFiles.length === 1 && /(build success|Project build and generate files)/i.test(buildResult.output)
  const startupActivationCode = mode === 'release' && productionPreflightPassed && startupBuildOk
    ? runProcess(process.execPath, [
        'tools/license-generator/generate-license.mjs',
        'WS-4CPM-G9YE'
      ], {
        WRIST_SHOP_LICENSE_SECRET_FILE: process.env.WRIST_SHOP_LICENSE_SECRET_FILE || ''
      }).output.match(/Activation Code:\s*([^\s]+)/)?.[1] || ''
    : ''
  addStep('startup-bundle', 'STARTUP_BUNDLE', startupBuildOk ? runNodeTests(
    ['scripts/check-startup-bundle.mjs'],
    startupActivationCode ? { WRIST_SHOP_STARTUP_ACTIVATION_CODE: startupActivationCode } : cleanTestEnv
  ) : { status: 'FAIL', note: 'isolated build did not produce a fresh RPK' })
  addStep('commonjs', 'CommonJS tests', runNodeTests(['tests/startupCommonJs.test.js'], cleanTestEnv))
  addStep('determinism', 'Determinism smoke', runNpm('test:determinism'))
  addStep('lint', 'Lint', runNpm('lint'))
  addStep('version-config', 'Version/config validation', runNodeTests(['tests/configValidator.test.js', 'tests/startupCommonJs.test.js'], cleanTestEnv))
  addStep('frozen-core', 'M3 frozen-core integrity audit', { status: report.frozenCoreAudit.status })
  addStep('dev-only-scan', 'Dev-only feature scan', { status: report.devOnlyScan.status, note: `${report.devOnlyScan.hits.length} source hits` })
  addStep('seller-scan', 'Seller-tool leakage scan', { status: report.sellerLeakage.status })
  let rpkFiles = startupBuildFiles
  if (mode === 'dev' && rpkFiles.length) {
    const destination = resolve(finalDist, rpkFiles[0].split(sep).pop())
    copyFileSync(rpkFiles[0], destination)
    rpkFiles = [destination]
  } else if (mode === 'release') {
    if (canRunSignedReleaseBuild(
      mode,
      report.signingGate.status,
      productionPreflightPassed
    )) {
      const release = runProcess(
        process.execPath,
        ['scripts/build-edition.js', 'full', 'release'],
        {
          WRIST_SHOP_RELEASE_PATH: relative(projectRoot, finalDist),
          WRIST_SHOP_OUTPUT_PATH: './build',
          WRIST_SHOP_COMMERCIAL_MODE: 'release',
          WRIST_SHOP_LICENSE_SECRET_FILE: process.env.WRIST_SHOP_LICENSE_SECRET_FILE || ''
        }
      )
      rpkFiles = listRpkFiles(finalDist)
      const releaseBuildOk = release.ok && rpkFiles.length === 1 && !/(build error|certification path|error:)/i.test(release.output)
      addStep('rpk-build', 'RPK build', releaseBuildOk ? { status: 'PASS' } : { status: 'FAIL', note: 'production toolkit/signing failed' })
    } else if (report.signingGate.status === 'PASS') {
      rpkFiles = []
      addStep('rpk-build', 'RPK build', {
        status: 'FAIL',
        note: 'production verifier material preflight failed; candidate build blocked'
      })
    } else if (startupBuildFiles.length === 1) {
      const originalName = startupBuildFiles[0].split(sep).pop()
      const destination = resolve(finalDist, originalName.replace('.debug.', '.content-release.'))
      copyFileSync(startupBuildFiles[0], destination)
      rpkFiles = [destination]
      addStep('rpk-build', 'RPK build', {
        status: 'PENDING',
        note: 'CONTENT-RELEASE-RPK uses toolkit development signing; NOT STORE SIGNED'
      })
    } else {
      rpkFiles = []
      addStep('rpk-build', 'RPK build', { status: 'FAIL', note: 'functional release-content build unavailable' })
    }
  } else addStep('rpk-build', 'RPK build', rpkFiles.length ? { status: 'PASS', note: 'debug RPK produced by isolated startup build' } : { status: 'FAIL', note: 'no RPK produced' })
  if (!report.testResults.some((item) => item.id === 'rpk-build')) addStep('rpk-build', 'RPK build', { status: rpkFiles.length ? 'PASS' : 'FAIL' })
  if (rpkFiles.length === 1) {
    const path = rpkFiles[0]
    const audit = auditRpk(
      path,
      mode,
      {
        gitCommit: report.git.commit,
        edition: `full-${mode}`,
        version: baseline.version.versionName
      },
      mode === 'release' ? baseline.productionLicenseMaterialSha256 : null
    )
    const stat = statSync(path)
    report.artifact = {
      path: relativePath(path),
      bytes: stat.size,
      KiB: Number((stat.size / 1024).toFixed(2)),
      sha256: hashFile(path),
      embeddedGitCommit: audit.provenance.gitCommit,
      audit,
      signing: mode === 'release' && report.signingGate.status !== 'PASS'
        ? 'CONTENT-RELEASE-RPK — NOT STORE SIGNED'
        : mode === 'release' ? 'PRODUCTION-SIGNED' : 'DEVELOPMENT-SIGNED',
      sizeStatus: stat.size < baseline.rpkMaxBytesExclusive ? 'PASS' : 'FAIL',
      version: audit.manifest
    }
    const packedVerifierResult = mode === 'release' &&
      audit.verifierMaterialAudit.status === 'PASS'
      ? runNodeTests(['scripts/check-startup-bundle.mjs'], {
          WRIST_SHOP_STARTUP_RPK: path,
          WRIST_SHOP_STARTUP_ACTIVATION_CODE: startupActivationCode,
          WRIST_SHOP_PRODUCTION_TEST_DEVICE_CODE:
            baseline.productionLicenseTestVector.deviceCode,
          WRIST_SHOP_PRODUCTION_TEST_ACTIVATION_CODE:
            baseline.productionLicenseTestVector.activationCode,
          WRIST_SHOP_PRODUCTION_TEST_WRONG_CODE:
            baseline.productionLicenseTestVector.wrongCode,
          WRIST_SHOP_PRODUCTION_TEST_WRONG_DEVICE_CODE:
            baseline.productionLicenseTestVector.wrongDeviceCode
        })
      : mode === 'release'
        ? { status: 'FAIL', note: audit.verifierMaterialAudit.code }
        : { status: 'NOT_REQUIRED' }
    report.artifact.packedVerifierTest = packedVerifierResult
    if (audit.sellerPathLeaks.length || audit.sellerContentHits.length || audit.secretHits.length) {
      report.sellerLeakage.status = 'FAIL'
    }
    addStep('rpk-content', 'RPK content audit', { status: audit.status })
    if (mode === 'release') {
      addStep('rpk-verifier-material', 'RPK verifier material match', {
        status: audit.verifierMaterialAudit.status,
        note: `expected=${audit.verifierMaterialAudit.expectedFingerprint || 'n/a'} rpk=${audit.verifierMaterialAudit.rpkVerifierFingerprint || 'n/a'} copies=${audit.verifierMaterialAudit.copyCount}`
      })
      addStep('rpk-verifier-vector', 'Final RPK verifier fixed vector', packedVerifierResult)
    }
    addStep('rpk-size', 'RPK size', { status: report.artifact.sizeStatus, note: `${stat.size} bytes` })
    addStep('sha256', 'SHA-256', { status: 'PASS', note: report.artifact.sha256 })
  } else {
    report.artifact = null
    addStep('rpk-content', 'RPK content audit', { status: 'FAIL', note: `expected one RPK, found ${rpkFiles.length}` })
    if (mode === 'release') {
      addStep('rpk-verifier-material', 'RPK verifier material match', { status: 'FAIL', note: 'artifact unavailable' })
      addStep('rpk-verifier-vector', 'Final RPK verifier fixed vector', { status: 'FAIL', note: 'artifact unavailable' })
    }
    addStep('rpk-size', 'RPK size', { status: 'FAIL', note: 'artifact unavailable' })
    addStep('sha256', 'SHA-256', { status: 'FAIL', note: 'artifact unavailable' })
  }
  const restoreAudit = compareTree(preBuildSource, Object.keys(preBuildSource))
  report.buildSourceRestore = restoreAudit
  report.legacyDistPreservation = compareLegacyDist(legacyBefore)
  report.m3FinalPreservation.afterSha256 = report.m3FinalPreservation.path && existsSync(report.m3FinalPreservation.path) ? hashFile(report.m3FinalPreservation.path) : null
  report.m3FinalPreservation.unchanged = !report.m3FinalPreservation.path || report.m3FinalPreservation.afterSha256 === report.m3FinalPreservation.sha256
  if (!report.m3FinalPreservation.unchanged) report.m3FinalPreservation.status = 'FAIL'
  if (report.legacyDistPreservation.status === 'FAIL') report.testResults.push({ id: 'artifact-isolation', label: 'Legacy dist preservation', status: 'FAIL', note: report.legacyDistPreservation.changed.join(', ') })
  if (report.buildSourceRestore.status === 'FAIL') report.testResults.push({ id: 'build-source-restore', label: 'Build source restore', status: 'FAIL', note: report.buildSourceRestore.changed.join(', ') })
  const codeFailed = report.testResults.some((item) => item.status === 'FAIL') ||
    report.frozenCoreAudit.status === 'FAIL' ||
    report.commonJsAudit.status === 'FAIL' ||
    report.licenseProtocolAudit.status === 'FAIL' ||
    report.m3FinalPreservation.status === 'FAIL'
  report.codeGate = { status: codeFailed ? 'FAIL' : 'PASS' }
  report.securityImplementationGate = {
    symmetricDrmRisk: baseline.symmetricDrmRisk,
    sellerToolLeakage: report.sellerLeakage.status,
    status: report.sellerLeakage.status === 'PASS' ? 'PASS' : 'FAIL'
  }
  report.overallStatus = report.codeGate.status === 'FAIL' ||
    report.securityImplementationGate.status === 'FAIL' ||
    report.deviceGate.status !== 'PASS' ||
    report.signingGate.status !== 'PASS'
    ? 'FAIL'
    : 'PASS'
  atomicReport(resolve(reportDir, 'latest.json'), `${JSON.stringify(report, null, 2)}\n`)
  atomicReport(resolve(reportDir, 'latest.txt'), humanReport(report))
  return report
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('commercial-release-gate.mjs')) {
  try {
    const args = parseArgs(process.argv.slice(2))
    const report = await runGate(args)
    process.exitCode = report.overallStatus === 'PASS' ? 0 : 1
  } catch (error) {
    mkdirSync(reportDir, { recursive: true })
    const failed = { timestamp: new Date().toISOString(), overallStatus: 'FAIL', error: `${error.name}: ${error.message}` }
    atomicReport(resolve(reportDir, 'latest.json'), `${JSON.stringify(failed, null, 2)}\n`)
    atomicReport(resolve(reportDir, 'latest.txt'), `COMMERCIAL RELEASE GATE: FAIL\n${failed.error}\n`)
    console.error(`COMMERCIAL_RELEASE_GATE_FAILED ${failed.error}`)
    process.exitCode = 1
  }
}
