/**
 * Beat planner: turns a screenplay (beats of narration lines + shots + overlays)
 * into an absolute timeline for film.js and mix.mjs.
 *
 * A beat is a stretch of narration. Its `lines` play one after another with a
 * small `gap` (a number inside `lines` is an explicit pause). Shots cover the
 * beat in order: `dur` (fixed seconds), `until` (an anchor), or nothing for the
 * last shot, which runs to the beat's end. Anchors: `['03', 0.4]` = 0.4 s after
 * line 03 starts, `['03', -0.5, 'end']` = 0.5 s before it ends, a bare number =
 * seconds after the beat start. Overlays use `at` + `dur` | `until` ('beat' =
 * the beat's end). Everything downstream is deterministic from this JSON.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

export const seconds = (file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim())

export function plan({ fps = 24, narrationDir, durations, beats, robot, extra = {} }) {
  const shots = [], overlays = [], narration = [], sfx = []
  const lineTime = {}
  let cursor = 0
  for (const beat of beats) {
    const start = cursor, gap = beat.gap ?? 0.3
    let t = start + (beat.lead ?? 0.3)
    for (const id of beat.lines || []) {
      if (typeof id === 'number') { t += id; continue }
      const dur = durations[id]; if (dur == null) throw new Error(`no narration duration for ${id}`)
      lineTime[id] = { start: t, end: t + dur }
      narration.push({ id, file: path.join(narrationDir, `${id}.wav`), start: t, end: t + dur })
      t += dur + gap
    }
    let end = (beat.lines?.length ? t - gap : start) + (beat.tail ?? 0.4)
    if (beat.minDur) end = Math.max(end, start + beat.minDur)
    const abs = (at) => {
      if (typeof at === 'number') return start + at
      const [id, off = 0, edge = 'start'] = at
      if (!lineTime[id]) throw new Error(`beat ${beat.id}: anchor to unknown line ${id}`)
      return lineTime[id][edge] + off
    }
    let s = start
    beat.shots.forEach((shot, i) => {
      const last = i === beat.shots.length - 1
      const e = shot.dur != null ? s + shot.dur : shot.until ? abs(shot.until) : end
      if (!last && !(shot.dur != null || shot.until)) throw new Error(`beat ${beat.id}: only the last shot may be open-ended`)
      if (e <= s + 1 / fps) throw new Error(`beat ${beat.id}: shot ${i} has no length (${s.toFixed(2)}→${e.toFixed(2)})`)
      const { dur, until, ...rest } = shot
      const item = { ...rest, id: shot.id ?? `${beat.id}-${i}`, start: s, end: last ? Math.max(e, end) : e }
      // Puppet keyframes may anchor to narration lines: `t: ['02', 0.3]` → seconds after the shot start.
      const rel = (k) => (Array.isArray(k.t) ? { ...k, t: abs(k.t) - item.start } : k)
      if (item.src?.kind === 'scene') {
        item.src = { ...item.src }
        for (const list of ['actors', 'props']) if (item.src[list]) item.src[list] = item.src[list].map((a) => (a.keys ? { ...a, keys: a.keys.map(rel) } : a))
        if (item.src.tint?.keys) item.src.tint = { ...item.src.tint, keys: item.src.tint.keys.map(rel) }
      }
      shots.push(item)
      s = item.end
    })
    if (s > end + 1e-6) end = s
    for (const o of beat.overlays || []) {
      const oStart = abs(o.at)
      const oEnd = o.until === 'beat' ? end - 0.02 : o.until ? abs(o.until) : oStart + (o.dur ?? 2.5)
      const { at, dur, until, ...rest } = o
      const item = { ...rest, start: oStart, end: oEnd }
      if (Array.isArray(o.press)) item.press = abs(o.press)
      overlays.push(item)
    }
    for (const f of beat.sfx || []) sfx.push({ ...f, at: abs(f.at) })
    cursor = end
  }
  // automatic sound design: whoosh/sparkle on transitions, pop on stickers, clicks on blocks
  for (const shot of shots) if (shot.transition && shot.start > 0) sfx.push({ name: shot.transition.kind === 'iris' ? 'sparkle' : 'whoosh', at: shot.start - 0.06, gain: shot.transition.kind === 'iris' ? -12 : -15 })
  for (const o of overlays) {
    if (['word', 'bip', 'counter', 'button', 'pictos', 'image'].includes(o.kind)) sfx.push({ name: 'pop', at: o.start, gain: -17 })
    if (o.kind === 'blocks') for (const b of flat(o.program)) sfx.push({ name: 'click', at: o.start + (b.at ?? 0), gain: -12 })
  }
  return { fps, width: 1920, height: 1080, duration: cursor, shots, overlays, narration, sfx: sfx.sort((a, b) => a.at - b.at), robot, ...extra }
}
const flat = (program) => program.flatMap((b) => [b, ...(b.children ? flat(b.children) : [])])

export async function write(file, timeline) {
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, JSON.stringify(timeline, null, 1))
  return file
}
