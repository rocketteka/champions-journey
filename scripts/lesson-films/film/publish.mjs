/**
 * Publish a lesson film: upload the web copies to Firebase Storage (private,
 * gated by rules) and write the Firestore source of truth `films/{lesson}`.
 *
 *   node scripts/lesson-films/film/publish.mjs <lesson> [--langs=ru,en]
 *
 * Expects public-quality copies at artifacts/lesson-films/<lesson>/web/intro.<lang>.mp4
 * and intro.<lang>-poster.jpg (encode.mjs --web writes them). Uses the machine's
 * gcloud/gsutil credentials (owner account). Storage objects get no download
 * token: URLs are minted per viewer by the SDK after the rules check.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { FILMS } from './paths.mjs'
import { seconds } from './plan-lib.mjs'

const PROJECT = 'champions-journey-97f98'
const BUCKET = `${PROJECT}.firebasestorage.app`
const lesson = process.argv[2]
const langs = (process.argv.find((a) => a.startsWith('--langs='))?.slice(8) || 'ru,en').split(',')
if (!lesson) throw new Error('usage: publish.mjs <lesson> [--langs=ru,en]')
const dir = path.join(FILMS, lesson, 'web')
const fields = { lesson: { stringValue: lesson }, updatedAt: { timestampValue: new Date().toISOString() } }
for (const lang of langs) {
  const mp4 = path.join(dir, `intro.${lang}.mp4`), poster = path.join(dir, `intro.${lang}-poster.jpg`)
  await fs.access(mp4); await fs.access(poster)
  const mp4Path = `films/${lesson}/intro.${lang}.mp4`, posterPath = `films/${lesson}/intro.${lang}-poster.jpg`
  execFileSync('gsutil', ['-q', '-h', 'Content-Type:video/mp4', '-h', 'Cache-Control:private, max-age=3600', 'cp', mp4, `gs://${BUCKET}/${mp4Path}`], { stdio: 'inherit' })
  execFileSync('gsutil', ['-q', '-h', 'Content-Type:image/jpeg', '-h', 'Cache-Control:private, max-age=3600', 'cp', poster, `gs://${BUCKET}/${posterPath}`], { stdio: 'inherit' })
  fields[lang] = { mapValue: { fields: { path: { stringValue: mp4Path }, poster: { stringValue: posterPath }, seconds: { integerValue: String(Math.round(seconds(mp4))) } } } }
  console.log(`uploaded ${lang}: gs://${BUCKET}/${mp4Path}`)
}
const token = execFileSync('gcloud', ['auth', 'print-access-token'], { encoding: 'utf8' }).trim()
// updateMask: a one-language publish must merge into the document, not replace it (a `--langs=en` pass once wiped every `ru`).
const mask = Object.keys(fields).map((f) => `updateMask.fieldPaths=${f}`).join('&')
const url = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/films/${lesson}?${mask}`
const res = await fetch(url, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) })
const json = await res.json()
if (!res.ok) throw new Error(`Firestore ${res.status}: ${JSON.stringify(json).slice(0, 300)}`)
console.log(JSON.stringify({ doc: `films/${lesson}`, langs, updated: json.updateTime }))
