/**
 * Записанные реплики Бипа — файлы вместо синтезатора в браузере.
 *
 *   node scripts/gen-voice.mjs                     # знакомство с кубиками, голосом Милены
 *   node scripts/gen-voice.mjs --set=code-school   # все занятия школы кода
 *   node scripts/gen-voice.mjs --engine=gemini     # тем же текстом, голосом Gemini TTS
 *   node scripts/gen-voice.mjs --only=3            # одну карточку (в наборе intro)
 *   node scripts/gen-voice.mjs --set=code-school --force   # перезаписать всё
 *
 * Зачем. `speak()` читает подсказки синтезом речи браузера — для текстов,
 * которые меняются каждую неделю, это единственный вариант. Но знакомство с
 * кубиками (`src/player/intro-cards.ts`) и занятия школы кода
 * (`src/code-school/lessons.ts`) слушает каждый ребёнок и не по одному разу,
 * а текст там не меняется; такое честнее записать. Файлы лежат в
 * `public/voice/intro/<n>.m4a` и `public/voice/code-school/<занятие>/<n>.m4a`,
 * синтез остаётся запасным (`audio` в `speak`).
 *
 * Два движка:
 * - `say` (macOS, голос Милена) — всегда под рукой, без ключей и денег.
 * - Gemini TTS (`gemini-2.5-flash-preview-tts`) — живее, но ключ
 *   `gemini_api_key` из .env и оплаченные кредиты. На 13.09.2026 кредиты
 *   кончились, поэтому по умолчанию Милена.
 *
 * Текст берётся из TypeScript через esbuild — так файл и то, что прочитал бы
 * синтезатор, не разъедутся. Номер файла — порядковый номер реплики в
 * `linesOf(занятие)`; поменял или переставил реплику — перезапусти скрипт.
 */

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = path.resolve(import.meta.dirname, '..')
const engine = process.argv.find((a) => a.startsWith('--engine='))?.slice(9) ?? 'say'
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7)
const set = process.argv.find((a) => a.startsWith('--set='))?.slice(6) ?? 'intro'
const force = process.argv.includes('--force')

// Реплики — из TypeScript, тем же способом, что и check-program.mjs.
const cache = path.join(ROOT, 'node_modules', '.cache', 'cj')
mkdirSync(cache, { recursive: true })

async function bundle(source, name) {
  const out = path.join(cache, `${name}.cjs`)
  execFileSync('npx', ['esbuild', path.join(ROOT, source), '--format=cjs', '--bundle', '--platform=node', `--outfile=${out}`], { stdio: ['ignore', 'ignore', 'inherit'] })
  return import(pathToFileURL(out).href)
}

function toM4a(input, out, rawArgs = []) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...rawArgs, '-i', input, '-c:a', 'aac', '-b:a', '64k', out])
}

function saySay(text, out) {
  const aiff = path.join(tmpdir(), 'cj-voice.aiff')
  // 165 слов в минуту: медленнее диктора, это объяснение, а не новости.
  execFileSync('say', ['-v', 'Milena', '-r', '165', '-o', aiff, text])
  toM4a(aiff, out)
}

async function sayGemini(text, out) {
  const env = readFileSync(path.join(ROOT, '.env'), 'utf8')
  const key = process.env.GEMINI_API_KEY ?? env.match(/^gemini_api_key=(.+)$/m)?.[1]?.trim().replace(/^"|"$/g, '')
  if (!key) throw new Error('нет ключа Gemini: GEMINI_API_KEY или gemini_api_key в .env')
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${key}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `Скажи тепло, весело и не спеша, как добрый робот-друг ребёнку пяти лет: ${text}` }] }],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } } } },
    }),
  })
  const data = await res.json()
  if (data.error) throw new Error(`Gemini: ${data.error.message}`)
  const part = data.candidates[0].content.parts[0].inlineData
  const pcm = path.join(tmpdir(), 'cj-voice.pcm')
  writeFileSync(pcm, Buffer.from(part.data, 'base64'))
  toM4a(pcm, out, ['-f', 's16le', '-ar', '24000', '-ac', '1'])
}

/** Синтезатор читает буквы как буквы: «Дино-X» стал бы «дино-ха». */
const spoken = (text) => text.replace(/Дино-X/g, 'Дино-Икс')

async function record(text, out) {
  if (existsSync(out) && !force) return 'есть'
  if (engine === 'gemini') await sayGemini(spoken(text), out)
  else saySay(spoken(text), out)
  return `${Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out]).toString().trim()).toFixed(1)} с`
}

if (set === 'code-school') {
  const { LESSONS, linesOf } = await bundle('src/code-school/lessons.ts', 'code-school-lessons')
  for (const lesson of LESSONS) {
    const dir = path.join(ROOT, 'public', 'voice', 'code-school', lesson.id)
    mkdirSync(dir, { recursive: true })
    const lines = linesOf(lesson)
    for (const [i, line] of lines.entries()) {
      const note = await record(line, path.join(dir, `${i}.m4a`))
      console.log(`${lesson.id}/${i}  ${note}  ${line.slice(0, 48)}`)
    }
  }
} else {
  const { CARDS } = await bundle('src/player/intro-cards.ts', 'intro-cards')
  const dir = path.join(ROOT, 'public', 'voice', 'intro')
  mkdirSync(dir, { recursive: true })
  for (const [i, card] of CARDS.entries()) {
    if (only !== undefined && String(i) !== only) continue
    const note = await record(card.say, path.join(dir, `${i}.m4a`))
    console.log(`${i}  ${note}  ${card.title}`)
  }
  if (!existsSync(path.join(dir, '0.m4a'))) process.exit(1)
}
