/**
 * Как страница дозванивается до серверной части мастерской.
 *
 * Один и тот же путь `/api/...` в трёх разных обстоятельствах:
 *
 * - разработка — отвечает плагин Vite (`server/dev-api.mjs`);
 * - сайт — отвечает облачная функция через переадресацию Hosting;
 * - приложение на iPad — отвечает она же, но по полному адресу.
 *
 * Последнее и есть причина, по которой этот файл существует. Внутри
 * приложения страница отдаётся по своей схеме `robolab://app/`, и
 * относительный `/api/...` превратился бы в `robolab://app/api/...` —
 * то есть в попытку найти такой файл в бандле и в честный 404. Ни ошибки
 * сети, ни подсказки: просто «не работает».
 */

/**
 * Полный адрес функции. Нужен только там, где относительный путь не работает.
 * Регион задан в `functions/api.js`; поменяется там — поменять и здесь.
 */
const FUNCTION_URL = 'https://us-central1-champions-journey-97f98.cloudfunctions.net/api'

/**
 * Относительный путь годится везде, где страницу отдали по http или https:
 * и dev-сервер, и Hosting подставят нужный обработчик сами. Всё остальное —
 * это наша схема внутри приложения, и там нужен полный адрес.
 */
function base(): string {
  const web = location.protocol === 'http:' || location.protocol === 'https:'
  return web ? '/api' : FUNCTION_URL
}

/** Внутри приложения вход держит нативная часть — см. MakeBridge.swift. */
interface Who {
  signedIn: boolean
  token?: string
  uid?: string
  childId?: string
}

/**
 * Кто вошёл, по версии нативной оболочки.
 *
 * Внутри приложения своей сессии Firebase у страницы нет и быть не может:
 * веб отдаётся по схеме `robolab://app/`, где ни всплывающее окно входа, ни
 * редирект не работают. Токен приходит оттуда, где вход и живёт.
 */
export async function nativeWho(): Promise<Who | null> {
  const handler = window.webkit?.messageHandlers?.robolabMake
  if (!handler) return null
  try {
    return (await handler.postMessage({ method: 'who' })) as Who
  } catch {
    return null
  }
}

/**
 * Токен родителя, если он вошёл.
 *
 * Сначала спрашиваем нативную оболочку, потом Firebase в самой странице.
 * Порядок именно такой: внутри приложения второго варианта нет вовсе, а в
 * браузере нет первого, и перепутать их местами значит каждый раз поднимать
 * SDK там, где он бесполезен.
 *
 * Firebase подгружается динамически. Статический импорт затащил бы весь SDK в
 * тот же кусок, что и витрина, — а витрина обязана открываться без сети и до
 * всякого входа, и платить за это лишними сотнями килобайт она не должна.
 *
 * Best-effort: без входа возвращается null, и запрос уходит без заголовка.
 * Решает сервер, а не страница — на разработке токен не нужен вовсе, а в бою
 * функция ответит 401. Это честнее, чем прятать кнопки по догадке о том,
 * пустят нас или нет.
 */
async function token(): Promise<string | null> {
  const native = await nativeWho()
  if (native) return native.signedIn ? (native.token ?? null) : null

  try {
    const { currentUser } = await import('../backend/auth')
    const user = await currentUser()
    return user ? await user.getIdToken() : null
  } catch {
    return null
  }
}

async function headers(extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const id = await token()
  return { ...extra, ...(id ? { authorization: `Bearer ${id}` } : {}) }
}

/** GET или POST по нашему пути. Ответ разбирается как JSON. */
export async function apiJson<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${base()}/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: await headers(body === undefined ? {} : { 'content-type': 'application/json' }),
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(json.error ?? `сервер ответил ${res.status}`)
  return json
}

/** То же, но ответ — файл, а не JSON. */
export async function apiBlob(path: string, body?: BodyInit): Promise<Response> {
  return fetch(`${base()}/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: await headers(
      body === undefined ? {} : { 'content-type': 'application/octet-stream' },
    ),
    body,
  })
}
