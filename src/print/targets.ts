import type { CatalogPart, Offer, PrinterProfile, PrintTarget } from './types'
import { PrintError } from './types'
import { hasPrinterBridge, printerBridge, wantsTimelapse } from './printer-bridge'

const ROOT = '/parts'

/** Скачивание файла. Общая механика для всех способов, что отдают файл. */
async function download(name: string): Promise<void> {
  const res = await fetch(`${ROOT}/${name}`)
  if (!res.ok) throw new PrintError(`не открывается файл ${name}`)

  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  // Отзываем на следующем тике: Safari не успевает начать скачивание синхронно.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Ссылка правдоподобна? Битая кнопка «печатать» — худшее, что можно показать
 * ребёнку: он жмёт её первой и упирается в 404 вместо детали. Лучше не показать
 * ступень вовсе, чем показать сломанную.
 */
function isMakerWorldModel(url: string): boolean {
  try {
    const parsed = new URL(url)
    const host = parsed.hostname
    if (host !== 'makerworld.com' && !host.endsWith('.makerworld.com')) return false
    const id = parsed.pathname.match(/\/models\/(\d+)/)?.[1]
    return id !== undefined && Number(id) > 0
  } catch {
    return false
  }
}

/**
 * Самый простой путь, какой вообще существует: деталь лежит на MakerWorld,
 * ребёнок жмёт «Печатать» в Bambu Handy, и всё уезжает на принтер само.
 * Ничего не ставить, ничего не нарезать, флешку не носить.
 *
 * Работает только у владельцев Bambu и только для деталей, опубликованных там.
 * MakerWorld не умеет «по ссылке, но не в поиске»: либо публично, либо никак,
 * поэтому кладём туда только то, что не жалко отдать всем.
 */
export class MakerWorldTarget implements PrintTarget {
  readonly id = 'makerworld'

  offer(part: CatalogPart, printer: PrinterProfile): Offer | null {
    if (!part.makerworld || !isMakerWorldModel(part.makerworld)) return null
    // Handy шлёт только на принтеры Bambu — чужим владельцам это не поможет.
    if (!printer.id.startsWith('bambu-')) return null

    const url = part.makerworld
    return {
      id: this.id,
      label: 'Печатать в один тап',
      hint: 'откроется MakerWorld, оттуда Bambu Handy отправит на принтер сам',
      rank: 100,
      send: async () => {
        window.open(url, '_blank', 'noopener')
      },
    }
  }
}

/**
 * Прямая печать по сети: файл уезжает на карту принтера по FTPS, следом уходит
 * команда на запуск. Ребёнку — одна кнопка, ничего никуда носить не надо.
 *
 * Живёт только в приложении: из вкладки до принтера не дотянуться. И только для
 * детали, уже нарезанной под этот принтер, — сырой STL печатать нечем.
 */
export class NetworkPrintTarget implements PrintTarget {
  readonly id = 'network'

  offer(part: CatalogPart, printer: PrinterProfile): Offer | null {
    const file = part.sliced?.[printer.id]
    if (!file || !hasPrinterBridge()) return null

    return {
      id: this.id,
      label: 'Печатать сейчас',
      hint: `уедет на ${printer.name} по сети и начнёт печататься`,
      rank: 90,
      send: async () => {
        await printerBridge.print(file, wantsTimelapse())
      },
    }
  }
}

/**
 * Заранее нарезанный файл под конкретный принтер.
 * Ребёнку остаётся положить его на карту — слайсер открывать не нужно.
 * Это и есть ответ на «а ребёнок не умеет нарезать»: он и не должен.
 */
export class SlicedFileTarget implements PrintTarget {
  readonly id = 'sliced'

  offer(part: CatalogPart, printer: PrinterProfile): Offer | null {
    const name = part.sliced?.[printer.id]
    if (!name) return null

    return {
      id: this.id,
      label: 'Скачать для карты',
      hint: `нарезано под ${printer.name}, скопируйте на microSD и печатайте`,
      rank: 50,
      send: () => download(name),
    }
  }
}

/**
 * Последний рубеж: отдаём саму модель. Работает с любым принтером любой марки,
 * но требует взрослого со слайсером. Всегда доступен, поэтому и последний.
 */
export class ModelFileTarget implements PrintTarget {
  readonly id = 'model'

  offer(part: CatalogPart, printer: PrinterProfile): Offer | null {
    const slicer = printer.id.startsWith('bambu-') ? 'Bambu Studio' : 'слайсере'
    return {
      id: this.id,
      label: 'Скачать модель',
      hint: `STL — нужно открыть в ${slicer} и нарезать самому`,
      rank: 10,
      send: () => download(part.model),
    }
  }
}

/** Порядок в панели задаёт rank, а не этот список. */
export const TARGETS: readonly PrintTarget[] = [
  new MakerWorldTarget(),
  new NetworkPrintTarget(),
  new SlicedFileTarget(),
  new ModelFileTarget(),
]

/** Что можно предложить для этой детали, простое сверху. */
export function offersFor(part: CatalogPart, printer: PrinterProfile): readonly Offer[] {
  return TARGETS.map((t) => t.offer(part, printer))
    .filter((o): o is Offer => o !== null)
    .sort((a, b) => b.rank - a.rank)
}
