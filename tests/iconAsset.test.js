import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { PNG } from 'pngjs'

const manifest = JSON.parse(readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8'))
const iconUrl = new URL(`../src${manifest.icon}`, import.meta.url)

test('launcher icon uses the round 256px asset with a safe transparent margin', () => {
  assert.equal(manifest.icon, '/common/assets/ui/app_icon_round.png')
  const icon = PNG.sync.read(readFileSync(iconUrl))
  assert.equal(icon.width, 256)
  assert.equal(icon.height, 256)
  assert.ok(statSync(iconUrl).size < 100 * 1024)

  let minX = icon.width
  let minY = icon.height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < icon.height; y += 1) {
    for (let x = 0; x < icon.width; x += 1) {
      const alpha = icon.data[(y * icon.width + x) * 4 + 3]
      if (alpha <= 16) continue
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
  }

  assert.ok(minX >= 20 && minY >= 20)
  assert.ok(maxX <= 235 && maxY <= 235)
  assert.deepEqual([
    icon.data[3],
    icon.data[(icon.width - 1) * 4 + 3],
    icon.data[((icon.height - 1) * icon.width) * 4 + 3],
    icon.data[(icon.width * icon.height - 1) * 4 + 3]
  ], [0, 0, 0, 0])
})
