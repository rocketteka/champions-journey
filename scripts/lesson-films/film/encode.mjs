/**
 * Frames + mix → deliverables.
 *   node scripts/lesson-films/film/encode.mjs <lesson> [--name=<file base>]
 * Writes artifacts/lesson-films/<lesson>/<name>.mp4 (1080p master, CRF 18), a
 * poster, and a contact sheet for review.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { FILMS } from './paths.mjs'
import { seconds } from './plan-lib.mjs'

const lesson = process.argv[2] || 'sauropod'
const lang = process.argv.find((a) => a.startsWith('--lang='))?.slice(7) || ''
const sfx = (base) => (lang ? base.replace(/(\.[a-z]+)$/, `.${lang}$1`) : base)
const name = process.argv.find((a) => a.startsWith('--name='))?.slice(7) || `${lesson}-intro${lang ? '.' + lang : ''}`
const dir = path.join(FILMS, lesson)
const tl = JSON.parse(await fs.readFile(path.join(dir, sfx('timeline.json')), 'utf8'))
const framesDir = lang ? `frames-${lang}` : 'frames'
const all = (await fs.readdir(path.join(dir, framesDir))).filter((f) => /\.(png|jpg)$/.test(f)).sort()
const frames = all.length, ext = all[0]?.split('.').pop() || 'jpg'
const need = Math.ceil(tl.duration * tl.fps)
if (frames < need) throw new Error(`only ${frames} of ${need} frames rendered`)
const run = (args) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...args], { stdio: 'inherit' })
const master = path.join(dir, `${name}.mp4`)
run(['-framerate', String(tl.fps), '-i', path.join(dir, `${framesDir}/%05d.${ext}`), '-i', path.join(dir, sfx('mix.wav')),
  '-frames:v', String(need), '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
  '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-af', `atrim=duration=${tl.duration}`, '-movflags', '+faststart', master])
run(['-i', master, '-vf', 'fps=1/3,scale=384:-1,tile=5x8', '-frames:v', '1', path.join(dir, `${name}-sheet.jpg`)]) // one sheet even when the film has more than 40 samples
run(['-ss', String(tl.poster ?? 1.0), '-i', master, '-frames:v', '1', '-q:v', '2', path.join(dir, `${name}-poster.jpg`)])
// Copy for the app: 720p, ~1.5 Mbit/s, so a lesson film stays around 15–20 MB in public/.
const web = process.argv.find((a) => a.startsWith('--web='))?.slice(6)
if (web) {
  await fs.mkdir(path.dirname(web), { recursive: true })
  run(['-i', master, '-vf', 'scale=1280:720:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-maxrate', '2200k', '-bufsize', '4400k', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level', '4.0', '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-movflags', '+faststart', web])
  run(['-ss', String(tl.poster ?? 1.0), '-i', web, '-frames:v', '1', '-q:v', '3', web.replace(/\.mp4$/, '-poster.jpg')])
}
console.log(JSON.stringify({ master, seconds: seconds(master), frames: need, web: web || null }))
