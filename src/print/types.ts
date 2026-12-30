/**
 * Слой печати. Та же идея, что и в transport/types.ts: способ доставки файла
 * на принтер спрятан за интерфейсом, всё остальное про него не знает.
 *
 * Важное, что выяснила разведка: ни один сайт не печатает на домашний принтер
 * напрямую — ни наш, ни MakerWorld, ни Printables. У страницы нет сырых сокетов,
 * у прошивок нет веб-протокола. Подробно — docs/3D-PRINT-SPIKE.md.
 *
 * Поэтому способов несколько, и они разной степени удобства. Каждый сам говорит,
 * может ли он что-то предложить для этой детали и этого принтера, и насколько
 * это просто для ребёнка. Панель печати показывает их лесенкой, простое сверху.
 */

/** Модель принтера: то, обо что мы проверяем деталь. */
export interface PrinterProfile {
  readonly id: string
  readonly name: string
  /** Рабочая область в миллиметрах. */
  readonly bed: { x: number; y: number; z: number }
  /** Диаметр сопла по умолчанию, мм. */
  readonly nozzle: number
  /** Диаметр прутка, мм. Нужен для пересчёта объёма в метры филамента. */
  readonly filament: number
  /** Принимает ли принтер простой .gcode с карты, без обёртки в 3mf. */
  readonly plainGcode: boolean
}

/** Деталь в каталоге. Модель для показа плюс всё, чем её можно напечатать. */
export interface CatalogPart {
  readonly id: string
  readonly name: string
  readonly note?: string
  /** Имя файла модели внутри public/parts. */
  readonly model: string
  /** id принтера -> имя заранее нарезанного файла. Может не быть вовсе. */
  readonly sliced?: Readonly<Record<string, string>>
  /** Ссылка на MakerWorld, если деталь там опубликована. */
  readonly makerworld?: string
}

export interface CatalogManifest {
  readonly parts: readonly CatalogPart[]
}

/** Что именно уезжает на принтер. */
export type PrintFileKind = 'gcode' | 'stl' | '3mf'

export interface PrintFile {
  readonly kind: PrintFileKind
  readonly name: string
  readonly blob: Blob
}

/**
 * Готовое предложение: кнопка, подпись и что случится по нажатию.
 * `rank` — насколько мало телодвижений требуется от ребёнка, больше значит проще.
 * Панель сортирует по убыванию, так что самый простой способ всегда сверху.
 */
export interface Offer {
  readonly id: string
  readonly label: string
  readonly hint: string
  readonly rank: number
  send(): Promise<void>
}

/**
 * Способ напечатать. Возвращает null, если для этой детали и этого принтера
 * предложить нечего — тогда он просто не появится в панели.
 */
export interface PrintTarget {
  readonly id: string
  offer(part: CatalogPart, printer: PrinterProfile): Offer | null
}

export class PrintError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message)
    this.name = 'PrintError'
  }
}
