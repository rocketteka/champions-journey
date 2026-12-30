/**
 * Герои-чемпионы в пластилине: пять персонажей, пять ступеней роста.
 *
 * Ступень добавляет предмет и ничего не убирает (см. `avatars.ts`): ребёнок
 * должен узнавать своего героя. Поэтому первая ступень рисуется с нуля, а
 * каждая следующая — по картинке первой как образцу: модель получает
 * «вот этот же персонаж, теперь в очках». Без образца пять картинок одного
 * героя выходят пятью разными зверями.
 *
 *   node scripts/gen-heroes.mjs             # недостающие
 *   node scripts/gen-heroes.mjs bolt        # один герой целиком
 *   node scripts/gen-heroes.mjs --force     # всё заново
 *
 * Тот же стиль и тот же конвейер, что у остальных иллюстраций
 * (`scripts/gen-art.mjs`), ключ — GEMINI_API_KEY или .env.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'
import { STYLE, draw, finish, readKey } from './clay-pipeline.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = path.join(ROOT, 'public', 'art')
const RAW_DIR = path.join(ROOT, 'public', 'art', '.raw')

const HEROES = [
  { id: 'bolt', subject: `a cute chunky clay robot character in sky blue with a cream rounded face screen, two round black eyes, a small antenna with a ball on top, a navy blue jumpsuit body, stubby arms and legs` },
  { id: 'murka', subject: `a cute chunky clay cat character in warm yellow with a cream muzzle, pointy ears, big round black eyes, a little pink nose, wearing a dark brown jumpsuit, standing on two legs` },
  { id: 'ryzhik', subject: `a cute chunky clay fox character in coral orange with a cream muzzle and chest, big pointy ears, round black eyes, a bushy tail, wearing a dark green jumpsuit, standing on two legs` },
  { id: 'topa', subject: `a cute chunky clay bear character in soft lilac with round ears, a cream muzzle, round black eyes, a round belly, wearing a navy jumpsuit, standing on two legs` },
  { id: 'dino', subject: `a cute chunky clay dinosaur character in mint green with small cream spikes down its back, round black eyes, a big friendly smile, a short tail, wearing a teal jumpsuit, standing on two legs` },
]

/** Снаряжение по ступеням, накопительно: очки → шарф → плащ и значок → корона. */
const GEAR = [
  '',
  'now wearing big round glasses with cream frames',
  'now wearing big round glasses with cream frames and a chunky green knitted scarf around the neck',
  'now wearing big round glasses with cream frames, a chunky green knitted scarf, a short red cape on the back and a small yellow star badge on the chest',
  'now wearing big round glasses with cream frames, a chunky green knitted scarf, a short red cape on the back, a small yellow star badge on the chest, and a fat golden crown on the head, with a few small yellow stars floating around',
]

const FRAME = 'Full body, standing, facing the viewer, slight three-quarter turn, arms relaxed at the sides, friendly happy expression, the whole character fits inside the frame with margin.'

function loadRawWhite(file) {
  // Образец шлём на белом: прозрачность модель читает как шахматку.
  const png = PNG.sync.read(fs.readFileSync(file))
  const out = new PNG({ width: png.width, height: png.height })
  for (let i = 0; i < png.data.length; i += 4) {
    const a = png.data[i + 3] / 255
    out.data[i] = Math.round(png.data[i] * a + 255 * (1 - a))
    out.data[i + 1] = Math.round(png.data[i + 1] * a + 255 * (1 - a))
    out.data[i + 2] = Math.round(png.data[i + 2] * a + 255 * (1 - a))
    out.data[i + 3] = 255
  }
  return PNG.sync.write(out)
}

async function main() {
  const args = process.argv.slice(2)
  const force = args.includes('--force')
  const names = args.filter((a) => !a.startsWith('--'))
  const key = readKey()
  fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.mkdirSync(RAW_DIR, { recursive: true })
  let done = 0
  for (const hero of HEROES) {
    if (names.length && !names.includes(hero.id)) continue
    let reference = null
    for (let stage = 1; stage <= 5; stage++) {
      const name = `hero-${hero.id}-${stage}`
      const out = path.join(OUT_DIR, `${name}.png`)
      const raw = path.join(RAW_DIR, `${name}.png`)
      if (!force && fs.existsSync(out)) {
        console.log('есть', name)
        if (stage === 1) reference = fs.existsSync(raw) ? fs.readFileSync(raw) : loadRawWhite(out)
        continue
      }
      const gear = GEAR[stage - 1]
      const prompt = stage === 1
        ? `A single app illustration of a character: ${hero.subject}. ${FRAME}\n${STYLE}`
        : `Draw exactly the same character as in the reference image — same species, exactly the same fur and body colours as in the reference (do not shift the hue), same face, same jumpsuit, same clay style and same framing — ${gear}. ${FRAME}\n${STYLE}`
      process.stdout.write(`рисую ${name}… `)
      try {
        const bytes = await draw(key, prompt, stage === 1 ? null : reference)
        if (stage === 1) {
          reference = bytes
          fs.writeFileSync(raw, bytes)
        }
        finish(bytes, out)
        done++
        console.log('готово')
      } catch (e) {
        console.log('не вышло:', e.message)
        if (stage === 1) break
      }
    }
  }
  console.log(`готово ${done}`)
}

main()
