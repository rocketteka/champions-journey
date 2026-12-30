/**
 * Витрина мастерской.
 *
 * Два ряда, и они разной природы. «Детали» — настоящие файлы из `public/parts`,
 * их можно печатать прямо сейчас, они уже нарезаны. «Идеи» — заготовленные
 * описания: по нажатию запускается та же генерация, что и у своей выдумки.
 *
 * Идеи нужны потому, что пустое поле ввода — это стена. Ребёнок, который ещё
 * не понял, что тут вообще бывает, ткнёт в дракона и увидит, как это работает;
 * своё он придумает со второго раза. Поэтому у идеи есть картинка и нет
 * подписи-инструкции: она сама объясняет, что будет.
 */

export interface Idea {
  readonly id: string
  readonly title: string
  readonly emoji: string
  /** Уходит в Meshy как есть, поэтому по-английски: так модель понимает точнее. */
  readonly prompt: string
}

export const IDEAS: readonly Idea[] = [
  {
    id: 'robot',
    title: 'Робот',
    emoji: '🤖',
    prompt: 'a friendly chunky toy robot with a square head, round eyes and thick sturdy arms and legs',
  },
  {
    id: 'dragon',
    title: 'Дракончик',
    emoji: '🐲',
    prompt: 'a cute baby dragon with a round belly, small folded wings and short thick legs',
  },
  {
    id: 'rocket',
    title: 'Ракета',
    emoji: '🚀',
    prompt: 'a stubby cartoon rocket standing on three thick fins, with a round porthole window',
  },
  {
    id: 'cat',
    title: 'Котик',
    emoji: '🐱',
    prompt: 'a chubby sitting cat figurine with a round head, small ears and a curled tail',
  },
  {
    id: 'car',
    title: 'Машинка',
    emoji: '🚗',
    prompt: 'a small chunky toy car with fat round wheels and a rounded cartoon body',
  },
  {
    id: 'dino',
    title: 'Динозавр',
    emoji: '🦖',
    prompt: 'a cute cartoon tyrannosaurus with a big head, thick tail and short sturdy legs',
  },
  {
    id: 'medal',
    title: 'Медаль',
    emoji: '🏅',
    prompt: 'a round champion medal with a star in the middle and a thick ribbon loop on top',
  },
  {
    id: 'ship',
    title: 'Кораблик',
    emoji: '⛵',
    prompt: 'a small round cartoon sailing boat with one thick sail and a chunky hull',
  },
]

export function ideaById(id: string): Idea | undefined {
  return IDEAS.find((i) => i.id === id)
}
