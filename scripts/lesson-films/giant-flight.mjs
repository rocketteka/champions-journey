import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { generateImage, OUT } from './gemini.mjs'
import { api, BENCH } from './replicate.mjs'
import { FINALISTS } from './herd-scenes.mjs'

export const FLIGHT = path.join(OUT, 'giant-flight-final')
export const END_REFERENCE = path.join(OUT, 'images/herd-reframe-b-flight-with-giants.png')
export const START_REFERENCE = path.join(OUT, 'images/giant-flight-b-derived-overhead-v2.png')
export const FRAME_PROMPT = `Re-photograph the supplied paper dinosaur valley from a COMPLETELY DIFFERENT CAMERA ANGLE: a high overhead drone viewpoint, approximately 80 metres ABOVE the near giant, tilted 75 degrees DOWN. This MUST look unmistakably aerial. We see the TOP of the giant's head, broad back and shoulders; very little of its chest. Its head is below the camera. NO HORIZON, NO SKY, NO side-profile portrait. The entire image is land, river, forest and animals seen from above. Do not merely zoom out or extend the supplied image.

Treat the reference as a three-dimensional physical set and move the camera up, keeping the set and creatures intact. The same huge jade paper sauropod is in the lower-left part of the view; its whole body is now readable from above, neck pointing diagonally toward the upper-right and single long tail extending behind it. The same six sauropods ahead follow the teal river away toward the top of the frame. Their backs and shadows dominate in this high view. The near giant is still much larger in perspective than the distant herd.

Retain the recognizable continuous pale-teal river corridor, low orange terraced LEFT bank, higher orange terraced RIGHT bank, and the dense intricate conifer and fern forest bordering both banks. Follow the same river bends and sandbars from the supplied set; changes in apparent layout must follow the high camera perspective, not a different geography. Preserve animal designs, seven total animals, their overall placement, fine curved layered cardstock bodies, accordion neck folds, tiny dignified eyes, warm dawn illumination from far down the valley, jade/cream/ochre colors and beautiful paper fiber detail. Wide 28mm cinema perspective. The nearest giant occupies about one quarter of the frame width, with enough forest and river around it for an airborne camera to descend beside it in the next ten seconds. Cinematic depth and scale, beautiful shafts of light and long shadows, a genuine high bird's-eye opening frame. A coherent elevated view of this same world, not a new illustration. No labels, arrows, panels, text, borders or camera equipment.`

export const MOTION_PROMPT = `One continuous ten-second cinematic camera flight between the supplied starting and ending frames, two camera positions in the SAME folded-paper sauropod valley. No transition or dissolve between pictures: physically travel through one stable three-dimensional scene.\nCAMERA: Begin high above and behind the near-left giant, looking down across the herd and winding teal river. During seconds 0–3, glide forward above its back while descending in a smooth shallow arc toward its right shoulder. During seconds 3–7, continue descending and moving forward beside the giant; its layered-paper shoulder grows large in the left foreground through natural perspective, its long neck rises beside us, and the far herd stays visible down the river. During seconds 7–10, glide alongside and just past the front of its shoulder at neck height, revealing its calm profile close on the left and the glowing valley ahead on the right. Ease into the supplied final framing without stopping the living scene. Keep safe open space beside the animal. Never fly through its body, a neck or a tree. Strong coherent parallax: nearby paper folds and foliage move faster than the distant banks. Camera motion must be evident from the first second.\nHERD: The giant and the six animals ahead keep walking slowly in their established direction down the river corridor. They take deliberate alternating steps, feet lift and plant with weight, bodies advance with subtle vertical sway, necks counterbalance gently, tails follow with restrained inertia. Preserve each individual; no new animals appear or disappear. The near giant may naturally obscure the herd as we pass, with correct foreground occlusion.\nCONTINUITY: Keep the same river branches, orange terraced banks, forest, lighting, animal colors, body proportions and delicate paper construction throughout. The river and cliffs remain fixed in world space while the camera moves. Retain finely pleated necks, curved layered cardstock bodies, tiny dignified eyes, matte fiber grain and warm dawn rim light. The changing view comes from camera travel and walking, never stretching the landscape or resizing animals. A majestic, immersive flight among enormous gentle creatures, with substantial spatial movement. No cuts, crossfades, wobbling terrain, rubber necks, frozen animals, foot sliding, merged bodies, species changes, realistic skin, cartoon faces or text. Silent shot, no speech or music.`

const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const save = async (file, data) => { await fs.writeFile(`${file}.tmp`, JSON.stringify(data, null, 2)); await fs.rename(`${file}.tmp`, file) }
const exists = async file => { try { await fs.access(file); return true } catch (e) { if (e.code === 'ENOENT') return false; throw e } }
function redact(prediction) { for (const [k,v] of Object.entries(prediction.input || {})) if (typeof v === 'string' && v.startsWith('data:')) prediction.input[k] = '[inline image; reference SHA256 saved separately]'; return prediction }

async function createStart() {
  console.log(await generateImage({ id: 'giant-flight-b-derived-overhead-v2', prompt: FRAME_PROMPT, references: [{ path: path.join(OUT, 'images/giant-flight-b-derived-overhead.png'), role: 'EXACT SELECTED WORLD AND CHARACTER REFERENCE. Reposition the camera higher and farther back in this scene while preserving its geography, animals and material. This will be the earlier camera position of a continuous shot ending near this supplied view.' }], size: '4K', ratio: '16:9' }))
}

async function prepare() {
  await fs.mkdir(FLIGHT, { recursive: true })
  for (const [label, file] of [['start', START_REFERENCE], ['end', END_REFERENCE]]) {
    // Technical delivery copies keep identical aspect ratio and stay below the providers' image-size limits.
    execFileSync('ffmpeg', ['-y','-v','error','-i',file,'-vf','scale=2752:1536','-pix_fmt','rgb24','-frames:v','1',path.join(FLIGHT, `${label}-reference.png`)])
    execFileSync('ffmpeg', ['-y','-v','error','-i',file,'-vf','scale=2752:1536','-q:v','2','-pix_fmt','yuvj444p','-frames:v','1',path.join(FLIGHT, `${label}-reference.jpg`)])
  }
  await fs.writeFile(path.join(FLIGHT, 'shared-motion-prompt.txt'), `${MOTION_PROMPT}\n`)
  await fs.writeFile(path.join(FLIGHT, 'starting-frame-prompt.txt'), `${FRAME_PROMPT}\n`)
  const references = {}
  for (const label of ['start', 'end']) { const file = path.join(FLIGHT, `${label}-reference.jpg`); const bytes = await fs.readFile(file); references[label] = { file, preview: path.join(FLIGHT, `${label}-reference.png`), bytes: bytes.length, sha256: hash(bytes), preparation: '2752 × 1536 high-quality JPEG, 4:4:4 chroma, FFmpeg q=2; no creative changes' } }
  await save(path.join(FLIGHT, 'plan.json'), { selectedDirection: 'User selected B and requested a coherent descent from above to a fly-past beside the giant. The unrelated A image is not an input.', references, originalReferences: { start: START_REFERENCE, end: END_REFERENCE }, models: FINALISTS, duration: 10, estimatedVideoCostUsd: FINALISTS.reduce((n,m) => n+10*m.rate,0), createdAt: new Date().toISOString() })
  console.log(JSON.stringify({ folder: FLIGHT, references, promptLength: MOTION_PROMPT.length }))
}

async function submit() {
  const plan = JSON.parse(await fs.readFile(path.join(FLIGHT, 'plan.json'), 'utf8'))
  if (plan.estimatedVideoCostUsd > 4) throw new Error('Flight benchmark exceeds $4 planned video cost')
  if (MOTION_PROMPT.length > 2500) throw new Error('Prompt too long for common model limit')
  const images = {}
  for (const label of ['start','end']) {
    const bytes = await fs.readFile(plan.references[label].file)
    if (hash(bytes) !== plan.references[label].sha256) throw new Error('Reference changed after preparation')
    images[label] = `data:image/jpeg;base64,${bytes.toString('base64')}`
  }
  for (const model of FINALISTS) {
    const file = path.join(FLIGHT, `${model.key}.json`)
    if (await exists(file)) { console.log(`${model.name}: existing record; no duplicate submission`); continue }
    const endField = model.key === 'kling-3' ? 'end_image' : 'last_frame_image'
    const input = { ...model.input, prompt: MOTION_PROMPT, [model.imageField]: images.start, [endField]: images.end }
    // LTX's explicit downward crane control reinforces the requested descent.
    if (model.key === 'ltx-2-3') input.camera_motion = 'jib_down'
    const schema = model.key === 'seedance-1-5' ? JSON.parse(await fs.readFile(path.join(BENCH,'schemas/bytedance--seedance-1.5-pro-ui-schema.json'),'utf8')) : JSON.parse(await fs.readFile(path.join(BENCH,'schemas',`${model.model.replace('/','--')}.json`),'utf8')).latest_version.openapi_schema
    const spec = schema.components.schemas.Input
    for (const k of spec.required || []) if (!(k in input)) throw new Error(`Missing ${k}`)
    for (const [k,v] of Object.entries(input)) {
      let field = spec.properties[k]
      if (!field) throw new Error(`Undocumented field ${k}`)
      if (field.allOf?.[0]?.$ref) field = { ...field, ...schema.components.schemas[field.allOf[0].$ref.split('/').at(-1)] }
      if (field.enum && !field.enum.includes(v)) throw new Error(`Invalid ${k}`)
    }
    const record = { ...model, references: plan.references, input: { ...input, [model.imageField]: '[inline start image]', [endField]: '[inline end image]' }, status: 'submitting', submittedAt: new Date().toISOString(), estimatedCostUsd: model.rate * 10 }
    await save(file, record)
    try {
      const prediction = redact(await api(`/v1/models/${model.model}/predictions`, { method: 'POST', body: { input } }))
      Object.assign(record,{ prediction, predictionId: prediction.id, status: prediction.status })
      await save(file, record)
      console.log(JSON.stringify({ model: model.name, status: prediction.status, id: prediction.id, estimatedCostUsd: record.estimatedCostUsd }))
    } catch (error) { Object.assign(record,{ status: error.httpStatus ? 'rejected' : 'unknown', error: error.message }); await save(file,record); throw error }
  }
}

async function status() {
  const results = await Promise.allSettled(FINALISTS.map(async model => {
    const file = path.join(FLIGHT, `${model.key}.json`)
    if (!await exists(file)) return { model: model.name, status: 'not-submitted' }
    const record = JSON.parse(await fs.readFile(file,'utf8'))
    if (!record.predictionId) return { model: model.name, status: record.status, error: record.error }
    if (!['succeeded','failed','canceled'].includes(record.status)) { record.prediction = redact(await api(`/v1/predictions/${record.predictionId}`)); record.status=record.prediction.status; await save(file,record) }
    if (record.status === 'succeeded' && !record.localOutput) {
      const url = typeof record.prediction.output === 'string' ? record.prediction.output : record.prediction.output?.[0]
      if (!url?.startsWith('https://')) throw new Error('Unexpected output URL')
      const response = await fetch(url,{signal:AbortSignal.timeout(60000)})
      if (!response.ok) throw new Error(`Download HTTP ${response.status}`)
      const bytes = Buffer.from(await response.arrayBuffer())
      const localOutput = path.join(FLIGHT, `${model.key}.mp4`)
      await fs.writeFile(localOutput,bytes)
      Object.assign(record,{localOutput,outputUrl:url,outputBytes:bytes.length,sha256:hash(bytes)})
      await save(file,record)
    }
    return { model: model.name, status: record.status, error:record.prediction.error, output:record.localOutput, metrics:record.prediction.metrics }
  }))
  results.forEach((result,i)=>console.log(JSON.stringify(result.status==='fulfilled'?result.value:{model:FINALISTS[i].name,error:result.reason.message})))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const actions = { 'create-start': createStart, prepare, submit, status }
  if (!actions[process.argv[2]]) throw new Error('Choose create-start, prepare, submit or status')
  await actions[process.argv[2]]()
}
