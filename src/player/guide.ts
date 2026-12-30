import type * as Blockly from 'blockly/core'
import { matchedSteps } from '../lesson/guide-match'
import type { GuideBlock, GuideStep } from '../lesson/programs'
import { coach } from '../ui/coach'
import { Icon } from '../ui/icons'
import { mascot } from '../ui/mascot'
import { sfx } from '../ui/sound'
import { speak } from '../ui/speak'
import { blockTile as tile } from './tile'

/**
 * Лесенка: программа урока по одному блоку за шаг — для того, кто не читает.
 *
 * Первая версия была списком из семи строк текста. Ребёнку 4–7 лет список
 * не помогает: он не читает, а семь строк мелкого — это шум. Поэтому на
 * экране всегда **одна ступенька**, и она нарисована, а не написана:
 *
 * - **плитка блока** — та же картинка и тот же цвет, что у блока в палитре,
 *   и крупно значение поля («60», «вперёд»). Ребёнок ищет в палитре такую же;
 * - **куда** — схема из серых «призраков»: под предыдущим, внутрь него или
 *   после него. Это единственное, чего не видно по самой плитке;
 * - **камешки** сверху — сколько шагов всего и на каком мы. Пройденные
 *   зелёные с галочкой, текущий крупнее и дышит;
 * - **Бип** — говорит ступеньку вслух сам, когда она наступила, и повторяет
 *   по нажатию. Нажатие на плитку подсвечивает блок в палитре.
 *
 * Слова остаются только в голосе. Текст ступеньки на экране не пишем вовсе.
 *
 * Ступенька зачитывается по программе, а не по кнопке «готово»: появился
 * нужный блок на нужном месте — шаг пройден (`lesson/guide-match.ts`).
 * Сверяется только префикс: первая непройденная — текущая.
 */

export interface Guide {
  /** Пересверить лесенку с программой. Зовётся на каждое изменение холста. */
  update(): void
  /** Все ступеньки пройдены. */
  complete(): boolean
}

export interface GuideOptions {
  readonly host: HTMLElement
  readonly steps: readonly GuideStep[]
  /** Холст по функции: он пересоздаётся при повороте телефона. */
  readonly workspace: () => Blockly.WorkspaceSvg
  /** Когда молчать: пока в холст подставлена готовая программа урока. */
  readonly muted?: () => boolean
  /** Последняя ступенька закрыта. Зовётся один раз за каждое прохождение. */
  readonly onComplete?: () => void
}

const DONE_TEXT = 'Программа собрана! Подключи хаб и жми большую зелёную кнопку.'

const START: GuideBlock = { type: 'robolab_start' }

/**
 * К чему прислоняется ступенька: блок, под который ставить, или контейнер,
 * внутрь которого класть. Считается по тем же правилам, что и сборка
 * мастерской в `programs.ts`: стек контейнеров, «внутрь» — вниз, «наружу» — вверх.
 */
function anchorOf(steps: readonly GuideStep[], i: number): { readonly block: GuideBlock; readonly container: GuideBlock | null } {
  const stack: GuideBlock[] = []
  let last: GuideBlock = START
  for (let k = 0; k < i; k++) {
    const step = steps[k]!
    const place = step.place ?? 'after'
    if (place === 'inside') stack.push(last)
    else if (place === 'out') stack.pop()
    last = step.block
  }
  const place = steps[i]?.place ?? 'after'
  if (place === 'out') {
    const container = stack[stack.length - 1] ?? last
    return { block: container, container: stack[stack.length - 2] ?? null }
  }
  return { block: last, container: stack[stack.length - 1] ?? null }
}

/**
 * Куда ставить — схемой из настоящих блоков. Предыдущий блок нарисован той же
 * плиткой, только приглушённой; новый — в цвете. «Внутрь» рисует предыдущий
 * скобкой вокруг новой плитки, «наружу» — скобку с многоточием, а новую под ней.
 */
function schema(steps: readonly GuideStep[], i: number): string {
  const step = steps[i]!
  const place = step.place ?? 'after'
  const anchor = anchorOf(steps, i)
  const fresh = tile(step.block)
  if (place === 'inside') {
    return `<span class="schema"><span class="cbox">${tile(anchor.block, true)}<span class="cbody">${fresh}</span><i class="cfoot"></i></span></span>`
  }
  if (place === 'out') {
    return `<span class="schema"><span class="cbox ghosted">${tile(anchor.block, true)}<span class="cbody"><i class="dots"></i></span><i class="cfoot"></i></span>${fresh}</span>`
  }
  return `<span class="schema">${tile(anchor.block, true)}${fresh}</span>`
}

export function createGuide(options: GuideOptions): Guide {
  const { host, steps } = options
  let done = -1
  let celebrated = false

  host.hidden = false

  function render(): void {
    const stones = steps.map((_, i) => {
      const state = i < done ? 'done' : i === done ? 'now' : 'todo'
      return `<button class="stone ${state}" type="button" data-i="${i}" aria-label="Шаг ${i + 1}">${i < done ? Icon.check : ''}</button>`
    }).join('')
    const finished = done >= steps.length
    const step = steps[done]
    host.innerHTML = `
      <div class="stones">${stones}</div>
      <div class="step ${finished ? 'finished' : ''}">
        <button class="step-face" type="button" title="Повторить" aria-label="Повторить подсказку">${mascot(finished ? 'cheer' : 'think')}</button>
        <button class="step-what" type="button" title="Показать блок" aria-label="Показать блок в палитре">
          ${finished ? `<span class="schema"><span class="tile play">${Icon.play}</span></span>` : step ? schema(steps, done) : ''}
        </button>
      </div>`

    host.querySelector('.step-face')?.addEventListener('click', () => {
      sfx('tap')
      speak(finished ? DONE_TEXT : step?.say ?? '', { force: true })
    })
    host.querySelector('.step-what')?.addEventListener('click', () => {
      sfx('tap')
      if (finished) void coach([{ target: '#run', text: DONE_TEXT, mood: 'cheer' }])
      else show(done)
    })
    for (const stone of host.querySelectorAll<HTMLButtonElement>('.stone')) {
      stone.addEventListener('click', () => {
        sfx('tap')
        const i = Number(stone.dataset.i)
        const s = steps[i]
        if (!s) return
        // Пройденный камешек — напомнить, что там было; будущий — что будет.
        speak(s.say, { force: true })
      })
    }
  }

  /**
   * Показать, где в палитре лежит блок ступеньки. Блок в палитре — это SVG
   * внутри Blockly, а не кнопка, но у него есть прямоугольник на экране, и
   * подсказке этого достаточно. Палитру прокручиваем к нему сами: DOM-прокрутка
   * до SVG внутри Blockly не достаёт.
   */
  function show(i: number): void {
    const step = steps[i]
    if (!step) return
    const workspace = options.workspace()
    const flyout = workspace.getFlyout()
    const flyoutWorkspace = flyout?.getWorkspace()
    const block = flyoutWorkspace?.getBlocksByType(step.block.type, false)[0] as Blockly.BlockSvg | undefined
    if (flyoutWorkspace && block) {
      try {
        flyoutWorkspace.scrollBoundsIntoView(block.getBoundingRectangle(), 24)
      } catch {
        // Палитра лентой не прокручивается этим способом — подсказка встанет и так.
      }
    }
    const target = block?.getSvgRoot() as unknown as HTMLElement | undefined
    void coach([{ target: target ?? null, text: step.say, mood: 'think' }])
  }

  function update(): void {
    const now = matchedSteps(options.workspace(), steps)
    if (now === done) return
    const grew = now > done && done >= 0
    done = now
    render()
    const finished = done >= steps.length
    if (finished && !celebrated) {
      celebrated = true
      options.onComplete?.()
    }
    if (!finished) celebrated = false
    if (!grew || options.muted?.()) return
    if (finished) {
      sfx('unlock')
      speak(DONE_TEXT)
    } else {
      sfx('ok')
      speak(steps[done]!.say)
    }
  }

  update()
  return { update, complete: () => done >= steps.length }
}
