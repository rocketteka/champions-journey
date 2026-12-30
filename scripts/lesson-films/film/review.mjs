/**
 * Second pair of eyes: Gemini watches the finished film and answers a checklist
 * (pace, readability of stickers, Russian narration, sync, anything broken).
 *
 *   node scripts/lesson-films/film/review.mjs artifacts/lesson-films/sauropod/sauropod-intro.mp4
 *
 * Paid (cents). Automated review, not a human viewing.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { ROOT } from './paths.mjs'

const file = process.argv[2]; if (!file) throw new Error('usage: review.mjs <mp4>')
const env = await fs.readFile(path.join(ROOT, '.env'), 'utf8')
const key = env.match(/^gemini_api_key=(.+)$/m)[1].trim().replace(/^"|"$/g, '')
const bytes = await fs.readFile(file)
const prompt = `Ты — режиссёр детских образовательных роликов (аудитория 7–11 лет, русский язык). Посмотри этот ролик целиком и ответь JSON-объектом:
{
 "transcript": "что говорит ведущий, дословно, с примерными таймкодами",
 "pace": "меняется ли картинка каждые 2–4 секунды; где затянуто или слишком быстро (таймкоды)",
 "text_readability": "читаются ли крупные слова-стикеры, не перекрывают ли важное (таймкоды проблем)",
 "sync": "совпадает ли голос с картинкой и стикерами (таймкоды рассинхрона)",
 "audio": "музыка, шумы, голос: баланс, что мешает",
 "facts": "есть ли сомнительные утверждения о динозаврах",
 "kid_appeal": "что ребёнку понравится, что скучно",
 "bugs": ["любые визуальные сбои: пустые кадры, обрезанный текст, странные склейки, с таймкодами"],
 "score": 1-10,
 "top3_fixes": ["самые важные правки"]
}`
const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', {
  method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
  body: JSON.stringify({ contents: [{ parts: [{ inlineData: { mimeType: 'video/mp4', data: bytes.toString('base64') } }, { text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } }),
  signal: AbortSignal.timeout(600000),
})
const data = await res.json()
if (data.error) { console.error(JSON.stringify(data.error)); process.exit(1) }
const text = data.candidates[0].content.parts.map((p) => p.text).join('')
await fs.writeFile(file.replace(/\.mp4$/, '-review.json'), text)
console.log(text)
console.error(JSON.stringify(data.usageMetadata))
