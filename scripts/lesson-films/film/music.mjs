/**
 * Music bed for a lesson film — Google Lyria 2 via Replicate (30 s, 48 kHz stereo).
 *
 *   node scripts/lesson-films/film/music.mjs <lesson> <id> "<prompt>" ["<negative prompt>"]
 *
 * Paid action (about $0.06–0.10 per run at the published rate). A record with the
 * prediction ID is written beside the file; an existing record blocks a duplicate run.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { api } from '../replicate.mjs'
import { FILMS } from './paths.mjs'

const [lesson, id, prompt, negative = ''] = process.argv.slice(2)
if (!lesson || !id || !prompt) throw new Error('usage: music.mjs <lesson> <id> "<prompt>" ["<negative>"]')
const dir = path.join(FILMS, lesson, 'audio'); await fs.mkdir(dir, { recursive: true })
const record = path.join(dir, `${id}.json`), output = path.join(dir, `${id}.wav`)
try { await fs.access(record); throw new Error(`${id}: record exists — inspect it before another paid run`) } catch (e) { if (e.code !== 'ENOENT') throw e }
const info = { model: 'google/lyria-2', prompt, negative, submittedAt: new Date().toISOString(), status: 'submitting' }
await fs.writeFile(record, JSON.stringify(info, null, 2))
try {
  let p = await api('/v1/models/google/lyria-2/predictions', { method: 'POST', body: { input: { prompt, ...(negative ? { negative_prompt: negative } : {}) } } })
  info.predictionId = p.id; info.status = p.status; await fs.writeFile(record, JSON.stringify(info, null, 2))
  while (!['succeeded', 'failed', 'canceled'].includes(p.status)) { await new Promise((r) => setTimeout(r, 4000)); p = await api(`/v1/predictions/${p.id}`) }
  info.status = p.status; info.metrics = p.metrics; info.error = p.error
  if (p.status !== 'succeeded') throw new Error(`${id}: ${p.status} ${p.error || ''}`)
  const url = typeof p.output === 'string' ? p.output : p.output?.[0]
  const res = await fetch(url); if (!res.ok) throw new Error(`download HTTP ${res.status}`)
  await fs.writeFile(output, Buffer.from(await res.arrayBuffer()))
  info.output = output; info.outputUrl = url
  console.log(JSON.stringify({ id, output, predictionId: p.id, predictTime: p.metrics?.predict_time }))
} finally { await fs.writeFile(record, JSON.stringify(info, null, 2)) }
