import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { versionConfig } from '../src/common/config/version.js'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function readJson(relativePath) {
  return JSON.parse(readFileSync(resolve(projectRoot, relativePath), 'utf8'))
}

test('Vela source boundary stays CommonJS', () => {
  assert.deepEqual(readJson('src/package.json'), { type: 'commonjs' })
})

test('release metadata stays at 1.3.20 Build44 for 336x480', () => {
  const manifest = readJson('src/manifest.json')
  assert.equal(manifest.versionName, '1.3.20')
  assert.equal(manifest.versionCode, 44)
  assert.equal(manifest.config.designWidth, 336)
  assert.equal(versionConfig.versionName, '1.3.20')
  assert.equal(versionConfig.versionCode, 44)
})
