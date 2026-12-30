import type { Deck, SlideContext } from '../deck'
import { Icon } from '../../ui/icons'

/**
 * «Диметродон» — первая колода слайдов и образец для остальных.
 *
 * Одиннадцать слайдов, и у каждого одна мысль. Порядок — как в хорошем
 * занятии: кто это (обложка, ролик), почему он интересный (парус), потрогать
 * (опыт, модель), проверить себя (вопрос), и только потом — «а теперь
 * построим такого же» (наш робот, мотор, вопрос про мотор, кнопка «собираем»).
 *
 * Тексты на экране короткие нарочно: заголовок и одна строка. Всё остальное
 * Бип говорит в `say` — ребёнок может не прочитать ни слова.
 *
 * Картинки рисует `scripts/gen-art.mjs` (раздел «слайды урока»): один зверь на
 * всех кадрах, потому что остальные нарисованы по первому как по образцу.
 * Трёхмерный диметродон ждёт файла `public/models/dimetrodon.glb` из Meshy
 * (у мастерской уже есть проброс `v2/text-to-3d`, см. `src/make/meshy.ts`);
 * пока файла нет, показывается зверь, слепленный в `src/player/deck3d.ts`.
 */

const ART = (name: string): string => `/art/${name}.png`
/** Фотографии из `public/photos/dimetrodon`, см. `scripts/fetch-photos.mjs`. */
const PHOTO = (name: string): string => `/photos/dimetrodon/${name}.jpg`

/**
 * Опыт «согрей диметродона»: жмёшь на солнышко — парус теплеет, зверь
 * просыпается. Это то, ради чего у слайда есть код: парус-батарея — главный
 * факт про диметродона, и его лучше один раз пощупать, чем три раза услышать.
 *
 * Тепло само уходит, пока не жмёшь: так видно, что грелся он не раз и
 * навсегда, а каждое утро заново.
 */
function warmUp(host: HTMLElement, ctx: SlideContext): () => void {
  host.innerHTML = `
    <div class="warm">
      <div class="warm-dino">
        <img class="cold" src="${ART('dino-cold')}" alt="" draggable="false" />
        <img class="hot" src="${ART('dino-warm')}" alt="" draggable="false" />
      </div>
      <div class="warm-side">
        <span class="bar warm-bar" aria-hidden="true"><i></i></span>
        <button class="icon-btn big primary warm-sun" type="button" title="Согреть" aria-label="Согреть солнышком">${Icon.sun}</button>
      </div>
    </div>`

  const hot = host.querySelector<HTMLImageElement>('img.hot')!
  const bar = host.querySelector<HTMLElement>('.warm-bar > i')!
  const sun = host.querySelector<HTMLButtonElement>('.warm-sun')!

  let heat = 0
  let awake = false

  // Две картинки — две разные позы, и полупрозрачная смесь из них выглядит
  // привидением. Поэтому не плавное смешение, а переключение: согрелся
  // больше чем наполовину — проснулся.
  const paint = (): void => {
    bar.style.height = `${heat}%`
    hot.style.opacity = heat >= 55 ? '1' : '0'
  }

  sun.addEventListener('click', () => {
    heat = Math.min(100, heat + 22)
    ctx.sfx('step')
    paint()
    if (heat >= 100 && !awake) {
      awake = true
      ctx.mood('cheer')
      ctx.sfx('ok')
      ctx.speak('Согрелся! Теперь он быстрый и готов бегать. Вот так парус и работал — как батарея на солнце.')
    }
  })

  // Остывает медленно: за полминуты без солнца — снова холодный и сонный.
  const cooling = window.setInterval(() => {
    if (heat <= 0) return
    heat = Math.max(0, heat - 2)
    if (heat < 60 && awake) { awake = false; ctx.mood('think') }
    paint()
  }, 600)

  paint()
  return () => clearInterval(cooling)
}

export const deck: Deck = {
  id: 'dimetrodon',
  title: 'Диметродон',
  slides: [
    {
      kind: 'cover',
      title: 'Диметродон',
      text: 'Зверь с парусом на спине',
      art: ART('dino-dimetrodon'),
      mood: 'happy',
      say: 'Привет! Сегодня мы построим диметродона — зверя с парусом на спине. Листай вправо, а я всё расскажу.',
    },
    {
      kind: 'video',
      title: 'Кто такой диметродон?',
      text: 'Посмотри ролик',
      // Интро-ролик из конвейера scripts/lesson-films/film (docs/LESSON-FILMS.md).
      // Файл лежит в Storage и закрыт оплатой; где он — говорит Firestore `films/dimetrodon`.
      film: 'dimetrodon',
      art: ART('dino-dimetrodon'),
      say: 'Нажми на зелёный кружок и посмотри, как жил диметродон.',
    },
    {
      kind: 'image',
      title: 'Он жил очень давно',
      text: 'Это его скелет в музее',
      art: { photo: PHOTO('skeleton'), fallback: ART('world-ancient') },
      say: 'Диметродон жил двести восемьдесят миллионов лет назад — даже раньше динозавров! Смотри, это его настоящий скелет в музее. Видишь длинные косточки на спине? Это каркас паруса.',
    },
    {
      kind: 'image',
      title: 'Парус на спине',
      text: 'Он грел зверя на солнце',
      art: { photo: PHOTO('museum'), fallback: ART('dino-sail-sun') },
      say: 'Вот таким он был живым — это модель в музее. Утром диметродон вставал боком к солнцу, и парус нагревался — как батарея. Согрелся — и можно бегать.',
    },
    {
      kind: 'custom',
      title: 'Согрей диметродона',
      text: 'Жми на солнышко',
      mount: warmUp,
      mood: 'think',
      say: 'Диметродону холодно, он спит. Жми на солнышко, чтобы его согреть!',
    },
    {
      kind: 'model',
      title: 'Покрути его',
      text: 'Найди парус, хвост и зубы',
      model: { glb: '/models/dimetrodon.glb', fallback: 'dimetrodon' },
      say: 'Покрути диметродона пальцем. Найди парус, длинный хвост и зубастую пасть.',
    },
    {
      kind: 'quiz',
      title: 'Что у диметродона на спине?',
      options: [
        { art: ART('quiz-wings'), label: 'Крылья' },
        { art: ART('quiz-sail'), label: 'Парус', right: true },
        { art: ART('quiz-horns'), label: 'Рога' },
      ],
      say: 'Что у диметродона на спине? Крылья, парус или рога? Нажми на правильную картинку.',
      right: 'Точно, парус! Он грел диметродона на солнце.',
      wrong: 'Не совсем. Вспомни, что грелось на солнце, и попробуй ещё.',
    },
    {
      kind: 'model',
      title: 'Наш робот',
      text: 'Вот что мы соберём',
      model: { ldraw: 'vent' },
      say: 'А вот робот, которого мы соберём сегодня. Покрути его и найди мотор — он оранжевый.',
    },
    {
      kind: 'image',
      title: 'Мотор качает парус',
      text: 'Вот он — с красной точкой',
      // Настоящий мотор, а не рисунок: ребёнок потом ищет его в коробке руками.
      art: { photo: PHOTO('motor'), fallback: ART('part-motor'), focus: '46% 60%' },
      say: 'Внутри робота — мотор. Вот он, посередине, с красной точкой. Он крутится и качает парус. А как быстро — решишь ты, когда напишешь программу.',
    },
    {
      kind: 'quiz',
      title: 'Что заставит парус двигаться?',
      options: [
        { art: { photo: PHOTO('brick'), fallback: ART('part-brick') }, label: 'Кубик' },
        { art: { photo: PHOTO('gears'), fallback: ART('part-wheel') }, label: 'Шестерёнки' },
        { art: { photo: PHOTO('motor-tile'), fallback: ART('part-motor') }, label: 'Мотор', right: true },
      ],
      say: 'Что заставит парус двигаться? Кубик, шестерёнки или мотор? Нажми на правильную картинку.',
      right: 'Верно, мотор! Шестерёнки только передают движение, а начинает его мотор.',
      wrong: 'Не совсем. Что в роботе крутится само, без рук? Попробуй ещё.',
    },
    {
      kind: 'finish',
      title: 'Готов собирать?',
      text: 'Приготовь набор и хаб',
      button: 'Собираем!',
      mood: 'cheer',
      say: 'Приготовь набор и хаб. Жми зелёную кнопку — идём собирать диметродона!',
    },
  ],
}
