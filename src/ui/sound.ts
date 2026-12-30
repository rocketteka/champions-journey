/**
 * Звуки интерфейса. Синтезируем на месте, а не грузим файлы: их пять, каждый
 * короче полусекунды, и лишний сетевой запрос ради «дзынь» того не стоит.
 *
 * Зачем они вообще: нажатие без звука ребёнок часто повторяет, потому что не
 * уверен, что попал. Короткий отклик снимает половину двойных нажатий, а
 * победный аккорд после урока — та самая причина открыть следующий.
 */

const KEY = 'robolab.sfx'

let ctx: AudioContext | null = null

export function sfxOn(): boolean {
  return localStorage.getItem(KEY) !== 'off'
}

export function setSfxOn(on: boolean): void {
  localStorage.setItem(KEY, on ? 'on' : 'off')
}

/** AudioContext создаётся только внутри жеста пользователя, иначе он спит. */
function audio(): AudioContext | null {
  if (!sfxOn()) return null
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    ctx = new Ctor()
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

/** Одна нота: синус с мягкой атакой, чтобы не щёлкало. */
function note(at: number, freq: number, seconds: number, gain = 0.16): void {
  const ac = audio()
  if (!ac) return
  const osc = ac.createOscillator()
  const amp = ac.createGain()
  osc.type = 'sine'
  osc.frequency.value = freq
  amp.gain.setValueAtTime(0, at)
  amp.gain.linearRampToValueAtTime(gain, at + 0.012)
  amp.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
  osc.connect(amp).connect(ac.destination)
  osc.start(at)
  osc.stop(at + seconds + 0.02)
}

export type Sfx = 'tap' | 'ok' | 'win' | 'nope' | 'unlock' | 'step'

/** Мелодии подобраны на слух: вверх — хорошо, вниз — «пока нельзя». */
const TUNES: Record<Sfx, ReadonlyArray<readonly [number, number, number]>> = {
  tap:    [[0, 660, 0.07]],
  step:   [[0, 880, 0.06]],
  ok:     [[0, 660, 0.1], [0.08, 990, 0.16]],
  win:    [[0, 523, 0.14], [0.11, 659, 0.14], [0.22, 784, 0.14], [0.33, 1047, 0.34]],
  unlock: [[0, 784, 0.1], [0.09, 1047, 0.22]],
  nope:   [[0, 300, 0.12], [0.1, 220, 0.18]],
}

/** Одна нота заданной частоты — динамик хаба в школе кода. */
export function tone(freq: number, seconds: number): void {
  const ac = audio()
  if (!ac) return
  note(ac.currentTime, Math.max(60, Math.min(4000, freq)), Math.max(0.05, Math.min(3, seconds)), 0.12)
}

export function sfx(name: Sfx): void {
  const ac = audio()
  if (!ac) return
  const now = ac.currentTime
  for (const [offset, freq, length] of TUNES[name]) note(now + offset, freq, length)
}
