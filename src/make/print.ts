import type { Offer, PrinterProfile } from '../print/types'
import { PrintError } from '../print/types'
import { apiBlob } from './api'
import { capabilities } from './meshy'

/**
 * Как напечатать то, чего минуту назад не существовало.
 *
 * Лесенка та же, что у каталога (`src/print/targets.ts`): сколько способов
 * реально доступно, столько ступеней, и простое сверху. Но состав другой, и
 * причина ровно одна — у каталожной детали файл лежит на сервере, а у этой его
 * нет нигде. MakerWorld отпадает (публиковать выдумку ребёнка мы не будем),
 * заранее нарезанного файла не существует по определению.
 *
 * Зато появляется ступень, которой у каталога не было: нарезать прямо сейчас.
 * Разведка печати отложила слайсер словами «детали в каталоге не меняются»
 * и там же назвала случай, когда это перестанет работать. Мастерская — он и
 * есть, поэтому слайсер здесь появился.
 */

export interface MakeOffer extends Offer {
  /** Что именно уедет: показываем ребёнку, чтобы не гадал по названию кнопки. */
  readonly kind: 'gcode' | 'stl'
}

/**
 * Отдать файл наружу.
 *
 * Внутри приложения — через системный лист «Поделиться». Ссылка с `download`
 * в WKWebView не работает вовсе: нажатие не делает ничего и ошибки при этом
 * нет, снаружи это выглядит как мёртвая кнопка. Скачивания там нет как
 * механизма.
 *
 * Лист — это же и сегодняшний путь на принтер: из него модель уходит в
 * «Файлы» или сразу в приложение Bambu, которое нарежет её у себя.
 */
async function download(blob: Blob, name: string): Promise<void> {
  const handler = window.webkit?.messageHandlers?.robolabMake
  if (handler) {
    const bytes = new Uint8Array(await blob.arrayBuffer())
    // По кусочкам: `String.fromCharCode(...весь массив)` на трёх мегабайтах
    // переполняет стек аргументов и падает.
    let binary = ''
    for (let i = 0; i < bytes.length; i += 8192) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
    }
    await handler.postMessage({ method: 'save', name, data: btoa(binary) })
    return
  }

  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  // Отзываем на следующем тике: Safari не успевает начать скачивание синхронно.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Имя файла из названия модели: кириллицу и пробелы в имени лучше не носить. */
function slug(title: string): string {
  const map: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i',
    й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
    у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '',
    э: 'e', ю: 'yu', я: 'ya',
  }
  const latin = [...title.toLowerCase()].map((c) => map[c] ?? c).join('')
  return latin.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'model'
}

export interface SliceResult {
  readonly blob: Blob
  /** Оценки слайсера, как он их сам назвал. Может не быть. */
  readonly time?: string
  readonly grams?: number
}

/**
 * Нарезать STL под конкретный принтер. Наружу отдаётся `.gcode.3mf` — именно
 * архив, а не простой gcode: на простой принтер отвечает отказом, это стоило
 * половины дня и записано в `docs/3D-PRINT-SPIKE.md`.
 */
export async function sliceStl(stl: Blob, printerId: string): Promise<SliceResult> {
  const res = await apiBlob(`slice?printer=${encodeURIComponent(printerId)}`, stl)
  if (!res.ok) {
    const { error } = (await res.json().catch(() => ({}))) as { error?: string }
    throw new PrintError(error ?? `слайсер ответил ${res.status}`)
  }
  const time = res.headers.get('x-print-time')
  const grams = res.headers.get('x-print-grams')
  return {
    blob: await res.blob(),
    time: time ? decodeURIComponent(time) : undefined,
    grams: grams ? Number(grams) : undefined,
  }
}

/**
 * Что можно предложить для этой модели. Асинхронно, потому что состав ступеней
 * зависит от машины: без OrcaSlicer нарезать нечем, и показывать эту кнопку
 * нельзя — нажатая кнопка, за которой ничего нет, хуже её отсутствия.
 */
export async function offersFor(
  title: string,
  stl: () => Promise<Blob>,
  printer: PrinterProfile,
  onSliced?: (result: SliceResult) => void,
): Promise<readonly MakeOffer[]> {
  const caps = await capabilities()
  const name = slug(title)
  const list: MakeOffer[] = []

  if (caps.slice && caps.slicePrinters.includes(printer.id)) {
    list.push({
      id: 'slice',
      kind: 'gcode',
      label: 'Нарезать для принтера',
      hint: `готовый файл для ${printer.name} — скопировать на карту и печатать`,
      rank: 80,
      send: async () => {
        const result = await sliceStl(await stl(), printer.id)
        onSliced?.(result)
        await download(result.blob, `${name}.${printer.id}.gcode.3mf`)
      },
    })
  }

  list.push({
    id: 'stl',
    kind: 'stl',
    label: 'Скачать модель',
    hint: 'STL — открыть в слайсере и нарезать самому',
    rank: 10,
    send: async () => download(await stl(), `${name}.stl`),
  })

  return list.sort((a, b) => b.rank - a.rank)
}
