import { mountAppPage, initPwa } from '@/app/app-engine';
import {
  fetchSession,
  loadWorkbookRef,
  openLessonSession,
  saveLessonProgress,
  storeParticipantSession,
  storeWorkbookRef,
  type SessionState,
  type WorkbookRef,
} from '@/core/lms';
import { ensureCrm } from '@/crm/migrate';
import { CrmStore } from '@/crm/store';

declare global {
  interface Window {
    cjWorkbookComplete?: () => void;
    cjWorkbookBack?: () => void;
    S?: {
      user?: { name?: string; role?: string; studentId?: string };
      crm?: { workbooks?: Record<string, unknown>; students?: Array<Record<string, unknown>> };
    };
    completeLesson?: (t: string, c: string, l: string) => void;
    toast?: (msg: string) => void;
    save?: () => void;
    flushCloudSave?: () => Promise<boolean>;
  }
}

const params = new URLSearchParams(location.search);
const stored = loadWorkbookRef();

const ref: WorkbookRef = {
  trackId: params.get('track') || stored?.trackId || 'fund',
  chapterId: params.get('ch') || stored?.chapterId || '',
  lessonId: params.get('lesson') || stored?.lessonId || '',
  title: stored?.title || params.get('title') || 'Урок',
  link: stored?.link,
  sessionId: stored?.sessionId,
  participantToken: stored?.participantToken,
};

let session: SessionState | null = null;
let loadError = '';
const answers: Record<string, string> = {};

function plainTitle(v: unknown): string {
  if (!v) return 'Урок';
  if (typeof v === 'string') return v;
  if (typeof v === 'object' && v) {
    const o = v as Record<string, string>;
    return o.ru || o.en || o.kk || 'Урок';
  }
  return String(v);
}

function interactiveBlocks(s: SessionState) {
  return (s.blocks || []).filter((b) => b.type === 'input_text' || b.type === 'input_select');
}

function progressStats(s: SessionState | null): { answered: number; total: number; percent: number } {
  if (!s) return { answered: 0, total: 0, percent: 0 };
  const interactive = interactiveBlocks(s);
  const total = interactive.length || (s.blocks || []).length || 1;
  let answered = 0;
  if (interactive.length) {
    answered = interactive.filter((b) => String(answers[b.id] || '').trim().length > 0).length;
  } else {
    answered = (s.blocks || []).length ? Math.min(1, Object.keys(answers).length) : 0;
  }
  const percent = Math.round((answered / total) * 100);
  return { answered, total, percent };
}

function linkedCrmStudent(): Record<string, unknown> | null {
  try {
    ensureCrm(window.S);
    const code = window.S?.user?.studentId;
    if (code) {
      const byCode = (window.S?.crm?.students || []).find(
        (s) => s.studentId === code || s.id === code,
      );
      if (byCode) return byCode;
    }
    const name = String(window.S?.user?.name || '').trim().toLowerCase();
    if (!name) return null;
    return (
      (window.S?.crm?.students || []).find((s) => {
        const full = `${s.firstName || ''} ${s.lastName || ''}`.trim().toLowerCase();
        return full === name || String(s.firstName || '').toLowerCase() === name;
      }) || null
    );
  } catch {
    return null;
  }
}

function persistProgress(done = false): void {
  if (!session || !ref.lessonId) return;
  const stats = progressStats(session);
  const student = linkedCrmStudent();
  if (student) {
    CrmStore.recordStudentLmsProgress(student, ref.lessonId, {
      percent: done ? 100 : stats.percent,
      answered: done ? stats.total : stats.answered,
      total: stats.total,
      done,
      sessionId: ref.sessionId || null,
      title: session.title || ref.title,
    });
    try {
      window.save?.();
    } catch {
      /* ignore */
    }
  }
  void saveLessonProgress({
    lessonId: ref.lessonId,
    studentKey:
      String((student && (student.studentId || student.id)) || window.S?.user?.name || 'guest'),
    percent: done ? 100 : stats.percent,
    answered: done ? stats.total : stats.answered,
    total: stats.total,
    done,
    name: String(window.S?.user?.name || 'Ученик'),
  }).catch(() => {
    /* demo optional */
  });
}

function renderBlocks(s: SessionState): string {
  return (s.blocks || [])
    .map((b) => {
      const focus = b.id === s.focusedBlockId ? ' focus' : '';
      let body = b.body ? `<p>${escapeHtml(b.body)}</p>` : '';
      if (b.type === 'input_text') {
        body += `<textarea rows="3" placeholder="Ваш ответ…" data-block="${escapeHtml(b.id)}">${escapeHtml(answers[b.id] || '')}</textarea>`;
      }
      if (b.type === 'input_select') {
        const opts = (b.options || [])
          .map((o) => {
            const sel = answers[b.id] === o ? ' selected' : '';
            return `<option value="${escapeHtml(o)}"${sel}>${escapeHtml(o)}</option>`;
          })
          .join('');
        body += `<select data-block="${escapeHtml(b.id)}"><option value="">Выберите…</option>${opts}</select>`;
      }
      return `<div class="wb-block${focus}"><h3>${escapeHtml(b.title)}</h3>${body}</div>`;
    })
    .join('');
}

function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function bodyHtml(): string {
  if (loadError) {
    return `<div class="wb-wrap">
      <div class="wb-hero"><h1>Тетрадь недоступна</h1><p>${escapeHtml(loadError)}</p></div>
      <div class="wb-actions">
        <button type="button" class="btn" onclick="window.cjWorkbookBack&&window.cjWorkbookBack()">← На Путь</button>
      </div>
    </div>`;
  }
  if (!session) {
    return `<div class="wb-wrap"><div class="wb-hero"><h1>Открываем тетрадь…</h1><p>${escapeHtml(ref.title)}</p></div></div>`;
  }
  const stats = progressStats(session);
  const materials = session.link || ref.link
    ? `<a class="btn outline" href="${escapeHtml(session.link || ref.link || '#')}" target="_blank" rel="noopener">📚 Материалы урока</a>`
    : '';
  return `<div class="wb-wrap">
    <div class="wb-hero">
      <h1>${escapeHtml(session.title || ref.title)}</h1>
      <p>Live-тетрадь урока на Пути</p>
      <div class="wb-meta">
        <span class="wb-chip">● live</span>
        <span class="wb-chip">код ${escapeHtml(session.code || '—')}</span>
        <span class="wb-chip">прогресс ${stats.percent}%</span>
      </div>
      <div class="wb-progress" aria-label="Прогресс урока">
        <div class="wb-progress-fill" style="width:${stats.percent}%"></div>
      </div>
      <div class="wb-progress-meta">${stats.answered} / ${stats.total} заданий · ${stats.percent}%</div>
    </div>
    ${renderBlocks(session)}
    <div class="wb-actions">
      ${materials}
      <button type="button" class="btn" onclick="window.cjWorkbookComplete&&window.cjWorkbookComplete()">✓ Отметить пройденным · +10</button>
      <button type="button" class="btn outline" onclick="window.cjWorkbookBack&&window.cjWorkbookBack()">← Назад на Путь</button>
    </div>
  </div>`;
}

function bindInputs(): void {
  const screen = document.querySelector('.screen-workbook');
  if (!screen) return;
  screen.querySelectorAll('[data-block]').forEach((el) => {
    const id = el.getAttribute('data-block');
    if (!id) return;
    const handler = () => {
      const val = 'value' in el ? String((el as HTMLInputElement).value || '') : '';
      answers[id] = val;
      updateProgressUi();
      persistProgress(false);
    };
    el.addEventListener('input', handler);
    el.addEventListener('change', handler);
  });
}

function updateProgressUi(): void {
  if (!session) return;
  const stats = progressStats(session);
  const fill = document.querySelector('.wb-progress-fill') as HTMLElement | null;
  const meta = document.querySelector('.wb-progress-meta');
  const chip = Array.from(document.querySelectorAll('.wb-chip')).find((c) =>
    (c.textContent || '').includes('прогресс'),
  );
  if (fill) fill.style.width = `${stats.percent}%`;
  if (meta) meta.textContent = `${stats.answered} / ${stats.total} заданий · ${stats.percent}%`;
  if (chip) chip.textContent = `прогресс ${stats.percent}%`;
}

function paint() {
  const screen = document.querySelector('.screen-workbook');
  if (screen) {
    screen.innerHTML = bodyHtml();
    bindInputs();
  }
}

mountAppPage({ route: 'workbook', screenClass: 'workbook' });
initPwa();

function whenWorkbookMounted(fn: () => void): void {
  const ready = () => !!document.querySelector('.screen-workbook');
  if (ready()) {
    fn();
    return;
  }
  const started = Date.now();
  const iv = setInterval(() => {
    if (ready()) {
      clearInterval(iv);
      fn();
    } else if (Date.now() - started > 12000) {
      clearInterval(iv);
      loadError = 'Не удалось открыть экран тетради.';
      const screen = document.querySelector('.screen');
      if (screen) screen.innerHTML = bodyHtml();
    }
  }, 40);
}

whenWorkbookMounted(() => {
  try {
    const g = window as Window & {
      S?: {
        tracks?: Array<{
          id: string;
          chapters?: Array<{
            id: string;
            lessons?: Array<{ id: string; title?: unknown; link?: string }>;
          }>;
        }>;
      };
    };
    const tr = g.S?.tracks?.find((t) => t.id === ref.trackId);
    const ch = tr?.chapters?.find((c) => c.id === ref.chapterId);
    const lesson = ch?.lessons?.find((l) => l.id === ref.lessonId);
    if (lesson) {
      ref.title = plainTitle(lesson.title);
      ref.link = lesson.link || ref.link;
    }
  } catch {
    /* ignore */
  }
  paint();
  void boot();
});

async function boot() {
  const name =
    (window.S && window.S.user && window.S.user.name) ||
    localStorage.getItem('cj_display_name') ||
    'Ученик';
  if (!ref.lessonId) {
    loadError = 'Урок не выбран. Откройте урок с Пути.';
    paint();
    return;
  }
  try {
    let blocks: SessionState['blocks'] | undefined;
    let title = ref.title;
    try {
      ensureCrm(window.S);
      const wb = CrmStore.workbook(ref.lessonId);
      if (wb?.blocks?.length) {
        blocks = wb.blocks;
        if (wb.title) title = wb.title;
      }
    } catch {
      /* ignore local CRM lookup */
    }
    const joined = await openLessonSession({
      lessonId: ref.lessonId,
      title,
      name,
      link: ref.link,
      blocks,
    });
    storeParticipantSession(joined);
    ref.sessionId = joined.sessionId;
    ref.participantToken = joined.participantToken;
    storeWorkbookRef(ref);
    session = await fetchSession(joined.sessionId);
    paint();
  } catch {
    loadError =
      'Не удалось открыть LMS. Запустите demo: node scripts/lms-local-demo.mjs';
    paint();
  }
}

window.cjWorkbookBack = () => {
  persistProgress(false);
  location.href = '/app/journey.html';
};

window.cjWorkbookComplete = () => {
  persistProgress(true);
  if (ref.trackId && ref.chapterId && ref.lessonId && typeof window.completeLesson === 'function') {
    window.completeLesson(ref.trackId, ref.chapterId, ref.lessonId);
  } else {
    window.toast?.('✓ Урок отмечен');
  }
  void window.flushCloudSave?.();
  setTimeout(() => {
    location.href = '/app/journey.html';
  }, 400);
};
