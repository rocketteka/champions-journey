/**
 * Иллюстрации интерфейса: обложки уроков, двери модулей, Бип крупным
 * планом, вершина, пустые полки.
 *
 * Тот же пластилин, что у иконок блоков (`gen-block-icons.mjs`), и тот же
 * конвейер: белый фон → вырезаем заливкой от краёв → обрезаем → уменьшаем.
 * Стиль задан одним куском текста и обязан совпадать со стилем блоков:
 * набор иллюстраций и набор иконок лежат на одних экранах.
 *
 *   node scripts/gen-art.mjs                 # только недостающие
 *   node scripts/gen-art.mjs --force         # всё заново
 *   node scripts/gen-art.mjs lesson-frog     # названные
 *
 * Ключ: переменная окружения GEMINI_API_KEY, иначе `gemini_api_key` из .env.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'
import { STYLE, draw, finish, readKey } from './clay-pipeline.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = path.join(ROOT, 'public', 'art')

/** Робот-модель из кубиков: одна и та же лексика деталей на всех обложках уроков. */
const BRICKS = 'built from chunky toy building bricks with fat round studs on top, in clay'

const ART = [
  // ── обложки уроков ────────────────────────────────────────────────────────
  { name: 'lesson-mine-railway', subject: `a toy desk fan ${BRICKS}: a mint-green brick base, a coral-orange motor block and three fat cream fan blades on a hub, blades slightly blurred as if spinning` },
  { name: 'lesson-race-car', subject: `a toy race car ${BRICKS}: a low coral-orange body, big black-and-cream wheels with fat studs, a small sky-blue spoiler` },
  { name: 'lesson-tow-truck', subject: `a toy tow truck robot ${BRICKS}: a sky-blue cab, a yellow crane arm with a hook hanging from it, chunky wheels` },
  { name: 'lesson-helicopter', subject: `a toy helicopter ${BRICKS}: a fat mint-green body, cream cockpit window, one big three-blade rotor on top and a small tail rotor` },
  { name: 'lesson-frog', subject: `a toy frog ${BRICKS}: a fat mint-green body, two big round cream eyes with black pupils on top, bent yellow legs ready to jump` },
  { name: 'lesson-crane', subject: `a toy tower crane ${BRICKS}: a yellow lattice tower, a long boom arm, a coral-orange hook hanging on a short string` },
  { name: 'lesson-rover', subject: `a toy moon rover ${BRICKS}: a lilac body with six fat wheels, a sky-blue solar panel on top and a small round camera head` },
  { name: 'lesson-sorter', subject: `a toy sorting machine ${BRICKS}: a short sky-blue conveyor belt with three small coloured cubes on it (coral, yellow, mint) and a little gate arm` },
  { name: 'lesson-robo-arm', subject: `a toy robotic arm ${BRICKS}: a coral-orange base, a two-joint yellow arm, a cream two-finger gripper holding a small mint cube` },
  { name: 'lesson-windmill', subject: `a toy windmill ${BRICKS}: a cream tower with a red roof, four fat sky-blue sails on a hub` },
  { name: 'lesson-goalkeeper', subject: `a toy goalkeeper robot ${BRICKS} standing in a small cream goal with a net, arms out wide, a fat coral-orange ball in front of it` },
  { name: 'lesson-own-robot', subject: `a proud toy robot ${BRICKS} of many colours holding a fat yellow trophy cup above its head with both arms` },
  // ── двери модулей ─────────────────────────────────────────────────────────
  { name: 'module-make', subject: `a chunky clay 3D printer: a cream box frame with a coral-orange print head, and a small mint-green dragon toy half printed on its bed` },
  { name: 'module-game', subject: `a fat clay game controller in sky blue with two cream thumbsticks and four coloured buttons (coral, yellow, mint, lilac), a small yellow star popping up above it` },
  { name: 'module-arena', subject: `a chunky clay racing robot car in coral orange with big wheels, speeding past a small checkered black-and-cream flag on a pole` },
  { name: 'module-league', subject: `a fat clay golden trophy cup on a small lilac podium with three yellow stars floating above it` },
  // ── Бип и мир ─────────────────────────────────────────────────────────────
  { name: 'bip-happy', subject: `a cute round clay robot mascot: a mint-green rounded square body, a big cream screen face with two round black eyes and a wide happy smile, a small light bulb antenna on top glowing warm yellow, two stubby mint arms raised in a cheer` },
  { name: 'bip-think', subject: `a cute round clay robot mascot: a mint-green rounded square body, a big cream screen face with one round black eye and one raised eyebrow line, a flat thinking mouth, a small light bulb antenna on top, one stubby mint arm touching its chin` },
  { name: 'bip-oops', subject: `a cute round clay robot mascot: a mint-green rounded square body, a big cream screen face with two big round worried black eyes and a small wobbly frown, a small light bulb antenna on top drooping slightly, stubby mint arms spread apart` },
  { name: 'bip-wave', subject: `a cute round clay robot mascot: a mint-green rounded square body, a big cream screen face with two round black eyes and a gentle smile, a small light bulb antenna on top glowing warm yellow, one stubby mint arm waving hello` },
  { name: 'summit', subject: `a chunky clay mountain peak in sky blue with a cream snow cap, a fat triangular coral-orange flag on a short pole planted on top, three small yellow stars around the flag` },
  { name: 'empty-shelf', subject: `a small empty clay toy box in cream with a mint-green lid leaning open, one tiny yellow star inside, quiet and cute` },
  { name: 'door', subject: `a chunky clay door in sky blue with a round cream window and a fat yellow knob, standing slightly open with warm light behind it` },
  { name: 'hub', subject: `a chunky clay toy hub brick in cream with a big round green button on top and two coral-orange cable ports on the side, a little sky-blue signal wave rising from it` },
  // ── идеи мастерской и игр: плитки-подсказки «нажми — и слеплю» ────────────
  { name: 'idea-robot', subject: `a cute chunky clay toy robot in sky blue with a cream face, round eyes, stubby arms and a small antenna` },
  { name: 'idea-dragon', subject: `a cute chunky clay baby dragon in mint green with tiny lilac wings, a round belly and a happy face` },
  { name: 'idea-rocket', subject: `a fat clay toy rocket in cream with a coral-orange nose cone and fins, a round sky-blue porthole, a small yellow flame` },
  { name: 'idea-cat', subject: `a cute chunky clay sitting cat in warm yellow with a cream belly, round eyes and a curled tail` },
  { name: 'idea-car', subject: `a fat clay toy car in coral orange with big cream wheels and a sky-blue windshield` },
  { name: 'idea-dino', subject: `a cute chunky clay dinosaur in lilac with cream spikes down its back and a big friendly smile` },
  { name: 'idea-medal', subject: `a fat clay gold medal with a yellow star in the middle, hanging on a short coral-and-cream striped ribbon` },
  { name: 'idea-ship', subject: `a fat clay toy sailboat with a coral-orange hull and two cream sails on a short mast` },
  { name: 'game-jump', subject: `a cute chunky clay cat in warm yellow caught mid-jump over a small mint-green platform, paws up` },
  { name: 'game-catch', subject: `a small clay basket in cream catching three fat yellow stars falling from above` },
  { name: 'game-pop', subject: `four fat clay balloons in coral, yellow, mint and lilac, one of them bursting into small round pieces` },
  { name: 'game-snake', subject: `a chunky clay snake in mint green made of round segments, curling around and eating a small coral apple` },
  { name: 'game-memory', subject: `four fat clay cards, two face down in sky blue and two face up showing a matching pair of yellow stars` },
  { name: 'game-maze', subject: `a small square clay maze in cream with thick lilac walls and a coral-orange ball inside, a yellow star at the exit` },
  { name: 'game-react', subject: `a fat clay lightning bolt in warm yellow next to a big round coral-orange button on a cream base` },
  { name: 'game-space', subject: `a small round clay planet in lilac with a mint ring, a tiny cream rocket circling it and two yellow stars` },
  // ── слайды урока «Диметродон» (src/lesson/decks/dimetrodon.ts) ───────────
  // Один зверь на всех картинках: первая рисуется с нуля, остальные — по ней
  // как по образцу (`ref`), иначе цвет и форма уплывают (см. gen-heroes.mjs).
  { name: 'dino-dimetrodon', subject: `a cute chunky clay dimetrodon: a fat soft-lilac body with a cream belly, a big coral-orange sail fin on its back with rounded bumpy spines, four stubby legs, a long thick tail, a friendly smiling head with round black eyes, standing in a slight three-quarter side view so the sail is clearly visible` },
  { name: 'dino-sail-sun', ref: 'dino-dimetrodon', subject: `the same dimetrodon standing sideways and stretching happily, with a fat warm yellow clay sun with short rounded rays floating above and behind its coral sail` },
  { name: 'dino-cold', ref: 'dino-dimetrodon', subject: `the same dimetrodon curled up and sleepy, eyes closed, mouth a small flat line, its sail turned a pale cool blue-lilac instead of coral, two tiny cream snowflakes floating beside it` },
  { name: 'dino-warm', ref: 'dino-dimetrodon', subject: `the same dimetrodon mid-run with legs stretched, eyes wide open, big happy smile, its sail glowing bright coral-orange and warm yellow` },
  { name: 'world-ancient', subject: `a chunky clay volcano in soft lilac with a coral-orange lava top and a small round puff of cream smoke, two fat mint-green ferns growing beside it` },
  { name: 'quiz-sail', subject: `a single fat clay coral-orange sail fin with rounded bumpy spines, standing upright on its own like a dimetrodon's back fin` },
  { name: 'quiz-wings', subject: `a pair of fat clay bird wings in cream and sky blue with rounded feathers, spread open, floating on their own` },
  { name: 'quiz-horns', subject: `two fat clay curved horns in warm yellow with cream tips, standing side by side on a small lilac base` },
  { name: 'part-motor', subject: `a chunky clay toy motor block in coral orange with a round cream axle hub on the front face and a short dark grey cable curling out of the back` },
  { name: 'part-brick', subject: `a single fat clay toy building brick in sky blue with four big round studs on top` },
  { name: 'part-wheel', subject: `a fat clay toy wheel with a thick black rubber tyre and a cream hub with a small axle hole` },
]

const RAW_DIR = path.join(OUT_DIR, '.raw')

/** Образец для «того же зверя»: на белом, а не на прозрачном — прозрачность модель читает как шахматку. */
function loadRawWhite(file) {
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

/** Картинка-образец по имени: сырой кадр, если он сохранён, иначе готовая на белом. */
function referenceFor(name) {
  const raw = path.join(RAW_DIR, `${name}.png`)
  if (fs.existsSync(raw)) return fs.readFileSync(raw)
  const out = path.join(OUT_DIR, `${name}.png`)
  if (!fs.existsSync(out)) throw new Error(`образец ${name} ещё не нарисован — сначала его`)
  return loadRawWhite(out)
}

async function main() {
  const args = process.argv.slice(2)
  const force = args.includes('--force')
  const names = args.filter((a) => !a.startsWith('--'))
  const key = readKey()
  fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.mkdirSync(RAW_DIR, { recursive: true })
  const todo = ART.filter((a) => (names.length ? names.includes(a.name) : true))
  let done = 0
  for (const item of todo) {
    const out = path.join(OUT_DIR, `${item.name}.png`)
    if (!force && fs.existsSync(out)) { console.log('есть', item.name); continue }
    process.stdout.write(`рисую ${item.name}… `)
    try {
      const prompt = item.ref
        ? `Draw exactly the same character as in the reference image — same species, exactly the same body and sail colours as in the reference (do not shift the hue), same face, same clay style and same framing — but now: ${item.subject}.\n${STYLE}`
        : `A single app illustration showing: ${item.subject}.\n${STYLE}`
      const bytes = await draw(key, prompt, item.ref ? referenceFor(item.ref) : null)
      // Сырой кадр сохраняем тем, кто станет образцом для других картинок.
      if (ART.some((a) => a.ref === item.name)) fs.writeFileSync(path.join(RAW_DIR, `${item.name}.png`), bytes)
      finish(bytes, out)
      done++
      console.log('готово')
    } catch (e) {
      console.log('не вышло:', e.message)
    }
  }
  console.log(`готово ${done} из ${todo.length}`)
}

main()
