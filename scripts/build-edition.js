import { existsSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import {
  assertProductionLicenseMaterial,
  extractLicenseMaterialWordCopies,
  fingerprintLicenseMaterial,
  readProductionLicenseSecret,
  renderActiveLicenseSecretModule
} from './license-secret.mjs'

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const releaseBaseline = JSON.parse(readFileSync(
  join(projectRoot, 'scripts', 'commercial-release-baseline.json'),
  'utf8'
))
const editionConfigPath = join(projectRoot, 'src', 'common', 'config', 'edition.js')
const editionConfigSource = readFileSync(editionConfigPath, 'utf8')
const editionModuleUrl = `data:text/javascript;base64,${Buffer.from(editionConfigSource).toString('base64')}`
const { editionConfig, fullEditionConfig } = await import(editionModuleUrl)
const selectedId = process.argv[2]
const command = process.argv[3]
const commercialMode = process.env.WRIST_SHOP_COMMERCIAL_MODE || (
  command === 'release' ? 'release' : 'dev'
)
const editions = { trial: editionConfig, full: fullEditionConfig }
const selected = editions[selectedId]

if (!selected || !['build', 'release'].includes(command)) {
  console.error('用法: node scripts/build-edition.js <trial|full> <build|release>')
  process.exit(2)
}
if (!['dev', 'release'].includes(commercialMode)) {
  console.error('WRIST_SHOP_COMMERCIAL_MODE 必须为 dev 或 release')
  process.exit(2)
}
if (command === 'release' && commercialMode !== 'release') {
  console.error('RELEASE_BUILD_REQUIRES_PRODUCTION_COMMERCIAL_MODE')
  process.exit(2)
}

const manifestPath = join(projectRoot, 'src', 'manifest.json')
const activeEditionPath = join(projectRoot, 'src', 'common', 'config', 'activeEdition.js')
const activeCommercialModePath = join(projectRoot, 'src', 'common', 'config', 'activeCommercialMode.js')
const activeLicenseManagerPath = join(projectRoot, 'src', 'common', 'license', 'activeLicenseManager.js')
const activeLicenseSecretPath = join(projectRoot, 'src', 'common', 'license', 'activeLicenseSecret.js')
const buildProvenancePath = join(projectRoot, 'src', 'common', 'config', 'buildProvenance.js')
const routesPath = join(projectRoot, 'src', 'constants', 'routes.js')
const sourceModuleTypePath = join(projectRoot, 'src', 'package.json')
const originalManifest = readFileSync(manifestPath, 'utf8')
const originalActiveEdition = readFileSync(activeEditionPath, 'utf8')
const originalActiveCommercialMode = readFileSync(activeCommercialModePath, 'utf8')
const originalActiveLicenseManager = readFileSync(activeLicenseManagerPath, 'utf8')
const originalActiveLicenseSecret = readFileSync(activeLicenseSecretPath, 'utf8')
const originalBuildProvenance = readFileSync(buildProvenancePath, 'utf8')
const originalRoutes = readFileSync(routesPath, 'utf8')
const hadSourceModuleType = existsSync(sourceModuleTypePath)
const originalSourceModuleType = hadSourceModuleType
  ? readFileSync(sourceModuleTypePath, 'utf8')
  : null
const manifest = JSON.parse(originalManifest)
manifest.package = selected.packageName
manifest.name = selected.displayName
if (commercialMode === 'release') {
  manifest.router.entry = 'pages/home'
  delete manifest.router.pages['pages/device-diagnostic']
  manifest.config.logLevel = 'error'
}

const exportName = selectedId === 'trial' ? 'editionConfig' : 'fullEditionConfig'
const activeEditionSource = [
  `import { ${exportName} } from './edition.js'`,
  '',
  `export const activeEditionConfig = ${exportName}`,
  ''
].join('\n')
const activeCommercialModeSource = commercialMode === 'release'
  ? "export const COMMERCIAL_DEV_LABEL = ''\n"
  : "export const COMMERCIAL_DEV_LABEL = 'COMMERCIAL DEV ONLY'\n"
const activeLicenseManagerSource = commercialMode === 'release'
  ? [
      "import { createLicenseManager } from './licenseManager.js'",
      '',
      'export const createActiveLicenseManager = createLicenseManager',
      ''
    ].join('\n')
  : [
      "import { createDevLicenseManager } from './devLicenseManager.js'",
      '',
      'export const createActiveLicenseManager = createDevLicenseManager',
      ''
    ].join('\n')
const productionLicenseSecret = commercialMode === 'release'
  ? readProductionLicenseSecret(process.env.WRIST_SHOP_LICENSE_SECRET_FILE)
  : null
const sellerMaterialAudit = productionLicenseSecret
  ? assertProductionLicenseMaterial(
      productionLicenseSecret,
      releaseBaseline.productionLicenseMaterialSha256
    )
  : null
const activeLicenseSecretSource = productionLicenseSecret
  ? renderActiveLicenseSecretModule(productionLicenseSecret)
  : originalActiveLicenseSecret
const renderedMaterialCopies = productionLicenseSecret
  ? extractLicenseMaterialWordCopies(activeLicenseSecretSource)
  : []
const buildMaterialFingerprint = renderedMaterialCopies.length === 1
  ? fingerprintLicenseMaterial(renderedMaterialCopies[0])
  : null
if (
  productionLicenseSecret &&
  buildMaterialFingerprint !== sellerMaterialAudit.fingerprint
) {
  throw new Error('PRODUCTION_VERIFIER_MATERIAL_RENDER_MISMATCH')
}
const gitResult = spawnSync('git', [
  '-c',
  `safe.directory=${projectRoot}`,
  '-C',
  projectRoot,
  'rev-parse',
  'HEAD'
], {
  cwd: projectRoot,
  encoding: 'utf8'
})
const gitCommit = String(gitResult.stdout || '').trim().toLowerCase()
if (gitResult.status !== 0 || !/^[0-9a-f]{40}$/.test(gitCommit)) {
  throw new Error('Unable to resolve the Git commit for build provenance')
}
const buildProvenanceSource = [
  'export const buildProvenanceMarker =',
  `  'WRIST_SHOP_BUILD_PROVENANCE|gitCommit=${gitCommit}|edition=${selectedId}-${commercialMode}|version=${manifest.versionName}'`,
  ''
].join('\n')
const releaseRoutesSource = originalRoutes.replace(
  /^\s*DEVICE_DIAGNOSTIC:\s*['"][^'"]+['"],?\r?\n/m,
  ''
)

try {
  if (sellerMaterialAudit) {
    process.stdout.write(
      `SELLER MATERIAL FINGERPRINT: ${sellerMaterialAudit.displayFingerprint}\n` +
      `BUILD VERIFIER FINGERPRINT: ${sellerMaterialAudit.displayFingerprint}\n`
    )
  }
  // Toolkit 2.0.5's Babel cache can retain feature metadata from isolated
  // probe projects built under the same root. Clear only this generated cache
  // so disabled probe APIs can never contaminate the production manifest.
  const babelCachePath = join(projectRoot, 'node_modules', '.cache', 'babel-loader')
  if (existsSync(babelCachePath)) rmSync(babelCachePath, { recursive: true, force: true })
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  writeFileSync(activeEditionPath, activeEditionSource, 'utf8')
  writeFileSync(activeCommercialModePath, activeCommercialModeSource, 'utf8')
  writeFileSync(activeLicenseManagerPath, activeLicenseManagerSource, 'utf8')
  writeFileSync(activeLicenseSecretPath, activeLicenseSecretSource, 'utf8')
  writeFileSync(buildProvenancePath, buildProvenanceSource, 'utf8')
  if (commercialMode === 'release') writeFileSync(routesPath, releaseRoutesSource, 'utf8')
  // AIoT toolkit 2.0.5 transpiles source modules to CommonJS before Rspack parses
  // them. The project root is ESM for Node tests, so mark only the temporary
  // SDK source tree as CommonJS to ensure recursive imports are bundled.
  writeFileSync(sourceModuleTypePath, '{\n  "type": "commonjs"\n}\n', 'utf8')

  const isolatedReleasePath = process.env.WRIST_SHOP_RELEASE_PATH
  const isolatedOutputPath = process.env.WRIST_SHOP_OUTPUT_PATH
  if (isolatedReleasePath || isolatedOutputPath) {
    const require = createRequire(import.meta.url)
    const { CompileMode, VelaUxBuilder } = require('aiot-toolkit')
    const builder = new VelaUxBuilder()
    await builder.build(projectRoot, {
      mode: command === 'release' ? CompileMode.PRODUCTION : CompileMode.DEVELOPMENT,
      releasePath: isolatedReleasePath || './dist',
      outputPath: isolatedOutputPath || './build'
    })
    process.exitCode = 0
  } else {
    const executable = join(
    projectRoot,
    'node_modules',
    'aiot-toolkit',
    'lib',
    'bin.js'
    )
    const commandArgs = process.versions.electron
      ? [
          '-e',
          `process.defaultApp=true;process.argv.splice(1,0,${JSON.stringify(executable)});require(${JSON.stringify(executable)})`,
          command
        ]
      : [executable, command]
    const result = spawnSync(process.execPath, commandArgs, {
      cwd: projectRoot,
      env: process.versions.electron
        ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
        : process.env,
      encoding: 'utf8'
    })
    if (result.error) throw result.error
    if (result.stdout) process.stdout.write(result.stdout)
    if (result.stderr) process.stderr.write(result.stderr)
    const output = `${result.stdout || ''}${result.stderr || ''}`
    const toolkitFailed = /(build error|missing feature|certification path|fullpackage signature failed|package signature failed)/i.test(output)
    process.exitCode = result.status === null || toolkitFailed ? 1 : result.status
  }
} finally {
  writeFileSync(manifestPath, originalManifest, 'utf8')
  writeFileSync(activeEditionPath, originalActiveEdition, 'utf8')
  writeFileSync(activeCommercialModePath, originalActiveCommercialMode, 'utf8')
  writeFileSync(activeLicenseManagerPath, originalActiveLicenseManager, 'utf8')
  writeFileSync(activeLicenseSecretPath, originalActiveLicenseSecret, 'utf8')
  writeFileSync(buildProvenancePath, originalBuildProvenance, 'utf8')
  writeFileSync(routesPath, originalRoutes, 'utf8')
  if (hadSourceModuleType) {
    writeFileSync(sourceModuleTypePath, originalSourceModuleType, 'utf8')
  } else if (existsSync(sourceModuleTypePath)) {
    unlinkSync(sourceModuleTypePath)
  }
}
