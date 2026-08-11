import { mountAppPage, initPwa } from '@/app/app-engine';
import { fetchLessonWorkbook, saveLessonWorkbook } from '@/core/lms';
import {
  defaultWorkbook,
  normalizeWorkbook,
  uid,
  type WorkbookBlock,
  type WorkbookDoc,
} from '@/core/workbook';
import { ensureCrm } from '@/crm/migrate';
import { CrmStore } from '@/crm/store';

declare global {
  interface Window {
    S?: {
      user?: { role?: string; name?: string };
      crm?: { workbooks?: Record<string, WorkbookDoc> };
    };
    save?: () => void;
    flushCloudSave?: () => Promise<boolean>;
    toast?: (msg: string) => void;
    wbeAdd?: (type: WorkbookBlock['type']) => void;
    wbeMove?: (id: string, dir: -1 | 1) => void;
    wbeRemove?: (id: string) => void;
    wbeSave?: () => void;
    wbePreview?: () => void;
    wbeBack?: () => void;
    wbeUpdate?: (id: string, field: string, value: string) => void;
    wbeUpdateOptions?: (id: string, value: string) => void;
    wbeSetTitle?: (value: string) => void;
  }
}

const params = new URLSearchParams(location.search);
const lessonId = params.get('lesson') || '';

let doc: WorkbookDoc = defaultWorkbook(lessonId || 'new', 'Урок');
let statusMsg = '';
let statusKind: 'ok' | 'err' | '' = '';
let saving = false;

function isStaff(): boolean {
  const role = window.S?.user?.role;
  return role === 'teacher' || role === 'admin';
}

function esc(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function typeLabel(type: WorkbookBlock['type']): string {
  if (type === 'input_text') return 'Ответ';
  if (type === 'input_select') return 'Выбор';
  return 'Текст';
}

function typeClass(type: WorkbookBlock['type']): string {
  if (type === 'input_text') return 'input';
  if (type === 'input_select') return 'select';
  return '';
}

function renderBlock(b: WorkbookBlock, index: number): string {
  const optionsVal = (b.options || []).join('\n');
  return `<article class="wbe-block" data-id="${esc(b.id)}">
    <div class="wbe-block-top">
      <span class="wbe-type ${typeClass(b.type)}">${index + 1}. ${typeLabel(b.type)}</span>
      <div class="wbe-block-tools">
        <button type="button" class="wbe-icon" title="Вверх" onclick="window.wbeMove&&window.wbeMove('${b.id}',-1)">↑</button>
        <button type="button" class="wbe-icon" title="Вниз" onclick="window.wbeMove&&window.wbeMove('${b.id}',1)">↓</button>
        <button type="button" class="wbe-icon danger" title="Удалить" onclick="window.wbeRemove&&window.wbeRemove('${b.id}')">×</button>
      </div>
    </div>
    <div class="wbe-field">
      <label>Заголовок блока</label>
      <input value="${esc(b.title)}" oninput="window.wbeUpdate&&window.wbeUpdate('${b.id}','title',this.value)">
    </div>
    ${
      b.type === 'input_select'
        ? `<div class="wbe-field">
      <label>Варианты (каждый с новой строки)</label>
      <textarea rows="3" oninput="window.wbeUpdateOptions&&window.wbeUpdateOptions('${b.id}',this.value)">${esc(optionsVal)}</textarea>
    </div>`
        : `<div class="wbe-field">
      <label>${b.type === 'input_text' ? 'Подсказка ученику' : 'Текст блока'}</label>
      <textarea rows="3" oninput="window.wbeUpdate&&window.wbeUpdate('${b.id}','body',this.value)">${esc(b.body || '')}</textarea>
    </div>`
    }
  </article>`;
}

function bodyHtml(): string {
  if (!isStaff()) {
    return `<div class="wbe">
      <div class="wbe-head">
        <h1>Доступ ограничен</h1>
        <p>Редактирование тетради доступно только учителю и администратору.</p>
        <div class="wbe-head-actions">
          <button type="button" class="btn outline" onclick="window.wbeBack&&window.wbeBack()">← Назад в Curriculum</button>
        </div>
      </div>
    </div>`;
  }

  if (!lessonId) {
    return `<div class="wbe">
      <div class="wbe-head">
        <h1>Урок не выбран</h1>
        <p>Откройте редактор из вкладки Curriculum у конкретного урока.</p>
        <div class="wbe-head-actions">
          <button type="button" class="btn outline" onclick="window.wbeBack&&window.wbeBack()">← Curriculum</button>
        </div>
      </div>
    </div>`;
  }

  const blocksHtml = doc.blocks.length
    ? doc.blocks.map((b, i) => renderBlock(b, i)).join('')
    : `<div class="wbe-empty">Пока нет блоков.<br>Добавьте текст, поле ответа или выбор.</div>`;

  return `<div class="wbe">
    <div class="wbe-head">
      <h1>Редактор тетради</h1>
      <p>Ученики увидят эти блоки, когда откроют урок на Пути. Изменения сохраняются в Curriculum и синхронизируются с LMS.</p>
      <div class="wbe-head-actions">
        <button type="button" class="btn" ${saving ? 'disabled' : ''} onclick="window.wbeSave&&window.wbeSave()">${saving ? 'Сохранение…' : 'Сохранить тетрадь'}</button>
        <button type="button" class="btn outline" onclick="window.wbePreview&&window.wbePreview()">Просмотр</button>
        <button type="button" class="btn outline" onclick="window.wbeBack&&window.wbeBack()">← Curriculum</button>
      </div>
      <div class="wbe-status ${statusKind}">${esc(statusMsg)}</div>
    </div>

    <div class="wbe-field">
      <label>Название тетради</label>
      <input value="${esc(doc.title)}" oninput="window.wbeSetTitle&&window.wbeSetTitle(this.value)">
      <div class="wbe-hint">Урок: ${esc(lessonId)}</div>
    </div>

    <div class="wbe-toolbar">
      <span class="muted">Добавить блок:</span>
      <button type="button" class="btn sm" onclick="window.wbeAdd&&window.wbeAdd('text')">Текст</button>
      <button type="button" class="btn sm" onclick="window.wbeAdd&&window.wbeAdd('input_text')">Ответ</button>
      <button type="button" class="btn sm" onclick="window.wbeAdd&&window.wbeAdd('input_select')">Выбор</button>
    </div>

    ${blocksHtml}
  </div>`;
}

function paint(): void {
  const screen = document.querySelector('.screen-workbook-editor');
  if (screen) screen.innerHTML = bodyHtml();
}

async function loadDoc(): Promise<void> {
  try {
    ensureCrm(window.S);
  } catch {
    /* ignore */
  }
  const lesson = CrmStore.curriculumLesson(lessonId);
  const title = lesson?.topic || 'Урок';
  let stored = CrmStore.workbook(lessonId);
  if (!stored?.blocks?.length) {
    try {
      const remote = await fetchLessonWorkbook(lessonId);
      if (remote?.blocks?.length) {
        stored = {
          lessonId,
          title: remote.title || title,
          blocks: remote.blocks as WorkbookBlock[],
          updatedAt: remote.updatedAt || new Date().toISOString(),
        };
        CrmStore.saveWorkbook(lessonId, stored);
      }
    } catch {
      /* LMS optional */
    }
  }
  doc = normalizeWorkbook(stored, lessonId, title);
}

mountAppPage({ route: 'workbook-editor', screenClass: 'workbook-editor' });
initPwa();

function whenReady(fn: () => void): void {
  const ok = () => !!document.querySelector('.screen-workbook-editor');
  if (ok()) {
    fn();
    return;
  }
  const t0 = Date.now();
  const iv = setInterval(() => {
    if (ok()) {
      clearInterval(iv);
      fn();
    } else if (Date.now() - t0 > 12000) clearInterval(iv);
  }, 40);
}

whenReady(() => {
  if (!isStaff()) {
    paint();
    return;
  }
  void loadDoc().then(() => paint());
});

window.wbeBack = () => {
  try {
    sessionStorage.setItem('cj_crm_tab', 'curriculum');
  } catch {
    /* ignore */
  }
  location.href = '/app/crm.html';
};

window.wbeSetTitle = (value: string) => {
  doc.title = value;
};

window.wbeUpdate = (id: string, field: string, value: string) => {
  const b = doc.blocks.find((x) => x.id === id);
  if (!b) return;
  if (field === 'title') b.title = value;
  if (field === 'body') b.body = value;
};

window.wbeUpdateOptions = (id: string, value: string) => {
  const b = doc.blocks.find((x) => x.id === id);
  if (!b) return;
  b.options = value
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
};

window.wbeAdd = (type: WorkbookBlock['type']) => {
  const block: WorkbookBlock = {
    id: uid(),
    type,
    title:
      type === 'input_text'
        ? 'Вопрос ученику'
        : type === 'input_select'
          ? 'Выберите вариант'
          : 'Новый блок',
    body: type === 'text' ? '' : 'Кратко ответьте здесь.',
  };
  if (type === 'input_select') block.options = ['Вариант 1', 'Вариант 2', 'Вариант 3'];
  doc.blocks.push(block);
  paint();
};

window.wbeMove = (id: string, dir: -1 | 1) => {
  const i = doc.blocks.findIndex((b) => b.id === id);
  if (i < 0) return;
  const j = i + dir;
  if (j < 0 || j >= doc.blocks.length) return;
  const tmp = doc.blocks[i];
  doc.blocks[i] = doc.blocks[j];
  doc.blocks[j] = tmp;
  paint();
};

window.wbeRemove = (id: string) => {
  if (doc.blocks.length <= 1) {
    statusMsg = 'В тетради должен остаться хотя бы один блок.';
    statusKind = 'err';
    paint();
    return;
  }
  doc.blocks = doc.blocks.filter((b) => b.id !== id);
  paint();
};

window.wbePreview = () => {
  try {
    sessionStorage.setItem(
      'cj-workbook-ref',
      JSON.stringify({
        trackId: 'fund',
        chapterId: '',
        lessonId,
        title: doc.title,
      }),
    );
  } catch {
    /* ignore */
  }
  location.href = `/app/workbook.html?lesson=${encodeURIComponent(lessonId)}&track=fund`;
};

window.wbeSave = async () => {
  if (saving) return;
  if (!doc.blocks.length) {
    statusMsg = 'Добавьте хотя бы один блок.';
    statusKind = 'err';
    paint();
    return;
  }
  for (const b of doc.blocks) {
    if (!String(b.title || '').trim()) {
      statusMsg = 'У каждого блока должен быть заголовок.';
      statusKind = 'err';
      paint();
      return;
    }
    if (b.type === 'input_select' && !(b.options || []).length) {
      statusMsg = 'У блока выбора нужны варианты.';
      statusKind = 'err';
      paint();
      return;
    }
  }

  saving = true;
  statusMsg = '';
  statusKind = '';
  paint();

  const payload = {
    lessonId,
    title: String(doc.title || '').trim() || 'Урок',
    blocks: doc.blocks.map((b) => ({
      id: b.id,
      type: b.type,
      title: String(b.title).trim(),
      body: b.body || '',
      ...(b.type === 'input_select' ? { options: b.options || [] } : {}),
    })),
    updatedAt: new Date().toISOString(),
  };

  try {
    ensureCrm(window.S);
    CrmStore.saveWorkbook(lessonId, payload);
    try {
      if (typeof window.flushCloudSave === 'function') await window.flushCloudSave();
      else window.save?.();
    } catch {
      /* ignore */
    }
    try {
      await saveLessonWorkbook(lessonId, {
        title: payload.title,
        blocks: payload.blocks,
      });
    } catch {
      // CJ state saved; LMS demo may be offline — still OK for Path via local workbooks
    }
    doc = normalizeWorkbook(payload, lessonId, payload.title);
    statusMsg = 'Тетрадь сохранена.';
    statusKind = 'ok';
    window.toast?.('✓ Тетрадь сохранена');
  } catch {
    statusMsg = 'Не удалось сохранить.';
    statusKind = 'err';
  } finally {
    saving = false;
    paint();
  }
};
