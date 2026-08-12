import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)))
const sourceRoot = resolve(projectRoot, 'src')
const sellerRoot = resolve(projectRoot, 'tools', 'license-generator')

function listFiles(directory) {
  return readdirSync(directory).flatMap((name) => {
    const path = resolve(directory, name)
    return statSync(path).isDirectory() ? listFiles(path) : [path]
  })
}

test('seller generator and seller documentation are entirely outside src', () => {
  assert.match(relative(sourceRoot, sellerRoot), /^\.\.[\\/]/)
  for (const file of listFiles(sellerRoot)) {
    assert.match(relative(sourceRoot, file), /^\.\.[\\/]/)
  }
})

test('src does not import or name seller-only CLI, vectors, or batch artifacts', () => {
  const forbidden = [
    'tools/license-generator',
    'generate-license.mjs',
    'test-vectors.json',
    'devices.txt',
    'licenses.csv'
  ]
  for (const file of listFiles(sourceRoot)) {
    const content = readFileSync(file, 'utf8')
    for (const marker of forbidden) {
      assert.equal(content.includes(marker), false, `${relative(projectRoot, file)} contains ${marker}`)
    }
  }
})

test('paused V2 Vela probes cannot be collected by the root AIoT build', () => {
  const probeRoots = [
    resolve(projectRoot, 'tools/license-v2-prototype'),
    resolve(projectRoot, 'tools/license-v2-transport-prototype')
  ]
  for (const root of probeRoots) {
    const uxFiles = listFiles(root).filter((file) => file.endsWith('.ux'))
    assert.deepEqual(uxFiles, [])
  }
})
