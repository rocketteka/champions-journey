/**
 * Бип — робот-помощник. Он говорит вместо интерфейса: подсказка без него
 * выглядит как системное сообщение, а с ним — как «со мной разговаривают».
 * Для ребёнка, который ещё не читает, это разница между «на экране что-то
 * написали» и «меня зовут нажать вот сюда».
 *
 * Два Бипа — одна форма. Крупный, пластилиновый, лежит в `public/art/bip-*`
 * и стоит на заставках и пустых полках. Этот, векторный, — для пузырей,
 * кнопок и ленты: настроений пять, каждое — две-три линии разницы, и он
 * красится под тему. Пропорции и цвета у обоих одни: мятный корпус,
 * кремовый экран-лицо, жёлтая лампочка на макушке, короткие руки.
 */

export type Mood =
  | 'idle'   /* обычное состояние, лёгкая улыбка */
  | 'happy'  /* получилось */
  | 'cheer'  /* урок пройден, руки вверх */
  | 'think'  /* объясняет */
  | 'oops'   /* что-то не так, но не страшно */

const MOUTH: Record<Mood, string> = {
  idle: '<path d="M41 62q9 6 18 0" />',
  happy: '<path d="M38 59q12 13 24 0" />',
  cheer: '<path d="M37 57q13 17 26 0z" fill="currentColor" stroke="none" opacity="0.9" />',
  think: '<path d="M43 63h14" />',
  oops: '<path d="M41 66q4.5 -5 9 0q4.5 5 9 0" />',
}

/** Глаза: у «думает» один прищурен, у «ура» оба дугой вверх. */
const EYES: Record<Mood, string> = {
  idle: '<circle cx="40" cy="46" r="5.2" fill="currentColor" stroke="none" /><circle cx="60" cy="46" r="5.2" fill="currentColor" stroke="none" />',
  happy: '<path d="M34 48q6 -9 12 0M54 48q6 -9 12 0" />',
  cheer: '<path d="M34 49q6 -11 12 0M54 49q6 -11 12 0" />',
  think: '<circle cx="40" cy="46" r="5.2" fill="currentColor" stroke="none" /><path d="M54 45h12" /><path d="M54 38q6 -4 12 0" />',
  oops: '<circle cx="40" cy="46" r="6.2" fill="currentColor" stroke="none" /><circle cx="60" cy="46" r="6.2" fill="currentColor" stroke="none" /><circle cx="42" cy="44" r="1.8" fill="var(--bip-face)" stroke="none" /><circle cx="62" cy="44" r="1.8" fill="var(--bip-face)" stroke="none" />',
}

/** Руки: у «ура» подняты, у «думает» одна у подбородка, остальные в стороны. */
const ARMS: Record<Mood, string> = {
  idle: '<rect x="2" y="44" width="11" height="22" rx="5.5" fill="var(--bip-body)" /><rect x="87" y="44" width="11" height="22" rx="5.5" fill="var(--bip-body)" />',
  happy: '<rect x="2" y="40" width="11" height="22" rx="5.5" fill="var(--bip-body)" transform="rotate(-18 7.5 51)" /><rect x="87" y="40" width="11" height="22" rx="5.5" fill="var(--bip-body)" transform="rotate(18 92.5 51)" />',
  cheer: '<rect x="3" y="26" width="11" height="24" rx="5.5" fill="var(--bip-body)" transform="rotate(-32 8.5 38)" /><rect x="86" y="26" width="11" height="24" rx="5.5" fill="var(--bip-body)" transform="rotate(32 91.5 38)" />',
  think: '<rect x="2" y="44" width="11" height="22" rx="5.5" fill="var(--bip-body)" /><rect x="76" y="58" width="11" height="22" rx="5.5" fill="var(--bip-body)" transform="rotate(-70 81.5 69)" />',
  oops: '<rect x="1" y="48" width="11" height="22" rx="5.5" fill="var(--bip-body)" transform="rotate(28 6.5 59)" /><rect x="88" y="48" width="11" height="22" rx="5.5" fill="var(--bip-body)" transform="rotate(-28 93.5 59)" />',
}

/**
 * Робот целиком. Корпус и лицо — из переменных `--bip-*`, чтобы один и тот
 * же Бип нормально смотрелся и на светлом, и в ночи.
 */
export function mascot(mood: Mood = 'idle', className = ''): string {
  return `
  <svg class="mascot ${className}" viewBox="0 0 100 100" aria-hidden="true">
    <g class="mascot-body">
      ${ARMS[mood]}
      <path d="M50 9v9" stroke="var(--bip-body-deep)" stroke-width="4.5" stroke-linecap="round" fill="none" />
      <circle cx="50" cy="8" r="6" fill="var(--bip-bulb)" class="mascot-bulb" />
      <rect x="14" y="18" width="72" height="66" rx="24" fill="var(--bip-body)" />
      <rect x="14" y="18" width="72" height="66" rx="24" fill="none" stroke="var(--bip-body-deep)" stroke-width="2.5" opacity="0.6" />
      <rect x="22" y="27" width="56" height="48" rx="16" fill="var(--bip-face)" />
      <g stroke="var(--bip-ink)" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" fill="none" color="var(--bip-ink)">
        ${EYES[mood]}
        ${MOUTH[mood]}
      </g>
      <rect x="36" y="84" width="10" height="7" rx="3.5" fill="var(--bip-body-deep)" />
      <rect x="54" y="84" width="10" height="7" rx="3.5" fill="var(--bip-body-deep)" />
    </g>
  </svg>`
}

/** Стили робота живут рядом с ним, чтобы правка мимики не ездила по файлам. */
export const MASCOT_CSS = `
:root { --bip-body: #7fd3a4; --bip-body-deep: #4fb783; --bip-face: #fff6e3; --bip-bulb: #ffd24d; --bip-ink: #1d2b3a; }
.mascot { width: 100%; height: 100%; display: block; overflow: visible; }
.mascot-body { transform-origin: 50% 80%; animation: mascot-bob 3.4s ease-in-out infinite; }
.mascot-bulb { animation: mascot-blink 3.4s ease-in-out infinite; }
@keyframes mascot-bob {
  0%, 100% { transform: translateY(0) rotate(0deg); }
  40% { transform: translateY(-3px) rotate(-1.5deg); }
  70% { transform: translateY(-1px) rotate(1.5deg); }
}
@keyframes mascot-blink { 0%, 70%, 100% { opacity: 1; } 80%, 90% { opacity: 0.35; } }
/* Пластилиновый Бип для больших моментов. */
.bip-art { display: block; width: 100%; height: 100%; object-fit: contain; }
`

/** Крупный пластилиновый Бип: заставки, пустые полки, ворота. */
export type BipArt = 'happy' | 'think' | 'oops' | 'wave'
export function bipArt(kind: BipArt = 'happy', className = ''): string {
  return `<img class="bip-art ${className}" src="/art/bip-${kind}.png" alt="" draggable="false" />`
}
