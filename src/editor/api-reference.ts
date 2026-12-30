/**
 * Единственный источник правды по библиотеке `robot`.
 * Отсюда генерируется docs/API.md, чтобы документация не разъезжалась с кодом.
 *
 * Язык здесь один — Python, и это следствие переезда на SPIKE Prime. На WeDo
 * программа жила во вкладке: генератор выдавал JavaScript, браузер его
 * исполнял, каждая команда уходила в хаб отдельной записью по BLE. Отсюда были
 * и два столбца в справке, и `await` перед каждой строкой.
 *
 * У Prime команды «крути мотор» нет вовсе. Программа целиком уезжает на хаб
 * файлом и работает там, а хаб понимает MicroPython. JavaScript-ветка стала
 * мёртвым кодом и удалена; `await` пропал вместе с ней, потому что на хабе
 * всё исполняется по порядку и ждать промисов нечего.
 *
 * Сама библиотека — в `src/hub/prime-runtime.ts`. Она едет на хаб прелюдией
 * перед каждой программой.
 */

export interface ApiEntry {
  /** Как пишется в программе. */
  py: string
  /** Что делает, словами для ребёнка. */
  what: string
}

export interface ApiGroup {
  title: string
  entries: ApiEntry[]
}

export const API: ApiGroup[] = [
  {
    title: 'Мотор',
    entries: [
      { py: 'robot.forward()', what: 'крутить вперёд тот мотор, который найдётся' },
      { py: 'robot.backward()', what: 'крутить назад' },
      { py: 'robot.forward(80)', what: 'крутить вперёд и сразу задать скорость' },
      { py: 'robot.speed(60)', what: 'скорость от 0 до 100, ниже 15 мотор не крутится' },
      { py: 'robot.on()', what: 'включить с текущими настройками' },
      { py: 'robot.off()', what: 'выключить мотор' },
    ],
  },
  {
    title: 'Мотор в нужном порту',
    entries: [
      { py: "robot.forward('A')", what: 'крутить вперёд именно тот мотор, что в порту A' },
      { py: "robot.backward('D')", what: 'а этот — назад, одновременно с первым' },
      { py: "robot.speed(80, 'A')", what: 'скорость мотору A; у каждого порта она своя' },
      { py: "robot.on('A')", what: 'включить мотор A' },
      { py: "robot.off('A')", what: 'выключить мотор A' },
    ],
  },
  {
    title: 'Пауза',
    entries: [{ py: 'robot.wait(1)', what: 'подождать секунду' }],
  },
  {
    title: 'Звук и экран',
    entries: [
      { py: 'robot.sound(440, 0.5)', what: 'звук: частота в герцах и сколько секунд' },
      { py: "robot.sound('ля', 0.5)", what: 'то же нотой: до ре ми фа соль ля си' },
      { py: "robot.screen('сердце')", what: 'картинка на экране: сердце, улыбка, грусть' },
      { py: "robot.screen('5')", what: 'цифра или буква на экране' },
      { py: 'robot.screen(None)', what: 'погасить экран' },
    ],
  },
  {
    title: 'Наклон хаба',
    entries: [
      { py: 'robot.tilt()', what: "куда наклонён: 'вперёд', 'назад', 'влево', 'вправо', 'ровно'" },
      { py: 'robot.tilt_forward()', what: 'наклонён ли вперёд, да или нет' },
      { py: 'robot.tilt_backward()', what: 'наклонён ли назад' },
      { py: 'robot.tilt_left()', what: 'наклонён ли влево' },
      { py: 'robot.tilt_right()', what: 'наклонён ли вправо' },
      { py: 'robot.tilt_none()', what: 'лежит ли ровно' },
      { py: "robot.wait_tilt('вперёд')", what: 'стоять здесь, пока хаб не наклонят вперёд' },
    ],
  },
  {
    title: 'Датчик расстояния',
    entries: [
      { py: 'robot.distance()', what: 'расстояние до препятствия в миллиметрах' },
      { py: 'robot.is_near()', what: 'ближе десяти сантиметров, да или нет' },
      { py: 'robot.is_far()', what: 'пусто ли впереди' },
      { py: 'robot.wait_near()', what: 'стоять здесь, пока что-нибудь не появится' },
      { py: 'robot.wait_far()', what: 'стоять здесь, пока препятствие не уедет' },
    ],
  },
  {
    title: 'Датчик силы (кнопка)',
    entries: [
      { py: 'robot.pressed()', what: 'нажата ли кнопка, да или нет' },
      { py: 'robot.wait_pressed()', what: 'стоять здесь, пока кнопку не нажмут' },
      { py: 'robot.wait_released()', what: 'стоять здесь, пока кнопку не отпустят' },
    ],
  },
  {
    title: 'Датчик цвета',
    entries: [
      { py: "robot.is_color('красный')", what: 'видит ли этот цвет, да или нет' },
      { py: 'robot.color()', what: 'номер цвета, как его отдаёт датчик; −1 — не понял' },
    ],
  },
  {
    title: 'Хаб',
    entries: [{ py: 'robot.battery()', what: 'заряд хаба в процентах' }],
  },
]

/** Пример программы для пустого редактора: короткий, но задействует всё сразу. */
export const EXAMPLE: Record<'python', string> = {
  python: `# Робот едет вперёд, показывает картинку и разворачивается.
# Нажми «Запустить». Остановить можно в любой момент кнопкой «Стоп».

robot.speed(60)

for i in range(3):
    robot.screen('сердце')
    robot.forward()
    robot.wait(1)

    robot.screen('грусть')
    robot.backward()
    robot.wait(1)

robot.off()
robot.screen(None)
`,
}
