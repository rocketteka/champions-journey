import type { ChassisId, DecalId, Skin } from '../../shared/arena/index'
import { Icon } from '../ui/icons'
import { sfx } from '../ui/sound'
import { speak } from '../ui/speak'
import { robotPreview } from './render/preview'
import { CHASSIS, DECALS, EYE_COLORS, randomName, saveName, saveSkin, SKIN_COLORS } from './skin'
import { openSheet } from './sheet'

/**
 * «Мой робот»: лист с вертушкой робота и рядами фишек.
 *
 * Внешность на результат не влияет вовсе (даже шасси — пока только силуэт),
 * поэтому здесь нет ни цен, ни замков: всё открыто, каждый тап сразу виден на
 * вертушке и сразу записан. Кнопка «готово» ничего не подтверждает, она
 * просто закрывает лист — отменять тут нечего.
 *
 * Имя из двух списков и кубика: свободного текста нет нигде на арене,
 * модерировать нечего (ARENA-CONCEPT, «Как выглядит робот»).
 */

export interface SkinPickerOptions {
  readonly skin: Skin
  readonly name: string
  onChange(skin: Skin, name: string): void
}

/** Силуэты шасси для фишек: низкий вездеход, высокий тягач, круглый краб. */
const SILHOUETTE: Readonly<Record<ChassisId, string>> = {
  rover:
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 12h18v4H3z" /><path d="M7 8h8l3 4H5z" /><circle cx="7" cy="17.5" r="2.4" /><circle cx="17" cy="17.5" r="2.4" /></svg>',
  tractor:
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 12h18v4H3z" /><path d="M11 4h7v8h-7z" /><circle cx="7" cy="17" r="2.6" /><circle cx="17" cy="16.5" r="3.4" /></svg>',
  crab:
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><ellipse cx="12" cy="12" rx="8" ry="6" /><path d="M4 8l-2-2M20 8l2-2M3 12H1M21 12h2M4 16l-2 2M20 16l2 2" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" /></svg>',
}

/** Наклейки простыми фигурами, той же линией, что и всё остальное. */
const DECAL_ICON: Readonly<Record<DecalId, string>> = {
  none: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path d="M6.5 17.5l11-11" /></svg>',
  flame: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-6 1-9z" /></svg>',
  star: Icon.star,
  bolt: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2L5 13h6l-1 9 9-12h-6z" /></svg>',
  heart: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 20s-7-4.5-7-10a4 4 0 017-2.5A4 4 0 0119 10c0 5.5-7 10-7 10z" /></svg>',
  stripe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" aria-hidden="true"><path d="M9 4v16M15 4v16" /></svg>',
}

/**
 * Кубик: своей иконки в `src/ui/icons.ts` нет, а «случайно» ребёнку понятнее
 * всего через него. Эмодзи в интерфейсе не бывает — это чужая картинка в
 * чужом стиле, — поэтому кубик нарисован той же линией, что и всё остальное.
 * Им же пользуется «Другая карта» на арене.
 */
export const DICE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4" /><circle cx="8.5" cy="8.5" r="1.4" fill="currentColor" stroke="none" /><circle cx="15.5" cy="8.5" r="1.4" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="8.5" cy="15.5" r="1.4" fill="currentColor" stroke="none" /><circle cx="15.5" cy="15.5" r="1.4" fill="currentColor" stroke="none" /></svg>'

function chipRow(title: string): { row: HTMLElement; chips: HTMLElement } {
  const row = document.createElement('div')
  row.className = 'skin-row'
  const h = document.createElement('h4')
  h.textContent = title
  const chips = document.createElement('div')
  chips.className = 'skin-chips'
  row.append(h, chips)
  return { row, chips }
}

export function openSkinPicker(options: SkinPickerOptions): void {
  let skin: Skin = options.skin
  let name = options.name
  // Вертушка крутит свой rAF; с закрытием листа его надо остановить.
  let preview: { destroy(): void } | null = null

  openSheet({
    title: 'Мой робот',
    speech: `Это ${name}. Выбери, каким он будет`,
    build(body, close) {
      body.classList.add('skin-body')

      // ─── вертушка и имя ─────────────────────────────────────────────────
      const top = document.createElement('div')
      top.className = 'skin-top'
      const stage = document.createElement('div')
      stage.className = 'skin-preview'
      const turntable = robotPreview(stage, skin)
      preview = turntable

      const nameRow = document.createElement('div')
      nameRow.className = 'skin-name'
      const nameEl = document.createElement('b')
      nameEl.textContent = name
      const sayBtn = document.createElement('button')
      sayBtn.type = 'button'
      sayBtn.className = 'icon-btn'
      sayBtn.title = 'Сказать имя'
      sayBtn.setAttribute('aria-label', 'Сказать имя')
      sayBtn.innerHTML = Icon.speaker
      sayBtn.addEventListener('click', () => speak(name, { force: true }))
      const dice = document.createElement('button')
      dice.type = 'button'
      dice.className = 'icon-btn big dice'
      dice.title = 'Другое имя'
      dice.setAttribute('aria-label', 'Другое имя')
      dice.innerHTML = DICE_ICON
      dice.addEventListener('click', () => {
        sfx('ok')
        name = randomName()
        nameEl.textContent = name
        saveName(name)
        speak(name)
        options.onChange(skin, name)
      })
      nameRow.append(nameEl, sayBtn, dice)
      top.append(stage, nameRow)

      const apply = (next: Skin, said: string): void => {
        skin = next
        saveSkin(skin)
        turntable.setSkin(skin)
        speak(said)
        sfx('tap')
        options.onChange(skin, name)
        paint()
      }

      // ─── шасси ──────────────────────────────────────────────────────────
      const chassis = chipRow('Шасси')
      for (const c of CHASSIS) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'chip skin-chip chassis'
        btn.dataset['id'] = c.id
        btn.innerHTML = `${SILHOUETTE[c.id]}<span>${c.name}</span>`
        btn.title = c.blurb
        btn.addEventListener('click', () => apply({ ...skin, chassis: c.id }, `${c.name}. ${c.blurb}`))
        chassis.chips.append(btn)
      }

      // ─── цвет корпуса и глаза ───────────────────────────────────────────
      const body_ = chipRow('Цвет')
      for (const c of SKIN_COLORS) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'chip skin-chip swatch'
        btn.dataset['id'] = c.hex
        btn.style.setProperty('--swatch', c.hex)
        btn.title = c.name
        btn.setAttribute('aria-label', c.name)
        btn.addEventListener('click', () => apply({ ...skin, body: c.hex }, c.name))
        body_.chips.append(btn)
      }

      const eye = chipRow('Глаз')
      for (const c of EYE_COLORS) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'chip skin-chip swatch eye'
        btn.dataset['id'] = c.hex
        btn.style.setProperty('--swatch', c.hex)
        btn.title = c.name
        btn.setAttribute('aria-label', c.name)
        btn.addEventListener('click', () => apply({ ...skin, eye: c.hex }, `глаз ${c.name}`))
        eye.chips.append(btn)
      }

      // ─── наклейка ───────────────────────────────────────────────────────
      const decal = chipRow('Наклейка')
      for (const d of DECALS) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'chip skin-chip decal'
        btn.dataset['id'] = d.id
        btn.innerHTML = `${DECAL_ICON[d.id]}<span>${d.name}</span>`
        btn.addEventListener('click', () => apply({ ...skin, decal: d.id }, d.name))
        decal.chips.append(btn)
      }

      const done = document.createElement('button')
      done.type = 'button'
      done.className = 'btn primary huge skin-done'
      done.innerHTML = `${Icon.check}<span>Готово</span>`
      done.addEventListener('click', () => {
        sfx('ok')
        close()
      })

      body.append(top, chassis.row, body_.row, eye.row, decal.row, done)

      /** Отметить выбранное в каждом ряду: тап должен быть виден и без вертушки. */
      function paint(): void {
        const mark = (chips: HTMLElement, id: string): void => {
          for (const el of chips.children) {
            el.classList.toggle('on', el instanceof HTMLElement && el.dataset['id'] === id)
          }
        }
        mark(chassis.chips, skin.chassis)
        mark(body_.chips, skin.body)
        mark(eye.chips, skin.eye)
        mark(decal.chips, skin.decal)
      }
      paint()
    },
    onClose() {
      preview?.destroy()
      preview = null
    },
  })
}
