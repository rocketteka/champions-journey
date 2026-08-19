/**
 * Chat proxy for the practice assistant.
 *
 * The model key must never reach the browser, so the Vite dev server and the
 * Cloud Run entrypoint mount this one handler instead of calling the model from
 * the page. Groq is the default (free key at console.groq.com); xAI Grok is still
 * available by changing the three env vars.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const DEFAULT_BASE_URL = 'https://api.groq.com/openai/v1';
const DEFAULT_MODEL = 'openai/gpt-oss-120b';
const DEFAULT_DAILY_LIMIT = 6;

/** Cost and abuse guards: a hint is short, so nothing here needs to be generous. */
const MAX_BODY_BYTES = 12 * 1024;
const MAX_TURNS = 10;
const MAX_TURN_CHARS = 900;
/**
 * Reasoning models spend part of this budget thinking before the JSON starts, so
 * 500 was not enough: the answer got cut and Groq rejected it as invalid JSON.
 */
const MAX_OUTPUT_TOKENS = 900;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_CALLS = 20;
const WHO_MAX = 40;

/** Exported so prompt experiments and checks test the exact text we ship. */
export const SYSTEM_PROMPT = [
  'Ты — терпеливый наставник для детей 8–12 лет, которые никогда не программировали.',
  'Симулятор LEGO SPIKE Prime: слева цветные кружки-ящики с блоками, в центре программа, справа робот, Play — жёлтая кнопка.',
  'Отвечай по-русски, коротко: 1–3 предложения, без терминов и без markdown.',
  'Веди за руку: назови кружок, какой блок перетащить под жёлтый «когда запускается программа», что нажать.',
  'Один шаг за раз. Сначала скажи, что делать, потом можно спросить «сделал?». Не загадывай загадки новичку.',
  'Подсвети через "highlight" ровно один блок — тот, который сейчас перетаскивать.',
  'Ты можешь использовать ТОЛЬКО блоки из списка «Доступные блоки». Не выдумывай новые.',
  'Если ученик просит невозможное, честно скажи, чего пока нет, и предложи ближайшее.',
  'В "say" запрещены названия блоков и коды полей: spike_move, DIR, STEER, AMOUNT, UNIT, PCT, fwd, rot.',
  'Говори словами: «руль», «вперёд», «назад», «оборот», «сантиметр», «скорость», «по часовой».',
  'Отвечай строго одним JSON-объектом без пояснений вокруг:',
  '{"say": "что сказать вслух", "highlight": "тип блока или null", "program": [{"block": "тип", "fields": {"ПОЛЕ": "значение"}}] или null}',
  'Готовую программу в "program" заполняй ТОЛЬКО если ученик явно просит собрать, сделать,',
  'построить, поставить блоки или исправить программу. Тогда дай шаги целиком.',
  'Если ученик назвал число или единицу, поставь ровно их.',
  'Если ученик просто спрашивает — "program": null.',
  'Отвечай на вопрос ученика, не на текст задания.',
  'Пример формата (не копируй значения): {"say":"...","highlight":"spike_move","program":null}',
].join(' ');

/** Reads config without ever logging or returning the key itself. */
export function readAiConfig(env = process.env) {
  return {
    key: env.GROQ_API_KEY || env.AI_API_KEY || env.XAI_API_KEY || '',
    baseUrl: String(env.AI_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, ''),
    model: env.AI_MODEL || DEFAULT_MODEL,
    dailyLimit: Math.max(0, Number(env.AI_DAILY_LIMIT) || DEFAULT_DAILY_LIMIT),
    // Only Groq's gpt-oss family takes this. 'low' sometimes answered «8 оборотов»
    // when the child asked for 3, so the extra thinking is worth its tokens.
    reasoningEffort:
      env.AI_REASONING_EFFORT ||
      (String(env.AI_MODEL || DEFAULT_MODEL).includes('gpt-oss') ? 'medium' : ''),
  };
}

/** Calendar day in UTC+5 (Kazakhstan) — midnight there, not UTC. */
export function astanaDay(now = Date.now()) {
  return new Date(now + 5 * 3600_000).toISOString().slice(0, 10);
}

export function cleanWho(raw) {
  const who = String(raw || '')
    .trim()
    .slice(0, WHO_MAX);
  return /^[A-Za-z0-9_-]+$/.test(who) ? who : '';
}

function quotaStore(filePath) {
  let data = {};
  try {
    data = JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    data = {};
  }
  return {
    get(key) {
      return Number(data[key]) || 0;
    },
    set(key, value) {
      data[key] = value;
      persist(filePath, data);
    },
  };
}

function persist(filePath, data) {
  try {
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, JSON.stringify(data));
  } catch {
    /* in-memory still counts for this process */
  }
}

const calls = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const seen = (calls.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  seen.push(now);
  calls.set(ip, seen);
  return seen.length > RATE_MAX_CALLS;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** Only the two roles we send, trimmed to keep the bill small. */
function cleanTurns(input) {
  if (!Array.isArray(input)) return null;
  const turns = [];
  for (const turn of input.slice(-MAX_TURNS)) {
    const role = turn?.role === 'assistant' ? 'assistant' : 'user';
    const content = typeof turn?.content === 'string' ? turn.content.trim() : '';
    if (!content) continue;
    turns.push({ role, content: content.slice(0, MAX_TURN_CHARS) });
  }
  return turns.length ? turns : null;
}

/** Some error shapes echo the key back; never let it reach a log file. */
function redact(text) {
  return String(text || '')
    .replace(/\b(gsk|xai|sk)-[A-Za-z0-9_-]{8,}/g, '$1-***')
    .slice(0, 400);
}

function queryWho(req) {
  try {
    const host = req.headers?.host || 'localhost';
    const url = new URL(req.url || '/', `http://${host}`);
    return cleanWho(url.searchParams.get('who'));
  } catch {
    return '';
  }
}

export function createAiHandler(env = process.env, opts = {}) {
  const config = readAiConfig(env);
  const today = opts.today || astanaDay;
  const quota =
    opts.quota || quotaStore(env.AI_QUOTA_FILE || new URL('../.data/ai-quota.json', import.meta.url).pathname);

  function snapshot(who) {
    const used = quota.get(`${who}:${today()}`) || 0;
    return {
      used,
      remaining: Math.max(0, config.dailyLimit - used),
      limit: config.dailyLimit,
    };
  }

  return async function handleAi(req, res) {
    const ip = req.socket?.remoteAddress || 'unknown';

    if (req.method === 'GET') {
      sendJson(res, 200, snapshot(queryWho(req) || ip));
      return;
    }
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method_not_allowed' });
      return;
    }
    if (!config.key) {
      sendJson(res, 503, { error: 'no_key' });
      return;
    }
    if (rateLimited(ip)) {
      sendJson(res, 429, { error: 'rate_limited' });
      return;
    }

    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch (err) {
      sendJson(res, err?.message === 'too_large' ? 413 : 400, { error: 'bad_request' });
      return;
    }

    const turns = cleanTurns(body?.messages);
    if (!turns) {
      sendJson(res, 400, { error: 'bad_request' });
      return;
    }

    const who = cleanWho(body?.who) || queryWho(req) || ip;
    const slot = `${who}:${today()}`;
    const used = quota.get(slot) || 0;
    if (used >= config.dailyLimit) {
      sendJson(res, 429, { error: 'daily_limit', ...snapshot(who) });
      return;
    }

    try {
      const upstream = await fetch(`${config.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: config.model,
          temperature: 0.3,
          max_tokens: MAX_OUTPUT_TOKENS,
          response_format: { type: 'json_object' },
          ...(config.reasoningEffort ? { reasoning_effort: config.reasoningEffort } : {}),
          messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...turns],
        }),
      });

      if (!upstream.ok) {
        // The child only sees "помощник не отвечает", so the real cause (a retired
        // model name, a dead key) has to be readable in the server log.
        console.error(
          `[ai] upstream ${upstream.status} model=${config.model}: ${redact(await upstream.text())}`,
        );
        // The free tier throttles by the minute; that is a "wait a bit", not a fault.
        if (upstream.status === 429) {
          sendJson(res, 429, { error: 'rate_limited', ...snapshot(who) });
          return;
        }
        sendJson(res, 502, { error: 'upstream', status: upstream.status });
        return;
      }

      const data = await upstream.json();
      quota.set(slot, used + 1);
      const after = snapshot(who);
      sendJson(res, 200, {
        text: data?.choices?.[0]?.message?.content ?? '',
        usage: data?.usage ?? null,
        model: config.model,
        ...after,
      });
    } catch (err) {
      console.error('[ai] request failed:', err?.message || err);
      sendJson(res, 502, { error: 'upstream' });
    }
  };
}
