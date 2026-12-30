/**
 * One LTX 2.3 Pro image-to-video clip from a single start frame (the approved
 * route: one image, no forced end frame).
 *   node scripts/lesson-films/film/ltx-clip.mjs <lesson> <id> <image> <seconds> "<prompt>" [camera_motion]
 * Writes artifacts/lesson-films/<lesson>/clips/<id>.mp4 (+ .json record). Paid: $0.08/s.
 * A record for the same id blocks a duplicate submission; a per-lesson budget
 * (LTX_BUDGET_USD, default 8) caps total clip spend.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { api } from '../replicate.mjs'
import { FILMS } from './paths.mjs'

const [lesson, id, image, secondsArg, prompt, camera = 'static'] = process.argv.slice(2)
if (!lesson || !id || !image || !secondsArg || !prompt) throw new Error('usage: ltx-clip.mjs <lesson> <id> <image> <seconds> "<prompt>" [camera]')
const seconds = Number(secondsArg)
const dir = path.join(FILMS, lesson, 'clips'); await fs.mkdir(dir, { recursive: true })
const record = path.join(dir, `${id}.json`), output = path.join(dir, `${id}.mp4`)
try { await fs.access(record); throw new Error(`${id}: record exists — inspect it before another paid submission`) } catch (e) { if (e.code !== 'ENOENT') throw e }
let committed = 0
for (const f of await fs.readdir(dir)) if (f.endsWith('.json')) { const r = JSON.parse(await fs.readFile(path.join(dir, f), 'utf8')); if (r.status !== 'rejected') committed += r.estimatedCostUsd || 0 }
if (committed + 0.08 * seconds > Number(process.env.LTX_BUDGET_USD || 8)) throw new Error(`lesson clip budget exceeded (${committed.toFixed(2)} committed)`)
const jpeg = path.join(dir, `${id}-start.jpg`)
execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', image, '-q:v', '2', '-pix_fmt', 'yuvj444p', '-frames:v', '1', jpeg])
const bytes = await fs.readFile(jpeg)
const input = { task: 'image_to_video', prompt, resolution: '1080p', fps: 24, aspect_ratio: '16:9', duration: seconds, camera_motion: camera, generate_audio: true, image: `data:image/jpeg;base64,${bytes.toString('base64')}` }
const info = { id, lesson, model: 'lightricks/ltx-2.3-pro', image, imageSha256: crypto.createHash('sha256').update(bytes).digest('hex'), seconds, camera, prompt, estimatedCostUsd: 0.08 * seconds, status: 'submitting', submittedAt: new Date().toISOString() }
await fs.writeFile(record, JSON.stringify(info, null, 2))
try {
  let p = await api('/v1/models/lightricks/ltx-2.3-pro/predictions', { method: 'POST', body: { input } })
  info.predictionId = p.id; info.status = p.status; await fs.writeFile(record, JSON.stringify(info, null, 2))
  while (!['succeeded', 'failed', 'canceled'].includes(p.status)) { await new Promise((r) => setTimeout(r, 6000)); p = await api(`/v1/predictions/${p.id}`) }
  info.status = p.status; info.metrics = p.metrics; info.error = p.error
  if (p.status !== 'succeeded') throw new Error(`${id}: ${p.status} ${p.error || ''}`)
  const url = typeof p.output === 'string' ? p.output : p.output?.[0]
  const res = await fetch(url, { signal: AbortSignal.timeout(120000) }); if (!res.ok) throw new Error(`download HTTP ${res.status}`)
  await fs.writeFile(output, Buffer.from(await res.arrayBuffer()))
  info.output = output; info.calculatedCostUsd = 0.08 * (p.metrics?.video_output_duration_seconds ?? seconds)
  console.log(JSON.stringify({ id, output, predictionId: p.id, seconds: p.metrics?.video_output_duration_seconds, costUsd: info.calculatedCostUsd }))
} catch (e) { if (info.status === 'submitting') info.status = e.httpStatus ? 'rejected' : 'unknown'; info.error = e.message; throw e } finally { await fs.writeFile(record, JSON.stringify(info, null, 2)) }
