import { apiBlob, apiJson } from './api'
import { MakeError, type OnProgress } from './types'

/**
 * Meshy: описание или картинка внутрь, STL наружу.
 *
 * Ключа здесь нет и быть не может — запросы уходят на наш `/api/meshy/...`,
 * заголовок дописывает `server/dev-api.mjs`. Поэтому же путь версии
 * (`v2/text-to-3d`, `v1/image-to-3d`) виден в этом файле: сервер пробрасывает
 * что дали, а какой эндпоинт нужен — знание клиента.
 *
 * Две вещи, которые стоит знать до чтения кода.
 *
 * Первое: мы просим `stl` прямо в `target_formats`. Meshy умеет отдать его сам,
 * и это снимает целый слой — конвертировать GLB в STL в браузере не нужно.
 *
 * Второе: `origin_at: 'bottom'` ставит ноль модели в её низ. Для печати это
 * ровно то, что нужно: деталь садится на стол сама, без подгонки.
 */

const POLL_MS = 2500
const DEADLINE_MS = 12 * 60 * 1000

/** Проверка и починка — минуты, а не десяток. Дольше ждать нечего. */
const CHECK_MS = 3 * 60 * 1000

/** Столько треугольников хватает для печати и не вешает вкладку на телефоне. */
const POLYCOUNT = 60_000

interface Task {
  status: 'PENDING' | 'IN_PROGRESS' | 'SUCCEEDED' | 'FAILED' | 'CANCELED'
  progress?: number
  model_urls?: Record<string, string>
  thumbnail_url?: string
  task_error?: { message?: string }
  printability?: Printability
}

/**
 * Что Meshy думает о сетке.
 *
 * Это про файл, а не про физику: закрыта ли поверхность, нет ли дыр и рёбер,
 * поделённых тремя гранями. Нависающую руку эта проверка не увидит и увидеть
 * не может — за неё отвечают поддержки в слайсере, а не форма файла.
 */
interface Printability {
  status?: 'healthy' | 'warning' | 'error' | 'unknown'
  is_watertight?: boolean
  holes?: number
  non_manifold_edges?: number
  degenerate_faces?: number
}

export interface Capabilities {
  readonly meshy: boolean
  readonly gemini: boolean
  readonly slice: boolean
  readonly slicePrinters: readonly string[]
  /** Вошёл ли родитель. В бою без этого генерация не работает вовсе. */
  readonly signedIn?: boolean
  /** Сколько генераций в день разрешено. Нужен для понятного отказа. */
  readonly dailyLimit?: number
}

let cached: Capabilities | null = null

/**
 * Что мастерская умеет прямо сейчас. Кнопку, за которой ничего нет, лучше не
 * показывать вовсе, чем показать сломанной.
 *
 * Не кэшируем отрицательный ответ: чаще всего он означает «ещё не вошёл», а
 * это состояние меняется, пока страница открыта.
 */
export async function capabilities(): Promise<Capabilities> {
  if (cached?.meshy) return cached
  try {
    cached = await apiJson<Capabilities>('capabilities')
  } catch {
    cached = { meshy: false, gemini: false, slice: false, slicePrinters: [] }
  }
  return cached
}

async function api<T>(path: string, body?: unknown): Promise<T> {
  try {
    return await apiJson<T>(`meshy/${path}`, body)
  } catch (err) {
    throw new MakeError(err instanceof Error ? err.message : String(err), err)
  }
}

/**
 * Ждём задачу и рассказываем ребёнку, как идёт дело.
 *
 * Meshy отдаёт свой процент, и он честный, но идёт рывками: минуту стоит на
 * нуле, потом прыгает. Поэтому ведём свой, который не уменьшается и понемногу
 * ползёт сам, — иначе полоса выглядит зависшей.
 */
async function wait(
  path: string,
  id: string,
  report: (percent: number) => void,
  budget = DEADLINE_MS,
): Promise<Task> {
  const until = Date.now() + budget
  let shown = 0

  while (Date.now() < until) {
    const task = await api<Task>(`${path}/${id}`)
    shown = Math.max(shown, task.progress ?? 0, Math.min(shown + 2, 95))
    report(shown)

    if (task.status === 'SUCCEEDED') {
      report(100)
      return task
    }
    if (task.status === 'FAILED' || task.status === 'CANCELED') {
      throw new MakeError(task.task_error?.message ?? 'Meshy не справился с этой моделью')
    }
    await new Promise((r) => setTimeout(r, POLL_MS))
  }
  throw new MakeError('модель делается слишком долго — попробуйте описание попроще')
}

/** Общие для всех задач настройки: что нам нужно на выходе и как это лежит. */
const OUTPUT = {
  target_formats: ['stl', 'glb'],
  origin_at: 'bottom',
  should_remesh: true,
  topology: 'triangle',
  target_polycount: POLYCOUNT,
} as const

export interface Model {
  /** Сам STL. Его и правим, и печатаем. */
  readonly stl: ArrayBuffer
  /** Картинка для карточки, если Meshy её отдал. */
  readonly thumb?: string
}

/**
 * Забрать готовый файл.
 *
 * Через свой сервер, а не напрямую: раздача Meshy не ставит заголовок CORS, и
 * `fetch` из вкладки в неё не проходит вовсе. Снаружи это выглядит как
 * «модель сделалась и пропала», поэтому — proxy, и никак иначе.
 */
async function collect(task: Task, report: OnProgress): Promise<Model> {
  const url = task.model_urls?.stl
  if (!url) throw new MakeError('Meshy не отдал STL — печатать нечего')

  report({ stage: 'download', percent: 30, text: 'Забираю модель' })

  let stl: ArrayBuffer
  try {
    const res = await apiBlob(`file?url=${encodeURIComponent(url)}`)
    if (!res.ok) throw new Error(String(res.status))
    stl = await res.arrayBuffer()
  } catch {
    throw new MakeError('Модель слепилась, но не скачалась. Попробуй ещё раз.')
  }

  report({ stage: 'download', percent: 100, text: 'Готово' })
  return { stl, thumb: task.thumbnail_url }
}

/**
 * Проверить сетку и, если она порвана, починить.
 *
 * `analyze` бесплатен — зовём всегда. `repair` стоит десять кредитов, поэтому
 * зовём его только когда analyze сказал `error`: это ремонт по факту поломки,
 * а не страховка на всякий случай.
 *
 * Чинится здесь ровно один класс бед — рваная сетка: дыры, рёбра на трёх
 * гранях, вырожденные грани. Рука, висящая в воздухе, отсюда не видна вовсе:
 * она печатается или не печатается в зависимости от поддержек, а не от файла.
 *
 * Ни одна неудача здесь не останавливает ребёнка. Не ответил analyze — печатаем
 * что есть: сетка с дырой чаще всего режется всё равно, а отказ вместо фигурки
 * не переживает никто. Тот же принцип, что у ракурсов в `views.ts`:
 * остановиться на полпути хуже всего.
 */
async function mended(task: Task, report: OnProgress): Promise<Task> {
  const url = task.model_urls?.stl
  if (!url) return task

  try {
    report({ stage: 'download', percent: 5, text: 'Смотрю, напечатается ли' })
    const { result: id } = await api<{ result: string }>('v1/print/analyze', {
      model_url: url,
    })
    const checked = await wait('v1/print/analyze', id, () => {}, CHECK_MS)
    if (checked.printability?.status !== 'error') return task

    report({ stage: 'download', percent: 15, text: 'Подклеиваю модель' })
    const { result: fix } = await api<{ result: string }>('v1/print/repair', {
      model_url: url,
    })
    const repaired = await wait('v1/print/repair', fix, () => {}, CHECK_MS)

    // Меняем только сам файл: картинка карточки остаётся от лепки — на ней
    // фигурка с текстурой, а починенная приезжает голой.
    const fixed = repaired.model_urls?.stl
    return fixed ? { ...task, model_urls: { ...task.model_urls, stl: fixed } } : task
  } catch {
    return task
  }
}

/**
 * Модель по описанию.
 *
 * Берём только стадию `preview` и не заказываем `refine`. Refine — это текстура,
 * а печатаем мы одним цветом: краска в модели не доедет до пластика, зато
 * добавит несколько минут ожидания. Ребёнок увидит форму — ровно то, что
 * выйдет из принтера.
 */
export async function fromText(prompt: string, report: OnProgress): Promise<Model> {
  report({ stage: 'sculpt', percent: 0, text: 'Леплю по твоему описанию' })

  const { result: id } = await api<{ result: string }>('v2/text-to-3d', {
    mode: 'preview',
    prompt: printable(prompt),
    ai_model: 'latest',
    ...OUTPUT,
  })

  const task = await wait('v2/text-to-3d', id, (percent) =>
    report({ stage: 'sculpt', percent, text: 'Леплю по твоему описанию' }),
  )
  return collect(await mended(task, report), report)
}

/**
 * Модель по картинкам. Ракурсов может быть один или несколько: несколько дают
 * Meshy настоящие бока и спину, и фигурка перестаёт быть «плоской сзади».
 */
export async function fromImages(
  images: readonly string[],
  report: OnProgress,
): Promise<Model> {
  if (images.length === 0) throw new MakeError('нет ни одной картинки')
  report({ stage: 'sculpt', percent: 0, text: 'Леплю объём', previews: images })

  const multi = images.length > 1
  const path = multi ? 'v1/multi-image-to-3d' : 'v1/image-to-3d'
  const body = multi
    ? { image_urls: images.slice(0, 4), should_texture: true, ...OUTPUT }
    : { image_url: images[0], should_texture: true, ...OUTPUT }

  let id: string
  try {
    ;({ result: id } = await api<{ result: string }>(path, body))
  } catch (err) {
    // Многоракурсный эндпоинт капризнее: если он отказал, одного вида хватит.
    if (!multi) throw err
    ;({ result: id } = await api<{ result: string }>('v1/image-to-3d', {
      image_url: images[0],
      should_texture: true,
      ...OUTPUT,
    }))
  }

  const task = await wait(path, id, (percent) =>
    report({ stage: 'sculpt', percent, text: 'Леплю объём', previews: images }),
  )
  return collect(await mended(task, report), report)
}

/**
 * Хвост к описанию ребёнка.
 *
 * Ребёнок просит «дракона», а принтеру нужна деталь, которая не развалится:
 * без тонких рогов на весу, стоящая на плоском низу. Просить об этом словами
 * дешевле, чем чинить сетку после.
 */
function printable(idea: string): string {
  return (
    `${idea.trim()}. A single solid object, one connected piece, ` +
    'chunky simplified shapes with thick sturdy parts, no thin fragile spikes or wires, ' +
    'flat stable bottom so it stands upright on a table, ' +
    'designed to be 3D printed as a small toy figurine.'
  )
}
