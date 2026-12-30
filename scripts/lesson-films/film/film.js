/**
 * Deterministic film compositor: renders `artifacts/lesson-films/<lesson>/timeline.json`
 * frame by frame onto a 1920×1080 canvas and posts every frame as PNG to the film
 * server (`film-server.mjs`). Nothing here runs in real time: video sources are
 * seeked to the exact frame time, the robot is rendered with three.js at that
 * time, overlays are pure functions of `t`. Re-rendering the same timeline gives
 * the same frames.
 *
 *   film.html?lesson=sauropod                → loads, draws frame 0
 *   film.html?lesson=sauropod&preview=12.5   → draws the frame at 12.5 s
 *   film.html?lesson=sauropod&auto=1         → renders every frame and posts it
 *   window.film.preview(t) / window.film.render(from, to) from the console
 *
 * Timeline schema — see plan-sauropod.mjs, which writes it.
 */
import * as THREE from 'three'
import { loadModel, showStep } from '/src/player/model.ts'
import { applyPartStates } from '/src/player/model-state.ts'

const W = 1920, H = 1080
const q = new URLSearchParams(location.search)
const head = (q.get('queue') || '').split(',')[0]?.split(':') || []
const lesson = q.get('lesson') || head[0] || 'sauropod'
const lang = q.get('lang') || head[1] || ''
const statusEl = document.getElementById('status')
const canvas = document.getElementById('film')
const ctx = canvas.getContext('2d', { alpha: false })
const say = (m) => { statusEl.textContent = m; console.log('[film]', m) }

const INK = '#0f2540', ACT = '#1fa457', ACT_DEEP = '#16813f', STAR = '#ffc531', STAR_DEEP = '#d99400', PATH = '#3ea7f2', WHITE = '#ffffff'

const timeline = await (await fetch(`/artifacts/lesson-films/${lesson}/timeline${lang ? '.' + lang : ''}.json?t=${Date.now()}`)).json()
const FPS = timeline.fps || 24

// ---------- maths ----------
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const lerp = (a, b, p) => a + (b - a) * p
const easeInOut = (p) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2)
const easeOut = (p) => 1 - Math.pow(1 - p, 3)
const easeIn = (p) => p * p * p
const easeOutBack = (p) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2) }
const ease = (name, p) => (name === 'linear' ? p : name === 'out' ? easeOut(p) : name === 'in' ? easeIn(p) : easeInOut(p))

// ---------- assets ----------
const images = new Map(), videos = new Map()
async function image(src) {
  // Not `decode()`: Chrome defers decoding while the tab is hidden and the promise never settles.
  if (!images.has(src)) {
    const im = new Image()
    await new Promise((res, rej) => { im.onload = res; im.onerror = () => rej(new Error('image failed: ' + src)); im.src = src })
    if (src.includes('/src/')) { // extracted video frames: keep only a small window in memory
      for (const k of [...images.keys()]) if (k.includes('/src/') && images.size > 48) images.delete(k)
    }
    images.set(src, im)
  }
  return images.get(src)
}
async function video(src) {
  if (!videos.has(src)) {
    const v = document.createElement('video')
    v.muted = true; v.preload = 'auto'; v.playsInline = true; v.src = src
    await new Promise((res, rej) => {
      v.addEventListener('loadeddata', res, { once: true })
      v.addEventListener('error', () => rej(new Error('video failed: ' + src)), { once: true })
    })
    videos.set(src, v)
  }
  return videos.get(src)
}
async function seek(v, t) {
  t = clamp(t, 0, Math.max(0, v.duration - 1 / FPS))
  if (Math.abs(v.currentTime - t) < 1e-4 && v.readyState >= 2) return
  await new Promise((res) => { v.addEventListener('seeked', res, { once: true }); v.currentTime = t })
}
async function preload() {
  const jobs = []
  for (const s of timeline.shots) {
    if (s.src.kind === 'video' && !s.src.frames) jobs.push(video(s.src.file))
    if (s.src.kind === 'image') jobs.push(image(s.src.file))
    if (s.src.kind === 'scene') {
      jobs.push(image(s.src.bg))
      for (const a of [...(s.src.actors || []), ...(s.src.props || [])]) for (const f of a.frames || [a.file]) jobs.push(image(f))
    }
  }
  for (const o of timeline.overlays) {
    if (o.kind === 'bip') jobs.push(image(`${timeline.bipDir || '/art/bip-'}${o.mood}.png`))
    if (o.kind === 'image') jobs.push(image(o.file))
    if (o.kind === 'blocks') for (const b of flatBlocks(o.program)) jobs.push(image(`/blocks/${b.icon}.png`))
  }
  const results = await Promise.allSettled(jobs)
  for (const r of results) if (r.status === 'rejected') console.warn('[film] preload:', r.reason?.message || r.reason)
}

// ---------- backgrounds ----------
const layers = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d') })

function camAt(cam, p) {
  if (!cam) return { z: 1, x: 0, y: 0 }
  const e = ease(cam.ease, p)
  return {
    z: cam.zoom ? lerp(cam.zoom[0], cam.zoom[1], e) : 1,
    x: cam.pan ? lerp(cam.pan[0][0], cam.pan[1][0], e) : 0,
    y: cam.pan ? lerp(cam.pan[0][1], cam.pan[1][1], e) : 0,
  }
}
function drawCover(target, src, sw, sh, cam, p) {
  const s = Math.max(W / sw, H / sh)
  let { z, x, y } = camAt(cam, p)
  const k = s * z
  if (cam?.focus) { // keep a source point (px) at a frame point (px) while zooming
    const place = cam.place || [W / 2, H / 2]
    x = place[0] - W / 2 - (cam.focus[0] - sw / 2) * k
    y = place[1] - H / 2 - (cam.focus[1] - sh / 2) * k
  }
  const mx = (sw * k) / 2 - W / 2, my = (sh * k) / 2 - H / 2 // never show past the picture's edge
  x = clamp(x, -mx, mx); y = clamp(y, -my, my)
  target.save(); target.translate(W / 2 + x, H / 2 + y); target.scale(k, k); target.drawImage(src, -sw / 2, -sh / 2); target.restore()
}
function sky(target) {
  const g = target.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, '#cfeaff'); g.addColorStop(0.42, '#eef7ff'); g.addColorStop(1, '#eef5fc')
  target.fillStyle = g; target.fillRect(0, 0, W, H)
}
async function drawShot(target, shot, t) {
  const p = clamp((t - shot.start) / (shot.end - shot.start))
  const src = shot.src
  if (src.kind === 'video' && src.frames) { // pre-extracted by extract.mjs
    const i = Math.min(src.frameCount - 1, Math.max(0, Math.round((t - shot.start) * FPS)))
    const im = await image(`${src.frames}/${String(i).padStart(5, '0')}.jpg`)
    drawCover(target, im, im.naturalWidth, im.naturalHeight, shot.cam, p)
  } else if (src.kind === 'video') {
    const v = await video(src.file)
    await seek(v, (src.in || 0) + (t - shot.start) * (src.speed || 1))
    drawCover(target, v, v.videoWidth, v.videoHeight, shot.cam, p)
  } else if (src.kind === 'image') {
    const im = await image(src.file)
    drawCover(target, im, im.naturalWidth, im.naturalHeight, shot.cam, p)
  } else if (src.kind === 'scene') {
    await drawScene(target, shot, t, p)
  } else if (src.kind === 'sky') {
    sky(target)
  } else if (src.kind === 'robot') {
    sky(target); await robot.draw(target, shot, t, p)
  }
  if (src.dim) { target.fillStyle = `rgba(15,37,64,${src.dim})`; target.fillRect(0, 0, W, H) }
}
// ---------- scenes (cut-out puppet animation) ----------
// Actor coordinates are frame pixels at zoom 1 / pan 0; the shot camera moves
// background and actors together, props with a parallax factor on top.
function keyAt(keys, rel) {
  if (!keys?.length) return {}
  if (rel <= keys[0].t) return keys[0]
  for (let i = 1; i < keys.length; i++) {
    if (rel <= keys[i].t) {
      const a = keys[i - 1], b = keys[i], p = ease(b.ease, clamp((rel - a.t) / Math.max(1e-6, b.t - a.t)))
      const out = { ...a }
      for (const k of ['x', 'y', 's', 'r', 'a']) if (a[k] != null || b[k] != null) out[k] = lerp(a[k] ?? b[k], b[k] ?? a[k], p)
      return out
    }
  }
  return keys[keys.length - 1]
}
function drawPuppet(target, a, rel, cam, p, parallax = 1) {
  const k = keyAt(a.keys, rel)
  const alpha = k.a ?? 1; if (alpha <= 0) return
  const file = a.frames ? a.frames[Math.floor(rel * (a.fps || 4)) % a.frames.length] : a.file
  const im = images.get(file); if (!im) { console.warn('[film] missing puppet', file); return }
  const { z, x: px, y: py } = camAt(cam, p)
  const wx = (k.x ?? a.x ?? W / 2) + (a.bobX ? Math.sin(rel * (a.bobHz || 3) * Math.PI * 2) * a.bobX : 0)
  const wy = (k.y ?? a.y ?? H / 2) + (a.bob ? Math.abs(Math.sin(rel * (a.bobHz || 3) * Math.PI)) * -a.bob : 0)
  const sx = W / 2 + px * parallax + (wx - W / 2) * z, sy = H / 2 + py * parallax + (wy - W / 2 * 0 - H / 2) * z
  const scale = (k.s ?? a.s ?? 1) * z, w = (a.w || 400) * scale, h = (w * im.naturalHeight) / im.naturalWidth
  const ax = a.anchor?.[0] ?? 0.5, ay = a.anchor?.[1] ?? 1
  target.save(); target.globalAlpha = alpha; target.translate(sx, sy)
  if (a.shadow) { target.save(); target.globalAlpha = alpha * 0.22; target.fillStyle = INK; target.beginPath(); target.ellipse(0, (1 - ay) * h + 4, w * 0.42, w * 0.075, 0, 0, Math.PI * 2); target.fill(); target.restore() }
  target.rotate((((k.r ?? a.r) || 0) * Math.PI) / 180)
  if (a.flip) target.scale(-1, 1)
  target.drawImage(im, -w * ax, -h * ay, w, h)
  target.restore()
}
async function drawScene(target, shot, t, p) {
  const s = shot.src, rel = t - shot.start
  const bg = await image(s.bg); drawCover(target, bg, bg.naturalWidth, bg.naturalHeight, shot.cam, p)
  if (s.tint) { // static colour string or { color, keys: [{ t, a }] }
    const alpha = typeof s.tint === 'string' ? 1 : keyAt(s.tint.keys, rel).a ?? 0
    if (alpha > 0) { target.save(); target.globalAlpha = alpha; target.fillStyle = typeof s.tint === 'string' ? s.tint : s.tint.color; target.fillRect(0, 0, W, H); target.restore() }
  }
  for (const a of s.actors || []) drawPuppet(target, a, rel, shot.cam, p, 1)
  for (const pr of s.props || []) drawPuppet(target, pr, rel, shot.cam, p, pr.parallax ?? 1.6)
}
async function drawBackground(t) {
  let i = timeline.shots.findIndex((s) => t >= s.start && t < s.end)
  if (i === -1) i = timeline.shots.length - 1
  const shot = timeline.shots[i], prev = timeline.shots[i - 1], tr = shot.transition
  if (!(tr && prev && t < shot.start + tr.dur)) { await drawShot(ctx, shot, t); return }
  const p = easeInOut(clamp((t - shot.start) / tr.dur))
  await drawShot(layers[0], prev, Math.min(t, prev.end - 1 / FPS))
  await drawShot(layers[1], shot, t)
  const A = layers[0].canvas, B = layers[1].canvas
  if (tr.kind === 'slide') {
    ctx.drawImage(A, -p * W, 0); ctx.drawImage(B, (1 - p) * W, 0)
    const blur = Math.sin(p * Math.PI) * 70
    if (blur > 2) { ctx.save(); ctx.globalAlpha = 0.3; ctx.drawImage(B, (1 - p) * W + blur, 0); ctx.drawImage(B, (1 - p) * W - blur, 0); ctx.drawImage(A, -p * W - blur, 0); ctx.restore() }
  } else if (tr.kind === 'zoom') {
    ctx.drawImage(A, 0, 0)
    ctx.save(); ctx.globalAlpha = p; const z = lerp(1.22, 1, p); ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.drawImage(B, -W / 2, -H / 2); ctx.restore()
  } else if (tr.kind === 'iris') {
    ctx.drawImage(A, 0, 0)
    const r = easeOut(p) * Math.hypot(W, H) * 0.55, cx = tr.x ?? W / 2, cy = tr.y ?? H / 2
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(B, 0, 0); ctx.restore()
    ctx.save(); ctx.lineWidth = 26; ctx.strokeStyle = WHITE; ctx.globalAlpha = 1 - p; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); ctx.restore()
  } else if (tr.kind === 'flash') {
    ctx.drawImage(B, 0, 0); ctx.fillStyle = `rgba(255,255,255,${1 - p})`; ctx.fillRect(0, 0, W, H)
  } else {
    ctx.drawImage(B, 0, 0)
  }
}

// ---------- overlays ----------
function popState(o, t) {
  const inD = o.in ?? 0.38, outD = o.out ?? 0.22
  let s = 1, a = 1
  if (t < o.start + inD) { const p = clamp((t - o.start) / inD); s = easeOutBack(p); a = clamp(p * 3) }
  if (t > o.end - outD) { const p = clamp((o.end - t) / outD); s = lerp(0.6, 1, easeOut(p)); a = p }
  return { s, a }
}
function shadow(on = true) {
  if (on) { ctx.shadowColor = 'rgba(15,37,64,0.28)'; ctx.shadowBlur = 28; ctx.shadowOffsetY = 12 } else { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0 }
}
function pill(x, y, w, h, r, fill, stroke, lw) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r)
  if (fill) { ctx.fillStyle = fill; ctx.fill() }
  if (stroke) { ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.stroke() }
}
function drawWord(o, t) {
  const { s, a } = popState(o, t)
  const size = o.size || 120
  ctx.save(); ctx.globalAlpha = a; ctx.translate(o.x, o.y); ctx.rotate(((o.rotate || 0) * Math.PI) / 180); ctx.scale(s, s)
  ctx.font = `900 ${size}px Nunito, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  const lines = String(o.text).split('\n'), lh = size * 1.08
  const widths = lines.map((l) => ctx.measureText(l).width), tw = Math.max(...widths), th = lh * lines.length
  if (o.style === 'sticker') {
    const px = size * 0.5, py = size * 0.22, w = tw + px * 2, h = th + py * 2
    shadow(true); pill(-w / 2, -h / 2, w, h, size * 0.42, o.color || PATH, null, 0); shadow(false)
    pill(-w / 2, -h / 2, w, h, size * 0.42, null, WHITE, size * 0.09)
    ctx.fillStyle = o.text_color || WHITE
    lines.forEach((l, i) => ctx.fillText(l, 0, (i - (lines.length - 1) / 2) * lh + size * 0.04))
  } else {
    ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.16; ctx.strokeStyle = o.stroke || INK
    shadow(true); lines.forEach((l, i) => ctx.strokeText(l, 0, (i - (lines.length - 1) / 2) * lh)); shadow(false)
    ctx.fillStyle = o.color || WHITE; lines.forEach((l, i) => ctx.fillText(l, 0, (i - (lines.length - 1) / 2) * lh))
  }
  ctx.restore()
}
function drawBip(o, t) {
  const im = images.get(`${timeline.bipDir || '/art/bip-'}${o.mood}.png`); if (!im) return
  const { s, a } = popState(o, t)
  const w = o.w || 360, bob = Math.sin((t - o.start) * 3.2) * 7
  ctx.save(); ctx.globalAlpha = a; ctx.translate(o.x, o.y + bob); ctx.scale(s, s); ctx.rotate(Math.sin((t - o.start) * 2.1) * 0.04)
  shadow(true); ctx.drawImage(im, -w / 2, -w / 2, w, w); shadow(false); ctx.restore()
}
function drawImageOverlay(o, t) {
  const im = images.get(o.file); if (!im) return
  const { s, a } = popState(o, t)
  const w = o.w || 400, h = (w * im.naturalHeight) / im.naturalWidth
  ctx.save(); ctx.globalAlpha = a; ctx.translate(o.x, o.y); ctx.scale(s, s); ctx.rotate(((o.rotate || 0) * Math.PI) / 180)
  shadow(true); ctx.drawImage(im, -w / 2, -h / 2, w, h); shadow(false); ctx.restore()
}
function drawRing(o, t) {
  const { a } = popState(o, t), pulse = 1 + 0.07 * Math.sin((t - o.start) * 7)
  const r = (o.r || 160) * pulse
  ctx.save(); ctx.globalAlpha = a
  ctx.lineWidth = 30; ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.arc(o.x, o.y, r + 8, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = 14; ctx.strokeStyle = o.color || STAR; ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, Math.PI * 2); ctx.stroke()
  ctx.restore()
}
function drawCounter(o, t) {
  const { s, a } = popState(o, t)
  const countDur = o.count_dur || 1.6, p = clamp((t - o.start) / countDur)
  const value = Math.min(o.to, Math.floor(lerp(o.from, o.to + 0.999, p)))
  const step = countDur / (o.to - o.from + 1), since = (t - o.start) % step, bump = t - o.start < countDur ? 1 + 0.25 * Math.max(0, 1 - since / 0.14) : 1
  const size = o.size || 220
  ctx.save(); ctx.globalAlpha = a; ctx.translate(o.x, o.y); ctx.scale(s * bump, s * bump)
  ctx.font = `900 ${size}px Nunito, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'
  const text = String(value) + (o.suffix || '')
  ctx.lineWidth = size * 0.16; ctx.strokeStyle = INK; shadow(true); ctx.strokeText(text, 0, 0); shadow(false)
  ctx.fillStyle = o.color || STAR; ctx.fillText(text, 0, 0); ctx.restore()
}
function playIcon(x, y, k) { ctx.beginPath(); ctx.moveTo(x - 16 * k, y - 24 * k); ctx.lineTo(x + 24 * k, y); ctx.lineTo(x - 16 * k, y + 24 * k); ctx.closePath(); ctx.fill() }
function pauseIcon(x, y, k) { ctx.fillRect(x - 21 * k, y - 23 * k, 13 * k, 46 * k); ctx.fillRect(x + 8 * k, y - 23 * k, 13 * k, 46 * k) }
function stopIcon(x, y, k) { ctx.beginPath(); ctx.roundRect(x - 22 * k, y - 22 * k, 44 * k, 44 * k, 8 * k); ctx.fill() }
function soundIcon(x, y, k) {
  ctx.beginPath(); ctx.moveTo(x - 26 * k, y - 10 * k); ctx.lineTo(x - 12 * k, y - 10 * k); ctx.lineTo(x + 2 * k, y - 24 * k); ctx.lineTo(x + 2 * k, y + 24 * k); ctx.lineTo(x - 12 * k, y + 10 * k); ctx.lineTo(x - 26 * k, y + 10 * k); ctx.closePath(); ctx.fill()
  ctx.save(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 6 * k; ctx.lineCap = 'round'
  for (const r of [12, 22]) { ctx.beginPath(); ctx.arc(x + 4 * k, y, r * k, -0.9, 0.9); ctx.stroke() }
  ctx.restore()
}
function backIcon(x, y, k) { ctx.beginPath(); ctx.moveTo(x + 16 * k, y - 24 * k); ctx.lineTo(x - 24 * k, y); ctx.lineTo(x + 16 * k, y + 24 * k); ctx.closePath(); ctx.fill() }
function fastIcon(x, y, k) { for (const dx of [-14, 14]) { ctx.beginPath(); ctx.moveTo(x + (dx - 12) * k, y - 20 * k); ctx.lineTo(x + (dx + 14) * k, y); ctx.lineTo(x + (dx - 12) * k, y + 20 * k); ctx.closePath(); ctx.fill() } }
function timerIcon(x, y, k) {
  ctx.save(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 7 * k; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.arc(x, y + 3 * k, 22 * k, 0, Math.PI * 2); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(x, y + 3 * k); ctx.lineTo(x, y - 10 * k); ctx.moveTo(x, y + 3 * k); ctx.lineTo(x + 10 * k, y + 3 * k); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(x - 8 * k, y - 26 * k); ctx.lineTo(x + 8 * k, y - 26 * k); ctx.stroke(); ctx.restore()
}
function warnIcon(x, y, k) {
  ctx.beginPath(); ctx.moveTo(x, y - 26 * k); ctx.lineTo(x + 28 * k, y + 22 * k); ctx.lineTo(x - 28 * k, y + 22 * k); ctx.closePath(); ctx.fill()
  ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.fillRect(x - 3.5 * k, y - 10 * k, 7 * k, 18 * k); ctx.beginPath(); ctx.arc(x, y + 14 * k, 3.5 * k, 0, Math.PI * 2); ctx.fill(); ctx.restore()
}
function upIcon(x, y, k) {
  ctx.save(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 8 * k; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  ctx.beginPath(); ctx.moveTo(x - 18 * k, y + 20 * k); ctx.lineTo(x + 16 * k, y - 16 * k); ctx.moveTo(x - 4 * k, y - 18 * k); ctx.lineTo(x + 18 * k, y - 18 * k); ctx.lineTo(x + 18 * k, y + 4 * k); ctx.stroke(); ctx.restore()
}
function zzzIcon(x, y, k) {
  ctx.save(); ctx.font = `900 ${44 * k}px Nunito, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText('z', x - 12 * k, y + 8 * k); ctx.font = `900 ${28 * k}px Nunito, system-ui, sans-serif`; ctx.fillText('z', x + 14 * k, y - 12 * k); ctx.restore()
}
function smileIcon(x, y, k) {
  ctx.save(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 6 * k; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.arc(x, y, 24 * k, 0, Math.PI * 2); ctx.stroke()
  ctx.beginPath(); ctx.arc(x - 9 * k, y - 7 * k, 3 * k, 0, Math.PI * 2); ctx.arc(x + 9 * k, y - 7 * k, 3 * k, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.arc(x, y + 2 * k, 13 * k, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke(); ctx.restore()
}
const PICTO = { play: playIcon, pause: pauseIcon, stop: stopIcon, sound: soundIcon, back: backIcon, fast: fastIcon, timer: timerIcon, warn: warnIcon, up: upIcon, zzz: zzzIcon, smile: smileIcon }
function drawPictos(o, t) {
  const { s, a } = popState(o, t), k = o.scale || 1, cycle = o.cycle || 2.4
  const icons = o.icons || ['play', 'pause', 'play']
  const active = o.active === false ? -1 : Math.min(icons.length - 1, Math.floor((((t - o.start) % cycle) / cycle) * icons.length))
  const gap = 200 * k, xs = icons.map((_, i) => (i - (icons.length - 1) / 2) * gap)
  ctx.save(); ctx.globalAlpha = a; ctx.translate(o.x, o.y); ctx.scale(s, s)
  xs.forEach((x, i) => {
    const on = i === active, size = 150 * k
    shadow(true); pill(x - size / 2, -size / 2, size, size, 34 * k, on ? ACT : WHITE, null, 0); shadow(false)
    pill(x - size / 2, -size / 2, size, size, 34 * k, null, on ? ACT_DEEP : '#d6e2ee', 6 * k)
    ctx.fillStyle = on ? WHITE : INK
    ;(PICTO[icons[i]] || playIcon)(x, 0, k * 1.15)
  })
  ctx.fillStyle = INK; ctx.font = `900 ${64 * k}px Nunito, system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
  if (o.times) { const lx = xs[xs.length - 1] + 110 * k; ctx.lineJoin = 'round'; ctx.lineWidth = 12 * k; ctx.strokeStyle = WHITE; ctx.strokeText(`× ${o.times}`, lx, 4); ctx.fillText(`× ${o.times}`, lx, 4) }
  ctx.restore()
}
function flatBlocks(program) { return program.flatMap((b) => [b, ...(b.children ? flatBlocks(b.children) : [])]) }
function drawBlocks(o, t) {
  const k = o.scale || 1, TILE = 104 * k, R = 26 * k, INDENT = 44 * k
  let y = 0
  const draw = (b, x, parentPop) => {
    const at = o.start + (b.at ?? 0), vis = t >= at
    const pop = vis ? easeOutBack(clamp((t - at) / 0.36)) : 0
    const w = (b.width || 560) * k
    if (vis) {
      ctx.save(); ctx.translate(o.x + x + w / 2, o.y + y + TILE / 2); ctx.scale(pop, pop); ctx.translate(-w / 2, -TILE / 2)
      shadow(true); pill(0, 0, w, TILE, R, b.colour, null, 0); shadow(false)
      pill(0, 0, w, TILE, R, null, 'rgba(15,37,64,0.18)', 4 * k)
      const im = images.get(`/blocks/${b.icon}.png`); if (im) ctx.drawImage(im, 16 * k, 10 * k, TILE - 20 * k, TILE - 20 * k)
      ctx.fillStyle = WHITE; ctx.font = `800 ${40 * k}px Nunito, system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
      ctx.fillText(b.label, TILE + 6 * k, TILE / 2 + 2)
      if (b.value != null) {
        ctx.font = `900 ${40 * k}px Nunito, system-ui, sans-serif`
        const tw = ctx.measureText(String(b.value)).width, cw = tw + 40 * k, ch = 62 * k, cx = w - cw - 18 * k, cy = (TILE - ch) / 2
        pill(cx, cy, cw, ch, 20 * k, WHITE, null, 0); ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.fillText(String(b.value), cx + cw / 2, TILE / 2 + 2)
      }
      ctx.restore()
    }
    y += (TILE + 10 * k) * Math.min(1, pop) // space appears with the block, so C-spines never reach into the future
    if (b.children) {
      const top = y, shift = INDENT * Math.min(1, pop)
      for (const c of b.children) draw(c, x + shift, pop)
      if (vis) {
        ctx.save(); ctx.globalAlpha = Math.min(1, pop)
        pill(o.x + x, o.y + top - 10 * k, Math.max(4, shift - 12 * k), y - top + 8 * k, 12 * k, b.colour, null, 0)
        pill(o.x + x, o.y + y - 2 * k, w * 0.6 * Math.min(1, pop), 34 * k, 14 * k, b.colour, null, 0)
        ctx.restore()
      }
      y += (34 * k + 10 * k) * Math.min(1, pop)
    }
  }
  const { a } = popState(o, t)
  ctx.save(); ctx.globalAlpha = a
  for (const b of o.program) draw(b, 0, 1)
  ctx.restore()
}
function drawButton(o, t) {
  const { s, a } = popState(o, t), w = o.w || 640, h = o.h || 150, size = o.size || 72
  const press = o.press && t > o.press ? Math.min(1, (t - o.press) / 0.12) : 0
  ctx.save(); ctx.globalAlpha = a; ctx.translate(o.x, o.y); ctx.scale(s, s)
  shadow(true); pill(-w / 2, -h / 2 + 12, w, h, 36, ACT_DEEP, null, 0); shadow(false)
  pill(-w / 2, -h / 2 + 12 * press, w, h, 36, ACT, null, 0)
  ctx.fillStyle = WHITE; ctx.font = `900 ${size}px Nunito, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText(o.text, 0, 12 * press + 4)
  ctx.restore()
}
function drawGlow(o, t) {
  const { a } = popState(o, t), pulse = 1 + (o.pulse || 0) * Math.sin((t - o.start) * 4)
  const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, (o.r || 500) * pulse)
  g.addColorStop(0, o.color || 'rgba(255,197,49,0.75)'); g.addColorStop(1, 'rgba(255,197,49,0)')
  ctx.save(); ctx.globalAlpha = a * (o.alpha ?? 1); ctx.globalCompositeOperation = o.blend || 'source-over'; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore()
}
function drawFlash(o, t) {
  const p = clamp((t - o.start) / (o.end - o.start))
  ctx.fillStyle = o.color || '#ffffff'; ctx.globalAlpha = (1 - p) * (o.alpha ?? 1); ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1
}
function drawFade(o, t) {
  const p = clamp((t - o.start) / (o.end - o.start)), alpha = lerp(o.from ?? 0, o.to ?? 1, p)
  ctx.fillStyle = o.color || '#000'; ctx.globalAlpha = alpha; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1
}
function drawShake(o, t) { /* handled in drawFrame via transform */ }
const OVERLAYS = { word: drawWord, bip: drawBip, image: drawImageOverlay, ring: drawRing, counter: drawCounter, pictos: drawPictos, blocks: drawBlocks, button: drawButton, fade: drawFade, flash: drawFlash, glow: drawGlow, shake: drawShake }

// ---------- robot ----------
let robot = null
async function initRobot(cfg) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setSize(W, H); renderer.setPixelRatio(1); renderer.setClearColor(0x000000, 0)
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, W / H, 1, 60000)
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9fb3c8, 1.45))
  const key = new THREE.DirectionalLight(0xfff2dc, 2.1); key.position.set(-400, 700, 500); key.castShadow = true
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -700, right: 700, top: 700, bottom: -700, far: 2600 }); key.shadow.normalBias = 1.2; scene.add(key)
  const rim = new THREE.DirectionalLight(0xd8ecff, 1.0); rim.position.set(500, 300, -400); scene.add(rim)
  const model = await loadModel(cfg.model, { bundled: true }); showStep(model, model.steps - 1)
  if (cfg.lesson) { const lj = await (await fetch(cfg.lesson)).json(); applyPartStates(model.group, lj.tabs[0].steps.at(-1).partStates) }
  scene.add(model.group); model.group.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(model.group), center = box.getCenter(new THREE.Vector3()), radius = box.getSize(new THREE.Vector3()).length() / 2
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000), new THREE.ShadowMaterial({ opacity: 0.16 }))
  floor.rotation.x = -Math.PI / 2; floor.position.y = box.min.y - 1; floor.receiveShadow = true; scene.add(floor)
  const groups = {}, want = new Set(Object.values(cfg.parts || {}).flat())
  model.group.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true }
    if (o.isLineSegments) o.visible = false
    const n = o.name.toLowerCase()
    if (want.has(n)) {
      const g = (groups[n] ??= { centers: [], mats: [] })
      g.centers.push(new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()))
      o.traverse((m) => {
        if (!m.isMesh) return
        m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone()
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) if (mat.emissive) g.mats.push(mat)
      })
    }
  })
  const partCenter = (names = []) => { const cs = names.flatMap((n) => groups[n]?.centers || []); return cs.length ? cs.reduce((a, c) => a.add(c), new THREE.Vector3()).divideScalar(cs.length) : center.clone() }
  const corners = []; for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z))
  function fitDistance(target, dir) {
    camera.position.copy(target).add(dir); camera.lookAt(target)
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion)
    const ty = Math.tan((camera.fov * Math.PI) / 360), tx = ty * camera.aspect; let d = 1
    for (const c of corners) { const v = c.clone().sub(target); d = Math.max(d, v.dot(dir) + Math.max(Math.abs(v.dot(right)) / tx, Math.abs(v.dot(up)) / ty)) }
    return d
  }
  async function draw(target, shot, t, p) {
    const r = shot.robot || {}
    const e = ease(r.ease, p)
    const angle = lerp(r.orbit?.[0] ?? -2.4, r.orbit?.[1] ?? -2.2, e), elev = lerp(r.elev?.[0] ?? 0.4, r.elev?.[1] ?? 0.4, e)
    const dir = new THREE.Vector3(Math.sin(angle) * Math.cos(elev), Math.sin(elev), Math.cos(angle) * Math.cos(elev)).normalize()
    const focus = r.target ? partCenter(cfg.parts[r.target]) : center.clone()
    const look = center.clone().lerp(focus, r.focus ?? (r.target ? 1 : 0))
    const dist = fitDistance(center, dir) * lerp(r.dist?.[0] ?? 1.1, r.dist?.[1] ?? r.dist?.[0] ?? 1.1, e)
    camera.position.copy(look).addScaledVector(dir, dist); camera.near = 1; camera.far = dist + radius * 10; camera.updateProjectionMatrix(); camera.lookAt(look)
    if (r.build) showStep(model, Math.round(lerp(r.build[0], r.build[1], easeOut(p)) * (model.steps - 1))); else showStep(model, model.steps - 1)
    for (const [name, g] of Object.entries(groups)) {
      const on = r.glow && cfg.parts[r.glow]?.includes(name)
      for (const mat of g.mats) { mat.emissive.set(0xffc531); mat.emissiveIntensity = on ? 0.45 + 0.2 * Math.sin(t * 6) : 0 }
    }
    renderer.render(scene, camera)
    target.drawImage(renderer.domElement, r.x ?? 0, r.y ?? 0)
    if (r.ring) { // screen-space ring around the focused part
      const pr = focus.clone().project(camera), x = (pr.x * 0.5 + 0.5) * W + (r.x ?? 0), y = (-pr.y * 0.5 + 0.5) * H + (r.y ?? 0)
      target.save(); target.lineWidth = 12; target.strokeStyle = STAR; target.beginPath(); target.arc(x, y, (r.ring_r || 150) * (1 + 0.06 * Math.sin(t * 7)), 0, Math.PI * 2); target.stroke(); target.restore()
    }
  }
  return { draw, model }
}

// ---------- frames ----------
async function drawFrame(i) {
  const t = i / FPS
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  const shake = timeline.overlays.find((o) => o.kind === 'shake' && t >= o.start && t < o.end)
  if (shake) { const p = 1 - (t - shake.start) / (shake.end - shake.start), amp = (shake.amp || 18) * p; ctx.translate(Math.sin(t * 91) * amp, Math.cos(t * 67) * amp); ctx.scale(1.02, 1.02); ctx.translate(-W * 0.01, -H * 0.01) }
  await drawBackground(t)
  for (const o of timeline.overlays) if (o.kind !== 'shake' && t >= o.start && t < o.end) OVERLAYS[o.kind]?.(o, t)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}
async function render(from = 0, to = Math.ceil(timeline.duration * FPS)) {
  window.__filmDone = false
  const t0 = performance.now()
  for (let i = from; i < to; i++) {
    await drawFrame(i)
    // toDataURL is synchronous: the async toBlob encoder takes ~1 s per frame when the tab is hidden.
    const dataUrl = canvas.toDataURL('image/jpeg', 0.94)
    const res = await fetch(`/__frames?lesson=${lesson}${lang ? '&lang=' + lang : ''}&i=${i}&ext=jpg&b64=1`, { method: 'POST', body: dataUrl.slice(dataUrl.indexOf(',') + 1) })
    if (!res.ok) throw new Error(`frame ${i}: ${res.status}`)
    if (i % 24 === 0) say(`frame ${i} / ${to} · ${((performance.now() - t0) / 1000).toFixed(0)} s`)
  }
  say(`done: ${to - from} frames in ${((performance.now() - t0) / 1000).toFixed(0)} s`)
  window.__filmDone = true
}

say('Loading fonts and assets…')
await document.fonts.load('900 100px Nunito', 'ЗАУРОПОД Abc 0123 ×'); await document.fonts.load('800 40px Nunito', 'крутить'); await document.fonts.ready
await preload()
if (timeline.robot) robot = await initRobot(timeline.robot)
window.film = { render, drawFrame, drawShot, drawBackground, layers, timeline, preview: (t) => drawFrame(Math.round(t * FPS)) }
const preview = q.get('preview')
await drawFrame(preview ? Math.round(Number(preview) * FPS) : 0)
say(`Ready · ${timeline.duration.toFixed(2)} s · ${Math.ceil(timeline.duration * FPS)} frames`)
// Batch mode: film.html?queue=sauropod:ru,sauropod:en,…&auto=1 renders the first pair (after
// clearing its frames) and then reloads itself with the rest of the queue.
if (q.get('auto') === '1') {
  if (q.get('reset') === '1' || q.get('queue')) await fetch(`/__frames?lesson=${lesson}${lang ? '&lang=' + lang : ''}&reset=1`)
  if (q.get('spot') === '1') { // one frame per shot and per counted/ringed overlay: a cheap layout check
    const fr = new Set()
    for (const s of timeline.shots) fr.add(Math.round((s.start + Math.min(1.2, (s.end - s.start) * 0.6)) * FPS))
    for (const o of timeline.overlays) if (['counter', 'ring', 'blocks', 'button', 'pictos', 'word'].includes(o.kind)) fr.add(Math.round((o.start + Math.min(0.9, (o.end - o.start) * 0.5)) * FPS))
    for (const i of [...fr].sort((a, b) => a - b)) await render(i, i + 1)
  } else await render(Number(q.get('from') || 0), q.get('to') ? Number(q.get('to')) : undefined)
  const rest = (q.get('queue') || '').split(',').filter(Boolean).slice(1)
  if (q.get('queue')) {
    if (rest.length) { const [nl, nlang] = rest[0].split(':'); location.href = `${location.pathname}?lesson=${nl}&lang=${nlang}&auto=1${q.get('spot') === '1' ? '&spot=1' : ''}&queue=${rest.join(',')}` }
    else say('queue finished')
  }
}
