/**
 * Hero stills: the chosen creature design (a reference sheet) placed into a real
 * film shot, ready to be animated from a single frame.
 *   node scripts/lesson-films/film/hero-still.mjs <lesson> <refImage> <id> "<scene prompt>" [--pro]
 * Writes artifacts/lesson-films/<lesson>/hero/<id>.png (+ .json). Paid: ~$0.06 (Nano Banana 2, default) or ~$0.13 (--pro).
 * `hero-shots.mjs` runs the whole shot list of a lesson through `renderStill` below.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readKey } from '../../clay-pipeline.mjs'
import { FILMS } from './paths.mjs'
import { stillPrompt } from './creatures.mjs'

/** One still from one reference image (or none, or several `refs`). Returns the info record that is also written next to the PNG. */
export async function renderStill({ lesson, ref, id, scene, pro = false, refs = [] }) {
  // Nano Banana 2 by default: once a Pro-made reference exists, the cheaper model keeps the look. `--pro` for a first sheet.
  const MODEL = pro ? 'gemini-3-pro-image' : 'gemini-3.1-flash-image'
  const dir = path.join(FILMS, lesson, 'hero'); await fs.mkdir(dir, { recursive: true })
  const out = path.join(dir, `${id}.png`)
  const prompt = stillPrompt(lesson, scene)
  const parts = []
  for (const r of [ref, ...refs].filter(Boolean)) parts.push({ inlineData: { mimeType: 'image/png', data: (await fs.readFile(r)).toString('base64') } })
  parts.push({ text: prompt })
  const info = { id, lesson, model: MODEL, ref, refs, prompt, startedAt: new Date().toISOString() }
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': readKey() },
        body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '16:9', imageSize: '2K' } } }),
        signal: AbortSignal.timeout(300000),
      })
      const json = await res.json()
      const part = (json.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData)
      if (res.ok && part) { await fs.writeFile(out, Buffer.from(part.inlineData.data, 'base64')); info.status = 'complete'; info.usage = json.usageMetadata; break }
      info.status = 'retry'; info.error = json?.error?.message ?? JSON.stringify(json).slice(0, 300)
    } catch (e) { info.status = 'retry'; info.error = String(e) }
    await new Promise((r) => setTimeout(r, 8000 * attempt))
  }
  await fs.writeFile(path.join(dir, `${id}.json`), JSON.stringify(info, null, 2))
  return { ...info, out }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [lesson, ref, id, scene] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  if (!lesson || !ref || !id || !scene) throw new Error('usage: hero-still.mjs <lesson> <refImage> <id> "<scene>" [--pro]')
  const info = await renderStill({ lesson, ref, id, scene, pro: process.argv.includes('--pro') })
  console.log(JSON.stringify({ id, status: info.status, out: info.out }))
}
