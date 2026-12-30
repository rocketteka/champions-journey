/**
 * Готовые программы для стенда SPIKE Prime.
 *
 * Это не библиотека и не то, что увидит ребёнок. Это набор проб, которыми
 * снимается с живого хаба то, чего нет в документации LEGO. Официальный
 * протокол описан подробно и честно, а вот что именно за питон живёт внутри
 * и что прошивка делает с тоннельным сообщением — не описано нигде, и
 * узнаётся только так: залить, запустить, посмотреть, что напечаталось.
 *
 * Порядок в списке — порядок проверки. Первая проба отвечает на вопрос,
 * от которого зависит весь остальной код: на каком диалекте питона говорит
 * этот конкретный хаб.
 */

export interface Preset {
  title: string
  source: string
}

/**
 * Проба номер один.
 *
 * У SPIKE Prime два несовместимых питона, и по внешнему виду хаба не понять,
 * какой на нём стоит. Прошивка 2.x (приложение SPIKE 2, MINDSTORMS) — это
 * `from spike import Motor`, объекты и методы. Прошивка 3.x (приложение
 * SPIKE 3) — это `import motor`, плоские функции и порты из `hub`. Код для
 * одной на другой не заводится вообще.
 *
 * Само то, что мы досюда доехали, уже кое-что говорит: сервис fd02, по
 * которому идёт весь этот обмен, — из третьей прошивки. Но проверить дешевле,
 * чем предполагать.
 */
const PROBE = `# Что это за хаб и на каком языке с ним разговаривать.
import sys

print('питон:', sys.version)
print('платформа:', sys.platform)

def probe(name):
    try:
        __import__(name)
        return 'есть'
    except Exception as e:
        return 'нет'

for name in ('motor', 'motor_pair', 'runloop', 'color_sensor',
             'distance_sensor', 'force_sensor', 'spike', 'hub'):
    print(name, '->', probe(name))

try:
    import hub
    names = [n for n in dir(hub) if not n.startswith('_')]
    # Консоль режет строку на 256 байт, поэтому печатаем частями.
    for i in range(0, len(names), 6):
        print('hub:', ', '.join(names[i:i + 6]))
except Exception as e:
    print('hub недоступен:', e)
`

/** Мотор на новом API (прошивка 3.x). Скорость — в градусах в секунду. */
const MOTOR_V3 = `# Мотор в порту A. Прошивка 3.x.
import motor
import time
from hub import port

print('кручу вперёд')
motor.run(port.A, 500)
time.sleep(2)

print('кручу назад')
motor.run(port.A, -500)
time.sleep(2)

motor.stop(port.A)
print('стоп')
`

/** Мотор на старом API (прошивка 2.x). Мощность — в процентах. */
const MOTOR_V2 = `# Мотор в порту A. Прошивка 2.x.
import time
from spike import Motor

m = Motor('A')
print('кручу вперёд')
m.start_at_power(50)
time.sleep(2)

print('кручу назад')
m.start_at_power(-50)
time.sleep(2)

m.stop()
print('стоп')
`

/**
 * Шесть портов сразу — то, ради чего всё и затевалось.
 * У WeDo их два, и третье устройство в урок было уже не воткнуть.
 */
const ALL_PORTS = `# Что воткнуто во все шесть портов.
import time
from hub import port

import motor
import distance_sensor
import color_sensor
import force_sensor

PORTS = (('A', port.A), ('B', port.B), ('C', port.C),
         ('D', port.D), ('E', port.E), ('F', port.F))

for name, p in PORTS:
    what = 'пусто'
    try:
        motor.absolute_position(p)
        what = 'мотор'
    except Exception:
        pass
    for label, module, call in (('расстояние', distance_sensor, 'distance'),
                                ('цвет', color_sensor, 'color'),
                                ('сила', force_sensor, 'force')):
        try:
            getattr(module, call)(p)
            what = label
        except Exception:
            pass
    print('порт', name, '->', what)
    time.sleep(0.05)
`

/** Экран и динамик хаба: у WeDo не было ни того, ни другого. */
const FACE = `# Экран пять на пять и динамик.
import time
from hub import light_matrix, sound

light_matrix.write('CJ')
sound.beep(440, 400, 100)
time.sleep(1)
sound.beep(660, 400, 100)
time.sleep(1)
light_matrix.clear()
print('готово')
`

/**
 * Главный эксперимент.
 *
 * От его исхода зависит, будет ли у нас живой пульт — возможность крутить
 * мотор кнопкой на экране, пока программа уже идёт, — или каждое действие
 * ребёнка будет заливкой новой программы на секунду.
 *
 * Тоннельное сообщение (0x32) в протоколе описано ровно одной строкой:
 * размер и байты. Куда прошивка кладёт эти байты, LEGO не пишет. Самая
 * правдоподобная догадка — во входной поток запущенной программы, то есть
 * в `sys.stdin`. Эта проба её проверяет: если после нажатия «Послать в
 * тоннель» на стенде здесь напечатается пришедшая строка — пульт будет.
 */
const TUNNEL = `# Слушаю тоннель тридцать секунд.
import sys
import time

try:
    import uselect as select
except ImportError:
    import select

poll = select.poll()
poll.register(sys.stdin, select.POLLIN)

print('слушаю тоннель, жми «Послать в тоннель»')
deadline = time.ticks_add(time.ticks_ms(), 30000)
while time.ticks_diff(deadline, time.ticks_ms()) > 0:
    if poll.poll(200):
        line = sys.stdin.readline()
        print('пришло:', repr(line))
print('время вышло')
`

export const PRESETS: Preset[] = [
  { title: 'Проба: что за прошивка', source: PROBE },
  { title: 'Мотор A (прошивка 3.x)', source: MOTOR_V3 },
  { title: 'Мотор A (прошивка 2.x)', source: MOTOR_V2 },
  { title: 'Все шесть портов', source: ALL_PORTS },
  { title: 'Экран и звук', source: FACE },
  { title: 'Тоннель: слушаю команды', source: TUNNEL },
]
