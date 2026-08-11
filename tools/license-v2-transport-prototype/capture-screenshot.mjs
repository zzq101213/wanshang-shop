import { writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import grpc from '@grpc/grpc-js'
import protoLoader from '@grpc/proto-loader'

const toolRoot = dirname(fileURLToPath(import.meta.url))
const outputPath = resolve(process.argv[2] || resolve(toolRoot, 'simulator-screen.png'))
const definition = protoLoader.loadSync(resolve(toolRoot, 'emulator-screenshot.proto'), {
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true
})
const api = grpc.loadPackageDefinition(definition).android.emulation.control
const client = new api.EmulatorController('127.0.0.1:8554', grpc.credentials.createInsecure())

const result = await new Promise((resolveResult, reject) => {
  client.getScreenshot({ format: 'PNG', width: 336, height: 480, display: 0 }, (error, response) => {
    if (error) reject(error)
    else resolveResult(response)
  })
})

client.close()
if (!result.image || !result.image.length) throw new Error('Simulator returned an empty screenshot')
writeFileSync(outputPath, result.image)
console.log(JSON.stringify({ outputPath, bytes: result.image.length, width: result.width, height: result.height }))

