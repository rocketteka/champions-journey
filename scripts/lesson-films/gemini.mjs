import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const OUT = path.join(ROOT, 'artifacts/lesson-concepts/production-v2')
export const IMAGE_MODEL = 'gemini-3.1-flash-image'

export async function readKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY
  const env = await fs.readFile(path.join(ROOT, '.env'), 'utf8')
  const line = env.split(/\r?\n/).find(line => /^\s*(?:gemini_api_key|GEMINI_API_KEY)\s*=/.test(line))
  if (!line) throw new Error('Missing Gemini API key')
  return line.slice(line.indexOf('=') + 1).trim().replace(/^(['"])(.*)\1$/, '$2')
}

export async function models() {
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', {
    headers: { 'x-goog-api-key': await readKey() },
  })
  if (!res.ok) throw new Error(`Model discovery returned HTTP ${res.status}`)
  return (await res.json()).models
}

export async function generateImage({ id, prompt, references = [], size = '2K', ratio = '16:9' }) {
  const folder = path.join(OUT, 'images')
  await fs.mkdir(folder, { recursive: true })
  const output = path.join(folder, `${id}.png`)
  const record = path.join(folder, `${id}.json`)
  try { await fs.access(output); return output } catch {}
  try {
    await fs.access(record)
    throw new Error(`${id}: a request already exists; inspect its status before another submission`)
  } catch (error) { if (error.code !== 'ENOENT') throw error }
  const parts = []
  for (const ref of references) {
    parts.push({ text: ref.role })
    parts.push({ inlineData: { mimeType: ref.path.endsWith('.jpg') ? 'image/jpeg' : 'image/png', data: (await fs.readFile(ref.path)).toString('base64') } })
  }
  parts.push({ text: prompt })
  const info = { id, model: IMAGE_MODEL, prompt, references, size, ratio, startedAt: new Date().toISOString(), status: 'submitting' }
  await fs.writeFile(record, JSON.stringify(info, null, 2))
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${IMAGE_MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': await readKey() },
      body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: ratio, imageSize: size } } }),
      signal: AbortSignal.timeout(300000),
    })
    const data = await res.json()
    if (!res.ok) {
      info.status = 'rejected'
      info.httpStatus = res.status
      info.error = data.error?.message || 'Provider rejected request'
      throw new Error(`${id}: HTTP ${res.status}: ${info.error}`)
    }
    const image = data.candidates?.[0]?.content?.parts?.find(p => p.inlineData && !p.thought)
    if (!image) {
      info.status = 'no-image'
      info.finishReason = data.candidates?.[0]?.finishReason
      throw new Error(`${id}: provider returned no image`)
    }
    const bytes = Buffer.from(image.inlineData.data, 'base64')
    await fs.writeFile(output, bytes)
    Object.assign(info, { status: 'complete', output, mimeType: image.inlineData.mimeType, usage: data.usageMetadata, responseId: data.responseId, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), completedAt: new Date().toISOString() })
    console.log(`Image ready: ${id}`)
    return output
  } catch (error) {
    if (info.status === 'submitting') info.status = 'unknown'
    throw error
  } finally { await fs.writeFile(record, JSON.stringify(info, null, 2)) }
}

if (process.argv[2] === 'models') console.log(JSON.stringify((await models()).filter(m => /image|veo|tts/.test(m.name)).map(m => ({ name: m.name, methods: m.supportedGenerationMethods })), null, 2))
