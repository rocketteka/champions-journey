/** Publish a prepared lesson's media to Firebase Storage. Run with a lesson id.
 * Content-addressed versions are immutable; reruns reuse verified uploads.
 * Only authored lesson/model assets receive Firebase download links. No ACLs,
 * bucket rules, or private family uploads are changed.
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs'
import { resolve, extname } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { accessToken } from './cli-token.mjs'

const id = process.argv[2]
if (!id || !/^[a-z0-9-]+$/.test(id)) throw new Error('Usage: node scripts/publish-build-assets.mjs <lesson-id>')
const bucket = 'champions-journey-97f98.firebasestorage.app'
const root = resolve(import.meta.dirname, '..')
const lessonDir = `${root}/public/lessons/${id}`
const imageDir = existsSync(`${lessonDir}/img`) ? `${lessonDir}/img` : `${root}/artifacts/dinosaurs/${id}/instructions`
const entries = readdirSync(imageDir).filter(n => n.endsWith('.png')).sort()
  .map(n => ({ source: `${imageDir}/${n}`, relative: `img/${n}` }))
for (const suffix of ['mpd', 'parts.json']) {
  entries.push({ source: `${root}/public/models/${id}.${suffix}`, relative: `${id}.${suffix}` })
}
entries.push({ source: `${lessonDir}/lesson.json`, relative: 'lesson.json' })
const thumbnail = `${root}/public/art/lesson-${id}.png`
if (existsSync(thumbnail)) entries.push({ source: thumbnail, relative: 'thumb.png' })
const files = entries.map(entry => {
  const data = readFileSync(entry.source)
  return { ...entry, data, sha256: createHash('sha256').update(data).digest('hex') }
})
const version = createHash('sha256').update(files.map(f => `${f.relative}:${f.sha256}`).join('\n')).digest('hex').slice(0, 20)
const registryPath = `${root}/shared/build-assets.json`
const registry = existsSync(registryPath) ? JSON.parse(readFileSync(registryPath)) : { bucket, builds: {} }
const old = registry.builds[id]
const downloadToken = old?.version === version ? old.downloadToken : randomUUID()
const prefix = `lessons/${id}/versions/${version}/`
const access = await accessToken()
const headers = { Authorization: `Bearer ${access}` }
const records = []
for (const [i, file] of files.entries()) {
  const object = prefix + file.relative
  const metaUrl = `https://storage.googleapis.com/storage/v1/b/${bucket}/o/${encodeURIComponent(object)}`
  const check = await fetch(metaUrl, { headers })
  let existing = null
  if (check.ok) existing = await check.json()
  else if (check.status !== 404) throw new Error(`Cannot inspect ${object}: HTTP ${check.status}`)
  if (!existing || existing.metadata?.sha256 !== file.sha256 || existing.metadata?.firebaseStorageDownloadTokens !== downloadToken) {
    const contentType = extname(file.relative) === '.png' ? 'image/png'
      : extname(file.relative) === '.json' ? 'application/json' : 'text/plain; charset=utf-8'
    const metadata = { name: object, contentType, cacheControl: 'public,max-age=31536000,immutable',
      metadata: { sha256: file.sha256, firebaseStorageDownloadTokens: downloadToken } }
    const boundary = `robolab-${randomUUID()}`
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`),
      file.data, Buffer.from(`\r\n--${boundary}--\r\n`),
    ])
    const uploaded = await fetch(`https://storage.googleapis.com/upload/storage/v1/b/${bucket}/o?uploadType=multipart&ifGenerationMatch=${existing?.generation ?? 0}`, {
      method: 'POST', headers: { ...headers, 'Content-Type': `multipart/related; boundary=${boundary}` }, body,
    })
    if (!uploaded.ok) throw new Error(`Upload failed for ${object}: HTTP ${uploaded.status}`)
  }
  records.push({ file: file.relative, sha256: file.sha256, bytes: file.data.length })
  if ((i + 1) % 10 === 0 || i === files.length - 1) console.log(`${id}: ${i + 1}/${files.length} verified`)
}
const latestRegistry = existsSync(registryPath) ? JSON.parse(readFileSync(registryPath)) : registry
latestRegistry.builds[id] = { version, prefix, downloadToken }
writeFileSync(registryPath, JSON.stringify(latestRegistry, null, 2) + '\n')
writeFileSync(`${root}/artifacts/dinosaurs/${id}/storage-manifest.json`, JSON.stringify({ bucket, prefix, files: records }, null, 2) + '\n')
console.log(`Published ${id}: ${files.length} files, ${Math.round(files.reduce((n,f) => n+f.data.length,0)/1024/1024)} MB`)
