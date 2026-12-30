import { Icon } from './icons'

/**
 * Знак CJ — гора с флагом на вершине. Идея продукта — путь наверх, и знак
 * говорит то же самое, что карта: есть подъём, есть вершина, ты идёшь.
 * Плитка небесно-синяя (цвет места «Путь»), гора белая, флаг — зелёный:
 * зелёный на знаке значит то же, что везде, — «сюда».
 */
export const LOGO = `
<svg viewBox="0 0 48 48" aria-hidden="true">
  <rect x="1.5" y="1.5" width="45" height="45" rx="14" fill="var(--place-path)" />
  <rect x="1.5" y="1.5" width="45" height="45" rx="14" fill="none" stroke="rgba(0,0,0,0.12)" stroke-width="3" />
  <path d="M8 35 L18 18 L23.5 27 L28 20 L40 35 Z" fill="#ffffff" />
  <path d="M8 35 L18 18 L23.5 27 L21 31 Z" fill="#dcf0ff" />
  <path d="M28 20 V8 L36 10.8 L28 13.6" fill="var(--act)" stroke="var(--act-deep)" stroke-width="1.5" stroke-linejoin="round" />
  <path d="M28 8 V20" stroke="var(--act-deep)" stroke-width="2" stroke-linecap="round" />
</svg>`

/** Шапка одинаковая на всех страницах — собираем её одним местом. Сами
    стили `.brand` живут в theme.css; здесь пусто ради старых импортов. */
export const BRAND_CSS = ``

export function paintBrand(host: HTMLElement | null): void {
  if (host) host.innerHTML = LOGO
}

/** Дверь взрослым: ключ, а не гаечный ключ — кабинет, не мастерская. */
export const GROWN_ICON = Icon.key
