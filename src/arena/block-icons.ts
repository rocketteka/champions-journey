import { SIDES, type Arg, type BlockId, type Side, type Thing } from '../../shared/arena/index'

/**
 * Иконки блоков арены. Тот же язык, что у `src/ui/icons.ts`: квадрат 24×24,
 * толстая линия, `currentColor`. Блоки крашеные (синие, оранжевые,
 * фиолетовые), и иконка обязана читаться на любом из них — поэтому без
 * своих цветов.
 *
 * Датчик «[где] [что]» рисуется так же, как устроен: картинка вещи
 * (стена, звезда, линия…) и метка стороны — стрелка-робот, который на неё
 * смотрит, или рамка клетки, если вещь под роботом. Девять вещей на
 * четыре стороны — тридцать шесть картинок из девяти глифов и одной
 * функции; ни одной нарисованной руками пары «стена слева», «стена справа».
 *
 * Не пластилин из `public/blocks`: те картинки ждут модель и сеть, а мозг
 * собирается из блоков, которые должны быть на экране в тот же кадр.
 */

const svg = (body: string, fill = false): string =>
  `<svg viewBox="0 0 24 24" fill="${fill ? 'currentColor' : 'none'}" stroke="${fill ? 'none' : 'currentColor'}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`

/** Отзеркалить по горизонтали: «направо» рисуем один раз, «налево» — это оно же. */
const mirror = (body: string): string => `<g transform="translate(24 0) scale(-1 1)">${body}</g>`

const STAR = 'M12 3.5l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 10l6.1-.9z'

// ─── вещи: глифы в квадрате 24×24, из которых собирается датчик ─────────────

const THING_GLYPH: Readonly<Record<Thing, string>> = {
  // Кирпичная стенка.
  wall: '<path d="M3 5h18v14H3z" /><path d="M3 9.7h18M3 14.3h18" /><path d="M9 5v4.7M15 5v4.7M6 9.7v4.6M12 9.7v4.6M18 9.7v4.6M9 14.3V19M15 14.3V19" />',
  // Пустая клетка: пунктирная рамка, внутри ничего.
  free: '<path d="M4 4h16v16H4z" stroke-dasharray="3 3" />',
  // Два шипа на земле.
  spike: '<path d="M2.5 19.5L7 7.5l4.5 12M12.5 19.5L17 7.5l4.5 12" /><path d="M2.5 19.5h19" />',
  star: `<path d="${STAR}" fill="currentColor" stroke="none" />`,
  // Волна линии.
  line: '<path d="M2 12c3.3-6 6.7-6 10 0s6.7 6 10 0" />',
  // Кубик с рёбрами.
  cube: '<path d="M12 2.5l6 3.3v7l-6 3.3-6-3.3v-7z" /><path d="M6 5.8l6 3.3 6-3.3M12 9.1v7" />',
  // Буква P.
  park: '<path d="M8 20.5V3.5h5a4.5 4.5 0 010 9H8" />',
  // Залитый квадрат площадки.
  blue: '<rect x="4" y="4" width="16" height="16" rx="2.5" fill="currentColor" stroke="none" />',
  // Флажок финиша.
  finish: '<path d="M6 21V4" /><path d="M6 4h12l-3 4 3 4H6" />',
}

/**
 * Датчик: глиф вещи и сторона. Впереди — вещь сверху, робот-стрелка снизу
 * смотрит на неё; слева и справа — вещь сбоку, стрелка к ней; под роботом —
 * вещь в рамке клетки. Глиф уменьшен, поэтому его линия чуть толще: после
 * масштаба она сравнивается с линией стрелки.
 */
function seenIcon(thing: Thing, side: Side): string {
  const glyph = (x: number, y: number, k: number): string =>
    `<g transform="translate(${x} ${y}) scale(${k})" stroke-width="${(2.4 / k).toFixed(2)}">${THING_GLYPH[thing]}</g>`
  if (side === 'under') return svg(`<rect x="2.5" y="2.5" width="19" height="19" rx="3" />${glyph(6, 6, 0.5)}`)
  if (side === 'ahead') return svg(`${glyph(5.3, 0.3, 0.56)}<path d="M12 22.5v-6" /><path d="M8.5 19.5l3.5-3.5 3.5 3.5" />`)
  const right = `${glyph(10.4, 5.3, 0.56)}<path d="M1.5 12h6" /><path d="M4.5 8.5l3.5 3.5-3.5 3.5" />`
  return svg(side === 'right' ? right : mirror(right))
}

// ─── команды и управление ───────────────────────────────────────────────────

// Стрелка снизу вверх, у вершины заворачивает направо.
const TURN = '<path d="M7 20.5v-8.5a5 5 0 015-5h7.5" /><path d="M16 3.5l3.5 3.5-3.5 3.5" />'
// Стрелка-разворот: вверх, петля, вниз.
const AROUND = '<path d="M9 20V8a4 4 0 018 0v3" /><path d="M13.5 8.5L17 11l3.5-2.5" /><path d="M5.5 16.5L9 20l3.5-3.5" />'
// Черепашка: панцирь-купол, голова справа, две лапы.
const SLOW = '<path d="M6 15a6 6 0 0112 0" /><path d="M4 15h13" /><circle cx="19.6" cy="14" r="2" /><path d="M8 15v2.6M15 15v2.6" />'
// Клешня смыкается на кубике: взять.
const TAKE =
  '<path d="M12 10l3 1.7v3.4L12 16.8l-3-1.7v-3.4z" /><path d="M9 11.7l3 1.7 3-1.7M12 13.4v3.4" />' +
  '<path d="M5 3v6a3 3 0 002 2.8M19 3v6a3 3 0 01-2 2.8" />'
// Кубик и стрелка вниз на площадку: положить.
const DROP =
  '<path d="M12 2.5l3.5 2v4l-3.5 2-3.5-2v-4z" /><path d="M8.5 4.5l3.5 2 3.5-2M12 6.5v4" />' +
  '<path d="M12 13v5" /><path d="M8.5 15.5l3.5 3.5 3.5-3.5" /><path d="M4 21.5h16" />'
// Кубик над двумя лапами: везу кубик.
const CARRYING =
  '<path d="M12 2.5l4 2.2v4.6L12 11.5 8 9.3V4.7z" /><path d="M8 4.7l4 2.2 4-2.2M12 6.9v4.6" />' +
  '<path d="M6 21v-4a3 3 0 013-3h6a3 3 0 013 3v4" />'
// Песочные часы: ждать секунду.
const WAIT = '<path d="M7 3.5h10M7 20.5h10" /><path d="M8 3.5c0 5 4 5.5 4 8.5s-4 3.5-4 8.5M16 3.5c0 5-4 5.5-4 8.5s4 3.5 4 8.5" />'
// Управление: развилка, развилка с двумя выходами, петля, петля с крестиком.
const IF = '<path d="M12 21v-7" /><path d="M12 14L6 8M12 14l6-6" /><circle cx="6" cy="6" r="2" /><circle cx="18" cy="6" r="2" />'
const IF_ELSE = '<path d="M12 21v-7" /><path d="M12 14L6 8M12 14l6-6" /><path d="M4 4l4 4M8 4L4 8" /><circle cx="18" cy="6" r="2" />'
const REPEAT = '<path d="M20 12a8 8 0 11-2.3-5.7" /><path d="M20 4v4h-4" />'
const UNTIL = '<path d="M20 12a8 8 0 11-2.3-5.7" /><path d="M20 4v4h-4" /><path d="M9.5 9.5l5 5M14.5 9.5l-5 5" />'
// Молния: событие «когда».
const WHEN = '<path d="M13.5 2.5L4.5 13.5h7l-1 8 9-11h-7z" />'

const ICONS: Readonly<Record<Exclude<BlockId, Thing> | 'when', string>> = {
  // ─── шапки и память ──────────────────────────────────────────────────────
  /* Зелёный флажок старта: треугольник «пуск». */
  start: svg('<path d="M7 4.5v15" /><path d="M7 5.5l11 5.5-11 5.5z" />'),
  when: svg(WHEN),
  always: svg(
    '<path d="M12 12c-1.8-2.6-3.2-4-5.3-4a4 4 0 000 8c2.1 0 3.5-1.4 5.3-4 1.8 2.6 3.2 4 5.3 4a4 4 0 000-8c-2.1 0-3.5 1.4-5.3 4z" />',
  ),
  carrying: svg(CARRYING),

  // ─── команды ─────────────────────────────────────────────────────────────
  forward: svg('<path d="M12 20.5V4" /><path d="M5.5 10.5L12 4l6.5 6.5" />'),
  turn: svg(TURN),
  stop: svg('<path d="M8.2 3.5h7.6l4.7 4.7v7.6l-4.7 4.7H8.2l-4.7-4.7V8.2z" />'),
  wait: svg(WAIT),
  take: svg(TAKE),
  drop: svg(DROP),

  // ─── управление ──────────────────────────────────────────────────────────
  if: svg(IF),
  'if-else': svg(IF_ELSE),
  repeat: svg(REPEAT),
  until: svg(UNTIL),
}

const isThing = (id: string): id is Thing => id in THING_GLYPH
const isSide = (arg?: Arg): arg is Side => (SIDES as readonly string[]).includes(arg ?? '')

/**
 * Иконка блока с учётом варианта: у датчика — вещь и сторона, «повернуть
 * налево» — зеркало «направо», «кругом» — петля, «ехать вперёд медленно» —
 * черепашка. Шапка «когда» — молния.
 */
export function blockIcon(id: BlockId | 'when', arg?: Arg): string {
  if (isThing(id)) return seenIcon(id, isSide(arg) ? arg : 'ahead')
  if (id === 'turn') {
    if (arg === 'left') return svg(mirror(TURN))
    if (arg === 'around') return svg(AROUND)
  }
  if (id === 'forward' && arg === 'slow') return svg(SLOW)
  return ICONS[id]
}
