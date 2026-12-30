import { requireAccess } from './backend/guard'
/**
 * Стенд для опытов над подсказкой игровой мастерской.
 *
 * Открывается как `/lab.html?f=<имя>` и показывает файлы игры, которые
 * лаборатория (`scripts/lab-game.mjs`) сложила в `/lab/<имя>.json`. Это ровно
 * та же песочница, что у ребёнка, — иначе сравнивать нечего.
 *
 * Страницы нет в `vite.config.ts` среди входов сборки: она только для dev.
 */
import { sandbox } from './game/sandbox'

// Без входа и оплаты дальше не идём: см. backend/guard.ts.
await requireAccess()

const q = new URLSearchParams(location.search)
const name = q.get('f') ?? ''
const host = document.getElementById('host')!
const err = document.getElementById('err')!
const state = document.getElementById('state')!
const title = document.getElementById('title')!

const errors: string[] = []
;(window as unknown as { labErrors: string[] }).labErrors = errors
;(window as unknown as { labReady: boolean }).labReady = false

const res = await fetch(`/lab/${name}.json`)
const data = await res.json()
title.textContent = `${data.title ?? name} · ${data.model ?? ''} · ${data.variant ?? ''}`
state.textContent = 'собираю…'

const box = await sandbox(host, data.files, {
  onError(m) {
    errors.push(m)
    err.textContent = errors.join('\n\n')
    state.textContent = 'ошибка сборки'
  },
  onReady() {
    state.textContent = 'готово'
    ;(window as unknown as { labReady: boolean }).labReady = true
  },
})

/*
 * Снимаем `sandbox` с айфрейма — только здесь, на стенде.
 *
 * Атрибут глотает синтетические клики, которыми проверяющий (и Claude Code)
 * жмёт «Играть», и игра выглядит сломанной, хотя она цела. У ребёнка атрибут
 * остаётся на месте: там внутри чужой код, и песочница — единственное, что
 * отделяет его от страницы. Здесь внутри код, который мы сами только что
 * прочитали.
 */
const frame = host.querySelector('iframe')
if (frame) {
  frame.removeAttribute('sandbox')
  // Атрибут читается при загрузке документа, поэтому айфрейм надо
  // перезагрузить: пересборка тех же файлов делает это заодно.
  setTimeout(() => box.show(data.files), 300)
}
