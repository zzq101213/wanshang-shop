import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const stockSource = readFileSync(new URL('../src/pages/stock/index.ux', import.meta.url), 'utf8')
const businessSource = readFileSync(new URL('../src/pages/business/index.ux', import.meta.url), 'utf8')
const homeSource = readFileSync(new URL('../src/pages/home/index.ux', import.meta.url), 'utf8')

test('stock plan and feedback are rendered by reactive text nodes', () => {
  assert.match(stockSource, /\{\{planCost\}\}/)
  assert.match(stockSource, /\{\{remainingCoins\}\}/)
  assert.match(stockSource, /\{\{errorMessage\}\}/)
  assert.match(stockSource, /开始营业/)
})

test('business back action opens the pause panel and never navigates backward', () => {
  assert.match(businessSource, /暂停营业/)
  assert.match(businessSource, /保存并返回主页/)
  assert.match(businessSource, /重新开始当天/)
  assert.match(businessSource, /onBackPress\(\)\s*\{\s*this\.openPause\(\)/)
  assert.doesNotMatch(businessSource, /router\.back\s*\(/)
})

test('home no longer presents router.back as an application exit', () => {
  assert.doesNotMatch(homeSource, />退出游戏<\/text>/)
  assert.doesNotMatch(homeSource, /exitGame\(\)[\s\S]*?router\.back\s*\(/)
})
