/**
 * Champions Journey ↔ live LMS bridge.
 *
 * The live workbook stack lives under `/lms` (Next.js + NestJS + Postgres).
 * CJ opens join/teacher surfaces with the same green brand and deep-links.
 */

const DEFAULT_WEB = 'http://localhost:3000';
const DEFAULT_API = 'http://localhost:3001';

export function lmsWebBase(): string {
  const raw =
    (typeof import.meta !== 'undefined' &&
      (import.meta as ImportMeta & { env?: Record<string, string> }).env
        ?.VITE_LMS_WEB_URL) ||
    DEFAULT_WEB;
  return String(raw).replace(/\/$/, '');
}

export function lmsApiBase(): string {
  const raw =
    (typeof import.meta !== 'undefined' &&
      (import.meta as ImportMeta & { env?: Record<string, string> }).env
        ?.VITE_LMS_API_URL) ||
    DEFAULT_API;
  return String(raw).replace(/\/$/, '');
}

export function lmsLocale(lang: string): 'ru' | 'kk' | 'en' {
  if (lang === 'kk' || lang === 'en') return lang;
  return 'ru';
}

/** Student join surface on the LMS web app. */
export function lmsJoinUrl(lang = 'ru'): string {
  return `${lmsWebBase()}/${lmsLocale(lang)}/join`;
}

/** Teacher lessons dashboard (start / resume live). */
export function lmsTeacherLessonsUrl(lang = 'ru'): string {
  return `${lmsWebBase()}/${lmsLocale(lang)}/teacher/lessons`;
}

/** Live workbook for a session (after join). Optional token for cross-origin handoff from CJ. */
export function lmsLiveUrl(
  sessionId: string,
  lang = 'ru',
  participantToken?: string,
): string {
  const base = `${lmsWebBase()}/${lmsLocale(lang)}/live/${encodeURIComponent(sessionId)}`;
  if (!participantToken) return base;
  // Hash handoff: CJ (:5173) and LMS (:3000) do not share localStorage.
  return `${base}#cj_pt=${encodeURIComponent(participantToken)}`;
}

export type JoinSessionResult = {
  participantToken: string;
  sessionId: string;
  participantId: string;
  code?: string;
  title?: string;
  lessonId?: string;
};

/** Join a live session by 6-char code (public LMS API). */
export async function joinLiveSession(
  code: string,
  name: string,
): Promise<JoinSessionResult> {
  const res = await fetch(`${lmsApiBase()}/sessions/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code: code.trim().toUpperCase(),
      name: name.trim(),
    }),
  });
  if (!res.ok) {
    const err = new Error(`join_failed_${res.status}`);
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  return (await res.json()) as JoinSessionResult;
}

/** Open (or resume) a workbook session for a Journey Path lesson. */
export async function openLessonSession(opts: {
  lessonId: string;
  title: string;
  name: string;
  link?: string;
  blocks?: Array<{
    id: string;
    type: string;
    title: string;
    body?: string;
    options?: string[];
  }>;
}): Promise<JoinSessionResult> {
  const res = await fetch(`${lmsApiBase()}/sessions/open-lesson`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lessonId: opts.lessonId,
      title: opts.title,
      name: opts.name,
      link: opts.link || null,
      blocks: opts.blocks || null,
    }),
  });
  if (!res.ok) {
    const err = new Error(`open_lesson_failed_${res.status}`);
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  return (await res.json()) as JoinSessionResult;
}

export type WorkbookApiDoc = {
  lessonId: string;
  title: string;
  blocks: SessionState['blocks'];
  updatedAt?: string;
};

export async function fetchLessonWorkbook(lessonId: string): Promise<WorkbookApiDoc | null> {
  try {
    const res = await fetch(`${lmsApiBase()}/lessons/${encodeURIComponent(lessonId)}/workbook`);
    if (res.status === 404) return null;
    if (!res.ok) return null;
    return (await res.json()) as WorkbookApiDoc;
  } catch {
    return null;
  }
}

export async function saveLessonWorkbook(
  lessonId: string,
  doc: { title: string; blocks: SessionState['blocks'] },
): Promise<WorkbookApiDoc> {
  const res = await fetch(`${lmsApiBase()}/lessons/${encodeURIComponent(lessonId)}/workbook`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: doc.title,
      blocks: doc.blocks,
    }),
  });
  if (!res.ok) {
    const err = new Error(`save_workbook_${res.status}`);
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  return (await res.json()) as WorkbookApiDoc;
}

export type LessonProgressDoc = {
  lessonId: string;
  studentKey: string;
  percent: number;
  answered: number;
  total: number;
  done: boolean;
  name?: string;
  updatedAt?: string;
};

/** Persist per-student workbook progress in the LMS demo / API. */
export async function saveLessonProgress(data: {
  lessonId: string;
  studentKey: string;
  percent: number;
  answered: number;
  total: number;
  done?: boolean;
  name?: string;
}): Promise<LessonProgressDoc | null> {
  try {
    const res = await fetch(
      `${lmsApiBase()}/lessons/${encodeURIComponent(data.lessonId)}/progress`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentKey: data.studentKey,
          percent: data.percent,
          answered: data.answered,
          total: data.total,
          done: !!data.done,
          name: data.name || '',
        }),
      },
    );
    if (!res.ok) return null;
    return (await res.json()) as LessonProgressDoc;
  } catch {
    return null;
  }
}

export async function fetchStudentProgress(studentKey: string): Promise<LessonProgressDoc[]> {
  try {
    const res = await fetch(
      `${lmsApiBase()}/students/${encodeURIComponent(studentKey)}/progress`,
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { items?: LessonProgressDoc[] };
    return Array.isArray(data.items) ? data.items : [];
  } catch {
    return [];
  }
}

export type SessionState = {
  id: string;
  code: string;
  status: string;
  lessonId?: string;
  focusedBlockId?: string | null;
  title: string;
  blocks: Array<{
    id: string;
    type: string;
    title: string;
    body?: string;
    options?: string[];
  }>;
  link?: string | null;
};

export async function fetchSession(sessionId: string): Promise<SessionState> {
  const res = await fetch(`${lmsApiBase()}/sessions/${encodeURIComponent(sessionId)}`);
  if (!res.ok) throw new Error(`session_${res.status}`);
  return (await res.json()) as SessionState;
}

const PARTICIPANT_KEY = 'cj-lms-participant';
const WORKBOOK_REF_KEY = 'cj-workbook-ref';

export type WorkbookRef = {
  trackId: string;
  chapterId: string;
  lessonId: string;
  title: string;
  link?: string;
  sessionId?: string;
  participantToken?: string;
};

export function storeWorkbookRef(ref: WorkbookRef): void {
  try {
    sessionStorage.setItem(WORKBOOK_REF_KEY, JSON.stringify(ref));
  } catch {
    /* ignore */
  }
}

export function loadWorkbookRef(): WorkbookRef | null {
  try {
    const raw = sessionStorage.getItem(WORKBOOK_REF_KEY);
    return raw ? (JSON.parse(raw) as WorkbookRef) : null;
  } catch {
    return null;
  }
}

export function workbookUrl(ref?: Partial<WorkbookRef>): string {
  const q = new URLSearchParams();
  if (ref?.lessonId) q.set('lesson', ref.lessonId);
  if (ref?.trackId) q.set('track', ref.trackId);
  if (ref?.chapterId) q.set('ch', ref.chapterId);
  const qs = q.toString();
  return `/app/workbook.html${qs ? `?${qs}` : ''}`;
}

export function storeParticipantSession(result: JoinSessionResult): void {
  try {
    localStorage.setItem(PARTICIPANT_KEY, JSON.stringify(result));
    // LMS web auth store (zustand persist) — redirect into Next live room picks up token.
    const raw = localStorage.getItem('lms-auth');
    const prev = raw ? JSON.parse(raw) : {};
    const state = prev?.state && typeof prev.state === 'object' ? prev.state : {};
    localStorage.setItem(
      'lms-auth',
      JSON.stringify({
        ...prev,
        state: {
          ...state,
          participantToken: result.participantToken,
          sessionId: result.sessionId,
          accessToken: null,
          user: null,
        },
      }),
    );
  } catch {
    /* ignore quota / private mode */
  }
}

export function openExternal(url: string): void {
  window.location.href = url;
}
