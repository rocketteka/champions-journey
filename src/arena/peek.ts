import { actionText, blockText, isPlain, type Action, type Brain, type Cond, type PlainAction } from '../../shared/arena/index'
import { Icon } from '../ui/icons'
import { blockIcon } from './block-icons'

/**
 * Мозг «только посмотреть»: плитки правил без редактора. Так показывают
 * мозг бота на арене и чужой мозг в лобби после итогов. Одна разметка на
 * оба места, чтобы ребёнок узнавал правило по виду, где бы его ни встретил.
 */

function tile(part: Cond | PlainAction, kind: 'sense' | 'motor'): HTMLElement {
  const el = document.createElement('span')
  el.className = `tile ${kind}`
  el.classList.toggle('always', part.id === 'always' || part.id === 'start')
  el.innerHTML = '<span class="tile-icon"></span><span class="tile-text"></span>'
  el.querySelector<HTMLElement>('.tile-icon')!.innerHTML = blockIcon(part.id, part.arg)
  el.querySelector<HTMLElement>('.tile-text')!.textContent = blockText(part.id, part.arg)
  return el
}

/** Управление («если», «повторить», «пока не») — плитка со словами: иконка одна, а внутри целый список. */
function controlTile(a: Action): HTMLElement {
  const el = document.createElement('span')
  el.className = 'tile control'
  const icon = 'if' in a ? (a.else ? 'if-else' : 'if') : 'repeat' in a ? 'repeat' : 'until'
  el.innerHTML = '<span class="tile-icon"></span><span class="tile-text"></span>'
  el.querySelector<HTMLElement>('.tile-icon')!.innerHTML = blockIcon(icon)
  el.querySelector<HTMLElement>('.tile-text')!.textContent = actionText(a)
  return el
}

export function brainList(brain: Brain): HTMLElement {
  const list = document.createElement('div')
  list.className = 'peek-rules'
  brain.rules.forEach((rule, i) => {
    const row = document.createElement('div')
    row.className = 'peek-rule'
    const no = document.createElement('span')
    no.className = 'rule-no'
    no.textContent = String(i + 1)
    row.append(no, tile(rule.when, 'sense'))
    // Действия — столбиком под «когда», как на холсте: стрелка ведёт к первому,
    // остальные идут следом со сдвигом.
    const acts = document.createElement('span')
    acts.className = 'peek-actions'
    rule.do.forEach((a, j) => {
      if (j === 0) {
        const arrow = document.createElement('span')
        arrow.className = 'rule-arrow'
        arrow.innerHTML = Icon.next
        acts.append(arrow)
      }
      acts.append(isPlain(a) ? tile(a, 'motor') : controlTile(a))
    })
    row.append(acts)
    list.append(row)
  })
  return list
}
