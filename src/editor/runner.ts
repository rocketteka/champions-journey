import type * as Blockly from 'blockly/core'
import { HIGHLIGHT_MARK, toHubProgram, toPython } from './python'
import { buildProgram } from '../hub/prime-runtime'
import type { PrimeHub } from '../hub/prime-hub'

/** Откуда взялась программа: собрана из блоков или написана руками. */
export type Source = { kind: 'blocks' } | { kind: 'text'; code: string }

/**
 * Запускает программу ребёнка.
 *
 * На WeDo этот класс был интерпретатором: генератор выдавал async/await
 * JavaScript, `AsyncFunction` его исполнял, `__step` подсвечивал блоки и ловил
 * «Стоп». Программа жила во вкладке, хаб был исполнителем.
 *
 * На SPIKE Prime всё наоборот. Команды «крути мотор» в протоколе нет: программа
 * собирается в MicroPython, уезжает на хаб файлом и исполняется там. Мы её
 * только заливаем, запускаем и слушаем.
 *
 * Три вещи, которые от этого поменялись, и что с ними стало:
 *
 * - **Подсветка блока.** Раньше её делал `__step` изнутри цикла. Теперь
 *   генератор ставит перед каждым блоком `_mark(id)` — обычный `print`,
 *   который приезжает обратно сообщением консоли. Подсветка осталась ровно
 *   такой же, только едет через BLE.
 * - **«Стоп».** Раньше — флаг в нашем цикле. Теперь `ProgramFlowRequest`:
 *   хаб снимает задачу сам. Работает и посреди `всегда`, и это надёжнее —
 *   не зависит от того, дошла ли программа до ближайшей проверки.
 * - **Старт стоит время.** Заливка пары килобайт — меньше секунды, но не ноль.
 *   Поэтому «Запустить» сразу говорит «отправляю на хаб»: без этого кажется,
 *   что кнопка не нажалась, и ребёнок жмёт её второй раз.
 */
export class Runner {
  private running = false
  private consoleTail = ''
  private unsubscribe: Array<() => void> = []

  constructor(
    private workspace: Blockly.WorkspaceSvg,
    private hub: PrimeHub,
    private log: (message: string, isError?: boolean) => void,
  ) {
    this.unsubscribe.push(
      hub.on('console', (text) => this.handleConsole(text)),
      hub.on('program', (on) => this.handleProgramFlow(on)),
    )
  }

  get isRunning(): boolean {
    return this.running
  }

  /** Код из блоков — тот, что показывают ребёнку в режиме кода. */
  generate(): string {
    return toPython(this.workspace)
  }

  async run(source: Source = { kind: 'blocks' }): Promise<void> {
    if (this.running) return
    if (!this.hub.connected) {
      this.log('Хаб не подключён. Нажми «Подключить».', true)
      return
    }

    let body: string
    try {
      body = source.kind === 'text' ? source.code : toHubProgram(this.workspace)
    } catch (error) {
      this.log((error as Error).message, true)
      return
    }
    if (!body.trim()) {
      this.log('Программа пустая, исполнять нечего.', true)
      return
    }

    this.running = true
    this.consoleTail = ''
    this.log('отправляю на хаб…')

    try {
      await this.hub.run(buildProgram(body))
      this.log('программа пошла')
    } catch (error) {
      this.running = false
      this.workspace.highlightBlock(null)
      this.log(`не удалось запустить: ${(error as Error).message}`, true)
    }
  }

  /** «Стоп»: хаб снимает программу, мотор гасит `finally` в самой программе. */
  stop(): void {
    if (!this.running) return
    void this.hub.stopProgram().catch((error) => this.log(String(error), true))
  }

  /** Отписаться от хаба. Без этого второй заход в урок удваивает подсветку. */
  dispose(): void {
    for (const off of this.unsubscribe) off()
    this.unsubscribe = []
  }

  /**
   * Хаб печатает построчно, но нотификации BLE режутся как попало: строка
   * может приехать половинками. Копим хвост и разбираем только целые строки —
   * иначе метка подсветки расколется пополам и блок не подсветится.
   */
  private handleConsole(text: string): void {
    this.consoleTail += text
    const lines = this.consoleTail.split('\n')
    this.consoleTail = lines.pop() ?? ''
    for (const line of lines) this.handleLine(line.replace(/\r$/, ''))
  }

  private handleLine(line: string): void {
    if (line.startsWith(HIGHLIGHT_MARK)) {
      this.workspace.highlightBlock(line.slice(HIGHLIGHT_MARK.length).trim())
      return
    }
    if (!line.trim()) return
    // Служебное «API 3» из прелюдии ребёнку показывать незачем.
    if (/^API \d$/.test(line.trim())) return
    // Питон печатает трассировку в ту же консоль. Для ребёнка это ошибка.
    const isError = /Traceback|Error|Exception/.test(line)
    this.log(line, isError)
  }

  private handleProgramFlow(on: boolean): void {
    if (on) return
    this.running = false
    this.consoleTail = ''
    this.workspace.highlightBlock(null)
    this.log('программа закончилась')
  }
}
