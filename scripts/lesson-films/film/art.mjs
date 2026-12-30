/**
 * Film art in the app's own clay style — same STYLE text and same model as
 * `scripts/gen-art.mjs`, so the film's dinosaur is the app's dinosaur.
 *
 *   node scripts/lesson-films/film/art.mjs <lesson> [id ...]     # missing only
 *   node scripts/lesson-films/film/art.mjs <lesson> --force id   # redo one
 *
 * Items live in ART_SETS below. Kinds: `cutout` (single subject on white →
 * alpha PNG via the app's flood fill, kept at full size), `scene` (wide 16:9
 * background), `card` (16:9 explainer poster on cream). `ref` names another
 * item or an app art file (`app:dino-dimetrodon`) whose look must be kept.
 * Paid: about $0.13 per 2K image. Records with prompts sit beside the files.
 */
import fs from 'node:fs'
import path from 'node:path'
import { PNG } from 'pngjs'
import { STYLE, readKey, decode, cutBackground } from '../../clay-pipeline.mjs'
import { FILMS, ROOT } from './paths.mjs'

const MODEL = 'gemini-3-pro-image'
const MATERIAL = STYLE.split('\n').filter((l) => /clay render|Matte surface|candy palette|no text/.test(l)).join('\n')
const STYLE_CUTOUT = `${STYLE}\n- Exception to the view rule: use exactly the view described in the subject (side view means a true side view).`
const STYLE_SCENE = `Style rules, follow exactly:\n${MATERIAL}\n- A wide scene filling the whole 16:9 frame edge to edge, like a plasticine diorama photographed slightly from above; soft even light from the upper left.\n- Chunky simple forms, few big shapes, no fine detail, no tiny objects.\n- No animals, no people, no characters anywhere in the scene unless the subject says so.\n- Absolutely no text, letters, digits, logos.`
const STYLE_CARD = `Style rules, follow exactly:\n${MATERIAL}\n- A tidy explainer poster in 16:9: subjects stand on a faint cream floor line on a plain warm cream (#F6EEDC) background, evenly spaced, with soft contact shadows only under them; generous empty margin in the upper third for a title to be added later.\n- Chunky simple forms readable from far away. Absolutely no text, letters, digits, arrows, logos.`

// Second look for comparison: bold flat 2D cartoon (thick ink outlines, flat candy fills), same palette.
const FLAT_LOOK = `- Bold flat 2D cartoon illustration for a children's TV channel: a clean vector look with thick uniform dark-navy (#0F2540) outlines around every shape, flat fills with at most one flat darker tone for shading, no gradients, no textures, no 3D render, no photorealism.\n- Bright cheerful candy palette: coral orange, warm yellow, mint green, sky blue, soft lilac, cream. Saturated and joyful.\n- Chunky rounded simple shapes, big friendly round eyes with a white highlight, few details, readable when shrunk to 80 pixels.\n- Absolutely no text, no letters, no digits, no logos.`
const FLAT = {
  cutout: `Style rules, follow exactly:\n${FLAT_LOOK}\n- One single centered subject, generous even margin, no ground line, no cast shadow, nothing under it. Use exactly the view described in the subject.\n- The subject itself never uses pure white — use cream for its lightest parts.\n- Background: plain solid pure white (#FFFFFF), completely empty, edge to edge.`,
  scene: `Style rules, follow exactly:\n${FLAT_LOOK}\n- A wide flat cartoon landscape filling the whole 16:9 frame edge to edge: big simple sky, rounded layered hills, a few simple trees and ferns at the sides, a wide open flat ground in the middle and front where large animals could stand and walk. No animals, no people, no characters unless the subject says so.`,
  card: `Style rules, follow exactly:\n${FLAT_LOOK}\n- A tidy explainer poster in 16:9: subjects stand on one flat cream ground line on a plain very light cream (#FFF7E6) background, evenly spaced, no shadows; generous empty margin in the upper third for a title to be added later.`,
}
const SAURO = 'sauro-stand'
const SAME_SAURO = 'Draw exactly the same cartoon sauropod character as in the reference image — same mint-green body, cream belly, row of small lilac spots along the back, same tiny head with big friendly eyes, same thick outlines and flat style — but now:'
const SAME_BIP = 'Redraw the robot mascot from the reference image in bold flat 2D cartoon style (thick dark-navy outlines, flat fills, no 3D shading), keeping its design: a mint-green rounded square body, a big cream screen face with two round black eyes, a small light bulb antenna on top, stubby mint arms. Pose:'
const DIMA = 'app:dino-dimetrodon'
const SAME = 'Draw exactly the same character as in the reference image — same species, exactly the same soft-lilac body, cream belly and coral-orange sail colours (do not shift the hue), same friendly face with round black eyes, same clay style — but now:'
export const ART_SETS = {
  sauropod: [
    { id: 'sauro-stand', kind: 'cutout', flat: true, subject: `a cute cartoon sauropod dinosaur in a true side view facing left: a big round mint-green body with a cream belly, a very long curved neck rising up with a tiny head at the top with big friendly round eyes and a small smile, four thick column legs planted, a long tapering tail, a row of small soft-lilac spots along the back` },
    { id: 'sauro-walk-a', kind: 'cutout', flat: true, ref: SAURO, subject: `${SAME_SAURO} walking in a true side view facing left, the front-left and back-right legs stepping forward, the other two back, neck held forward and up` },
    { id: 'sauro-walk-b', kind: 'cutout', flat: true, ref: SAURO, subject: `${SAME_SAURO} walking in a true side view facing left, the opposite step: the front-right and back-left legs forward, the other two back, neck held forward and up` },
    { id: 'sauro-reach', kind: 'cutout', flat: true, ref: SAURO, subject: `${SAME_SAURO} standing still in a true side view facing left with all four feet planted, its neck stretched high up and forward to the upper left, head tilted up as if reaching leaves at the top of a tall tree, mouth slightly open` },
    { id: 'sauro-head', kind: 'cutout', flat: true, ref: SAURO, subject: `${SAME_SAURO} a big close-up of only its tiny head and the top of its neck in side view facing left, cheerfully chewing with a few mint-green leaves sticking out of its mouth, eyes half closed with pleasure` },
    { id: 'sauro-foot', kind: 'cutout', flat: true, ref: SAURO, subject: `${SAME_SAURO} only one huge thick column leg and its broad round foot with cream toenails, seen from the side, filling the picture from top to bottom, the rest of the body out of the picture` },
    { id: 'bip-wave', kind: 'cutout', flat: true, ref: 'app:bip-wave', subject: `${SAME_BIP} one stubby arm waving hello, gentle smile` },
    { id: 'bip-think', kind: 'cutout', flat: true, ref: 'app:bip-think', subject: `${SAME_BIP} one arm touching its chin, one eye squinting, a flat thinking mouth` },
    { id: 'bip-happy', kind: 'cutout', flat: true, ref: 'app:bip-happy', subject: `${SAME_BIP} both arms raised in a cheer, a wide happy smile, antenna glowing` },
    { id: 'bip-oops', kind: 'cutout', flat: true, ref: 'app:bip-oops', subject: `${SAME_BIP} arms spread apart, big worried round eyes, a small wobbly frown` },
    { id: 'kid', kind: 'cutout', flat: true, subject: `a small cartoon child standing and looking up, wearing a coral-red cap, a cream t-shirt, sky-blue shorts and mint sneakers, seen from the side` },
    { id: 'tree', kind: 'cutout', flat: true, subject: `a very tall cartoon tree, just a plant with no face, no eyes and no mouth: a thin straight lilac-brown trunk and a big round fluffy mint-green leafy top, seen from the front` },
    { id: 'leaf', kind: 'cutout', flat: true, subject: `a single simple cartoon leaf in mint green with a cream center vein, seen flat from above; just a leaf, no face, no eyes, no mouth` },
    { id: 'bg-day', kind: 'scene', flat: true, subject: `a wide flat cartoon prehistoric landscape in daylight: a big sky-blue sky with two cream clouds, rounded soft-lilac hills far away, coral-orange rocks, a winding sky-blue river crossing the far middle, mint-green ferns and a few simple round trees at the left and right edges, and a wide open flat sand-yellow ground across the middle and front` },
    { id: 'card-house', kind: 'card', flat: true, ref: SAURO, subject: `${SAME_SAURO} standing in a true side view on the left with its neck raised high, next to a five-storey cartoon apartment house on the right of exactly the same height as its raised head, with five clear rows of windows and a flat roof, and a tiny cartoon child in a coral-red cap standing at the foot of the house looking up, all on one ground line` },
    { id: 'card-elephants', kind: 'card', flat: true, ref: SAURO, subject: `${SAME_SAURO} standing on the left pan of a big cartoon balance scale (tall central stand, level beam, two flat pans hanging on strings), while on the right pan stand exactly ten small grey cartoon elephants in two neat rows of five, each clearly separate and countable; the beam is perfectly level` },
  ],
  dimetrodon: [
    { id: 'dima-walk-a', kind: 'cutout', ref: DIMA, subject: `${SAME} the dimetrodon walking, seen in a true side view facing left, the two left legs stepping forward and the right legs back, mouth closed, calm friendly eyes, tail held straight behind` },
    { id: 'dima-walk-b', kind: 'cutout', ref: DIMA, subject: `${SAME} the dimetrodon walking, seen in a true side view facing left, the opposite step: the right legs forward and the left legs back, mouth closed, calm friendly eyes, tail held straight behind` },
    { id: 'dima-growl', kind: 'cutout', ref: DIMA, subject: `${SAME} the dimetrodon standing in a true side view facing left, head raised, mouth wide open in a big cute roar showing a few fat cream teeth, tiny angry eyebrows, front legs braced` },
    { id: 'dima-sleep', kind: 'cutout', ref: DIMA, subject: `${SAME} the dimetrodon curled up asleep on the ground in a side view, eyes closed, mouth a small flat line, its sail turned a pale cool blue-lilac instead of coral` },
    { id: 'dima-teeth', kind: 'cutout', ref: DIMA, subject: `${SAME} a big close-up of only the dimetrodon's head in side view facing left, mouth wide open, showing two clearly different kinds of fat cream clay teeth: two long big ones near the front and a row of small ones further back` },
    { id: 'dima-stand', kind: 'cutout', ref: DIMA, subject: `${SAME} the dimetrodon standing still in a true side view facing left, all four legs planted, head level, mouth closed, looking ahead` },
    { id: 'sun', kind: 'cutout', subject: `a fat warm yellow clay sun with twelve short rounded rays around a round face-less disc, seen straight on` },
    { id: 'bug', kind: 'cutout', subject: `a small chunky clay beetle in sky blue with two fat cream wing covers, six stubby legs and two round black eyes, seen from the side` },
    { id: 'kid', kind: 'cutout', subject: `a small chunky clay child figure standing and looking up, wearing a coral-red cap, a cream t-shirt and sky-blue shorts, mint sneakers, seen from the side` },
    { id: 'car', kind: 'cutout', subject: `a fat chunky clay toy family car in coral orange with big cream wheels with black tyres and sky-blue windows, seen in a true side view` },
    { id: 'ferns', kind: 'cutout', subject: `three fat clay ferns of different heights in mint green with thick rounded fronds, standing side by side with clear gaps between them, seen from the front` },
    { id: 'bg-dawn', kind: 'scene', subject: `a wide prehistoric landscape at dawn made of clay: a soft pink-and-lilac sky with a warm glow low on the horizon, rounded coral-orange rocky hills in the distance, a winding sky-blue clay river, a few fat mint-green ferns and round lilac boulders at the sides, and a wide flat open ground of warm sand in the middle and front where a large animal could stand` },
    { id: 'bg-day', kind: 'scene', ref: 'bg-dawn', subject: `exactly the same clay landscape as in the reference, same hills, river, ferns and boulders in the same places, but now in bright full daylight: a clear sky-blue sky with two fat cream clay clouds, warm cheerful light` },
    { id: 'card-scale', kind: 'card', ref: DIMA, subject: `${SAME} the dimetrodon standing in a true side view on the left, next to a fat clay toy family car in coral orange of exactly the same length as the dimetrodon (nose to tail), and a tiny clay child in a coral-red cap standing between them, all three on the same floor line` },
    { id: 'card-time', kind: 'card', ref: DIMA, subject: `${SAME} a long winding clay road in warm sand colour seen from above, coming from the far top of the picture to the near bottom; at the far end of the road stands the same dimetrodon, small; in the middle of the road stands a lilac clay dinosaur with cream spikes down its back; at the near end stands a small clay child in a coral-red cap; a few mint ferns beside the road` },
    { id: 'card-family', kind: 'card', ref: DIMA, subject: `${SAME} on the left half, the same dimetrodon standing close together with a chunky sitting cat in warm yellow and a small clay child in a coral-red cap, like a friendly family photo; on the right half, standing apart from them, a lilac clay dinosaur with cream spikes down its back; all on one floor line` },
  ],
}

const [lesson, ...rest] = process.argv.slice(2)
const force = rest.includes('--force')
const only = rest.filter((a) => !a.startsWith('--'))
const items = ART_SETS[lesson]; if (!items) throw new Error(`no art set for ${lesson}`)
const dir = path.join(FILMS, lesson, 'art'); fs.mkdirSync(dir, { recursive: true })
const key = readKey()

function onWhite(file) { // app art is transparent; the model reads transparency as a checkerboard
  const png = PNG.sync.read(fs.readFileSync(file)), out = new PNG({ width: png.width, height: png.height })
  for (let i = 0; i < png.data.length; i += 4) { const a = png.data[i + 3] / 255; for (let c = 0; c < 3; c++) out.data[i + c] = Math.round(png.data[i + c] * a + 255 * (1 - a)); out.data[i + 3] = 255 }
  return PNG.sync.write(out)
}
function referenceBytes(ref) {
  if (ref.startsWith('app:')) return onWhite(path.join(ROOT, 'public/art', `${ref.slice(4)}.png`))
  const raw = path.join(dir, `${ref}.raw.png`); if (!fs.existsSync(raw)) throw new Error(`reference ${ref} not drawn yet`)
  return fs.readFileSync(raw)
}
async function draw(prompt, reference, ratio, size) {
  const parts = []
  if (reference) parts.push({ inlineData: { mimeType: 'image/png', data: reference.toString('base64') } })
  parts.push({ text: prompt })
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: ratio, imageSize: size } } }),
      signal: AbortSignal.timeout(300000),
    })
    const json = await res.json()
    if (!res.ok) { if (res.status === 429 || res.status >= 500) { await new Promise((r) => setTimeout(r, 6000 * attempt)); continue } throw new Error(`${res.status}: ${json?.error?.message}`) }
    const part = (json.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData)
    if (part) return { bytes: Buffer.from(part.inlineData.data, 'base64'), usage: json.usageMetadata }
    await new Promise((r) => setTimeout(r, 2000 * attempt))
  }
  throw new Error('no image after three attempts')
}
function cutout(bytes, outFile) { // flood-filled alpha, trimmed to the subject's box with a margin
  const img = decode(bytes), rgba = cutBackground(img.rgba, img.width, img.height), { width, height } = img
  let minX = width, minY = height, maxX = -1, maxY = -1
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (rgba[(y * width + x) * 4 + 3] > 24) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y }
  const pad = 12, x0 = Math.max(0, minX - pad), y0 = Math.max(0, minY - pad), w = Math.min(width, maxX + pad + 1) - x0, h = Math.min(height, maxY + pad + 1) - y0
  const out = new PNG({ width: w, height: h })
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = ((y0 + y) * width + x0 + x) * 4, d = (y * w + x) * 4; for (let c = 0; c < 4; c++) out.data[d + c] = rgba[s + c] }
  fs.writeFileSync(outFile, PNG.sync.write(out))
  return { width: w, height: h }
}

const todo = items.filter((it) => (only.length ? only.includes(it.id) : true))
for (const it of todo) {
  const out = path.join(dir, `${it.id}.png`), raw = path.join(dir, `${it.id}.raw.png`), record = path.join(dir, `${it.id}.json`)
  if (!force && fs.existsSync(out)) { console.log('have', it.id); continue }
  const style = it.flat ? FLAT[it.kind] : it.kind === 'cutout' ? STYLE_CUTOUT : it.kind === 'scene' ? STYLE_SCENE : STYLE_CARD
  const prompt = `${it.ref ? '' : 'A single illustration showing: '}${it.subject}.\n${style}`
  const ratio = it.kind === 'cutout' ? '1:1' : '16:9', size = '2K'
  const info = { id: it.id, kind: it.kind, model: MODEL, ref: it.ref, ratio, size, prompt, startedAt: new Date().toISOString() }
  process.stdout.write(`drawing ${it.id}… `)
  try {
    const { bytes, usage } = await draw(prompt, it.ref ? referenceBytes(it.ref) : null, ratio, size)
    fs.writeFileSync(raw, bytes)
    if (it.kind === 'cutout') Object.assign(info, cutout(bytes, out)); else fs.copyFileSync(raw, out)
    Object.assign(info, { usage, status: 'complete', completedAt: new Date().toISOString() })
    console.log('done')
  } catch (e) { info.status = 'failed'; info.error = e.message; console.log('failed:', e.message) }
  fs.writeFileSync(record, JSON.stringify(info, null, 2))
}
