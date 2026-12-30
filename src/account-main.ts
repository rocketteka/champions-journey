import './ui/theme.css'
import './ui/account.css'
import { BRAND_CSS, LOGO } from './ui/brand'
import { Icon } from './ui/icons'
import { applyTheme, themeButton } from './ui/theme'
import { avatarSvg } from './curriculum/avatars'
import { createChild } from './backend/children'
import { setAssist } from './backend/users'
import { askedToday, eraseAsks } from './assist/queue'
import { signIn, signOut, type ProviderId } from './backend/auth'
import { initSession, onSession, pickChild, type SessionState } from './backend/session'

/**
 * Кабинет родителя: вход, состояние оплаты, профили детей.
 *
 * Единственная страница, написанная словами, а не иконками, — тут про деньги
 * и про детей, и угадывать нечего. Правила детских экранов сюда не переносятся.
 *
 * Экран целиком выводится из состояния сессии. Своего «а сейчас мы на шаге
 * два» здесь нет: состояние живое, `approved` может измениться прямо сейчас
 * руками админа, и экран обязан перерисоваться сам.
 */

applyTheme()

const style = document.createElement('style')
style.textContent = BRAND_CSS
document.head.append(style)

const logo = document.getElementById('logo')
if (logo) logo.innerHTML = LOGO
document.getElementById('theme-slot')?.append(themeButton())
// Выход на карту: домик для ребёнка, слово для родителя.
const toMap = document.getElementById('to-map')
if (toMap) toMap.innerHTML = `${Icon.home}<span>На карту</span>`

const root = document.getElementById('account')!

const GOOGLE_MARK = `<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.6 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.8 6.1C12.3 13.2 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.2-.4-4.6H24v9.1h12.4c-.5 2.9-2.2 5.3-4.6 7l7.6 5.9c4.4-4.1 6.7-10.1 6.7-17.4z"/><path fill="#FBBC05" d="M10.4 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6.1C1 16.4 0 20.1 0 24s1 7.6 2.6 10.8l7.8-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.8 2.3-8.3 2.3-6.3 0-11.7-3.7-13.6-9.8l-7.8 6.1C6.5 42.6 14.6 48 24 48z"/></svg>`
const APPLE_MARK = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.05 12.7c.03 3.2 2.8 4.27 2.83 4.28-.02.08-.44 1.52-1.46 3-.88 1.29-1.8 2.57-3.25 2.6-1.42.02-1.88-.85-3.51-.85-1.63 0-2.14.82-3.49.87-1.4.05-2.47-1.39-3.36-2.67-1.82-2.63-3.21-7.43-1.34-10.68.93-1.61 2.59-2.63 4.39-2.66 1.37-.03 2.66.92 3.5.92.84 0 2.41-1.14 4.06-.97.69.03 2.63.28 3.88 2.1-.1.06-2.31 1.35-2.29 4.03M14.6 3.8c.74-.9 1.24-2.15 1.1-3.4-1.07.05-2.36.72-3.13 1.61-.69.79-1.29 2.06-1.13 3.28 1.19.09 2.41-.6 3.16-1.49"/></svg>`

let busy = false
let error = ''

function show(html: string): void {
  root.innerHTML = html
}

function fail(e: unknown): void {
  const raw = e instanceof Error ? e.message : String(e)
  // «Отменено» — это не ошибка, человек передумал и закрыл окно.
  if (raw === 'отменено' || raw.includes('popup-closed-by-user') || raw.includes('cancelled-popup')) {
    error = ''
  } else if (raw.includes('operation-not-allowed')) {
    error = 'Этот способ входа ещё не включён в проекте. Попробуйте другой.'
  } else if (raw.includes('network')) {
    error = 'Нет связи. Проверьте интернет и попробуйте снова.'
  } else {
    error = raw
  }
}

async function attempt(fn: () => Promise<unknown>): Promise<void> {
  if (busy) return
  busy = true
  error = ''
  render(current)
  try {
    await fn()
  } catch (e) {
    fail(e)
  } finally {
    busy = false
    render(current)
  }
}

const errBlock = (): string => (error ? `<p class="err">${escape(error)}</p>` : '')

function escape(text: string): string {
  const div = document.createElement('div')
  div.textContent = text
  return div.innerHTML
}

// ── экраны ────────────────────────────────────────────────────────────────

function signedOut(): void {
  show(`
    <h1>Вход для родителя</h1>
    <p class="lede">Аккаунт заводит взрослый. Ребёнку вход не нужен — он выбирает
      себя из списка, как в Netflix.</p>
    <div class="card-block">
      <button class="signin apple" id="apple" ${busy ? 'disabled' : ''}>
        ${APPLE_MARK} Продолжить с Apple
      </button>
      <button class="signin" id="google" ${busy ? 'disabled' : ''}>
        ${GOOGLE_MARK} Продолжить с Google
      </button>
      ${errBlock()}
    </div>
  `)
  const go = (p: ProviderId) => () => void attempt(() => signIn(p))
  document.getElementById('apple')?.addEventListener('click', go('apple'))
  document.getElementById('google')?.addEventListener('click', go('google'))
}

function who(s: Extract<SessionState, { user: unknown }>): string {
  const name = s.user.displayName ?? s.parent.displayName ?? 'Родитель'
  const mail = s.user.email ?? s.parent.email ?? ''
  const face = s.user.photoURL
    ? `<img src="${escape(s.user.photoURL)}" alt="" />`
    : `<span class="who-blank"></span>`
  return `<div class="who">${face}<div><b>${escape(name)}</b><span>${escape(mail)}</span></div></div>`
}

function unapproved(s: Extract<SessionState, { kind: 'unapproved' }>): void {
  show(`
    <h1>Ждём подтверждения оплаты</h1>
    <p class="lede">Как только оплата пройдёт, этот экран откроется сам —
      перезаходить не нужно.</p>
    <div class="card-block">
      ${who(s)}
      <div class="notice wait">
        <span>Доступ к урокам включает администратор после оплаты.
        Напишите нам, если оплатили, а доступ не появился.</span>
      </div>
    </div>
    <button class="linkish" id="out">Выйти из аккаунта</button>
    ${errBlock()}
  `)
  document.getElementById('out')?.addEventListener('click', () => void attempt(signOut))
}

function addForm(seats: number, first: boolean): string {
  if (seats <= 0) {
    return `<div class="notice">
      <span>Все оплаченные места заняты. Чтобы добавить ещё одного ребёнка,
      нужно оплатить дополнительное место.</span>
    </div>`
  }
  return `
    <div class="field">
      <label for="kid-name">Как зовут ребёнка</label>
      <input id="kid-name" maxlength="40" autocomplete="off" placeholder="Имя" />
    </div>
    <div class="field">
      <label for="kid-year">Год рождения — необязательно</label>
      <input id="kid-year" inputmode="numeric" maxlength="4" placeholder="2016" />
    </div>
    <div class="row">
      <button class="btn primary" id="add" ${busy ? 'disabled' : ''}>
        ${first ? 'Начать путь' : 'Добавить ребёнка'}
      </button>
    </div>`
}

function wireAdd(uid: string): void {
  document.getElementById('add')?.addEventListener('click', () => {
    const name = (document.getElementById('kid-name') as HTMLInputElement | null)?.value.trim() ?? ''
    const yearRaw = (document.getElementById('kid-year') as HTMLInputElement | null)?.value.trim() ?? ''
    if (!name) {
      error = 'Впишите имя ребёнка.'
      render(current)
      return
    }
    const year = Number(yearRaw)
    const birthYear = yearRaw && Number.isInteger(year) && year > 1990 && year < 2030 ? year : null
    void attempt(() => createChild(uid, name, birthYear))
  })
}

function onboarding(s: Extract<SessionState, { kind: 'onboarding' }>): void {
  show(`
    <h1>Кто будет учиться</h1>
    <p class="lede">Имя увидит только ребёнок — на карте пути и рядом со своим героем.</p>
    <div class="card-block">
      ${who(s)}
      ${addForm(s.seatsLeft, true)}
      ${errBlock()}
    </div>
    <button class="linkish" id="out">Выйти из аккаунта</button>
  `)
  wireAdd(s.user.uid)
  document.getElementById('out')?.addEventListener('click', () => void attempt(signOut))
}

function ready(s: Extract<SessionState, { kind: 'ready' }>): void {
  const kids = s.children.map((c) => `
    <button class="kid" data-id="${c.id}" aria-current="${c.id === s.child.id}">
      <span class="kid-face">${avatarSvg(c.champion, 1)}</span>
      <span><b>${escape(c.name)}</b><span>${c.id === s.child.id ? 'сейчас учится' : 'переключиться'}</span></span>
    </button>`).join('')

  show(`
    <h1>Дети</h1>
    <p class="lede">Выберите, кто сейчас за планшетом: у каждого свой герой,
      свои звёзды и свой прогресс.</p>
    <div class="card-block">
      ${who(s)}
      <p class="seats">Оплачено мест: ${s.parent.childrenCount} · занято: ${s.parent.childrenUsed}</p>
      <div class="kids">${kids}</div>
      ${addForm(s.seatsLeft, false)}
      ${errBlock()}
    </div>
    ${assistBlock(s)}
    <div class="row">
      <a class="btn primary" href="/index.html">К карте пути</a>
      <button class="linkish" id="out">Выйти</button>
    </div>
  `)
  wireAssist(s)
  for (const el of root.querySelectorAll<HTMLButtonElement>('.kid')) {
    el.addEventListener('click', () => {
      const child = s.children.find((c) => c.id === el.dataset.id)
      if (child) pickChild(s.user.uid, child)
    })
  }
  wireAdd(s.user.uid)
  document.getElementById('out')?.addEventListener('click', () => void attempt(signOut))
}

/**
 * Бип-помощник: согласие родителя.
 *
 * Единственное место в приложении, где про данные ребёнка сказано словами.
 * Вопрос и снимок экрана уезжают в модель в США — это не замалчивается, а
 * написано, и без явного «да» воркер отвечает отказом (`assist-run.js`).
 * Тут же — сколько раз помогал сегодня и кнопка стереть переписку.
 */
let helpedToday: number | null = null

function assistBlock(s: Extract<SessionState, { kind: 'ready' }>): string {
  const on = s.parent.assist === true
  const count = helpedToday === null ? '' : `<p class="seats">Сегодня Бип помогал ${helpedToday} раз</p>`
  return `
    <h2 class="h2">Бип-помощник</h2>
    <div class="card-block">
      <p class="lede small">Бип отвечает ребёнку на «почему не едет» прямо в уроке и в игровой
        мастерской. Чтобы ответить, он отправляет вопрос ребёнка и то, что у него на экране
        (блоки программы или код игры — без имени и без фото), в языковую модель Anthropic,
        серверы которой находятся в США. Вопросы хранятся 30 дней и никуда больше не идут.</p>
      <label class="switch">
        <input type="checkbox" id="assist-on" ${on ? 'checked' : ''} ${busy ? 'disabled' : ''} />
        <span>${on ? 'Бип включён' : 'Бип выключен'}</span>
      </label>
      ${count}
      <button class="linkish" id="assist-erase" ${busy ? 'disabled' : ''}>Стереть переписку с Бипом</button>
    </div>`
}

function wireAssist(s: Extract<SessionState, { kind: 'ready' }>): void {
  document.getElementById('assist-on')?.addEventListener('change', (e) => {
    void attempt(() => setAssist(s.user.uid, (e.target as HTMLInputElement).checked))
  })
  document.getElementById('assist-erase')?.addEventListener('click', () => {
    void attempt(async () => {
      const n = await eraseAsks(s.user.uid)
      error = n ? `Стёрто вопросов: ${n}.` : 'Переписки и не было.'
    })
  })
  if (helpedToday === null) {
    helpedToday = 0
    void askedToday(s.user.uid).then((n) => { helpedToday = n; if (current.kind === 'ready') render(current) })
  }
}

let current: SessionState = { kind: 'loading' }

/**
 * Откуда нас прислала дверь (`backend/guard.ts`). Только путь своего сайта:
 * `//evil.com` и `https://…` в параметре не должны превращать кабинет в
 * переадресацию куда угодно.
 */
const next = ((): string | null => {
  const raw = new URLSearchParams(location.search).get('next')
  return raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\') ? raw : null
})()

function render(s: SessionState): void {
  current = s
  // Всё готово — возвращаем туда, куда шли. Пока ребёнка нет, остаёмся:
  // страница, откуда пришли, без профиля всё равно пустая.
  if (s.kind === 'ready' && next) {
    location.replace(next)
    return
  }
  switch (s.kind) {
    case 'loading': show('<div class="spinner" role="status" aria-label="Загрузка"></div>'); break
    case 'signed-out': signedOut(); break
    case 'unapproved': unapproved(s); break
    case 'onboarding': onboarding(s); break
    case 'ready': ready(s); break
  }
}

onSession(render)
initSession()
