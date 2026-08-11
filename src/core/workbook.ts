/**
 * LMS workbook helpers for curriculum lessons (teacher-editable).
 */

export type WorkbookBlock = {
  id: string;
  type: 'text' | 'input_text' | 'input_select';
  title: string;
  body?: string;
  options?: string[];
};

export type WorkbookDoc = {
  lessonId: string;
  title: string;
  blocks: WorkbookBlock[];
  updatedAt: string;
};

export function uid(prefix = 'b'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

/** Sensible starter workbook when a teacher opens the editor for the first time. */
export function defaultWorkbook(lessonId: string, title: string): WorkbookDoc {
  const t = title || 'Урок';
  return {
    lessonId,
    title: t,
    updatedAt: new Date().toISOString(),
    blocks: [
      {
        id: uid(),
        type: 'text',
        title: 'Цель занятия',
        body: `Выполните практику по теме «${t}».`,
      },
      {
        id: uid(),
        type: 'input_text',
        title: 'Что получилось?',
        body: 'Кратко опишите результат.',
      },
      {
        id: uid(),
        type: 'input_select',
        title: 'Сложность',
        options: ['Легко', 'Нормально', 'Сложно'],
      },
    ],
  };
}

export function normalizeWorkbook(
  raw: Partial<WorkbookDoc> | null | undefined,
  lessonId: string,
  title: string,
): WorkbookDoc {
  if (!raw || !Array.isArray(raw.blocks) || !raw.blocks.length) {
    return defaultWorkbook(lessonId, title);
  }
  const blocks = raw.blocks
    .map((b, i) => {
      if (!b || typeof b !== 'object') return null;
      const type = b.type === 'input_text' || b.type === 'input_select' ? b.type : 'text';
      const block: WorkbookBlock = {
        id: String(b.id || uid()),
        type,
        title: String(b.title || `Блок ${i + 1}`).trim() || `Блок ${i + 1}`,
        body: b.body != null ? String(b.body) : '',
      };
      if (type === 'input_select') {
        const opts = Array.isArray(b.options)
          ? b.options.map((o) => String(o).trim()).filter(Boolean)
          : [];
        block.options = opts.length ? opts : ['Вариант 1', 'Вариант 2'];
      }
      return block;
    })
    .filter(Boolean) as WorkbookBlock[];

  return {
    lessonId,
    title: String(raw.title || title || 'Урок').trim() || title || 'Урок',
    blocks: blocks.length ? blocks : defaultWorkbook(lessonId, title).blocks,
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}

export function workbookEditorUrl(lessonId: string): string {
  return `/app/workbook-editor.html?lesson=${encodeURIComponent(lessonId)}`;
}
