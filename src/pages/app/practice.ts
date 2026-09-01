import * as Blockly from 'blockly';
import 'blockly/blocks';
import * as Ru from 'blockly/msg/ru';
import { mountAppPage, initPwa } from '@/app/app-engine';
import {
  CHALLENGES,
  challengeById,
  localized,
  type ChallengeDef,
} from '@/sim/challenges';
import {
  WORKSPACE_STORAGE_PREFIX,
  defaultStartBlocks,
  flyoutForCategory,
  registerSpikeBlocks,
} from '@/sim/blocks';
import { runSpikeProgram } from '@/sim/runner';
import { SpikeScene3D } from '@/sim/scene3d';
import { spikeScratchTheme } from '@/sim/scratch-theme';
import { SpikeWorld } from '@/sim/world';
import { GRID_CM } from '@/sim/units';
import {
  AssistantError,
  askAssistant,
  assistantErrorText,
  fetchAssistantQuota,
  type ChatTurn,
} from '@/sim/assistant';
import { categoryOfBlock, stepToWords, type Step } from '@/sim/assistant-blocks';
import {
  COACH_LEVELS,
  challengeProgram,
  lessonBeats,
  type CoachLevel,
} from '@/sim/assistant-coach';
import {
  applyProgram,
  clearPaletteHighlight,
  describeWorkspace,
  pointAtPaletteBlock,
} from '@/sim/assistant-program';
import { listenOnce, micSupported, speak, stopSpeaking } from '@/sim/assistant-voice';

/** DEV-only debug surface for tests (SPEC-spike-3d-sim §8). */
type SimDebugApi = {
  getPose: () => { x: number; y: number; heading: number };
  getState: () => {
    won: boolean;
    failed: boolean;
    speed: number;
    motorPair: string;
    starsGot: number;
  };
  move: (dir: string, amount: number, unit: string) => Promise<void>;
  moveSteer: (steering: number, amount: number, unit: string) => Promise<void>;
  runMotor: (port: string, spin: number, amount: number, unit: string) => Promise<void>;
  setDrivePorts: (left: string, right: string) => void;
  reset: () => void;
  gridCm: () => number;
};

/** DEV-only handle so tests can drive the assistant without a microphone. */
type AiDebugApi = {
  ask: (question: string) => Promise<void>;
  entries: () => Array<{ role: string; text: string; steps: number }>;
  remaining: () => number;
};

declare global {
  // S / LANG / toast are declared by app-engine; redeclaring them conflicts.
  interface Window {
    __sim?: SimDebugApi;
    __ai?: AiDebugApi;
    pracRun?: () => void;
    pracReset?: () => void;
    pracPick?: (id: string) => void;
    pracBack?: () => void;
    pracWorkbook?: () => void;
    pracCat?: (id: string) => void;
    pracPalette?: () => void;
    pracAiToggle?: () => void;
    pracAiSend?: () => void;
    pracAiMic?: () => void;
    pracAiApply?: (index: number) => void;
    pracAiPlace?: () => void;
    pracAiNext?: () => void;
    pracAiLevel?: (id: string) => void;
    pracResultRetry?: () => void;
    pracResultNext?: () => void;
    pracResultList?: () => void;
    pracResultChoose?: (id: string) => void;
  }
}

Blockly.setLocale(Ru as unknown as { [key: string]: string });

const params = new URLSearchParams(location.search);
const lessonId = params.get('lesson') || '';
const trackId = params.get('track') || 'fund';
const chapterId = params.get('ch') || '';
const lessonTitle = params.get('title') || 'SPIKE Prime';

const CAT_RAIL: Array<{
  id: string;
  name: string;
  color: string;
  live?: 'motion' | 'events' | 'motors';
}> = [
  { id: 'motors', name: 'Моторы', color: '#4C97FF', live: 'motors' },
  { id: 'motion', name: 'Движение', color: '#CF63CF', live: 'motion' },
  { id: 'events', name: 'События', color: '#FFBF00', live: 'events' },
];

(function ensureLocalPracticeSession(): void {
  const KEY = 'champions_journey_v2';
  try {
    const raw = localStorage.getItem(KEY);
    const s = raw ? (JSON.parse(raw) as { user?: unknown }) : null;
    if (s?.user) return;
    localStorage.setItem(
      KEY,
      JSON.stringify({
        lang: 'ru',
        points: 0,
        user: { name: 'Demo Student', role: 'student', studentId: '2613' },
        tracks: [],
        crm: {
          students: [],
          groups: [],
          sessions: [],
          payments: [],
          curriculum: [],
          curriculumSections: [],
          workbooks: {},
        },
        _localUpdated: Date.now(),
      }),
    );
  } catch {
    /* ignore */
  }
})();

let challenge: ChallengeDef = challengeById(params.get('challenge'));
let world = new SpikeWorld(challenge);
let scene: SpikeScene3D | null = null;
let workspace: Blockly.WorkspaceSvg | null = null;
let sizeWatcher: ResizeObserver | null = null;
let busy = false;
let activeCat = 'motion';
let paletteOpen = true;
let statusText = 'Перетащи блоки из палитры под жёлтый старт → Play';
let statusKind: '' | 'ok' | 'err' = '';
let autosaveEnabled = true;

function lang(): string {
  return window.LANG || window.S?.lang || 'ru';
}

function esc(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface AiEntry {
  role: 'me' | 'bot';
  text: string;
  steps?: Step[];
  applied?: boolean;
}

let aiOpen = false;
let aiBusy = false;
let aiListening = false;
let aiLog: AiEntry[] = [];
let aiHistory: ChatTurn[] = [];
let aiRemaining = 6;
let aiLimit = 6;
let coachLevel: CoachLevel = 'zero';
let lessonIndex = 0;

function applyQuota(q: { remaining: number; limit: number }): void {
  aiRemaining = q.remaining;
  aiLimit = q.limit;
}

function aiLeft(): boolean {
  return aiRemaining > 0;
}

function aiQuotaLabel(): string {
  if (!aiLeft()) return `на сегодня 0 из ${aiLimit}`;
  return `сегодня ${aiRemaining} из ${aiLimit}`;
}

function levelsHtml(): string {
  return `<div class="prac-ai-levels" role="group" aria-label="Как подсказывать">
    ${COACH_LEVELS.map(
      (l) =>
        `<button type="button" class="prac-ai-level ${l.id === coachLevel ? 'on' : ''}" data-level="${l.id}" onclick="window.pracAiLevel&&window.pracAiLevel('${l.id}')">${esc(l.label)}</button>`,
    ).join('')}
  </div>`;
}

function aiLogHtml(): string {
  const parts = aiLog.map((entry, i) => {
    if (entry.role === 'me') return `<p class="prac-ai-msg me">${esc(entry.text)}</p>`;
    const steps = entry.steps?.length
      ? `<ul class="prac-ai-steps">${entry.steps
          .map((s) => `<li>${esc(stepToWords(s))}</li>`)
          .join('')}</ul>${
          entry.applied
            ? '<p class="prac-ai-done">Блоки поставлены — нажми Play</p>'
            : `<button type="button" class="prac-ai-apply" onclick="window.pracAiApply&&window.pracAiApply(${i})">Поставить блоки</button>`
        }`
      : '';
    return `<p class="prac-ai-msg bot">${esc(entry.text)}</p>${steps}`;
  });
  if (!parts.length) {
    parts.push(
      `<p class="prac-ai-empty">${
        coachLevel === 'solo'
          ? 'Собери сам. Если застрянешь — спроси или нажми «Поставить блоки».'
          : coachLevel === 'hint'
            ? 'Короткая подсказка: один блок за раз. «Поставить блоки» соберёт программу за тебя.'
            : 'Открой наставника — проведу за руку с самого первого блока. Или сразу «Поставить блоки».'
      }</p>`,
    );
  }
  if (!aiLeft()) {
    parts.push(
      `<p class="prac-ai-empty">На сегодня ${aiLimit} вопросов кончились. Завтра снова будут. «Поставить блоки» работает всегда.</p>`,
    );
  }
  if (aiListening) parts.push('<p class="prac-ai-msg me busy">слушаю…</p>');
  else if (aiBusy) parts.push('<p class="prac-ai-msg bot busy">думаю…</p>');
  return parts.join('');
}

function actionsHtml(): string {
  const beats = lessonBeats(challenge.id, coachLevel);
  const hasNext = lessonIndex < beats.length - 1 && aiLog.some((e) => e.role === 'bot');
  return `<button type="button" class="prac-ai-place" id="prac-ai-place" onclick="window.pracAiPlace&&window.pracAiPlace()">Поставить блоки</button>${
    hasNext
      ? `<button type="button" class="prac-ai-next" id="prac-ai-next" onclick="window.pracAiNext&&window.pracAiNext()">Дальше</button>`
      : ''
  }`;
}

function aiPanelHtml(): string {
  return `<aside class="prac-ai ${aiOpen ? 'on' : ''}" id="prac-ai" aria-label="Наставник">
    <header class="prac-ai-head">
      <b>Наставник</b>
      <span class="prac-ai-quota" id="prac-ai-quota">${esc(aiQuotaLabel())}</span>
      <button type="button" class="prac-ai-x" onclick="window.pracAiToggle&&window.pracAiToggle()" aria-label="Закрыть">×</button>
    </header>
    ${levelsHtml()}
    <div class="prac-ai-log" id="prac-ai-log">${aiLogHtml()}</div>
    <div class="prac-ai-actions" id="prac-ai-actions">${actionsHtml()}</div>
    <form class="prac-ai-row" id="prac-ai-form">
      <input type="text" id="prac-ai-text" autocomplete="off" placeholder="${aiLeft() ? 'Спроси или скажи «дальше»…' : 'Завтра снова 6 вопросов'}" ${aiLeft() ? '' : 'disabled'} aria-label="Вопрос наставнику">
      <button type="button" class="prac-ai-mic" id="prac-ai-mic" onclick="window.pracAiMic&&window.pracAiMic()" title="Сказать голосом" aria-label="Микрофон" ${aiLeft() ? '' : 'disabled'}>🎤</button>
      <button type="submit" class="prac-ai-send" aria-label="Отправить" ${aiLeft() ? '' : 'disabled'}>→</button>
    </form>
  </aside>`;
}

function renderAi(): void {
  const panel = document.getElementById('prac-ai');
  if (panel) panel.classList.toggle('on', aiOpen);
  // The card is a fixed-height grid: the open panel needs the rows to give room.
  document.querySelector('.prac-spike')?.classList.toggle('ai-on', aiOpen);
  const log = document.getElementById('prac-ai-log');
  if (log) {
    log.innerHTML = aiLogHtml();
    log.scrollTop = log.scrollHeight;
  }
  const quota = document.getElementById('prac-ai-quota');
  if (quota) quota.textContent = aiQuotaLabel();
  const input = document.getElementById('prac-ai-text') as HTMLInputElement | null;
  if (input) {
    input.disabled = !aiLeft();
    input.placeholder = aiLeft() ? 'Спроси или скажи «дальше»…' : 'Завтра снова 6 вопросов';
  }
  const send = document.querySelector('.prac-ai-send') as HTMLButtonElement | null;
  if (send) send.disabled = !aiLeft();
  const mic = document.getElementById('prac-ai-mic') as HTMLButtonElement | null;
  if (mic) {
    mic.classList.toggle('on', aiListening);
    mic.disabled = !aiLeft();
  }
  const actions = document.getElementById('prac-ai-actions');
  if (actions) actions.innerHTML = actionsHtml();
  document.querySelectorAll('.prac-ai-level').forEach((btn) => {
    btn.classList.toggle('on', btn.getAttribute('data-level') === coachLevel);
  });
}

function catsHtml(): string {
  return CAT_RAIL.map(
    (c) =>
      `<button type="button" class="prac-cat ${c.id === activeCat ? 'on' : ''} ${c.live ? 'live' : 'soon'}" style="--cat:${c.color}" onclick="window.pracCat&&window.pracCat('${c.id}')" title="${esc(c.name)}"><i></i><span>${esc(c.name)}</span></button>`,
  ).join('');
}

const STAR_PATH =
  'M32 4.5l7.4 15.1 16.7 2.4-12.1 11.8 2.9 16.6L32 42.6 16.9 50.4l2.9-16.6L7.7 22l16.7-2.4z';
const CLEARED_KEY = 'cj-spike-cleared';

function starHudHtml(): string {
  const total = challenge.stars.length;
  const got = world.state.starsGot;
  return `<svg class="prac-hud-star" viewBox="0 0 64 64" aria-hidden="true"><path d="${STAR_PATH}"/></svg><span>${got}/${total}</span>`;
}

function paintStarsHud(): void {
  const el = document.getElementById('prac-star-hud');
  if (!el) return;
  const key = `${world.state.starsGot}/${challenge.stars.length}`;
  if (el.getAttribute('data-n') === key) return;
  el.setAttribute('data-n', key);
  el.innerHTML = starHudHtml();
}

function readCleared(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(CLEARED_KEY) || '[]') as unknown;
    return new Set(Array.isArray(raw) ? raw.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

function markCleared(id: string): void {
  const ids = readCleared();
  ids.add(id);
  localStorage.setItem(CLEARED_KEY, JSON.stringify([...ids]));
}

function miniStars(filled: boolean): string {
  return [0, 1, 2]
    .map(
      () =>
        `<svg class="prac-level-star ${filled ? 'on' : ''}" viewBox="0 0 64 64" aria-hidden="true"><path d="${STAR_PATH}"/></svg>`,
    )
    .join('');
}

function isChallengeUnlocked(id: string): boolean {
  const i = CHALLENGES.findIndex((c) => c.id === id);
  if (i <= 0) return true;
  if (id === challenge.id) return true;
  return readCleared().has(CHALLENGES[i - 1].id);
}

function lockSvg(): string {
  return `<svg class="prac-level-lock" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 10V8a4 4 0 1 1 8 0v2h1.5A1.5 1.5 0 0 1 19 11.5v6A1.5 1.5 0 0 1 17.5 19h-11A1.5 1.5 0 0 1 5 17.5v-6A1.5 1.5 0 0 1 6.5 10H8zm2 0h4V8a2 2 0 1 0-4 0v2z"/></svg>`;
}

function levelTilesHtml(): string {
  const cleared = readCleared();
  return CHALLENGES.map((c, i) => {
    const n = i + 1;
    const won = cleared.has(c.id);
    const here = c.id === challenge.id;
    const open = isChallengeUnlocked(c.id);
    const label = open
      ? `Задание ${n}: ${localized(c.title, lang())}`
      : `Задание ${n} закрыто — сначала пройди предыдущее`;
    const inner = open
      ? `<span class="prac-level-num">${n}</span><span class="prac-level-stars">${miniStars(won)}</span>`
      : `${lockSvg()}<span class="prac-level-num">${n}</span>`;
    return `<button type="button" class="prac-level ${won ? 'won' : ''} ${here ? 'here' : ''} ${open ? '' : 'locked'}" data-n="${n}" ${open ? '' : 'disabled'} onclick="window.pracResultChoose&&window.pracResultChoose('${c.id}')" aria-label="${esc(label)}" title="${esc(label)}">${inner}</button>`;
  }).join('');
}

function starSvg(filled: boolean, i: number): string {
  return `<svg class="prac-star ${filled ? 'on' : ''}" style="--i:${i}" viewBox="0 0 64 64" aria-hidden="true">
    <path d="${STAR_PATH}"/>
  </svg>`;
}

function resultHtml(): string {
  return `<div class="prac-result" id="prac-result" hidden>
    <div class="prac-result-board" role="dialog" aria-modal="true" aria-labelledby="prac-result-title">
      <div class="prac-result-end" id="prac-result-end">
        <h2 class="prac-result-title" id="prac-result-title">Отлично!</h2>
        <div class="prac-result-stars" id="prac-result-stars">${starSvg(true, 0)}${starSvg(true, 1)}${starSvg(true, 2)}</div>
        <p class="prac-result-sub" id="prac-result-sub"></p>
        <div class="prac-result-btns">
          <div class="prac-result-row">
            <button type="button" class="prac-candy" onclick="window.pracResultList&&window.pracResultList()" aria-label="Выбор задания" title="Выбор задания">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6.5h14v2.4H5V6.5zm0 4.3h14v2.4H5v-2.4zm0 4.3h14v2.4H5v-2.4z"/></svg>
            </button>
            <button type="button" class="prac-candy" onclick="window.pracResultRetry&&window.pracResultRetry()" aria-label="Повторить задание" title="Повторить задание">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6V3L8 7l4 4V8a4 4 0 1 1-4 4H6a6 6 0 1 0 6-6z"/></svg>
            </button>
          </div>
          <button type="button" class="prac-candy prac-candy-wide" id="prac-result-next" onclick="window.pracResultNext&&window.pracResultNext()" aria-label="Следующее задание" title="Следующее задание">
            Далее
          </button>
        </div>
      </div>
      <div class="prac-result-map" id="prac-result-map" hidden>
        <div class="prac-result-count" id="prac-result-count"></div>
        <div class="prac-result-picks" id="prac-result-picks"></div>
        <button type="button" class="prac-candy prac-map-back" onclick="window.pracResultList&&window.pracResultList()" aria-label="Назад" title="Назад">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 6l-6 6 6 6 1.4-1.4L10.8 12l4.6-4.6z"/></svg>
        </button>
      </div>
    </div>
  </div>`;
}

function hideResult(): void {
  const el = document.getElementById('prac-result');
  if (!el) return;
  el.hidden = true;
  el.classList.remove('on', 'fail', 'map');
  const map = document.getElementById('prac-result-map');
  const end = document.getElementById('prac-result-end');
  if (map) map.hidden = true;
  if (end) end.hidden = false;
}

function showMap(): void {
  const el = document.getElementById('prac-result');
  const map = document.getElementById('prac-result-map');
  const end = document.getElementById('prac-result-end');
  const picks = document.getElementById('prac-result-picks');
  const count = document.getElementById('prac-result-count');
  if (!el || !map || !end || !picks) return;
  picks.innerHTML = levelTilesHtml();
  const done = readCleared().size;
  if (count) {
    count.innerHTML = `${done}/${CHALLENGES.length}<svg class="prac-count-star" viewBox="0 0 64 64" aria-hidden="true"><path d="${STAR_PATH}"/></svg>`;
  }
  end.hidden = true;
  map.hidden = false;
  el.classList.add('on', 'map');
  el.hidden = false;
}

function hideMap(): void {
  const el = document.getElementById('prac-result');
  const map = document.getElementById('prac-result-map');
  const end = document.getElementById('prac-result-end');
  if (map) map.hidden = true;
  if (end) end.hidden = false;
  el?.classList.remove('map');
}

function showResult(kind: 'win' | 'fail', _subtitle: string): void {
  const el = document.getElementById('prac-result');
  if (!el) return;
  const title = document.getElementById('prac-result-title');
  const stars = document.getElementById('prac-result-stars');
  const sub = document.getElementById('prac-result-sub');
  const win = kind === 'win';
  if (win) markCleared(challenge.id);
  const total = challenge.stars.length;
  const got = world.state.starsGot;
  if (title) {
    title.textContent = win
      ? 'Отлично!'
      : world.state.message === 'timeout'
        ? 'Время!'
        : world.state.message === 'crash'
          ? 'Упс!'
          : 'Ещё раз!';
  }
  if (stars) {
    stars.innerHTML = Array.from({ length: total }, (_, i) => starSvg(i < got, i)).join('');
  }
  if (sub) sub.textContent = `Собрано ${got} из ${total}`;
  hideMap();
  const nextBtn = document.getElementById('prac-result-next');
  if (nextBtn) nextBtn.hidden = !win;
  el.classList.toggle('fail', !win);
  el.hidden = false;
  el.classList.add('on');
}

function nextChallenge(): ChallengeDef | null {
  const i = CHALLENGES.findIndex((c) => c.id === challenge.id);
  return CHALLENGES[i + 1] ?? null;
}

function bodyHtml(): string {
  const chips = CHALLENGES.map(
    (c) =>
      `<button type="button" class="prac-chip ${c.id === challenge.id ? 'on' : ''}" onclick="window.pracPick&&window.pracPick('${c.id}')">${esc(localized(c.title, lang()))}</button>`,
  ).join('');

  return `<div class="prac">
    <p class="prac-meta">${esc(lessonTitle)} · перетащи блоки → Play</p>
    <div class="prac-challenges">${chips}</div>
    <p class="prac-hint">${esc(localized(challenge.hint, lang()))}</p>
    <div class="prac-spike" aria-label="SPIKE practice">
      <aside class="prac-cats" aria-label="Категории">${catsHtml()}</aside>
      <div class="prac-code-col">
        <div id="blocklyDiv"></div>
        <button type="button" class="prac-curtain" id="prac-palette" onclick="window.pracPalette&&window.pracPalette()" aria-expanded="${paletteOpen ? 'true' : 'false'}" aria-label="${paletteOpen ? 'Скрыть блоки' : 'Показать блоки'}" title="${paletteOpen ? 'Скрыть блоки' : 'Показать блоки'}">
          <span class="prac-curtain-grip" aria-hidden="true"></span>
        </button>
      </div>
      <section class="prac-robot" aria-label="3D робот">
        <div id="spikeCanvas"></div>
        <div class="prac-star-hud" id="prac-star-hud">${starHudHtml()}</div>
        <div class="prac-orbit-hint">тяни · колёсико зум</div>
      </section>
      ${aiPanelHtml()}
      <div class="prac-toolbar">
        <div class="prac-status ${statusKind}" id="prac-status">${esc(statusText)}</div>
        <button type="button" class="btn outline prac-ai-open" id="prac-ai-open" onclick="window.pracAiToggle&&window.pracAiToggle()">Наставник</button>
        <button type="button" class="btn outline" onclick="window.pracReset&&window.pracReset()">Сброс</button>
        <button type="button" class="btn outline" onclick="window.pracWorkbook&&window.pracWorkbook()">Тетрадь</button>
        <button type="button" class="btn ghost" onclick="window.pracBack&&window.pracBack()">← Путь</button>
        <button type="button" class="prac-play" id="prac-run" ${busy ? 'disabled' : ''} onclick="window.pracRun&&window.pracRun()" title="Play" aria-label="Play">▶</button>
      </div>
      ${resultHtml()}
    </div>
  </div>`;
}

function paintShell(): void {
  const screen = document.querySelector('.screen-practice');
  if (!screen) return;
  if (!workspace) {
    screen.innerHTML = bodyHtml();
    return;
  }
  const status = document.getElementById('prac-status');
  if (status) {
    status.className = `prac-status ${statusKind}`;
    status.textContent = statusText;
  }
  const runBtn = document.getElementById('prac-run') as HTMLButtonElement | null;
  if (runBtn) runBtn.disabled = busy;
  const palBtn = document.getElementById('prac-palette');
  if (palBtn) {
    const label = paletteOpen ? 'Скрыть блоки' : 'Показать блоки';
    palBtn.setAttribute('aria-label', label);
    palBtn.setAttribute('title', label);
    palBtn.setAttribute('aria-expanded', paletteOpen ? 'true' : 'false');
  }
  document.querySelectorAll('.prac-chip').forEach((el) => {
    const btn = el as HTMLButtonElement;
    const id = (btn.getAttribute('onclick') || '').match(/pracPick\('([^']+)'\)/)?.[1];
    btn.classList.toggle('on', id === challenge.id);
  });
  const hint = document.querySelector('.prac-hint');
  if (hint) hint.textContent = localized(challenge.hint, lang());
  paintStarsHud();
  const rail = document.querySelector('.prac-cats');
  if (rail) rail.innerHTML = catsHtml();
}

function disposeScene(): void {
  try {
    world.stopIdleLoop();
    scene?.dispose();
  } catch {
    /* ignore */
  }
  scene = null;
}

const CURTAIN_MS = 280;
let curtainTimer: number | null = null;

/**
 * Curtain palette. The `palette-off` class is the single source of truth for the
 * visuals (it survives Blockly rebuilding the flyout DOM); once the wipe is over
 * the flyout is really hidden so it cannot eat blocks dropped on its old spot.
 */
function setPalette(open: boolean): void {
  paletteOpen = open;
  if (curtainTimer !== null) {
    clearTimeout(curtainTimer);
    curtainTimer = null;
  }
  const card = document.querySelector('.prac-spike');
  const flyout = workspace?.getFlyout();
  if (!card || !flyout || !workspace) return;

  if (open) {
    // Synchronous on purpose: requestAnimationFrame never fires in a background
    // tab, which used to leave the class and the flyout out of sync.
    card.classList.remove('palette-off');
    flyout.setVisible(true);
    Blockly.svgResize(workspace);
    syncCurtain();
    return;
  }

  card.classList.add('palette-off');
  curtainTimer = window.setTimeout(() => {
    curtainTimer = null;
    if (paletteOpen || !workspace) return;
    flyout.setVisible(false);
    Blockly.svgResize(workspace);
  }, CURTAIN_MS);
}

/** Keep the SPIKE-style grab tab glued to the flyout’s right edge. */
function syncCurtain(): void {
  const card = document.querySelector('.prac-spike') as HTMLElement | null;
  const flyout = workspace?.getFlyout();
  if (!card || !flyout || !paletteOpen) return;
  const w = Math.round(flyout.getWidth());
  if (w > 0) card.style.setProperty('--flyout-w', `${w}px`);
}

/** The palette may never take more of the editor than the program itself. */
const PALETTE_MAX_SHARE = 0.45;
const EDITOR_MIN_SCALE = 0.42;
const EDITOR_MAX_SCALE = 0.72;

/**
 * Blockly sizes the flyout from its widest block, so on a narrow window the
 * palette used to leave under 100 px for the program. The flyout renders at the
 * main workspace scale (Flyout.getFlyoutScale), so zooming the editor is the only
 * lever — and Blockly reflows the palette itself on setScale.
 */
function fitPaletteScale(): void {
  const host = document.getElementById('blocklyDiv');
  const flyout = workspace?.getFlyout();
  if (!host || !workspace || !flyout) return;

  const editorWidth = host.clientWidth;
  const scale = workspace.getScale();
  const naturalWidth = flyout.getWidth() / (scale || 1);
  if (!editorWidth || !naturalWidth) return;

  const wanted = Math.min(
    EDITOR_MAX_SCALE,
    Math.max(EDITOR_MIN_SCALE, (editorWidth * PALETTE_MAX_SHARE) / naturalWidth),
  );
  if (Math.abs(wanted - scale) >= 0.01) workspace.setScale(wanted);
  syncCurtain();
}

function showFlyout(catId: string): void {
  if (!workspace) return;
  const live = CAT_RAIL.find((c) => c.id === catId)?.live || 'motion';
  workspace.updateToolbox(flyoutForCategory(live));
  requestAnimationFrame(() => {
    if (!workspace) return;
    Blockly.svgResize(workspace);
    fitPaletteScale();
  });
}

/** Opens the category that holds the block, then pulses it in the palette. */
function pointAtBlock(type: string): void {
  if (!workspace) return;
  const cat = categoryOfBlock(type);
  if (activeCat !== cat) {
    activeCat = cat;
    showFlyout(cat);
    paintShell();
  }
  if (!paletteOpen) setPalette(true);
  pointAtPaletteBlock(workspace, type);
}

function startCoachLesson(): void {
  const beats = lessonBeats(challenge.id, coachLevel);
  const beat = beats[lessonIndex];
  if (!beat) {
    if (!aiLog.length && coachLevel === 'solo') {
      aiLog.push({
        role: 'bot',
        text: 'Собери сам. Если застрянешь — спроси или нажми «Поставить блоки».',
      });
    }
    renderAi();
    return;
  }
  aiLog.push({ role: 'bot', text: beat.say });
  renderAi();
  if (beat.highlight) pointAtBlock(beat.highlight);
  speak(beat.say);
}

async function askAi(question: string): Promise<void> {
  if (!workspace || aiBusy) return;
  const trimmed = question.trim().toLowerCase();
  if (trimmed === 'дальше' || trimmed === 'ещё' || trimmed === 'следующий шаг') {
    window.pracAiNext?.();
    return;
  }
  if (!aiLeft()) return;
  aiLog.push({ role: 'me', text: question });
  aiBusy = true;
  renderAi();
  try {
    const reply = await askAssistant(
      question,
      {
        challengeTitle: localized(challenge.title, lang()),
        challengeHint: localized(challenge.hint, lang()),
        challengeId: challenge.id,
        level: coachLevel,
        program: describeWorkspace(workspace),
      },
      aiHistory,
    );
    aiRemaining = reply.remaining;
    aiLimit = reply.limit;
    aiHistory.push(
      { role: 'user', content: question },
      { role: 'assistant', content: reply.say },
    );
    aiLog.push({ role: 'bot', text: reply.say, steps: reply.program ?? undefined });
    speak(reply.say);
    if (reply.highlight) pointAtBlock(reply.highlight);
  } catch (err) {
    const code = err instanceof AssistantError ? err.code : 'offline';
    if (code === 'daily_limit') aiRemaining = 0;
    aiLog.push({ role: 'bot', text: assistantErrorText(code) });
  } finally {
    aiBusy = false;
    renderAi();
  }
}

/** The panel is rebuilt with the shell, so listeners are attached on every mount. */
function bindAiPanel(): void {
  const form = document.getElementById('prac-ai-form');
  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    window.pracAiSend?.();
  });
}

function mountWorkspace(): void {
  registerSpikeBlocks();
  const host = document.getElementById('blocklyDiv');
  const canvasHost = document.getElementById('spikeCanvas');
  if (!host || !canvasHost) return;

  disposeScene();
  scene = new SpikeScene3D(canvasHost, challenge);
  const hint = document.createElement('div');
  hint.className = 'prac-orbit-hint';
  hint.textContent = 'тяни · колёсико зум';
  canvasHost.appendChild(hint);

  world.onUpdate(() => {
    if (world.state.won) {
      statusText = 'Задание выполнено! Можно открыть тетрадь';
      statusKind = 'ok';
      paintShell();
    }
  });
  world.onRender((state, dt) => {
    scene?.sync(state, dt);
    paintStarsHud();
  });
  world.startIdleLoop();
  scene.sync(world.state, 0);

  // Always-visible flyout (Scratch-like) — blocks can always be dragged
  workspace = Blockly.inject(host, {
    toolbox: flyoutForCategory('motion'),
    theme: spikeScratchTheme(),
    trashcan: true,
    scrollbars: true,
    move: { scrollbars: true, drag: true, wheel: true },
    grid: { spacing: 20, length: 3, colour: '#C8B8D8', snap: true },
    // Long Russian labels make zelos blocks wide; 0.72 keeps the palette
    // narrower than the program canvas on a 1024 px window.
    zoom: { controls: true, wheel: true, startScale: 0.72, maxScale: 2, minScale: 0.4 },
    renderer: 'zelos',
    media: 'https://unpkg.com/blockly/media/',
    sounds: false,
  });

  try {
    Object.keys(localStorage)
      .filter((k) => /^cj-spike-ws-v[1-6]-/.test(k))
      .forEach((k) => localStorage.removeItem(k));

    const key = `${WORKSPACE_STORAGE_PREFIX}-${lessonId || 'demo'}-${challenge.id}`;
    let xmlText = localStorage.getItem(key) || '';
    if (!xmlText.includes('spike_start') || !xmlText.includes('spike_move')) {
      xmlText = defaultStartBlocks();
      localStorage.setItem(key, xmlText);
    }
    Blockly.Xml.domToWorkspace(Blockly.utils.xml.textToDom(xmlText), workspace);
    const tops = workspace.getTopBlocks(true);
    if (tops[0]) workspace.centerOnBlock(tops[0].id);
  } catch {
    try {
      Blockly.Xml.domToWorkspace(
        Blockly.utils.xml.textToDom(defaultStartBlocks()),
        workspace,
      );
    } catch {
      /* ignore */
    }
  }

  // Persist edits after seed
  workspace.addChangeListener(() => {
    if (!workspace || !autosaveEnabled) return;
    try {
      const key = `${WORKSPACE_STORAGE_PREFIX}-${lessonId || 'demo'}-${challenge.id}`;
      localStorage.setItem(
        key,
        Blockly.Xml.domToText(Blockly.Xml.workspaceToDom(workspace)),
      );
    } catch {
      /* ignore */
    }
  });

  window.addEventListener('resize', onResize);
  // GUARD: see SPEC-spike-3d-sim §6.2 — keep Blockly sized to its box, also while
  // the curtain animation changes the column widths.
  sizeWatcher = new ResizeObserver(() => {
    if (!workspace) return;
    Blockly.svgResize(workspace);
    fitPaletteScale();
  });
  sizeWatcher.observe(host);
  // Flyout needs real size after CSS layout — resize a few times
  const kick = () => {
    if (!workspace) return;
    Blockly.svgResize(workspace);
    try {
      workspace.getFlyout()?.reflow?.();
      fitPaletteScale();
    } catch {
      /* ignore */
    }
  };
  requestAnimationFrame(() => {
    kick();
    setTimeout(kick, 50);
    setTimeout(kick, 200);
    setTimeout(kick, 500);
  });

  bindAiPanel();
  renderAi();
}

function onResize(): void {
  if (workspace) Blockly.svgResize(workspace);
}

function teardownMount(): void {
  window.removeEventListener('resize', onResize);
  sizeWatcher?.disconnect();
  sizeWatcher = null;
  if (curtainTimer !== null) {
    clearTimeout(curtainTimer);
    curtainTimer = null;
  }
  disposeScene();
  if (workspace) {
    try {
      workspace.dispose();
    } catch {
      /* ignore */
    }
    workspace = null;
  }
}

mountAppPage({ route: 'practice', screenClass: 'practice' });
initPwa();
try {
  document.documentElement.classList.add('prac-wide');
  document.body.classList.add('prac-wide');
} catch {
  /* ignore */
}

function whenReady(fn: () => void): void {
  const ok = () => !!document.querySelector('.screen-practice');
  if (ok()) {
    fn();
    return;
  }
  const t0 = Date.now();
  const iv = setInterval(() => {
    if (ok()) {
      clearInterval(iv);
      fn();
    } else if (Date.now() - t0 > 45000) clearInterval(iv);
  }, 40);
}

whenReady(() => {
  paintShell();
  mountWorkspace();
  if (import.meta.env.DEV) {
    window.__sim = {
      getPose: () => ({ ...world.state.robot }),
      getState: () => ({
        won: world.state.won,
        failed: world.state.failed,
        speed: world.state.speed,
        motorPair: world.state.motorPair,
        starsGot: world.state.starsGot,
      }),
      move: (dir, amount, unit) => world.move(dir, amount, unit),
      moveSteer: (steering, amount, unit) => world.moveSteer(steering, amount, unit),
      runMotor: (port, spin, amount, unit) => world.runMotor(port, spin, amount, unit),
      setDrivePorts: (left, right) => world.setDrivePorts(left, right),
      reset: () => {
        world.reset(challenge);
        scene?.applyChallenge(challenge);
        scene?.sync(world.state, 0);
        paintStarsHud();
      },
      gridCm: () => GRID_CM,
    };
    window.__ai = {
      ask: (question) => askAi(question),
      entries: () =>
        aiLog.map((e) => ({ role: e.role, text: e.text, steps: e.steps?.length ?? 0 })),
      remaining: () => aiRemaining,
    };
  }
  void fetchAssistantQuota().then((q) => {
    applyQuota(q);
    renderAi();
  });
});

window.pracAiToggle = () => {
  aiOpen = !aiOpen;
  renderAi();
  if (!aiOpen) {
    stopSpeaking();
    clearPaletteHighlight();
    return;
  }
  void fetchAssistantQuota().then((q) => {
    applyQuota(q);
    renderAi();
  });
  if (!aiLog.length) startCoachLesson();
  (document.getElementById('prac-ai-text') as HTMLInputElement | null)?.focus();
};

window.pracAiLevel = (id: string) => {
  const next = COACH_LEVELS.find((l) => l.id === id)?.id;
  if (!next || next === coachLevel) return;
  coachLevel = next;
  lessonIndex = 0;
  if (!aiLog.some((e) => e.role === 'me')) {
    aiLog = [];
    startCoachLesson();
    return;
  }
  renderAi();
};

window.pracAiNext = () => {
  const beats = lessonBeats(challenge.id, coachLevel);
  if (lessonIndex >= beats.length - 1) {
    aiLog.push({
      role: 'bot',
      text: 'Дальше — Play. Или «Поставить блоки», если хочешь готовую программу.',
    });
    renderAi();
    return;
  }
  lessonIndex += 1;
  const beat = beats[lessonIndex];
  if (!beat) return;
  aiLog.push({ role: 'bot', text: beat.say });
  renderAi();
  if (beat.highlight) pointAtBlock(beat.highlight);
  speak(beat.say);
};

window.pracAiPlace = () => {
  if (!workspace) return;
  const steps = challengeProgram(challenge.id);
  applyProgram(workspace, steps);
  aiLog.push({
    role: 'bot',
    text: 'Поставил блоки на холст. Посмотри цепочку и нажми Play.',
    steps,
    applied: true,
  });
  renderAi();
  statusText = 'Программа на холсте. Проверь блоки и нажми Play';
  statusKind = '';
  paintShell();
};

window.pracAiSend = () => {
  if (!aiLeft()) return;
  const input = document.getElementById('prac-ai-text') as HTMLInputElement | null;
  const question = (input?.value || '').trim();
  if (!question) return;
  if (input) input.value = '';
  void askAi(question);
};

window.pracAiMic = async () => {
  if (aiBusy || aiListening || !aiLeft()) return;
  if (!micSupported()) {
    aiLog.push({
      role: 'bot',
      text: 'Микрофон тут не работает — напиши вопрос текстом, я всё равно помогу.',
    });
    renderAi();
    return;
  }
  stopSpeaking();
  aiListening = true;
  renderAi();
  const heard = await listenOnce();
  aiListening = false;
  renderAi();
  if (heard) void askAi(heard);
  else {
    aiLog.push({ role: 'bot', text: 'Не расслышал. Скажи ещё раз или напиши текстом.' });
    renderAi();
  }
};

window.pracAiApply = (index: number) => {
  const entry = aiLog[index];
  if (!entry?.steps?.length || !workspace) return;
  applyProgram(workspace, entry.steps);
  entry.applied = true;
  renderAi();
  statusText = 'Помощник собрал программу. Проверь блоки и нажми Play';
  statusKind = '';
  paintShell();
};

window.pracPalette = () => {
  setPalette(!paletteOpen);
  statusText = paletteOpen
    ? 'Палитра открыта — тяни блоки на программу'
    : 'Блоки спрятаны. Потяни шторку или нажми кружок категории';
  statusKind = '';
  paintShell();
};

window.pracCat = (id: string) => {
  const cat = CAT_RAIL.find((c) => c.id === id);
  if (!cat) return;
  activeCat = id;
  paintShell();
  if (!cat.live) {
    statusText = `«${cat.name}» — позже. Сейчас: Движение и События.`;
    statusKind = '';
    paintShell();
    return;
  }
  if (!paletteOpen) setPalette(true);
  showFlyout(id);
  statusText = 'Перетащи блок из палитры на программу и соедини с другими';
  statusKind = '';
  paintShell();
};

window.pracPick = (id: string) => {
  if (busy) return;
  if (!isChallengeUnlocked(id)) return;
  autosaveEnabled = false;
  teardownMount();
  challenge = challengeById(id);
  world = new SpikeWorld(challenge);
  statusText = 'Перетащи блоки из палитры под жёлтый старт → Play';
  statusKind = '';
  activeCat = 'motion';
  paletteOpen = true;
  aiLog = [];
  aiHistory = [];
  lessonIndex = 0;
  const screen = document.querySelector('.screen-practice');
  if (screen) screen.innerHTML = bodyHtml();
  mountWorkspace();
  autosaveEnabled = true;
};

window.pracReset = () => {
  if (busy) return;
  hideResult();
  world.reset(challenge);
  scene?.applyChallenge(challenge);
  scene?.sync(world.state, 0);
  statusText = 'Робот на старте. Программу не трогали.';
  statusKind = '';
  paintShell();
};

window.pracResultRetry = () => {
  if (busy) return;
  window.pracReset?.();
};

window.pracResultNext = () => {
  if (busy) return;
  if (!readCleared().has(challenge.id)) return;
  const next = nextChallenge();
  if (next) {
    window.pracPick?.(next.id);
    return;
  }
  window.pracBack?.();
};

window.pracResultList = () => {
  const el = document.getElementById('prac-result');
  if (el?.classList.contains('map')) hideMap();
  else showMap();
};

window.pracResultChoose = (id: string) => {
  if (busy) return;
  if (!isChallengeUnlocked(id)) return;
  if (id === challenge.id) {
    window.pracReset?.();
    return;
  }
  window.pracPick?.(id);
};

window.pracRun = async () => {
  if (busy || !workspace) return;
  busy = true;
  hideResult();
  statusText = 'Выполняется программа…';
  statusKind = '';
  world.reset(challenge);
  scene?.applyChallenge(challenge);
  scene?.sync(world.state, 0);
  paintShell();
  try {
    const result = await runSpikeProgram(workspace, world, {
      timeLimitMs: challenge.timeLimitMs,
      onHighlight: (id) => {
        try {
          workspace?.highlightBlock(id || '');
        } catch {
          /* ignore */
        }
      },
    });
    if (result === 'empty') {
      statusText = 'Добавь блоки под жёлтый старт';
      statusKind = 'err';
    } else if (result === 'win' || world.state.won) {
      statusText = 'Задание выполнено! Можно открыть тетрадь';
      statusKind = 'ok';
      showResult('win', localized(challenge.title, lang()));
    } else if (result === 'fail' || world.state.failed) {
      statusText =
        world.state.message === 'timeout'
          ? 'Время вышло — упрости программу'
          : 'Столкновение — измени маршрут';
      statusKind = 'err';
      showResult('fail', statusText);
    } else if (result === 'error') {
      statusText = 'Ошибка в программе — проверь блоки';
      statusKind = 'err';
    } else if (result !== 'stop') {
      statusText = world.state.won
        ? 'Задание выполнено!'
        : 'Программа завершена. Робот не в зоне — попробуй ещё';
      statusKind = world.state.won ? 'ok' : 'err';
      if (world.state.won) showResult('win', localized(challenge.title, lang()));
      else showResult('fail', statusText);
    }
  } finally {
    busy = false;
    world.startIdleLoop();
    paintShell();
  }
};

window.pracBack = () => {
  location.href = '/app/journey.html';
};

window.pracWorkbook = () => {
  const q = new URLSearchParams({
    lesson: lessonId,
    track: trackId,
    ch: chapterId,
    title: lessonTitle,
  });
  location.href = `/app/workbook.html?${q.toString()}`;
};
