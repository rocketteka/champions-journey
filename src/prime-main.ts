import { requireAccess } from './backend/guard'
import { PrimeHub, describeState } from './hub/prime-hub'
import { OPTIONAL_SERVICES, PORT_LETTERS } from './protocol/prime/messages'
import { DISCOVERY_SERVICES, SERVICE_NAMES } from './protocol/lego-services'
import { PRESETS } from './hub/prime-programs'
import { WebBluetoothTransport } from './transport/web-bluetooth'

// Без входа и оплаты дальше не идём: см. backend/guard.ts.
await requireAccess()

/**
 * Стенд SPIKE Prime: страница для взрослого, чтобы проверить железо руками.
 *
 * Это не детский экран и не замена мастерской. Здесь видно ровно то, чего
 * не видно из уроков: что хаб ответил на рукопожатие, какая на нём прошивка,
 * что он думает про каждый из шести портов и что печатает программа, которая
 * на нём крутится. С этого начинается любая отладка нового железа, и без
 * такой страницы она превращается в чтение девтулзов вслух по телефону.
 */

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (!el) throw new Error(`нет элемента #${id}`)
  return el as T
}

const dot = $('dot')
const status = $('status')
const info = $('info')
const batt = $('batt')
const ports = $('ports')
const consoleOut = $<HTMLPreElement>('console')
const logOut = $<HTMLPreElement>('log')
const code = $<HTMLTextAreaElement>('code')
const preset = $<HTMLSelectElement>('preset')
const connectBtn = $<HTMLButtonElement>('connect')
const disconnectBtn = $<HTMLButtonElement>('disconnect')
const diagBtn = $<HTMLButtonElement>('diag')
const runBtn = $<HTMLButtonElement>('run')
const stopBtn = $<HTMLButtonElement>('stop')
const tunnelBtn = $<HTMLButtonElement>('tunnel')
const scanBtn = $<HTMLButtonElement>('scan')

/**
 * Транспорт создаём здесь, а не отдаём умолчанию PrimeHub: стенду нужен доступ
 * к режиму разведки, а уроку — нет.
 */
const transport = new WebBluetoothTransport({
  services: [...OPTIONAL_SERVICES, ...DISCOVERY_SERVICES.filter((uuid) => uuid !== OPTIONAL_SERVICES[0])],
  withoutResponse: true,
})
const hub = new PrimeHub(transport)

// ------------------------------------------------------------------ вывод

function append(target: HTMLPreElement, line: string): void {
  const atBottom = target.scrollHeight - target.scrollTop - target.clientHeight < 40
  target.textContent += line.endsWith('\n') ? line : `${line}\n`
  if (atBottom) target.scrollTop = target.scrollHeight
}

const stamp = () => new Date().toLocaleTimeString('ru-RU', { hour12: false })

hub.on('log', (line) => append(logOut, `${stamp()}  ${line}`))
hub.on('console', (text) => append(consoleOut, text))
hub.on('battery', (percent) => { batt.textContent = `заряд ${percent}%` })

hub.on('status', (state) => {
  const label = {
    disconnected: 'не подключён',
    connecting: 'подключаюсь…',
    connected: 'подключён',
    reconnecting: 'связь потеряна, возвращаюсь…',
  }[state]
  status.textContent = label
  dot.className = `dot ${state === 'connected' ? 'on' : state === 'disconnected' ? '' : 'wait'}`

  const online = state === 'connected'
  connectBtn.disabled = online
  disconnectBtn.disabled = !online
  diagBtn.disabled = !online
  runBtn.disabled = !online
  stopBtn.disabled = !online
  tunnelBtn.disabled = !online
  if (online) info.textContent = `${hub.name ?? 'без имени'} · прошивка ${hub.firmware ?? '?'}`
  if (state === 'disconnected') { info.textContent = ''; batt.textContent = '' }
})

hub.on('program', (running) => {
  append(consoleOut, running ? '— программа пошла —' : '— программа встала —')
})

/**
 * Шесть строк всегда, даже когда порт пуст.
 *
 * Пустой порт нарисован серым, а не спрятан: главное, ради чего мы вообще
 * ушли с WeDo, — это что портов шесть, и увидеть это надо сразу, не втыкая
 * шесть моторов. Заодно видно, что порт живой, а датчик в нём — нет.
 */
function renderPorts(): void {
  ports.replaceChildren()
  for (let i = 0; i < PORT_LETTERS.length; i++) {
    const device = hub.device(i)
    const row = document.createElement('div')
    row.className = device ? 'port' : 'port empty'
    row.innerHTML = `<div class="letter">${PORT_LETTERS[i]}</div>
      <div><div class="what">${device ? device.name : 'пусто'}</div>
      <div class="value" data-value></div></div>`
    ports.append(row)
  }
  refreshValues()
}

/** Значения меняются десять раз в секунду — трогаем только текст, не разметку. */
function refreshValues(): void {
  const rows = ports.querySelectorAll<HTMLElement>('[data-value]')
  rows.forEach((cell, i) => {
    const device = hub.device(i)
    cell.textContent = device ? describeState(device.state) : ''
  })
}

hub.on('ports', renderPorts)
renderPorts()
setInterval(() => { if (hub.connected) refreshValues() }, 120)

// -------------------------------------------------------------- программы

for (const [index, item] of PRESETS.entries()) {
  const option = document.createElement('option')
  option.value = String(index)
  option.textContent = item.title
  preset.append(option)
}
code.value = PRESETS[0]!.source
preset.addEventListener('change', () => {
  code.value = PRESETS[Number(preset.value)]?.source ?? ''
})

// ---------------------------------------------------------------- кнопки

const fail = (error: unknown) => append(logOut, `${stamp()}  ОШИБКА: ${error instanceof Error ? error.message : String(error)}`)

connectBtn.addEventListener('click', () => { void hub.connect().catch(fail) })

/**
 * Разведка: показать вообще все устройства в эфире.
 *
 * Нужна, когда обычный диалог пуст. Пустой список сам по себе ничего не
 * говорит: так выглядит и «хаб не рекламирует fd02», и «Chrome не выдали
 * разрешение на Bluetooth в системных настройках». Здесь фильтра нет, и эти
 * два случая наконец различаются — во втором список останется пустым и тут.
 */
scanBtn.addEventListener('click', () => {
  append(logOut, `${stamp()}  разведка: показываю все устройства`)
  transport.scanEverything(true)
  void hub
    .connect()
    .catch((error) => {
      fail(error)
      // Рукопожатие не сложилось — но GATT мы обошли, и это самое ценное.
      const found = transport.describe?.() ?? []
      if (found.length === 0) {
        append(logOut, 'у устройства не нашлось ни одной характеристики из нашего списка')
        return
      }
      append(logOut, '\nчто есть у выбранного устройства:')
      for (const c of found) {
        const known = SERVICE_NAMES[c.service]
        append(logOut, `  ${c.service}${known ? ` (${known})` : ''}`)
        append(logOut, `    └ ${c.characteristic} [${c.properties.join(', ')}]`)
      }
    })
    .finally(() => transport.scanEverything(false))
})
disconnectBtn.addEventListener('click', () => { void hub.disconnect().catch(fail) })
diagBtn.addEventListener('click', () => {
  void hub.diagnostics().then((text) => append(logOut, `\n${text}\n`)).catch(fail)
})

runBtn.addEventListener('click', () => {
  runBtn.disabled = true
  append(consoleOut, '— заливаю —')
  void hub
    .run(code.value)
    .catch(fail)
    .finally(() => { runBtn.disabled = !hub.connected })
})

stopBtn.addEventListener('click', () => { void hub.stopProgram().catch(fail) })

// Тоннель — единственный документированный способ сказать что-то программе,
// которая уже крутится. Что именно с этими байтами делает прошивка, LEGO не
// написала: проверяем на живом хабе, отсюда и кнопка.
tunnelBtn.addEventListener('click', () => {
  const text = prompt('Что послать в тоннель?', 'ping')
  if (text === null) return
  void hub.tunnel(`${text}\n`).then(() => append(logOut, `${stamp()}  в тоннель: ${text}`)).catch(fail)
})

$('clear-console').addEventListener('click', () => { consoleOut.textContent = '' })

append(logOut, 'Включи хаб, нажми «Подключить» и выбери его в списке Chrome.')
