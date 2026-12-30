/**
 * UUID'ы WeDo 2.0 Smarthub.
 *
 * ВНИМАНИЕ: характеристики лежат в ДВУХ разных сервисах, а не в одном.
 * В docs/MVP-BRIEF.md все пять перечислены под 1523 — это ошибка.
 * Sensor Value / Input Command / Output Command живут в 4f0e.
 * Источник: cpseager/WeDo2-BLE-Protocol, wedo2_summary.txt, раздел UUIDS.
 *
 * Всё, что мы вообще собираемся трогать, обязано попасть в optionalServices
 * при requestDevice, иначе getPrimaryService бросит SecurityError.
 */

/** Сервис хаба: кнопка, порты, алерты, выключение. */
export const SERVICE_HUB = '00001523-1212-efde-1523-785feabcd123'
/** Сервис ввода-вывода: датчики и команды на исполнительные устройства. */
export const SERVICE_IO = '00004f0e-1212-efde-1523-785feabcd123'
// Стандартные сервисы пишем полными 128-битными UUID, а не алиасами
// 'battery_service'. Chrome в getPrimaryServices всё равно отдаёт полную форму,
// и по алиасу поиск в карте характеристик не сойдётся.
/** Стандартный Battery Service (0x180F). */
export const SERVICE_BATTERY = '0000180f-0000-1000-8000-00805f9b34fb'
/** Стандартный Device Information (0x180A): прошивка, производитель. */
export const SERVICE_DEVICE_INFO = '0000180a-0000-1000-8000-00805f9b34fb'

export const OPTIONAL_SERVICES: string[] = [
  SERVICE_HUB,
  SERVICE_IO,
  SERVICE_BATTERY,
  SERVICE_DEVICE_INFO,
]

// --- Сервис хаба (1523) ---
/** Имя хаба, read/write, ASCII без нуля на конце. */
export const CHAR_HUB_NAME = '00001524-1212-efde-1523-785feabcd123'
/** Кнопка на хабе, notify: 1 байт, 0 отпущена / 1 нажата. */
export const CHAR_BUTTON = '00001526-1212-efde-1523-785feabcd123'
/** События «воткнули/выдернули устройство в порт», notify. */
export const CHAR_PORT_TYPE = '00001527-1212-efde-1523-785feabcd123'
/** Низкое напряжение, notify. */
export const CHAR_LOW_VOLTAGE = '00001528-1212-efde-1523-785feabcd123'
/** Превышение тока, notify. */
export const CHAR_HIGH_CURRENT = '00001529-1212-efde-1523-785feabcd123'
/** Слабый сигнал, notify. */
export const CHAR_LOW_SIGNAL = '0000152a-1212-efde-1523-785feabcd123'
/** Выключить хаб, write. */
export const CHAR_TURN_OFF = '0000152b-1212-efde-1523-785feabcd123'
/** Тип батареи: 0 = AA, 1 = аккумулятор. */
export const CHAR_BATTERY_TYPE = '0000152d-1212-efde-1523-785feabcd123'
/** Отключиться, write. */
export const CHAR_DISCONNECT = '0000152e-1212-efde-1523-785feabcd123'

// --- Сервис ввода-вывода (4f0e) ---
/** Значения датчиков, notify. */
export const CHAR_SENSOR_VALUE = '00001560-1212-efde-1523-785feabcd123'
/** Формат значения, notify/read. */
export const CHAR_VALUE_FORMAT = '00001561-1212-efde-1523-785feabcd123'
/** Настройка режима датчика, write. */
export const CHAR_INPUT_COMMAND = '00001563-1212-efde-1523-785feabcd123'
/** Команды на мотор, пьезо, светодиод, write. */
export const CHAR_OUTPUT_COMMAND = '00001565-1212-efde-1523-785feabcd123'

// --- Стандартные ---
/** Заряд в процентах (0x2A19), read/notify. */
export const CHAR_BATTERY_LEVEL = '00002a19-0000-1000-8000-00805f9b34fb'
/** Версия прошивки (0x2A26), read. */
export const CHAR_FIRMWARE_REVISION = '00002a26-0000-1000-8000-00805f9b34fb'

/** Имя, которым хаб представляется в эфире. Фильтр по префиксу для requestDevice. */
export const HUB_NAME_PREFIX = 'LPF2'

/** Both transports use the same WeDo discovery and acknowledged writes. */
export const WEDO_CONNECTION = {
  namePrefix: HUB_NAME_PREFIX,
  services: OPTIONAL_SERVICES,
  withoutResponse: false,
}
