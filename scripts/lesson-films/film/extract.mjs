/**
 * Pre-extract every video frame the timeline needs, so the compositor loads
 * still images instead of seeking <video> elements (seeking is slow and
 * throttled in a hidden Chrome tab; image loads are not).
 *
 *   node scripts/lesson-films/film/extract.mjs <lesson> [--lang=ru]
 *
 * Writes artifacts/lesson-films/<lesson>/src/<shotId>/%05d.jpg (1920×1080, q2)
 * and rewrites timeline.json with `src.frames` + `src.frameCount` on video shots.
 * Re-run after re-planning; existing shot folders with the right count are kept.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { FILMS, ROOT } from './paths.mjs'

const lesson = process.argv[2] || 'sauropod'
const lang = process.argv.find((a) => a.startsWith('--lang='))?.slice(7) || ''
const dir = path.join(FILMS, lesson), tlFile = path.join(dir, lang ? `timeline.${lang}.json` : 'timeline.json')
const tl = JSON.parse(await fs.readFile(tlFile, 'utf8'))
let extracted = 0
for (const s of tl.shots) {
  if (s.src.kind !== 'video') continue
  const fps = tl.fps, speed = s.src.speed || 1
  const count = Math.ceil((s.end - s.start) * fps) + 2
  const out = path.join(dir, 'src', s.id)
  const web = `/artifacts/lesson-films/${lesson}/src/${s.id}`
  let have = 0
  try { have = (await fs.readdir(out)).filter((f) => f.endsWith('.jpg')).length } catch {}
  if (have < count) {
    await fs.rm(out, { recursive: true, force: true }); await fs.mkdir(out, { recursive: true })
    const file = path.join(ROOT, s.src.file.replace(/^\//, ''))
    // Frame i of the shot shows source time in + i/fps*speed. With speed ≠ 1 we resample.
    const vf = speed === 1 ? `fps=${fps}` : `setpts=PTS/${speed},fps=${fps}`
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', String(s.src.in || 0), '-i', file, '-frames:v', String(count), '-vf', `${vf},scale=1920:1080:flags=lanczos`, '-q:v', '2', '-start_number', '0', path.join(out, '%05d.jpg')])
    have = (await fs.readdir(out)).filter((f) => f.endsWith('.jpg')).length
    extracted++
  }
  s.src.frames = web; s.src.frameCount = have
}
await fs.writeFile(tlFile, JSON.stringify(tl, null, 1))
console.log(JSON.stringify({ lesson, videoShots: tl.shots.filter((s) => s.src.kind === 'video').length, extracted }))
