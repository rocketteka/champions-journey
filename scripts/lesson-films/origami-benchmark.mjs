import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { OUT } from './gemini.mjs'
import { BENCH, api, replicateToken } from './replicate.mjs'

export const REFERENCE = path.join(OUT, 'images/paper-01-origami-expedition.png')
export const PROMPT = `One continuous ten-second shot, beginning exactly from the supplied image. A charming stop-motion origami adventure: Dima is a friendly green folded-paper Dimetrodon beside a lime-green spiral fern. Preserve his faceted mint-green head and body, cream jaw and belly, four angular animal legs, long tapered tail, expressive inset paper eye and magnificent orange accordion-fold sail. Everything stays visibly made from matte cardstock with crisp creases, paper grain, rigid folded planes and tiny cast shadows. During seconds 0–2, Dima notices the spiral fern and raises his little eyebrow with curiosity. During seconds 2–5, he takes one short careful step toward the fern, plants his feet, and gently leans his head forward until the tip of his snout touches the spiral. At contact during seconds 5–7, the fern bends a little away from his nose and springs back once on its flexible paper stem; its base stays planted. During seconds 7–9, Dima pulls his head back slightly, blinks in amused surprise, then gives a small warm smile. During seconds 9–10, he settles into a relaxed pose as the fern comes to rest. His weight shifts naturally, planted feet remain fixed, and moving limbs articulate at their existing folds. The fan sail retains exactly its shape, folds and attachment to his back. The camera makes one very slow short lateral slide to the right, revealing gentle parallax between the foreground ferns, Dima and the distant folded mountains; his entire body, tail and sail remain comfortably in frame. Warm studio sunlight and the ochre ground, blue paper stream and indigo mountains remain consistent. Deliberate appealing handmade animation with clear anticipation, contact and settle. No cuts, zooms, new objects, extra limbs, morphing, rubbery stretching, skin, plastic surfaces, floating feet or changing sail. Silent scene: no speech, music, subtitles or text.`

export const MODELS = [
  { key: 'kling-3', name: 'Kling 3.0 Pro', model: 'kwaivgi/kling-v3-video', imageField: 'start_image', nominalResolution: '1080p', ratePerSecond: 0.224, testCostUsd: 2.24, input: { mode: 'pro', duration: 10, generate_audio: false } },
  { key: 'seedance-1-5', name: 'Seedance 1.5 Pro', model: 'bytedance/seedance-1.5-pro', imageField: 'image', nominalResolution: '1080p requested; verify output', ratePerSecond: 0.06, testCostUsd: 0.60, input: { duration: 10, resolution: '1080p', fps: 24, generate_audio: false, camera_fixed: false } },
  { key: 'wan-2-6', name: 'Wan 2.6', model: 'wan-video/wan-2.6-i2v', imageField: 'image', nominalResolution: '1080p', ratePerSecond: 0.15, testCostUsd: 1.50, input: { duration: 10, resolution: '1080p', multi_shots: false, enable_prompt_expansion: false } },
  { key: 'ltx-2-3', name: 'LTX 2.3 Pro', model: 'lightricks/ltx-2.3-pro', imageField: 'image', nominalResolution: '1080p', ratePerSecond: 0.08, testCostUsd: 0.80, input: { task: 'image_to_video', duration: 10, resolution: '1080p', fps: 24, aspect_ratio: '16:9', camera_motion: 'none', generate_audio: false } },
  { key: 'hailuo-2-3', name: 'Hailuo 2.3', model: 'minimax/hailuo-2.3', imageField: 'first_frame_image', nominalResolution: '768p', ratePerSecond: 0.056, testCostUsd: 0.56, input: { duration: 10, resolution: '768p', prompt_optimizer: false } },
]

const recordPath = key => path.join(BENCH, `${key}.json`)
async function save(file, data) {
  await fs.writeFile(`${file}.tmp`, JSON.stringify(data, null, 2))
  await fs.rename(`${file}.tmp`, file)
}

async function uploadReference() {
  const file = path.join(BENCH, 'reference-upload.json')
  try { return JSON.parse(await fs.readFile(file, 'utf8')) } catch (e) { if (e.code !== 'ENOENT') throw e }
  const bytes = await fs.readFile(REFERENCE)
  const form = new FormData()
  form.append('content', new Blob([bytes], { type: 'image/png' }), 'origami-dima.png')
  const res = await fetch('https://api.replicate.com/v1/files', {
    method: 'POST', headers: { Authorization: `Bearer ${await replicateToken()}` }, body: form,
    signal: AbortSignal.timeout(60000),
  })
  if (!res.ok) throw new Error(`Reference upload returned HTTP ${res.status}`)
  const uploaded = await res.json()
  if (!uploaded.urls?.get) throw new Error('Upload did not return a file URL')
  const record = { ...uploaded, localPath: REFERENCE, sha256: crypto.createHash('sha256').update(bytes).digest('hex') }
  await save(file, record)
  return record
}

function validateInput(input, schema) {
  const spec = schema.components.schemas.Input
  for (const required of spec.required || []) if (!(required in input)) throw new Error(`Missing input: ${required}`)
  for (const [key, value] of Object.entries(input)) {
    let field = spec.properties[key]
    if (!field) throw new Error(`Undocumented input: ${key}`)
    if (field.allOf?.[0]?.$ref) field = { ...field, ...schema.components.schemas[field.allOf[0].$ref.split('/').at(-1)] }
    if (field.enum && !field.enum.includes(value)) throw new Error(`Unsupported ${key}: ${value}`)
    if (field.minimum != null && value < field.minimum) throw new Error(`${key} below minimum`)
    if (field.maximum != null && value > field.maximum) throw new Error(`${key} above maximum`)
  }
}

async function submit() {
  await fs.mkdir(BENCH, { recursive: true })
  const expectedCost = MODELS.reduce((sum, model) => sum + model.testCostUsd, 0)
  if (expectedCost > 6) throw new Error('Comparison exceeds the $6 planned generation ceiling')
  if (PROMPT.length > 2500) throw new Error('Prompt exceeds Kling input limit')
  await fs.writeFile(path.join(BENCH, 'golden-prompt.txt'), `${PROMPT}\n`)
  await save(path.join(BENCH, 'comparison-plan.json'), {
    reference: REFERENCE, selection: 'User explicitly selected Origami Expedition', prompt: PROMPT,
    durationSeconds: 10, plannedCostUsd: expectedCost, productionBudgetUsd: 100,
    productionSeconds: 660, costBasis: 'Published Replicate pricing retrieved for selected settings; excludes tax, revisions, images, narration and editing',
    models: MODELS, createdAt: new Date().toISOString(),
  })
  const uploaded = await uploadReference()
  for (const model of MODELS) {
    const file = recordPath(model.key)
    try { await fs.access(file); console.log(`Existing submission record: ${model.name}; skipping`); continue } catch (e) { if (e.code !== 'ENOENT') throw e }
    const input = { prompt: PROMPT, [model.imageField]: uploaded.urls.get, ...model.input }
    const metadata = JSON.parse(await fs.readFile(path.join(BENCH, 'schemas', `${model.model.replace('/', '--')}.json`), 'utf8'))
    // The current public playground/API schema exposes resolution for Seedance;
    // the models.get response has an older schema lacking that documented field.
    const schema = model.key === 'seedance-1-5'
      ? JSON.parse(await fs.readFile(path.join(BENCH, 'schemas/bytedance--seedance-1.5-pro-ui-schema.json'), 'utf8'))
      : metadata.latest_version.openapi_schema
    validateInput(input, schema)
    const record = { ...model, input, discoveredVersion: metadata.latest_version.id, status: 'submitting', startedAt: new Date().toISOString() }
    await save(file, record)
    try {
      const prediction = await api(`/v1/models/${model.model}/predictions`, { method: 'POST', body: { input } })
      Object.assign(record, { predictionId: prediction.id, prediction, status: prediction.status })
      await save(file, record)
      console.log(JSON.stringify({ model: model.name, id: prediction.id, status: prediction.status, expectedCostUsd: model.testCostUsd }))
    } catch (error) {
      record.status = error.httpStatus ? 'rejected' : 'unknown'
      record.error = error.message
      await save(file, record)
      console.error(`${model.name}: ${error.message}; no automatic resubmission`)
      if (!error.httpStatus || [401,402,403,429].includes(error.httpStatus)) break
    }
  }
}

async function status() {
  const results = await Promise.allSettled(MODELS.map(async model => {
    const file = recordPath(model.key)
    let record
    try { record = JSON.parse(await fs.readFile(file, 'utf8')) } catch (e) { if (e.code === 'ENOENT') return { model: model.name, status: 'not-submitted' }; throw e }
    if (!record.predictionId) return { model: model.name, status: record.status, error: record.error }
    if (!['succeeded','failed','canceled'].includes(record.status)) {
      record.prediction = await api(`/v1/predictions/${record.predictionId}`)
      record.status = record.prediction.status
      await save(file, record)
    }
    const prediction = record.prediction
    if (record.status === 'succeeded' && !record.localOutput) {
      const url = typeof prediction.output === 'string' ? prediction.output : prediction.output?.[0]
      if (typeof url !== 'string' || !url.startsWith('https://')) throw new Error(`${model.name}: unexpected output shape`)
      const response = await fetch(url, { signal: AbortSignal.timeout(120000) })
      if (!response.ok) throw new Error(`Download ${model.name}: HTTP ${response.status}`)
      const bytes = Buffer.from(await response.arrayBuffer())
      const output = path.join(BENCH, `${model.key}.mp4`)
      await fs.writeFile(output, bytes)
      Object.assign(record, { localOutput: output, outputUrl: url, outputBytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') })
      await save(file, record)
    }
    return { model: model.name, id: prediction.id, status: record.status, error: prediction.error, output: record.localOutput, metrics: prediction.metrics, elapsedSeconds: prediction.started_at ? Math.round((Date.now()-Date.parse(prediction.started_at))/1000) : null }
  }))
  for (let i = 0; i < results.length; i++) console.log(JSON.stringify(results[i].status === 'fulfilled' ? results[i].value : { model: MODELS[i].name, error: results[i].reason.message }))
}

async function retryFileInput(key) {
  const model = MODELS.find(model => model.key === key)
  if (!model) throw new Error('Unknown model')
  const file = recordPath(key)
  const previous = JSON.parse(await fs.readFile(file, 'utf8'))
  if (previous.status !== 'failed' || previous.retryOf) throw new Error('Only one explicit retry of a terminal failed first attempt is allowed')
  await fs.writeFile(path.join(BENCH, `${key}.attempt-1.json`), JSON.stringify(previous, null, 2), { flag: 'wx' })
  const bytes = await fs.readFile(REFERENCE)
  const hash = crypto.createHash('sha256').update(bytes).digest('hex')
  const input = { prompt: PROMPT, [model.imageField]: `data:image/png;base64,${bytes.toString('base64')}`, ...model.input }
  const record = { ...model, input: { ...input, [model.imageField]: `[inline PNG, sha256 ${hash}]` }, retryOf: previous.predictionId, retryReason: 'First attempt failed while fetching or recognizing uploaded reference; send identical PNG bytes directly', status: 'submitting', startedAt: new Date().toISOString() }
  await save(file, record)
  try {
    const prediction = await api(`/v1/models/${model.model}/predictions`, { method: 'POST', body: { input } })
    if (prediction.input?.[model.imageField]?.startsWith('data:')) prediction.input[model.imageField] = record.input[model.imageField]
    Object.assign(record, { predictionId: prediction.id, prediction, status: prediction.status })
    await save(file, record)
    console.log(JSON.stringify({ model: model.name, id: prediction.id, status: prediction.status, retryOf: previous.predictionId }))
  } catch (error) {
    record.status = error.httpStatus ? 'rejected' : 'unknown'
    record.error = error.message
    await save(file, record)
    throw error
  }
}

if (process.argv[2] === 'submit') await submit()
if (process.argv[2] === 'status') await status()
if (process.argv[2] === 'retry-file-input') await retryFileInput(process.argv[3])
