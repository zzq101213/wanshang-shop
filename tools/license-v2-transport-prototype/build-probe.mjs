import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, unlinkSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const prototypeRoot = dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)
const { CompileMode, VelaUxBuilder } = require('aiot-toolkit')
const sharedIcon = resolve(prototypeRoot, '..', '..', 'src', 'common', 'assets', 'ui', 'app_icon_round.png')

for (const name of ['vela-interconnect-probe', 'vela-bluetooth-probe', 'vela-crypto-probe']) {
  const projectRoot = resolve(prototypeRoot, name)
  const generatedIcon = resolve(projectRoot, 'src', 'icon.png')
  const outputPath = resolve(projectRoot, 'build')
  const releasePath = resolve(projectRoot, 'dist')
  mkdirSync(outputPath, { recursive: true })
  mkdirSync(releasePath, { recursive: true })
  for (const artifact of readdirSync(releasePath).filter((file) => file.endsWith('.rpk'))) {
    unlinkSync(resolve(releasePath, artifact))
  }
  copyFileSync(sharedIcon, generatedIcon)
  const probeSources = [
    resolve(projectRoot, 'src', 'app.ux'),
    resolve(projectRoot, 'src', 'pages', 'index', 'index.ux')
  ]
  for (const source of probeSources) renameSync(`${source}.probe`, source)

  try {
    const builder = new VelaUxBuilder()
    await builder.build(projectRoot, {
      mode: CompileMode.DEVELOPMENT,
      outputPath: './build',
      releasePath: './dist'
    })

    const artifacts = existsSync(releasePath)
      ? readdirSync(releasePath).filter((file) => file.endsWith('.rpk'))
      : []
    if (artifacts.length !== 1) throw new Error(`${name} did not produce exactly one RPK`)
    console.log(resolve(releasePath, artifacts[0]))
  } finally {
    for (const source of probeSources) {
      if (existsSync(source)) renameSync(source, `${source}.probe`)
    }
    if (existsSync(generatedIcon)) unlinkSync(generatedIcon)
  }
}
