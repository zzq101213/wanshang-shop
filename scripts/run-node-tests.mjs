import { readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const loaderPath = resolve(projectRoot, 'scripts', 'src-esm-loader.mjs')
const loaderUrl = pathToFileURL(loaderPath).href

function expandTestArgument(argument) {
  if (!argument.endsWith('/*.test.js')) return [argument]
  const directory = argument.slice(0, -'/*.test.js'.length)
  return readdirSync(resolve(projectRoot, directory))
    .filter((name) => name.endsWith('.test.js'))
    .sort()
    .map((name) => join(directory, name))
}

const fastExcluded = new Set([
  'coinCurve.test.js',
  'demandDiversity.test.js',
  'ecoStress.test.js',
  'focusStat.test.js',
  'inventoryBuildup.test.js',
  'popularitySim.test.js',
  'stress100.test.js'
])
const argumentsList = process.argv.slice(2)
const suite = argumentsList.includes('--suite=fast') ? 'fast' : 'all'
const testFiles = argumentsList
  .filter((argument) => !argument.startsWith('--suite='))
  .flatMap(expandTestArgument)
  .filter((filePath) => suite !== 'fast' || !fastExcluded.has(basename(filePath)))
const result = spawnSync(
  process.execPath,
  ['--no-warnings', '--experimental-loader', loaderUrl, '--test', ...testFiles],
  { cwd: projectRoot, stdio: 'inherit' }
)

if (result.error) throw result.error
process.exitCode = result.status === null ? 1 : result.status
