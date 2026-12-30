/**
 * Character design round for one lesson: the same creature in five colourings,
 * rendered the same way, as two-view sheets (side + three-quarter) on a plain
 * background. Anatomy, views and colourings live in `creatures.mjs`.
 *   node scripts/lesson-films/film/character-trial.mjs <lesson> [--flash] [--only=<key>]
 * Writes artifacts/lesson-films/character-trial/<lesson>/<key>.png (+ .json).
 * Paid: ~$0.13 per variant on Pro (the default for a first sheet), ~$0.06 with --flash.
 * The Dimetrodon round (already approved) lives one level up, in character-trial/.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { readKey } from '../../clay-pipeline.mjs'
import { FILMS } from './paths.mjs'
import { CREATURES, sheetPrompt } from './creatures.mjs'

const args = process.argv.slice(2)
const lesson = args.find((a) => !a.startsWith('--'))
const MODEL = args.includes('--flash') ? 'gemini-3.1-flash-image' : 'gemini-3-pro-image'
const only = args.find((a) => a.startsWith('--only='))?.slice(7)
if (!lesson || !CREATURES[lesson]) throw new Error(`usage: character-trial.mjs <lesson>; known: ${Object.keys(CREATURES).join(', ')}`)

const key = readKey()
const dir = lesson === 'dimetrodon' ? path.join(FILMS, 'character-trial') : path.join(FILMS, 'character-trial', lesson)
await fs.mkdir(dir, { recursive: true })
const designs = Object.entries(CREATURES[lesson].designs).filter(([id]) => !only || id === only)

await Promise.all(designs.map(async ([id, design]) => {
  const out = path.join(dir, `${id}.png`)
  try { await fs.access(out); console.log('have', lesson, id); return } catch {}
  const prompt = sheetPrompt(lesson, design)
  const info = { id, lesson, model: MODEL, prompt, startedAt: new Date().toISOString() }
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '16:9', imageSize: '2K' } } }),
        signal: AbortSignal.timeout(300000),
      })
      const json = await res.json()
      const part = (json.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData)
      if (res.ok && part) { await fs.writeFile(out, Buffer.from(part.inlineData.data, 'base64')); info.status = 'complete'; info.usage = json.usageMetadata; console.log('done', lesson, id); break }
      info.status = 'retry'; info.error = json?.error?.message ?? JSON.stringify(json).slice(0, 300)
      console.log('retry', lesson, id, attempt, info.error)
    } catch (e) { info.status = 'retry'; info.error = String(e); console.log('retry', lesson, id, attempt, info.error) }
    await new Promise((r) => setTimeout(r, 8000 * attempt))
  }
  await fs.writeFile(path.join(dir, `${id}.json`), JSON.stringify(info, null, 2))
}))
