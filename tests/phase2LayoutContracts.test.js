import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const pageNames = [
  'briefing',
  'stock',
  'business',
  'rules',
  'settings',
  'settlement',
  'ending',
  'full-version-info'
]

const sources = Object.fromEntries(pageNames.map((name) => [
  name,
  readFileSync(new URL(`../src/pages/${name}/index.ux`, import.meta.url), 'utf8')
]))

test('all game pages bundle a local 336 by 480 portrait theme', () => {
  for (const [name, source] of Object.entries(sources)) {
    assert.doesNotMatch(source, /<style\s+src=/, `${name} must not rely on an unbundled external stylesheet`)
    assert.match(source, /\.page\s*\{[\s\S]*?width:\s*336px;[\s\S]*?height:\s*480px;/, `${name} must define the device viewport`)
    assert.match(source, /\.page\s*\{[\s\S]*?position:\s*absolute;[\s\S]*?left:\s*0px;[\s\S]*?top:\s*0px;/, `${name} must anchor the viewport to the physical screen origin`)
    assert.match(source, /background-color:\s*#(?:fff7ec|fff4e5|fff8e8|fff7df);/i, `${name} must use the warm game background`)
    assert.doesNotMatch(source, /width:\s*(?:420|480)px;/, `${name} must not retain landscape widths`)
    assert.doesNotMatch(source, /translateX\(\s*-72px\s*\)/, `${name} must not compensate for the simulator host width`)
  }
})

test('briefing and rules use short portrait text lines', () => {
  assert.match(sources.briefing, />先完成进货<\/text>/)
  assert.match(sources.briefing, />再开始营业<\/text>/)
  assert.match(sources.briefing, />接待顾客并完成订单<\/text>/)
  assert.match(sources.briefing, />市场风向<\/text>/)
  assert.doesNotMatch(sources.briefing, />热销\s*\{\{hotProductName\}\}<\/text>/)
  assert.doesNotMatch(sources.briefing, />冷门\s*\{\{coldProductName\}\}<\/text>/)
  assert.match(sources.rules, />每天先完成进货<\/text>/)
  assert.match(sources.rules, />再开始45秒营业<\/text>/)
})

test('stock keeps its complete interaction area inside the portrait viewport', () => {
  assert.match(sources.stock, /\.product-row\s*\{[\s\S]*?width:\s*316px;/)
  assert.match(sources.stock, /\.start-btn\s*\{[\s\S]*?width:\s*300px;/)
  assert.match(sources.stock, /\{\{errorMessage\}\}/)
})

test('business centers a fixed customer card and defines non-overlapping product controls', () => {
  assert.match(sources.business, /class="\{\{customerCardClass\}\}"/)
  assert.match(sources.business, /\.customer-card\s*\{[\s\S]*?width:\s*300px;/)
  assert.match(sources.business, /\.customer-image\s*\{[\s\S]*?width:\s*9[0-9]px;[\s\S]*?height:\s*9[0-9]px;/)
  assert.match(sources.business, /\.product-row\s*\{[\s\S]*?width:\s*304px;/)
  assert.match(sources.business, /\.product-button\s*\{[\s\S]*?width:\s*14[0-9]px;[\s\S]*?height:\s*(?:48|5[0-9])px;/)
  assert.match(sources.business, /\{\{servedCustomers\}\}/)
  assert.match(sources.business, /class="pause-panel"[^>]*if="\{\{isPaused\}\}"/)
  assert.match(sources.business, /\.pause-panel\s*\{[^}]*position:\s*absolute;[^}]*top:\s*0px;/)
  assert.doesNotMatch(sources.business, /\.pause-panel\s*\{[^}]*left:/)
})

test('settings uses warm cards and both theme accent colors', () => {
  assert.match(sources.settings, /background-color:\s*#fffdf8;/i)
  assert.match(sources.settings, /background-color:\s*#ffa94d;/i)
  assert.match(sources.settings, /background-color:\s*#67c7c0;/i)
})
