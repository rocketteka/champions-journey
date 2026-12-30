/**
 * Озвучка подсказок. Половина наших учеников читает по слогам, а часть не
 * читает вовсе, поэтому любой текст, который что-то объясняет, должен уметь
 * прозвучать вслух.
 *
 * Берём встроенный синтез речи браузера, а не записанные файлы: тексты уроков
 * будут меняться каждую неделю, а озвучивать их каждый раз никто не станет.
 * Качество голоса хуже диктора, но подсказку из десяти слов он читает внятно.
 *
 * Исключение — то, что говорится много раз и не меняется: знакомство с
 * кубиками (`player/intro.ts`). Для таких реплик есть записанный файл
 * (`audio` в `speak`), и он играет вместо синтеза; синтез остаётся запасным —
 * если файл не загрузился или браузер не дал его запустить.
 *
 * Автоматически говорим только после того, как ребёнок первый раз что-то
 * нажал: до первого касания браузер всё равно молчит, и «сломанная» кнопка
 * звука пугает сильнее, чем её отсутствие.
 */

const KEY = 'robolab.voice'

let unlocked = false
let ruVoice: SpeechSynthesisVoice | null = null

export const speechSupported = (): boolean => 'speechSynthesis' in window

export function voiceOn(): boolean {
  return localStorage.getItem(KEY) !== 'off'
}

export function setVoiceOn(on: boolean): void {
  localStorage.setItem(KEY, on ? 'on' : 'off')
  if (!on) stopSpeaking()
  dispatchEvent(new CustomEvent('robolab:voice', { detail: on }))
}

/** Русский голос находится не сразу: список голосов приезжает асинхронно. */
function pickVoice(): SpeechSynthesisVoice | null {
  if (ruVoice) return ruVoice
  const voices = speechSynthesis.getVoices()
  ruVoice =
    voices.find((v) => v.lang.toLowerCase().startsWith('ru')) ??
    voices.find((v) => v.default) ??
    voices[0] ??
    null
  return ruVoice
}

if (speechSupported()) {
  speechSynthesis.addEventListener('voiceschanged', () => {
    ruVoice = null
    pickVoice()
  })
  // Первое касание где угодно снимает запрет автозапуска звука в браузере.
  addEventListener('pointerdown', () => { unlocked = true }, { once: true, capture: true })
  addEventListener('keydown', () => { unlocked = true }, { once: true, capture: true })
}

/** Записанная реплика, которая играет сейчас. Одна на всех: новая обрывает старую. */
let playing: HTMLAudioElement | null = null

export function stopSpeaking(): void {
  if (speechSupported()) speechSynthesis.cancel()
  if (playing) {
    playing.pause()
    playing = null
  }
}

interface SpeakOptions {
  /** Реплика по нажатию кнопки-динамика: её говорим, даже если звук ещё не «разбужен». */
  readonly force?: boolean
  /** Записанный файл с этой же репликой. Есть — играет он, синтез только если не вышло. */
  readonly audio?: string
}

/**
 * Проговорить текст. Предыдущая реплика обрывается: ребёнок листает шаги
 * быстрее, чем робот читает, и очередь из пяти фраз хуже, чем ни одной.
 *
 * Возвращает, взялись ли говорить: `false` — звук выключен или ещё не
 * «разбужен» касанием. Тому, кому реплика важна (знакомство с кубиками),
 * этого хватает, чтобы повторить её после первого касания.
 */
export function speak(text: string, options: SpeakOptions = {}): boolean {
  if (!voiceOn()) return false
  if (!unlocked && !options.force) return false
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return false

  stopSpeaking()
  if (options.audio) {
    const audio = new Audio(options.audio)
    playing = audio
    audio.play().then(() => { unlocked = true }).catch(() => {
      // Файл не нашёлся или автозапуск запрещён — говорим синтезом.
      if (playing === audio) { playing = null; synth(clean) }
    })
    audio.addEventListener('error', () => { if (playing === audio) { playing = null; synth(clean) } })
    audio.addEventListener('ended', () => { if (playing === audio) playing = null })
    return true
  }
  synth(clean)
  return true
}

function synth(clean: string): void {
  if (!speechSupported()) return
  speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(clean)
  utterance.lang = 'ru-RU'
  utterance.rate = 0.95   // чуть медленнее обычного: это инструкция, а не диктор новостей
  utterance.pitch = 1.1   // чуть выше: так голос слышится дружелюбнее
  const voice = pickVoice()
  if (voice) utterance.voice = voice
  speechSynthesis.speak(utterance)
  unlocked = true
}
