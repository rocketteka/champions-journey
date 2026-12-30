/**
 * Screenplay → timeline for any lesson in `screenplays.mjs`:
 *   node scripts/lesson-films/film/plan-lesson.mjs <lesson> --lang=ru|en
 * Writes artifacts/lesson-films/<lesson>/timeline.<lang>.json and prints the shot table.
 * (Dimetrodon keeps its own hand-written plan-dimetrodon.mjs.)
 */
import path from 'node:path'
import { plan, write } from './plan-lib.mjs'
import { context } from './plan-common.mjs'
import { SCREENPLAYS } from './screenplays.mjs'
import { LESSONS } from './scenarios.mjs'

const lesson = process.argv.slice(2).find((a) => !a.startsWith('--'))
const lang = process.argv.find((a) => a.startsWith('--lang='))?.slice(7) || 'ru'
const spec = SCREENPLAYS[lesson]
if (!spec) throw new Error(`no screenplay for ${lesson}; have: ${Object.keys(SCREENPLAYS).join(', ')}`)
const c = await context(lesson, lang)
const T = spec.T[lang]
const beats = spec.beats(c, T)
const model = spec.model ?? lesson
const title = LESSONS.find((l) => l.id === lesson)?.title?.[lang] ?? lesson
const timeline = plan({
  narrationDir: c.NARR, durations: c.durations, beats,
  robot: { model, ...(spec.lessonJson ? { lesson: `/lessons/${model}/lesson.json` } : {}), parts: spec.parts },
  extra: { lang, audio: { music: 'music-a.wav', musicDb: -16, ambienceDb: -20, duckThreshold: 0.1, duckRatio: 3, duckRelease: 500, musicFadeOut: 2.5 }, poster: spec.poster ?? 8.0, lesson, title: `${title} — ${lang === 'ru' ? 'интро урока' : 'lesson intro'}` },
})
const file = await write(path.join(c.DIR, `timeline.${lang}.json`), timeline)
console.log(JSON.stringify({ file, lang, duration: Number(timeline.duration.toFixed(2)), shots: timeline.shots.length, overlays: timeline.overlays.length, lines: timeline.narration.length }))
if (process.argv.includes('--table')) console.log(timeline.shots.map((s) => `${s.id.padEnd(10)} ${s.start.toFixed(2).padStart(6)}–${s.end.toFixed(2).padStart(6)}  ${(s.end - s.start).toFixed(2)}s  ${s.src.kind}${s.robot?.target ? ' ' + s.robot.target : ''}`).join('\n'))
