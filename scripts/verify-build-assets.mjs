import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const id = process.argv[2] ?? 'dimetrodon'
if (!/^[a-z0-9-]+$/.test(id)) throw new Error('Invalid lesson id')
const restorePngs = process.argv.includes('--restore-pngs')
const imageDir = new URL(`../artifacts/dinosaurs/${id}/instructions/`, import.meta.url)
const registry = JSON.parse(readFileSync(new URL('../shared/build-assets.json', import.meta.url)))
const build = registry.builds[id]
const manifest = JSON.parse(readFileSync(new URL(`../artifacts/dinosaurs/${id}/storage-manifest.json`, import.meta.url)))
let count = 0
for (let i=0;i<manifest.files.length;i+=4) {
  await Promise.all(manifest.files.slice(i,i+4).map(async file => {
    const url = `https://firebasestorage.googleapis.com/v0/b/${registry.bucket}/o/${encodeURIComponent(build.prefix+file.file)}?alt=media&token=${build.downloadToken}`
    const response = await fetch(url, {headers:{Origin:'null'}})
    if (!response.ok) throw new Error(`${file.file}: HTTP ${response.status}`)
    if (!file.file.endsWith('.png') && !['null', '*'].includes(response.headers.get('access-control-allow-origin'))) throw new Error(`${file.file}: iOS CORS missing`)
    const bytes = Buffer.from(await response.arrayBuffer())
    if (bytes.length !== file.bytes || createHash('sha256').update(bytes).digest('hex') !== file.sha256) throw new Error(`${file.file}: checksum mismatch`)
    if (restorePngs && /^img\/[a-zA-Z0-9_-]+\.png$/.test(file.file)) {
      mkdirSync(imageDir, { recursive: true })
      writeFileSync(new URL(file.file.slice(4), imageDir), bytes)
    }
    count++
  }))
  if (count % 20 === 0) console.log(`${id}: ${count} downloaded and checked`)
}
console.log(`${id}: all ${count} published assets match their checksums; iOS origin allowed`)
if (restorePngs) console.log(`${id}: verified PNGs restored to the local instruction cache`)
