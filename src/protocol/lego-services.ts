/**
 * Сервисы, которые могут оказаться на хабе LEGO. Список для разведки.
 *
 * Нужен ровно в одном случае, зато в важном: диалог выбора устройства пуст,
 * и непонятно, кто виноват — фильтр, прошивка или Chrome без разрешения на
 * Bluetooth. Тогда просим показать все устройства подряд и обходим у
 * выбранного всё, что перечислено здесь.
 *
 * Перечислять обязательно: при `acceptAllDevices` Chrome отдаёт из
 * `getPrimaryServices` только те сервисы, что заранее названы в
 * `optionalServices`. Чего в списке нет — того для страницы не существует,
 * и хаб выглядит пустым, хотя всё у него на месте.
 */

/** Хаб SPIKE Prime с прошивкой 3.x. Наш основной. */
export const SERVICE_PRIME = '0000fd02-0000-1000-8000-00805f9b34fb'

/**
 * LEGO Wireless Protocol v3: Boost, Powered Up, Technic Hub, а также
 * SPIKE Prime и MINDSTORMS Robot Inventor на прошивках 1.x и 2.x.
 * Если хаб отзовётся этим сервисом, а не fd02 — на нём старая прошивка,
 * и весь наш разбор сообщений к нему неприменим.
 */
export const SERVICE_LWP3 = '00001623-1212-efde-1623-785feabcd123'

/** WeDo 2.0: сервис хаба и сервис ввода-вывода. */
export const SERVICE_WEDO_HUB = '00001523-1212-efde-1523-785feabcd123'
export const SERVICE_WEDO_IO = '00004f0e-1212-efde-1523-785feabcd123'

/** Nordic UART. Им прикидывается часть сторонних прошивок, включая Pybricks. */
export const SERVICE_NORDIC_UART = '6e400001-b5a3-f393-e0a9-e50e24dcca9e'

/** Pybricks — если хаб кто-то успел перепрошить. */
export const SERVICE_PYBRICKS = 'c5f50001-8280-46da-89f4-6d8051e4aeef'

/** Стандартные: имя, прошивка, заряд. Есть почти у всех. */
export const SERVICE_GENERIC_ACCESS = '00001800-0000-1000-8000-00805f9b34fb'
export const SERVICE_DEVICE_INFO = '0000180a-0000-1000-8000-00805f9b34fb'
export const SERVICE_BATTERY = '0000180f-0000-1000-8000-00805f9b34fb'

/** Всё сразу — для режима разведки. */
export const DISCOVERY_SERVICES: BluetoothServiceUUID[] = [
  SERVICE_PRIME,
  SERVICE_LWP3,
  SERVICE_WEDO_HUB,
  SERVICE_WEDO_IO,
  SERVICE_NORDIC_UART,
  SERVICE_PYBRICKS,
  SERVICE_GENERIC_ACCESS,
  SERVICE_DEVICE_INFO,
  SERVICE_BATTERY,
]

/** Человеческое имя сервиса — чтобы отчёт разведки читался, а не расшифровывался. */
export const SERVICE_NAMES: Record<string, string> = {
  [SERVICE_PRIME]: 'SPIKE Prime, прошивка 3.x — то, что нам нужно',
  [SERVICE_LWP3]: 'LEGO Wireless Protocol v3 — старая прошивка или другой хаб',
  [SERVICE_WEDO_HUB]: 'WeDo 2.0, сервис хаба',
  [SERVICE_WEDO_IO]: 'WeDo 2.0, сервис ввода-вывода',
  [SERVICE_NORDIC_UART]: 'Nordic UART',
  [SERVICE_PYBRICKS]: 'Pybricks',
  [SERVICE_GENERIC_ACCESS]: 'стандартный: имя устройства',
  [SERVICE_DEVICE_INFO]: 'стандартный: производитель и версия прошивки',
  [SERVICE_BATTERY]: 'стандартный: заряд',
}
