/**
 * Общий конвейер пластилиновых картинок: стиль, запрос к Gemini, вырезание
 * белого фона, обрезка, уменьшение. Им пользуются `gen-art.mjs` (обложки,
 * двери, Бип) и `gen-heroes.mjs` (герои по ступеням).
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import jpeg from 'jpeg-js'
import { PNG } from 'pngjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const MODEL = 'gemini-3-pro-image'
export const SIZE = 512

export const STYLE = `
Style rules, follow exactly:
- Soft 3D clay render: a cute chunky toy modelled out of matte plasticine. Thick rounded forms, fat soft edges, generously bevelled corners, everything squishy and friendly.
- Matte surface with a faint fine clay grain. Soft even studio light from the upper left, gentle occlusion in the creases. No glossy highlights, no glass, no metal, no chrome, no reflections.
- Bright cheerful candy palette: coral orange, warm yellow, mint green, sky blue, soft lilac, cream. Saturated and joyful, like a children's toy shelf.
- Three-quarter front view with a little depth, slightly from above, like a toy standing on a table in front of you. Not isometric, not a dramatic angle.
- Absolutely no text, no letters, no digits, no numbers, no logos, no brand marks.
- One single centered subject, generous even margin, no frame, no ground plane, no props around it.
- The subject floats on the background: no cast shadow, no reflection, nothing touching or under it.
- The subject itself never uses pure white — use cream or light grey for its lightest parts.
- Chunky and simple enough to stay readable when shrunk to 80 pixels: few big forms, no thin sticks, no fine detail.
- Background: plain solid pure white (#FFFFFF), completely empty, edge to edge.
`

export function readKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY
  const file = path.join(ROOT, '.env')
  if (!fs.existsSync(file)) throw new Error('нет ключа: ни GEMINI_API_KEY, ни .env')
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const eq = line.indexOf('=')
    if (eq < 0) continue
    const k = line.slice(0, eq).trim()
    if (k === 'gemini_api_key' || k === 'GEMINI_API_KEY') return line.slice(eq + 1).trim()
  }
  throw new Error('в .env нет gemini_api_key')
}

/** Запрос к модели. `reference` — PNG-образец: «тот же персонаж, но…». */
export async function draw(key, prompt, reference = null) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${key}`
  const parts = []
  if (reference) parts.push({ inlineData: { mimeType: 'image/png', data: Buffer.from(reference).toString('base64') } })
  parts.push({ text: prompt })
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '1:1', imageSize: '1K' } },
      }),
    })
    const json = await res.json()
    if (!res.ok) {
      const message = json?.error?.message || res.statusText
      if (res.status === 429 || res.status >= 500) { await new Promise((r) => setTimeout(r, 5000 * attempt)); continue }
      throw new Error(`${res.status}: ${message}`)
    }
    const part = (json.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData)
    if (part) return Buffer.from(part.inlineData.data, 'base64')
    await new Promise((r) => setTimeout(r, 2000 * attempt))
  }
  throw new Error('модель не вернула картинку за три попытки')
}

export function decode(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) {
    const png = PNG.sync.read(buf)
    return { rgba: new Uint8Array(png.data), width: png.width, height: png.height }
  }
  const j = jpeg.decode(buf, { useTArray: true })
  return { rgba: new Uint8Array(j.data), width: j.width, height: j.height }
}

/** Заливка белого от краёв кадра — не «все белые пиксели». */
export function cutBackground(rgba, width, height) {
  const outside = new Uint8Array(width * height)
  const isPaper = (i) => {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2]
    return r > 228 && g > 228 && b > 228 && Math.max(r, g, b) - Math.min(r, g, b) < 22
  }
  const stack = []
  for (let x = 0; x < width; x++) stack.push(x, (height - 1) * width + x)
  for (let y = 0; y < height; y++) stack.push(y * width, y * width + width - 1)
  while (stack.length) {
    const i = stack.pop()
    if (outside[i] || !isPaper(i)) continue
    outside[i] = 1
    const x = i % width, y = (i - x) / width
    if (x > 0) stack.push(i - 1)
    if (x < width - 1) stack.push(i + 1)
    if (y > 0) stack.push(i - width)
    if (y < height - 1) stack.push(i + width)
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x
    if (outside[i]) { rgba[i * 4 + 3] = 0; continue }
    const near = (x > 0 && outside[i - 1]) || (x < width - 1 && outside[i + 1]) || (y > 0 && outside[i - width]) || (y < height - 1 && outside[i + width])
    if (!near) continue
    const luma = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]
    if (luma > 190) rgba[i * 4 + 3] = Math.round(Math.max(0, (255 - luma) / 65) * 255)
  }
  return rgba
}

export function trimToSquare(rgba, width, height, pad = 0.06) {
  let minX = width, minY = height, maxX = -1, maxY = -1
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (rgba[(y * width + x) * 4 + 3] > 24) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y }
  }
  if (maxX < 0) return { rgba, width, height }
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2
  const half = (Math.max(maxX - minX, maxY - minY) / 2) * (1 + pad)
  const size = Math.ceil(half * 2)
  const out = new Uint8Array(size * size * 4)
  const x0 = Math.round(cx - half), y0 = Math.round(cy - half)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sx = x0 + x, sy = y0 + y
    if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue
    const s = (sy * width + sx) * 4, d = (y * size + x) * 4
    out[d] = rgba[s]; out[d + 1] = rgba[s + 1]; out[d + 2] = rgba[s + 2]; out[d + 3] = rgba[s + 3]
  }
  return { rgba: out, width: size, height: size }
}

export function downscale(rgba, size, target) {
  const out = new Uint8Array(target * target * 4)
  const step = size / target
  for (let y = 0; y < target; y++) for (let x = 0; x < target; x++) {
    const x0 = Math.floor(x * step), y0 = Math.floor(y * step)
    const x1 = Math.min(size, Math.ceil((x + 1) * step)), y1 = Math.min(size, Math.ceil((y + 1) * step))
    let r = 0, g = 0, b = 0, a = 0, n = 0
    for (let sy = y0; sy < y1; sy++) for (let sx = x0; sx < x1; sx++) {
      const s = (sy * size + sx) * 4, alpha = rgba[s + 3] / 255
      r += rgba[s] * alpha; g += rgba[s + 1] * alpha; b += rgba[s + 2] * alpha; a += alpha; n++
    }
    const d = (y * target + x) * 4
    if (a > 0) { out[d] = Math.round(r / a); out[d + 1] = Math.round(g / a); out[d + 2] = Math.round(b / a) }
    out[d + 3] = Math.round((a / Math.max(1, n)) * 255)
  }
  return out
}

/** Сырой ответ модели → готовый PNG на диске: вырезать фон, обрезать, уменьшить. */
export function finish(bytes, outFile) {
  const img = decode(bytes)
  const cut = cutBackground(img.rgba, img.width, img.height)
  const sq = trimToSquare(cut, img.width, img.height)
  const small = downscale(sq.rgba, sq.width, SIZE)
  const png = new PNG({ width: SIZE, height: SIZE })
  png.data = Buffer.from(small)
  fs.writeFileSync(outFile, PNG.sync.write(png))
}
