import { readFile } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourceRootUrl = pathToFileURL(resolve(projectRoot, 'src') + sep).href

export async function load(url, context, nextLoad) {
  if (url.startsWith(sourceRootUrl) && url.endsWith('.js')) {
    return {
      format: 'module',
      source: await readFile(fileURLToPath(url), 'utf8'),
      shortCircuit: true
    }
  }
  return nextLoad(url, context)
}
