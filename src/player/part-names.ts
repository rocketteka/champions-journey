/**
 * Детское русское название детали из английского заголовка LDraw.
 *
 * В выноске сборки раньше стояло «Electric Power Functions 2.0 Hub with
 * Battery Box» — ребёнок семи лет это не прочтёт, а синтезатор прочтёт так,
 * что лучше бы молчал. Здесь не перевод каталога, а то, как деталь назовёт
 * учитель на занятии: «хаб», «балка на 7», «шестерёнка», «кубик 2×4».
 *
 * Правила идут от частного к общему: «Technic Brick» раньше «Brick»,
 * «Wedge Belt Wheel Tyre» раньше «Wedge Belt Wheel». Незнакомая деталь — просто
 * «деталь»: картинка в выноске всё равно покажет, какая.
 */

/** «2 x  4» → «2×4», «1 x 2 x 0.667» → «1×2». Высоту дробью не показываем. */
function size(name: string): string {
  const m = name.match(/(\d+)\s*x\s*(\d+)(?:\s*x\s*(\d+(?:\.\d+)?))?/)
  if (!m) return ''
  const third = m[3] && !m[3].includes('.') ? `×${m[3]}` : ''
  return `${m[1]}×${m[2]}${third}`
}

/** «на 24 зуба», «на 8 зубьев». */
function teeth(n: number): string {
  const tail = n % 10 === 1 && n % 100 !== 11 ? 'зуб'
    : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'зуба'
      : 'зубьев'
  return `${n} ${tail}`
}

const join = (word: string, detail: string): string => (detail ? `${word} ${detail}` : word)

type Rule = readonly [RegExp, (name: string, m: RegExpMatchArray) => string]

const RULES: readonly Rule[] = [
  [/Hub with Battery Box|2\.0 Hub$/i, () => 'Смарт-хаб'],
  [/Battery Box/i, () => 'Батарейный блок'],
  [/Motor/i, () => 'Мотор'],
  [/Tilt Sensor/i, () => 'Датчик наклона'],
  [/Distance Sensor|Motion Sensor/i, () => 'Датчик расстояния'],

  [/Worm Gear/i, () => 'Червячная шестерёнка'],
  [/Gear Rack/i, (n) => join('Зубчатая рейка', size(n))],
  [/Gearbox/i, () => 'Коробка для шестерёнок'],
  [/Gear\s+(\d+)\s+Tooth/i, (_n, m) => `Шестерёнка на ${teeth(Number(m[1]))}`],
  [/Wedge Belt Wheel Tyre/i, () => 'Шинка для шкива'],
  [/Wedge Belt Wheel/i, () => 'Шкив'],
  [/belt/i, () => 'Резинка'],
  [/Tyre/i, () => 'Шина'],
  [/Wheel Rim|Wheel/i, () => 'Колесо'],

  [/Axle Joiner/i, () => 'Соединитель осей'],
  [/Axle Pin/i, () => 'Штифт с осью'],
  [/Technic Axle\s+(\d+)/i, (_n, m) => `Ось на ${m[1]}`],
  [/Technic Pin/i, () => 'Штифт'],
  [/Technic Bush/i, () => 'Втулка'],
  [/Technic Beam.*Bent/i, (n) => join('Балка-уголок', size(n))],
  [/Technic Beam\s+(\d+)/i, (_n, m) => `Балка на ${m[1]}`],
  [/Technic Angle Connector/i, () => 'Уголок-соединитель'],
  [/Ball Joint|Ball Socket/i, (n) => /Brick/i.test(n) ? join('Кубик с шарниром', size(n)) : 'Шарнир'],
  [/Technic Brick.*Axlehole/i, (n) => join('Кубик с дыркой для оси', size(n))],
  [/Technic Brick/i, (n) => join('Кубик с дырочками', size(n))],
  [/Technic Plate/i, (n) => join('Пластина с дырочками', size(n))],
  [/Technic Tile/i, (n) => join('Плитка с дырочками', size(n))],

  [/Slope.*Curved/i, (n) => join('Изогнутый скос', size(n))],
  [/Slope.*Inverted/i, (n) => join('Скос вниз', size(n))],
  [/Slope/i, (n) => join('Скос', size(n))],

  [/Brick.*Round/i, (n) => join('Круглый кубик', size(n))],
  [/Brick.*with Pin/i, (n) => join('Кубик со штифтом', size(n))],
  [/Brick.*Stud on 1 Side/i, (n) => join('Кубик с шипом сбоку', size(n))],
  [/Brick/i, (n) => join('Кубик', size(n))],

  [/Plate.*Round/i, (n) => join('Круглая пластина', size(n))],
  [/Plate/i, (n) => join('Пластина', size(n))],
  [/Tile.*Eye/i, () => 'Глазик'],
  [/Tile.*Round/i, (n) => join('Круглая плитка', size(n))],
  [/Tile/i, (n) => join('Гладкая плитка', size(n))],

  [/Dish/i, (n) => join('Тарелка', size(n))],
  [/Bracket/i, () => 'Кронштейн'],
  [/Control Stick Base with/i, () => 'Рычажок на подставке'],
  [/Control Stick Base/i, () => 'Подставка для рычажка'],
  [/Control Stick/i, () => 'Рычажок'],
  [/Snowboard/i, () => 'Доска'],
  [/Flower|Leaves/i, () => 'Листики'],
  [/Grass|Plant/i, () => 'Травинка'],
]

export function partNameRu(english: string | undefined): string {
  const name = (english ?? '').replace(/\s+/g, ' ').trim()
  if (!name) return 'Деталь'
  for (const [test, make] of RULES) {
    const m = name.match(test)
    if (m) return make(name, m)
  }
  return 'Деталь'
}
