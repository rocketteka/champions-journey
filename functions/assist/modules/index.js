import { blocks } from './blocks.js'
import { game } from './game.js'
import { arena } from './arena.js'
import { build } from './build.js'
import { lesson } from './lesson.js'

/**
 * Модули помощника на стороне воркера.
 *
 * Модуль — это четыре вещи: словарь действий (`tools`, из `shared/assist/`),
 * статическая подсказка (`system`, кэшируется на весь класс), динамическое
 * сообщение из просьбы (`message`) и смысловая проверка вызовов сверх формы
 * (`checkCalls`). Больше воркер про модуль ничего не знает.
 *
 * Новый модуль — новый файл здесь плюс строка ниже плюс его id в правилах
 * Firestore. Общий код (`assist-worker.js`, `assist-run.js`) не трогается.
 */
export const MODULES = { blocks, game, arena, build, lesson }
