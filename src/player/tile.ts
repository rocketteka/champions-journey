import { BLOCK_LOOK, fieldLabel } from '../editor/blocks'
import type { GuideBlock } from '../lesson/programs'

/**
 * Плитка блока вне холста: та же картинка и тот же цвет, что у блока в
 * палитре, и крупно значение поля («60», «вперёд»). Ребёнок 4–7 лет не
 * читает «скорость мотора» — он ищет в палитре такую же плитку. Ей
 * пользуются лесенка (`guide.ts`) и знакомство с кубиками (`intro.ts`).
 *
 * `ghost` — приглушённая: блок, который уже стоит, а не тот, что ставим.
 */
export function blockTile(block: GuideBlock, ghost = false): string {
  const look = BLOCK_LOOK[block.type]
  const fields = Object.entries(block.fields ?? {}).filter(([name]) => name !== 'PORT')
  const value = fields.map(([name, v]) => fieldLabel(name, v)).join(' ')
  return `
    <span class="tile${ghost ? ' ghost' : ''}" style="--tile:${look?.colour ?? '#5b8def'}">
      ${look ? `<img src="/blocks/${look.icon}.png" alt="">` : ''}
      ${value ? `<b>${value}</b>` : ''}
    </span>`
}
