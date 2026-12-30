/**
 * Audio mix for a lesson film, built from timeline.json:
 * narration cues, native ambience from every video shot, procedural SFX and a
 * looping music bed ducked under the voice.
 *
 *   node scripts/lesson-films/film/mix.mjs <lesson>   → artifacts/lesson-films/<lesson>/mix.wav
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { FILMS, ROOT } from './paths.mjs'
import { seconds } from './plan-lib.mjs'

const lesson = process.argv[2] || 'sauropod'
const lang = process.argv.find((a) => a.startsWith('--lang='))?.slice(7) || ''
const sfx = (base) => (lang ? base.replace(/(\.[a-z]+)$/, `.${lang}$1`) : base)
const dir = path.join(FILMS, lesson)
const tl = JSON.parse(await fs.readFile(path.join(dir, sfx('timeline.json')), 'utf8'))
const audio = tl.audio || {}
const D = tl.duration
const ms = (s) => Math.round(s * 1000)
const inputs = [], filters = [], mixIn = []
const add = (file) => { inputs.push('-i', file); return inputs.length / 2 - 1 }

// narration
const narrs = []
for (const n of tl.narration) {
  const i = add(n.file)
  filters.push(`[${i}:a]aresample=48000,adelay=${ms(n.start)}|${ms(n.start)}[n${i}]`); narrs.push(`[n${i}]`)
}
filters.push(`${narrs.join('')}amix=inputs=${narrs.length}:duration=longest:normalize=0,apad=whole_dur=${D}[nar]`)
filters.push(`[nar]asplit=2[narA][narB]`)

// ambience from video shots (their own generated soundtrack)
const amb = []
for (const s of tl.shots) {
  if (s.src.kind !== 'video') continue
  const file = path.join(ROOT, s.src.file.replace(/^\//, ''))
  const i = add(file), dur = s.end - s.start, fin = Math.min(0.25, dur / 3)
  const g = audio.ambienceDb ?? -22
  filters.push(`[${i}:a]aresample=48000,atrim=start=${s.src.in || 0}:duration=${dur.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:d=${fin},afade=t=out:st=${(dur - fin).toFixed(3)}:d=${fin},volume=${g}dB,adelay=${ms(s.start)}|${ms(s.start)}[a${i}]`)
  amb.push(`[a${i}]`)
}
if (amb.length) { filters.push(`${amb.join('')}amix=inputs=${amb.length}:duration=longest:normalize=0,apad=whole_dur=${D}[amb]`); mixIn.push('[amb]') }

// sfx
const sfxDir = path.join(FILMS, 'sfx')
const fx = []
for (const f of tl.sfx || []) {
  if (f.at < 0 || f.at > D) continue
  const i = add(path.join(sfxDir, `${f.name}.wav`)), k = fx.length
  filters.push(`[${i}:a]volume=${f.gain ?? -14}dB,adelay=${ms(f.at)}|${ms(f.at)}[s${k}]`); fx.push(`[s${k}]`)
}
if (fx.length) { filters.push(`${fx.join('')}amix=inputs=${fx.length}:duration=longest:normalize=0,apad=whole_dur=${D}[fx]`); mixIn.push('[fx]') }

// music: loop with crossfades, duck under narration, fade out
if (audio.music) {
  const file = path.join(dir, 'audio', audio.music), len = seconds(file), xf = 1.2
  const copies = Math.ceil((D + xf * 4) / (len - xf))
  const idx = []
  for (let c = 0; c < copies; c++) { const i = add(file); filters.push(`[${i}:a]aresample=48000,afade=t=in:d=0.02,afade=t=out:st=${(len - 0.02).toFixed(3)}:d=0.02[m${c}]`); idx.push(`[m${c}]`) }
  let cur = '[m0]'
  for (let c = 1; c < copies; c++) { filters.push(`${cur}[m${c}]acrossfade=d=${xf}:c1=tri:c2=tri[mx${c}]`); cur = `[mx${c}]` }
  const g = audio.musicDb ?? -15, fo = audio.musicFadeOut ?? 2.5
  filters.push(`${cur}atrim=duration=${D},asetpts=PTS-STARTPTS,volume=${g}dB,afade=t=in:d=0.6,afade=t=out:st=${(D - fo).toFixed(3)}:d=${fo}[mus0]`)
  filters.push(`[mus0][narB]sidechaincompress=threshold=${audio.duckThreshold ?? 0.02}:ratio=${audio.duckRatio ?? 6}:attack=25:release=${audio.duckRelease ?? 650}:makeup=1:level_sc=1[mus]`)
  mixIn.push('[mus]')
} else { filters.push(`[narB]anullsink`) }

mixIn.unshift('[narA]')
filters.push(`${mixIn.join('')}amix=inputs=${mixIn.length}:duration=first:normalize=0,alimiter=limit=0.89:level=false:latency=true,atrim=duration=${D}[out]`)
const graph = path.join(dir, sfx('mix-filter.txt')); await fs.writeFile(graph, filters.join(';\n'))
const out = path.join(dir, sfx('mix.wav'))
execFileSync('ffmpeg', ['-y', '-v', 'error', ...inputs, '-filter_complex_script', graph, '-map', '[out]', '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s24le', out], { stdio: 'inherit' })
const { spawnSync } = await import('node:child_process')
const lufs = spawnSync('ffmpeg', ['-i', out, '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], { encoding: 'utf8' }).stderr
const stats = JSON.parse(lufs.slice(lufs.lastIndexOf('{'), lufs.lastIndexOf('}') + 1))
console.log(JSON.stringify({ out, seconds: seconds(out), inputs: inputs.length / 2, integratedLufs: stats.input_i, truePeak: stats.input_tp, lra: stats.input_lra }))
