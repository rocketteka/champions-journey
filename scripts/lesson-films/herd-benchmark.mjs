import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { api, BENCH } from './replicate.mjs'
import { HERD, SCENES, FINALISTS } from './herd-scenes.mjs'

const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const recordPath = (scene, model) => path.join(HERD, `${scene.key}-${model.key}.json`)
const exists = async file => { try { await fs.access(file); return true } catch (error) { if (error.code === 'ENOENT') return false; throw error } }
const save = async (file, data) => { await fs.writeFile(`${file}.tmp`, JSON.stringify(data, null, 2)); await fs.rename(`${file}.tmp`, file) }
function redactPrediction(prediction) {
  for (const [key, value] of Object.entries(prediction.input || {})) {
    if (typeof value === 'string' && value.startsWith('data:')) prediction.input[key] = '[inline reference image; SHA256 saved in submission record]'
  }
  return prediction
}

async function validate(input, model) {
  const schema = model.key === 'seedance-1-5'
    ? JSON.parse(await fs.readFile(path.join(BENCH, 'schemas/bytedance--seedance-1.5-pro-ui-schema.json'), 'utf8'))
    : JSON.parse(await fs.readFile(path.join(BENCH, 'schemas', `${model.model.replace('/', '--')}.json`), 'utf8')).latest_version.openapi_schema
  const spec = schema.components.schemas.Input
  for (const key of spec.required || []) if (!(key in input)) throw new Error(`Missing required input ${key}`)
  for (const [key, value] of Object.entries(input)) {
    let field = spec.properties[key]
    if (!field) throw new Error(`Undocumented input ${key}`)
    if (field.allOf?.[0]?.$ref) field = { ...field, ...schema.components.schemas[field.allOf[0].$ref.split('/').at(-1)] }
    if (field.enum && !field.enum.includes(value)) throw new Error(`Invalid ${key}: ${value}`)
    if (field.maxLength && typeof value === 'string' && value.length > field.maxLength) throw new Error(`${key} too long`)
  }
}

async function submit(sceneKey) {
  await fs.mkdir(HERD, { recursive: true })
  const reviewFile = path.join(HERD, 'review-state.json')
  if (await exists(reviewFile)) {
    const review = JSON.parse(await fs.readFile(reviewFile, 'utf8'))
    if (review.status === 'starting-frame-rejected') throw new Error('The user rejected this starting-frame round. Select and prepare a revised frame before submitting videos.')
  }
  const scene = SCENES.find(scene => scene.key === sceneKey)
  if (!scene) throw new Error('Choose aerial or footsteps')
  const total = FINALISTS.reduce((sum, model) => sum + model.rate * 10 * SCENES.length, 0)
  if (total > 8) throw new Error('Final round exceeds planned $8 video-generation ceiling')
  if (SCENES.some(scene => scene.videoPrompt.length > 2500)) throw new Error('A prompt exceeds the common Kling length limit')
  const bytes = await fs.readFile(scene.reference)
  const sha256 = hash(bytes)
  await fs.copyFile(scene.reference, path.join(HERD, `${scene.key}-reference.png`))
  await fs.writeFile(path.join(HERD, `${scene.key}-prompt.txt`), `${scene.videoPrompt}\n`)
  await save(path.join(HERD, 'plan.json'), { lesson: 'sauropod', authorization: 'User requested final motion/scenario tests and explicitly selected the three winners: Kling, Seedance and LTX', scenes: SCENES, models: FINALISTS, plannedVideoCostUsd: total, updatedAt: new Date().toISOString(), productionSeconds: 660, note: 'Review round only; no full-course generation. Rates from official Replicate pricing saved during this session. Excludes still-image cost and tax.' })
  for (const model of FINALISTS) {
    const file = recordPath(scene, model)
    if (await exists(file)) { console.log(`${scene.key}/${model.key}: existing record; no duplicate submission`); continue }
    const input = { prompt: scene.videoPrompt, [model.imageField]: `data:image/png;base64,${bytes.toString('base64')}`, ...model.input }
    await validate(input, model)
    const record = { scene: scene.key, sceneTitle: scene.title, ...model, input: { ...input, [model.imageField]: `[inline PNG, SHA256 ${sha256}]` }, reference: scene.reference, referenceSha256: sha256, status: 'submitting', startedAt: new Date().toISOString(), expectedCostUsd: model.rate * 10 }
    await save(file, record)
    try {
      const prediction = redactPrediction(await api(`/v1/models/${model.model}/predictions`, { method: 'POST', body: { input } }))
      Object.assign(record, { predictionId: prediction.id, prediction, status: prediction.status })
      await save(file, record)
      console.log(JSON.stringify({ scene: scene.title, model: model.name, id: prediction.id, status: prediction.status, estimatedCostUsd: record.expectedCostUsd }))
    } catch (error) {
      Object.assign(record, { status: error.httpStatus ? 'rejected' : 'unknown', error: error.message })
      await save(file, record)
      throw error
    }
  }
}

async function status() {
  const jobs = SCENES.flatMap(scene => FINALISTS.map(model => ({ scene, model })))
  const results = await Promise.allSettled(jobs.map(async ({ scene, model }) => {
    const file = recordPath(scene, model)
    if (!await exists(file)) return { scene: scene.key, model: model.name, status: 'not-submitted' }
    const record = JSON.parse(await fs.readFile(file, 'utf8'))
    if (!record.predictionId) return { scene: scene.key, model: model.name, status: record.status, error: record.error }
    if (!['succeeded', 'failed', 'canceled'].includes(record.status)) {
      record.prediction = redactPrediction(await api(`/v1/predictions/${record.predictionId}`))
      record.status = record.prediction.status
      await save(file, record)
    }
    if (record.status === 'succeeded' && !record.localOutput) {
      const output = record.prediction.output
      const url = typeof output === 'string' ? output : output?.[0]
      if (!url?.startsWith('https://')) throw new Error('Unexpected output URL')
      const response = await fetch(url, { signal: AbortSignal.timeout(60000) })
      if (!response.ok) throw new Error(`Output download failed: HTTP ${response.status}`)
      const bytes = Buffer.from(await response.arrayBuffer())
      const localOutput = path.join(HERD, `${scene.key}-${model.key}.mp4`)
      await fs.writeFile(localOutput, bytes)
      Object.assign(record, { localOutput, outputUrl: url, outputBytes: bytes.length, outputSha256: hash(bytes) })
      await save(file, record)
    }
    return { scene: scene.key, model: model.name, status: record.status, output: record.localOutput, error: record.prediction.error, metrics: record.prediction.metrics }
  }))
  for (let i = 0; i < results.length; i++) console.log(JSON.stringify(results[i].status === 'fulfilled' ? results[i].value : { scene: jobs[i].scene.key, model: jobs[i].model.name, error: results[i].reason.message }))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === 'submit') await submit(process.argv[3])
  else if (process.argv[2] === 'status') await status()
  else throw new Error('Usage: herd-benchmark.mjs submit <scene> | status')
}
