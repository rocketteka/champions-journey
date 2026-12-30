/**
 * Narration prep: trims the silence Gemini TTS leaves at both ends, speeds the
 * read up (pitch preserved), normalises loudness and resamples to 48 kHz stereo.
 *
 *   node scripts/lesson-films/film/prep-narration.mjs <lesson> <sourceDir> [tempo=1.15] [--lang=ru]
 *
 * Output: artifacts/lesson-films/<lesson>/audio/narration/<id>.wav (+ lines.json copied).
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { FILMS } from './paths.mjs'
import { seconds } from './plan-lib.mjs'

const [lesson, src, tempoArg] = process.argv.filter((a) => !a.startsWith('--')).slice(2)
const tempo = Number(tempoArg || 1.15)
const lang = process.argv.find((a) => a.startsWith('--lang='))?.slice(7)
const out = path.join(FILMS, lesson, 'audio/narration', lang || ''); await fs.mkdir(out, { recursive: true })
const report = {}
for (const f of (await fs.readdir(src)).filter((f) => f.endsWith('.wav')).sort()) {
  const target = path.join(out, f)
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', path.join(src, f), '-af',
    `silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.06,areverse,silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.14,areverse,atempo=${tempo},loudnorm=I=-16:TP=-2:LRA=9,aresample=48000`,
    '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', target])
  report[f.replace('.wav', '')] = { before: seconds(path.join(src, f)), after: seconds(target) }
}
try { await fs.copyFile(path.join(src, 'lines.json'), path.join(out, 'lines.json')) } catch {}
await fs.writeFile(path.join(out, 'prep.json'), JSON.stringify({ tempo, report }, null, 2))
const total = Object.values(report).reduce((n, r) => n + r.after, 0)
console.log(JSON.stringify({ lines: Object.keys(report).length, tempo, totalSeconds: Number(total.toFixed(2)) }))
