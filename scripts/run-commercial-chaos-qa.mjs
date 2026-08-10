import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const runner = resolve(projectRoot, 'scripts', 'run-node-tests.mjs')
const testFiles = [
  'tests/commercialActivationChaos.test.js',
  'tests/commercialSoakChaos.test.js',
  'tests/commercialStorageChaos.test.js'
]

const result = spawnSync(process.execPath, [runner, ...testFiles], {
  cwd: projectRoot,
  stdio: 'inherit'
})

if (result.error) throw result.error
process.exitCode = result.status === null ? 1 : result.status
