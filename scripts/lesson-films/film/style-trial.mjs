/**
 * One scene, several rendering styles, for choosing the course look.
 *   node scripts/lesson-films/film/style-trial.mjs
 * Writes artifacts/lesson-films/style-trial/<key>.png (+ .json with the prompt). Paid, ~$0.13 each.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { readKey } from '../../clay-pipeline.mjs'
import { FILMS } from './paths.mjs'

const MODEL = 'gemini-3-pro-image'
const SCENE = `A wide 16:9 scene for a children's dinosaur show: a cute dimetrodon (a fat soft-lilac body with a cream belly, a big coral-orange sail fin on its back with rounded bumpy spines, four stubby legs, a long thick tail, a friendly smiling head with round black eyes) stands in a three-quarter side view on open sandy ground at the edge of a small winding river at sunrise. A low warm sun glows behind rounded hills; fat ferns and round boulders frame the scene at the sides; the sky is pink and lilac. No text, no letters, no logos, no people.`
const STYLES = {
  'a-clay': `Style: soft 3D clay render — a chunky toy world modelled out of matte plasticine; thick rounded forms, fat soft edges, faint fine clay grain, soft even studio light, no glossy highlights; bright cheerful candy palette (coral, warm yellow, mint, sky blue, lilac, cream); like a plasticine diorama photographed slightly from above.`,
  'b-storybook': `Style: hand-painted children's picture-book illustration in watercolor and gouache on textured paper — soft wet edges, gentle pencil outlines, visible paper grain, warm morning palette with peach, lilac and mint, a few loose splashes; storybook charm like classic European picture books; painterly, not a 3D render.`,
  'c-cinema-3d': `Style: a still from a high-end 3D animated feature film — smooth stylised characters with soft subsurface skin, big expressive glossy eyes, cinematic warm sunrise lighting with soft global illumination and gentle rim light, shallow depth of field, lush but simplified environment; polished, not clay, not paper.`,
  'd-felt': `Style: needle-felted wool stop-motion diorama — every surface made of fuzzy wool fibre with tiny visible fibres, handmade craft charm, felt ferns and felt boulders, a felt sun, warm tabletop studio lighting, slight macro-lens depth of field; cosy and tactile.`,
  'e-paper': `Style: layered cut-paper diorama — every shape cut from coloured cardstock and stacked in layers with soft drop shadows between the layers, crisp cut edges, subtle paper grain, hills as stacked paper strips, the sun as a paper disc with radiating cut rays; handcrafted museum-exhibit feel, no 3D smoothness.`,
}
const key = readKey()
const dir = path.join(FILMS, 'style-trial'); await fs.mkdir(dir, { recursive: true })
await Promise.all(Object.entries(STYLES).map(async ([id, style]) => {
  const out = path.join(dir, `${id}.png`)
  try { await fs.access(out); console.log('have', id); return } catch {}
  const prompt = `${SCENE}\n${style}\nAbsolutely no text, letters, digits or logos anywhere in the image.`
  const info = { id, model: MODEL, prompt, startedAt: new Date().toISOString() }
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '16:9', imageSize: '2K' } } }),
      signal: AbortSignal.timeout(300000),
    })
    const json = await res.json()
    const part = (json.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData)
    if (res.ok && part) { await fs.writeFile(out, Buffer.from(part.inlineData.data, 'base64')); info.status = 'complete'; info.usage = json.usageMetadata; console.log('done', id); break }
    info.status = 'retry'; info.error = json?.error?.message; await new Promise((r) => setTimeout(r, 5000 * attempt))
  }
  await fs.writeFile(path.join(dir, `${id}.json`), JSON.stringify(info, null, 2))
}))
