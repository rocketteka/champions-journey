import { PrintError } from './types'

/**
 * Связь с принтером через нативную оболочку.
 *
 * Из вкладки до принтера не дотянуться: он слушает MQTT поверх голого TLS,
 * а у страницы сырых сокетов нет. В приложении на iPad есть — там же, где
 * CoreBluetooth для хаба. Отсюда мы только просим, всё сетевое делает Swift.
 *
 * Код доступа сюда не возвращается никогда: страница знает лишь, задан он или нет.
 */

export interface PrinterSettings {
  ip: string
  serial: string
  hasCode: boolean
  configured: boolean
  /** Адрес самого iPad. Подсказка: у принтера подсеть должна совпадать. */
  localIp: string
}

export interface PrinterStatus {
  nozzle: number
  nozzleTarget: number
  bed: number
  bedTarget: number
  state: string
  job: string
  percent: number
  remaining: number
  layer: number
  totalLayers: number
}

export function hasPrinterBridge(): boolean {
  return typeof window.webkit?.messageHandlers?.robolabPrinter?.postMessage === 'function'
}

async function call<T>(method: string, args: Record<string, unknown> = {}): Promise<T> {
  const handler = window.webkit?.messageHandlers?.robolabPrinter
  if (!handler) {
    throw new PrintError('Прямая печать работает только в приложении на iPad, в браузере её нет.')
  }
  try {
    return (await handler.postMessage({ method, ...args })) as T
  } catch (err) {
    throw new PrintError(err instanceof Error ? err.message : String(err), err)
  }
}

/**
 * Статус не спрашивают — его присылают.
 *
 * Принтер сам шлёт изменения, Swift держит соединение и сливает их в один
 * снимок. Страница только подписывается: иначе «печатает 0%» висело бы до
 * следующего нажатия кнопки, а ребёнок ждёт прогресса, а не кнопок.
 */
type StatusListener = (status: PrinterStatus | null) => void
const listeners: StatusListener[] = []

window.__robolabPrinter = {
  onStatus: (status) => {
    for (const listener of listeners) listener(status as PrinterStatus)
  },
  onOffline: () => {
    for (const listener of listeners) listener(null)
  },
}

/**
 * Снимать ли таймлапс на следующей печати.
 *
 * Выбор живёт здесь, а не в кнопке: решение принимают в панели принтера, а
 * печать запускает лесенка способов, и связывать их напрямую значило бы тащить
 * состояние панели через полстраницы.
 */
let timelapseWanted = false

export function setTimelapse(on: boolean): void {
  timelapseWanted = on
}

export function wantsTimelapse(): boolean {
  return timelapseWanted
}

export function onPrinterStatus(listener: StatusListener): void {
  listeners.push(listener)
}

export const printerBridge = {
  settings: () => call<PrinterSettings>('settings'),
  /** Пустой code означает «не менять»: старый мы всё равно не знаем. */
  configure: (ip: string, serial: string, code: string) =>
    call<PrinterSettings>('configure', { ip, serial, code }),
  /** Подключиться и держать связь: дальше статус приходит сам. */
  watch: () => call<{ watching: boolean }>('watch'),
  unwatch: () => call<Record<string, never>>('unwatch'),
  /**
   * Заливает файл на карту принтера и запускает печать. Железо начнёт двигаться.
   * Таймлапс удлиняет печать — голова паркуется на каждый кадр, — поэтому он
   * выключен по умолчанию и включается осознанно.
   */
  print: (file: string, timelapse = false) =>
    call<{ sent: boolean; file: string }>('print', { file, timelapse }),
  /** Что снято и лежит на карте принтера. */
  timelapses: () => call<{ files: string[] }>('timelapses'),
  /** Скачивает ролик и открывает его штатным плеером поверх приложения. */
  playTimelapse: (file: string) => call<{ played: boolean }>('playTimelapse', { file }),
}
