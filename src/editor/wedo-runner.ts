import type * as Blockly from 'blockly/core'
import { generateProgram } from './generators'
import { ProgramAborted, Robot } from './runtime'
import type { SmartHub } from '../hub/smarthub'

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (
  ...args: string[]
) => (...args: unknown[]) => Promise<void>

const isAbort = (error: unknown): boolean =>
  error instanceof ProgramAborted || (error instanceof DOMException && error.name === 'AbortError')

/** Откуда взялась программа: собрана из блоков или написана руками. */
export type Source = { kind: 'blocks' } | { kind: 'text'; code: string }

/**
 * Исполняет программу. Никакого JS-Interpreter: обычный async/await поверх
 * AsyncFunction.
 *
 * Из блоков останов ловится через `__step`, который генератор вставляет перед
 * каждым блоком: он же подсвечивает текущий блок. В рукописном коде таких
 * вставок нет, поэтому останов держится на проверке сигнала внутри каждого
 * метода `robot`. Единственное, что этим не остановить, — пустой цикл вообще
 * без обращений к роботу, но такой цикл ничего и не делает.
 */
export class WedoRunner {
  private controller = new AbortController()
  private running = false
  private disposed = false
  private unsubscribe: () => void
  readonly robot: Robot

  constructor(
    private workspace: Blockly.WorkspaceSvg,
    private hub: SmartHub,
    private log: (message: string, isError?: boolean) => void,
  ) {
    this.robot = new Robot(hub, (message: string) => this.log(message, true))
    this.unsubscribe = hub.on('status', (state) => {
      if (state !== 'connected') this.stop()
    })
  }

  get isRunning(): boolean {
    return this.running
  }

  /** Код из блоков, ровно тот, что пойдёт в AsyncFunction. */
  generate(): string {
    return generateProgram(this.workspace)
  }

  async run(source: Source = { kind: 'blocks' }): Promise<void> {
    if (this.running || this.disposed) return
    if (!this.hub.connected) {
      this.log('Хаб не подключён. Нажми «Подключить».', true)
      return
    }

    let code: string
    try {
      code = source.kind === 'text' ? source.code : this.generate()
    } catch (error) {
      this.log((error as Error).message, true)
      return
    }
    if (!code.trim()) {
      this.log('Программа пустая, исполнять нечего.', true)
      return
    }

    this.controller = new AbortController()
    const signal = this.controller.signal
    this.running = true
    this.robot.reset(signal)

    const step = async (blockId: string): Promise<void> => {
      if (signal.aborted) throw new ProgramAborted()
      if (!this.disposed) this.workspace.highlightBlock(blockId)
      await Promise.resolve()
    }

    // Дежурный в конце каждого цикла: пустой «всегда» иначе подвесит вкладку.
    const loop = async (): Promise<void> => {
      if (signal.aborted) throw new ProgramAborted()
      await new Promise((resolve) => setTimeout(resolve, 0))
      if (signal.aborted) throw new ProgramAborted()
    }

    try {
      let program: (...args: unknown[]) => Promise<void>
      try {
        program = new AsyncFunction('__step', '__loop', 'robot', code)
      } catch (error) {
        // Синтаксис ломается только в рукописном коде: генератор всегда валиден.
        throw new Error(`В коде опечатка: ${(error as Error).message}`)
      }
      await program(step, loop, this.robot)
      this.log('программа закончилась')
    } catch (error) {
      if (isAbort(error)) this.log('остановлено')
      else this.log(`ошибка: ${(error as Error).message}`, true)
    } finally {
      if (!this.disposed) this.workspace.highlightBlock(null)
      await this.hub.stopAll().catch(() => undefined)
      this.running = false
    }
  }

  dispose(): void {
    this.stop()
    this.disposed = true
    this.unsubscribe()
  }

  /** «Стоп»: сигнал прерывает и паузу, и ближайшее обращение к роботу. */
  stop(): void {
    if (!this.running) return
    this.controller.abort()
  }
}
