/**
 * Talks to the model through our own `/api/ai` proxy — the key lives on the
 * server, never in the page. Everything the model answers is validated here
 * before the editor is allowed to act on it.
 */

import { describeVocabulary, parseStep, type Step } from './assistant-blocks';
import { levelPrompt, type CoachLevel } from './assistant-coach';

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantContext {
  challengeTitle: string;
  challengeHint: string;
  challengeId: string;
  level: CoachLevel;
  /** Current program in words, from `describeWorkspace`. */
  program: string[];
}

export interface AssistantReply {
  say: string;
  highlight: string | null;
  program: Step[] | null;
  remaining: number;
  limit: number;
  used: number;
}

export type AssistantErrorCode =
  | 'no_key'
  | 'rate_limited'
  | 'daily_limit'
  | 'offline'
  | 'service'
  | 'bad_reply';

export class AssistantError extends Error {
  constructor(readonly code: AssistantErrorCode) {
    super(code);
    this.name = 'AssistantError';
  }
}

/** Kid-facing wording — never show HTTP codes or model names to a child. */
export function assistantErrorText(code: AssistantErrorCode): string {
  if (code === 'no_key')
    return 'Помощник пока не подключён: взрослому нужно добавить бесплатный ключ Groq в .env.local';
  if (code === 'daily_limit')
    return 'На сегодня 6 подсказок кончились. Завтра снова будут — а «Поставить блоки» работает всегда.';
  if (code === 'rate_limited') return 'Слишком много вопросов подряд. Подожди минутку!';
  if (code === 'bad_reply') return 'Я не понял сам себя. Спроси ещё раз, попроще?';
  if (code === 'service') return 'Помощник сейчас не отвечает. Попробуй ещё раз через минуту.';
  return 'Не получилось связаться с помощником. Проверь интернет.';
}

const AI_URL = '/api/ai';
const HISTORY_TURNS = 6;

function buildQuestion(question: string, ctx: AssistantContext): string {
  const program = ctx.program.length ? ctx.program.join('; ') : 'пусто';
  return [
    levelPrompt(ctx.level),
    `Задание (${ctx.challengeId}): ${ctx.challengeTitle}. ${ctx.challengeHint}`,
    `Программа сейчас: ${program}`,
    'Доступные блоки:',
    describeVocabulary(),
    `Вопрос ученика: ${question}`,
  ].join('\n');
}

function stripFence(text: string): string {
  return text
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim();
}

export function parseAssistantReply(text: string): AssistantReply {
  let raw: unknown;
  try {
    raw = JSON.parse(stripFence(text));
  } catch {
    throw new AssistantError('bad_reply');
  }
  const data = raw as { say?: unknown; highlight?: unknown; program?: unknown };
  const say = typeof data.say === 'string' ? data.say.trim() : '';
  if (!say) throw new AssistantError('bad_reply');

  const steps = Array.isArray(data.program)
    ? data.program.map(parseStep).filter((s): s is Step => s !== null)
    : [];

  return {
    say,
    highlight: typeof data.highlight === 'string' && data.highlight ? data.highlight : null,
    program: steps.length ? steps : null,
    remaining: 0,
    limit: 6,
    used: 0,
  };
}

export interface AssistantQuota {
  remaining: number;
  limit: number;
  used: number;
}

function quotaFrom(data: { remaining?: unknown; limit?: unknown; used?: unknown } | null): AssistantQuota {
  const limit = typeof data?.limit === 'number' ? data.limit : 6;
  const remaining = typeof data?.remaining === 'number' ? data.remaining : 0;
  const used = typeof data?.used === 'number' ? data.used : Math.max(0, limit - remaining);
  return { remaining, limit, used };
}

function studentWho(): string {
  const id = (window as Window & { S?: { user?: { studentId?: string } } }).S?.user?.studentId;
  return typeof id === 'string' ? id.trim().slice(0, 40) : '';
}

export async function fetchAssistantQuota(): Promise<AssistantQuota> {
  const who = studentWho();
  const url = who ? `${AI_URL}?who=${encodeURIComponent(who)}` : AI_URL;
  try {
    const res = await fetch(url);
    if (!res.ok) return { remaining: 0, limit: 6, used: 6 };
    return quotaFrom((await res.json().catch(() => null)) as AssistantQuota | null);
  } catch {
    return { remaining: 6, limit: 6, used: 0 };
  }
}

export async function askAssistant(
  question: string,
  ctx: AssistantContext,
  history: ChatTurn[] = [],
): Promise<AssistantReply> {
  const messages: ChatTurn[] = [
    ...history.slice(-HISTORY_TURNS),
    { role: 'user', content: buildQuestion(question, ctx) },
  ];

  let res: Response;
  try {
    res = await fetch(AI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, who: studentWho() }),
    });
  } catch {
    throw new AssistantError('offline');
  }

  const data = (await res.json().catch(() => null)) as {
    text?: string;
    error?: string;
    remaining?: number;
    limit?: number;
    used?: number;
  } | null;

  if (res.status === 503) throw new AssistantError('no_key');
  if (res.status === 429 && data?.error === 'daily_limit') throw new AssistantError('daily_limit');
  if (res.status === 429) throw new AssistantError('rate_limited');
  if (!res.ok) throw new AssistantError('service');
  if (!data?.text) throw new AssistantError('bad_reply');
  return { ...parseAssistantReply(data.text), ...quotaFrom(data) };
}
