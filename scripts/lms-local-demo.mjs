#!/usr/bin/env node
/**
 * Local LMS demo stack for Champions Journey (no Docker required).
 * Serves per-journey-lesson workbooks so Path nodes (e.g. «Сборка робота») open a real session.
 */
import http from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB_PORT = Number(process.env.LMS_WEB_PORT || 3000);
const API_PORT = Number(process.env.LMS_API_PORT || 3001);
const __dir = dirname(fileURLToPath(import.meta.url));
const STORE_PATH = join(__dir, '.lms-workbooks.json');
const PROGRESS_PATH = join(__dir, '.lms-progress.json');

/** @type {Map<string, any>} */
const sessions = new Map();
/** @type {Map<string, any>} */
const byCode = new Map();
/** @type {Map<string, string>} lessonId -> live sessionId */
const liveByLesson = new Map();

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeCode() {
  let code = '';
  const buf = randomBytes(6);
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[buf[i] % CODE_ALPHABET.length];
  return code;
}

function loadOverrides() {
  try {
    if (!existsSync(STORE_PATH)) return {};
    return JSON.parse(readFileSync(STORE_PATH, 'utf8')) || {};
  } catch {
    return {};
  }
}

function saveOverrides(map) {
  try {
    writeFileSync(STORE_PATH, JSON.stringify(map, null, 2), 'utf8');
  } catch (err) {
    console.error('[lms-demo] persist failed', err);
  }
}

function loadProgressStore() {
  try {
    if (!existsSync(PROGRESS_PATH)) return {};
    return JSON.parse(readFileSync(PROGRESS_PATH, 'utf8')) || {};
  } catch {
    return {};
  }
}

function saveProgressStore(map) {
  try {
    writeFileSync(PROGRESS_PATH, JSON.stringify(map, null, 2), 'utf8');
  } catch (err) {
    console.error('[lms-demo] progress persist failed', err);
  }
}

function progressKey(studentKey, lessonId) {
  return `${String(studentKey || 'guest').trim()}::${String(lessonId || '').trim()}`;
}

function putStudentProgress(lessonId, body) {
  const studentKey = String(body.studentKey || body.name || 'guest').trim() || 'guest';
  const store = loadProgressStore();
  const key = progressKey(studentKey, lessonId);
  const doc = {
    lessonId,
    studentKey,
    name: String(body.name || ''),
    percent: Math.max(0, Math.min(100, Math.round(Number(body.percent) || 0))),
    answered: Math.max(0, Math.round(Number(body.answered) || 0)),
    total: Math.max(0, Math.round(Number(body.total) || 0)),
    done: !!(body.done || Number(body.percent) >= 100),
    updatedAt: new Date().toISOString(),
  };
  store[key] = doc;
  saveProgressStore(store);
  return doc;
}

function listStudentProgress(studentKey) {
  const store = loadProgressStore();
  return Object.values(store).filter((d) => d && String(d.studentKey) === String(studentKey));
}

/** Journey lesson workbooks keyed by default Path lesson ids. */
const LESSON_BOOKS = {
  w1l1: {
    title: 'Введение в робототехнику',
    blocks: [
      { id: 'b1', type: 'text', title: 'Цель', body: 'Познакомьтесь с робототехникой: что такое робот, датчики и приводы.' },
      { id: 'b2', type: 'input_text', title: 'Что такое робот?', body: 'Напишите определение своими словами.' },
      { id: 'b3', type: 'input_select', title: 'Где вы видели роботов?', options: ['Дома', 'В школе', 'На соревнованиях', 'В видео'] },
      { id: 'b4', type: 'text', title: 'Материалы', body: 'Откройте Canva-материалы урока, если тренер прикрепил ссылку.' },
    ],
  },
  w1l2: {
    title: 'Сборка робота',
    blocks: [
      { id: 'b1', type: 'text', title: 'Цель занятия', body: 'Соберите базовую платформу робота по инструкции и проверьте крепления.' },
      { id: 'b2', type: 'input_text', title: 'Какие детали вы использовали?', body: 'Перечислите основные элементы сборки.' },
      { id: 'b3', type: 'input_select', title: 'Сборка прошла…', options: ['Легко', 'С подсказкой', 'Были трудности'] },
      { id: 'b4', type: 'input_text', title: 'Фото / заметка', body: 'Кратко опишите результат сборки (что получилось).' },
      { id: 'b5', type: 'text', title: 'Проверка', body: 'Колёса крутятся свободно? Кабели не мешают ходовой?' },
    ],
  },
  w1l3: {
    title: 'Движение',
    blocks: [
      { id: 'b1', type: 'text', title: 'Цель', body: 'Запрограммируйте движение вперёд на 30 см и разворот.' },
      { id: 'b2', type: 'input_text', title: 'Какие команды использовали?', body: 'Например: move, turn, wait…' },
      { id: 'b3', type: 'input_select', title: 'Точность заезда', options: ['Отлично', 'Нормально', 'Нужна настройка'] },
    ],
  },
  w2l1: {
    title: 'Клешня / Лабиринт',
    blocks: [
      { id: 'b1', type: 'text', title: 'Цель', body: 'Соберите клешню или пройдите лабиринт с датчиком расстояния.' },
      { id: 'b2', type: 'input_text', title: 'Как датчик помог?', body: 'Опишите логику остановки / поворота.' },
      { id: 'b3', type: 'input_select', title: 'Сложность', options: ['Легко', 'Нормально', 'Сложно'] },
    ],
  },
  w2l2: {
    title: 'Скачки',
    blocks: [
      { id: 'b1', type: 'text', title: 'Цель', body: 'Робот проходит «скачки» — ускорение и торможение по трассе.' },
      { id: 'b2', type: 'input_text', title: 'Стратегия', body: 'Как вы выбирали скорость на участках?' },
    ],
  },
  w2l3: {
    title: 'Гонка F1',
    blocks: [
      { id: 'b1', type: 'text', title: 'Цель', body: 'Пройдите круг F1 максимально быстро и стабильно.' },
      { id: 'b2', type: 'input_text', title: 'Лучшее время', body: 'Запишите время круга и что улучшили.' },
      { id: 'b3', type: 'input_select', title: 'Результат', options: ['Финиш', 'Сход', 'Нужна доработка'] },
    ],
  },
  w2l4: {
    title: 'Поиск сокровищ',
    blocks: [
      { id: 'b1', type: 'text', title: 'Цель', body: 'Найдите «сокровища» на поле с помощью датчиков.' },
      { id: 'b2', type: 'input_text', title: 'Что нашли?', body: 'Опишите маршрут и найденные объекты.' },
    ],
  },
  w3l1: {
    title: 'Движение по линии',
    blocks: [
      { id: 'b1', type: 'text', title: 'Цель', body: 'Робот следует по линии с датчиком цвета/отражения.' },
      { id: 'b2', type: 'input_text', title: 'Настройка порога', body: 'Какой порог / PID вы использовали?' },
      { id: 'b3', type: 'input_select', title: 'Линия держалась', options: ['Да', 'Частично', 'Нет'] },
    ],
  },
  w3l2: {
    title: 'Робот-гид (Robo Taxi)',
    blocks: [
      { id: 'b1', type: 'text', title: 'Цель', body: 'Робот везёт «пассажира» по маршруту как такси.' },
      { id: 'b2', type: 'input_text', title: 'Маршрут', body: 'Какие остановки и повороты запрограммированы?' },
    ],
  },
  w4l1: {
    title: 'Keggle: кольца',
    blocks: [
      { id: 'b1', type: 'text', title: 'Цель', body: 'Соберите / забросьте кольца в зоне Keggle.' },
      { id: 'b2', type: 'input_text', title: 'Сколько колец?', body: 'Результат попытки.' },
    ],
  },
  w4l2: {
    title: 'Сумо',
    blocks: [
      { id: 'b1', type: 'text', title: 'Цель', body: 'Вытолкните соперника за ринг по правилам сумо.' },
      { id: 'b2', type: 'input_select', title: 'Исход', options: ['Победа', 'Поражение', 'Ничья / повтор'] },
      { id: 'b3', type: 'input_text', title: 'Тактика', body: 'Что сработало лучше всего?' },
    ],
  },
};

function bookFor(lessonId, title) {
  const overrides = loadOverrides();
  if (overrides[lessonId]?.blocks?.length) {
    return {
      title: overrides[lessonId].title || title || lessonId,
      blocks: overrides[lessonId].blocks,
    };
  }
  const known = LESSON_BOOKS[lessonId];
  if (known) return known;
  const t = title || 'Урок';
  return {
    title: t,
    blocks: [
      { id: 'b1', type: 'text', title: 'Цель занятия', body: `Выполните практику по теме «${t}».` },
      { id: 'b2', type: 'input_text', title: 'Что получилось?', body: 'Кратко опишите результат.' },
      { id: 'b3', type: 'input_select', title: 'Сложность', options: ['Легко', 'Нормально', 'Сложно'] },
      { id: 'b4', type: 'text', title: 'Дальше', body: 'Отметьте урок пройденным на Пути, когда закончите тетрадь.' },
    ],
  };
}

function putWorkbook(lessonId, title, blocks) {
  const overrides = loadOverrides();
  const doc = {
    lessonId,
    title: String(title || lessonId).trim() || lessonId,
    blocks: Array.isArray(blocks) ? blocks : [],
    updatedAt: new Date().toISOString(),
  };
  overrides[lessonId] = doc;
  saveOverrides(overrides);
  // Refresh any live session for this lesson so teachers see changes immediately.
  const sid = liveByLesson.get(lessonId);
  if (sid && sessions.has(sid)) {
    const s = sessions.get(sid);
    s.title = doc.title;
    s.blocks = doc.blocks;
    s.focusedBlockId = doc.blocks[0]?.id || null;
  }
  return doc;
}

function ensureSessionForLesson(lessonId, title, link, blocksOverride) {
  const existingId = liveByLesson.get(lessonId);
  if (existingId && sessions.has(existingId) && !blocksOverride) {
    const s = sessions.get(existingId);
    if (s.status === 'live') return s;
  }
  const book = blocksOverride?.length
    ? { title: title || bookFor(lessonId, title).title, blocks: blocksOverride }
    : bookFor(lessonId, title);
  const id = existingId && sessions.has(existingId) ? existingId : randomUUID();
  let code = makeCode();
  while (byCode.has(code) && byCode.get(code)?.id !== id) code = makeCode();

  if (existingId && sessions.has(existingId)) {
    const prev = sessions.get(existingId);
    byCode.delete(prev.code);
  }

  const session = {
    id,
    code,
    status: 'live',
    lessonId,
    focusedBlockId: book.blocks[0]?.id || null,
    organizationId: 'cj-demo-org',
    blocks: book.blocks,
    title: book.title,
    link: link || null,
  };
  sessions.set(id, session);
  byCode.set(code, session);
  liveByLesson.set(lessonId, id);
  return session;
}

function ensureDemoSession() {
  const session = ensureSessionForLesson('demo-lesson', 'FLL — демо', null);
  // Stable demo code for smoke tests
  byCode.delete(session.code);
  session.code = 'CJDEMO';
  byCode.set('CJDEMO', session);
  return session;
}
ensureDemoSession();

function json(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
  });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function joinSession(session, name) {
  const participantId = randomUUID();
  return {
    participantToken: `demo-pt-${participantId}`,
    sessionId: session.id,
    participantId,
    code: session.code,
    title: session.title,
    lessonId: session.lessonId,
  };
}

const api = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return json(res, 204, {});
  const url = new URL(req.url || '/', `http://127.0.0.1:${API_PORT}`);

  try {
    if (req.method === 'POST' && url.pathname === '/sessions/open-lesson') {
      const body = await readBody(req);
      const lessonId = String(body.lessonId || '').trim() || 'custom';
      const title = String(body.title || '').trim();
      const name = String(body.name || 'Ученик').trim() || 'Ученик';
      const link = body.link ? String(body.link) : null;
      const blocks = Array.isArray(body.blocks) ? body.blocks : null;
      if (blocks?.length) {
        putWorkbook(lessonId, title || bookFor(lessonId, title).title, blocks);
      }
      const session = ensureSessionForLesson(lessonId, title, link, blocks);
      return json(res, 201, joinSession(session, name));
    }

    if (req.method === 'POST' && url.pathname === '/sessions/join') {
      const body = await readBody(req);
      const code = String(body.code || '').trim().toUpperCase();
      const name = String(body.name || '').trim();
      if (!code || !name) return json(res, 400, { message: 'invalid' });
      const session = byCode.get(code);
      if (!session || session.status !== 'live') {
        return json(res, 404, { message: 'session_not_found' });
      }
      return json(res, 201, joinSession(session, name));
    }

    if (req.method === 'GET' && url.pathname.startsWith('/sessions/')) {
      const id = url.pathname.split('/')[2];
      const session = sessions.get(id);
      if (!session) return json(res, 404, { message: 'session_not_found' });
      return json(res, 200, {
        id: session.id,
        code: session.code,
        status: session.status,
        lessonId: session.lessonId,
        focusedBlockId: session.focusedBlockId,
        title: session.title,
        blocks: session.blocks,
        link: session.link || null,
      });
    }

    if (req.method === 'GET' && url.pathname.startsWith('/lessons/') && url.pathname.endsWith('/workbook')) {
      const lessonId = url.pathname.split('/')[2];
      const book = bookFor(lessonId, lessonId);
      return json(res, 200, {
        lessonId,
        title: book.title,
        blocks: book.blocks,
        updatedAt: loadOverrides()[lessonId]?.updatedAt || null,
      });
    }

    if (req.method === 'PUT' && url.pathname.startsWith('/lessons/') && url.pathname.endsWith('/workbook')) {
      const lessonId = url.pathname.split('/')[2];
      const body = await readBody(req);
      const title = String(body.title || '').trim() || bookFor(lessonId, lessonId).title;
      const blocks = Array.isArray(body.blocks) ? body.blocks : [];
      if (!blocks.length) return json(res, 400, { message: 'blocks_required' });
      const doc = putWorkbook(lessonId, title, blocks);
      return json(res, 200, doc);
    }

    if (req.method === 'PUT' && url.pathname.startsWith('/lessons/') && url.pathname.endsWith('/progress')) {
      const lessonId = url.pathname.split('/')[2];
      const body = await readBody(req);
      if (!lessonId) return json(res, 400, { message: 'lesson_required' });
      const doc = putStudentProgress(lessonId, body || {});
      return json(res, 200, doc);
    }

    if (req.method === 'GET' && url.pathname.startsWith('/students/') && url.pathname.endsWith('/progress')) {
      const studentKey = decodeURIComponent(url.pathname.split('/')[2] || '');
      if (!studentKey) return json(res, 400, { message: 'student_required' });
      return json(res, 200, { studentKey, items: listStudentProgress(studentKey) });
    }

    if (req.method === 'POST' && url.pathname === '/auth/register') {
      return json(res, 400, { message: 'use_demo_join' });
    }
    if (req.method === 'POST' && url.pathname === '/uploads/presign') {
      return json(res, 401, { message: 'unauthorized' });
    }
    if (url.pathname === '/' || url.pathname === '/health') {
      return json(res, 200, { ok: true, mode: 'cj-lms-demo', lessons: Object.keys(LESSON_BOOKS).length });
    }
    return json(res, 404, { message: 'not_found' });
  } catch (err) {
    console.error(err);
    return json(res, 500, { message: 'error' });
  }
});

function pageShell(title, body) {
  return `<!DOCTYPE html>
<html lang="ru"><head>
<meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${title}</title>
<link href="https://fonts.googleapis.com/css2?family=Nunito:wght@600;700;800;900&display=swap" rel="stylesheet">
<style>
:root{--green:#58CC02;--green-d:#46A302;--ink:#1a2a2e;--muted:#6b7c82;--card:#fff;--line:#e3ebdf}
*{box-sizing:border-box}body{margin:0;font-family:Nunito,system-ui,sans-serif;background:linear-gradient(180deg,#eef9e4,#f7faf8 40%,#fff);color:var(--ink);min-height:100vh}
.wrap{max-width:520px;margin:0 auto;padding:28px 18px 48px}
.brand{display:flex;align-items:center;gap:10px;font-weight:900;font-size:20px;margin-bottom:22px}
.mark{width:36px;height:36px;border-radius:12px;background:var(--green);color:#fff;display:grid;place-items:center;font-weight:900}
.hero{background:linear-gradient(145deg,#89E219,#46A302);color:#fff;border-radius:22px;padding:22px 20px;box-shadow:0 14px 30px rgba(70,163,2,.25);margin-bottom:18px}
.hero h1{margin:0 0 6px;font-size:24px}.hero p{margin:0;opacity:.92;font-weight:700}
.card{background:var(--card);border:1.5px solid var(--line);border-radius:20px;padding:18px;display:flex;flex-direction:column;gap:12px}
label{font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
input,select,textarea{width:100%;border:2px solid var(--line);border-radius:14px;padding:14px;font:inherit;font-weight:800;background:#fbfdf9}
input.code{text-align:center;font-size:28px;letter-spacing:.35em;text-transform:uppercase}
.btn{appearance:none;border:0;border-radius:16px;padding:14px 16px;font:inherit;font-weight:900;cursor:pointer;background:var(--green);color:#fff;text-decoration:none;text-align:center}
.btn.outline{background:#fff;color:var(--ink);border:2px solid var(--line)}
.block{border:1.5px solid var(--line);border-radius:18px;padding:16px;margin:12px 0;background:#fff}
.block.focus{border-color:var(--green);box-shadow:0 0 0 3px rgba(88,204,2,.2)}
.chip{display:inline-flex;background:#e9f8d6;color:#2f6b00;font-weight:800;font-size:12px;padding:6px 10px;border-radius:999px}
.top{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px}
a{color:var(--green-d);font-weight:800}
</style></head><body>${body}</body></html>`;
}

function joinPage() {
  return pageShell("Join — Champion's Journey", `<div class="wrap">
    <div class="brand"><div class="mark">CJ</div>Champion's Journey</div>
    <div class="hero"><h1>Войти на live-урок</h1><p>Демо LMS. Код: <b>CJDEMO</b></p></div>
    <form class="card" id="f">
      <div><label for="code">Код сессии</label><input class="code" id="code" maxlength="6" value="CJDEMO" required/></div>
      <div><label for="name">Ваше имя</label><input id="name" placeholder="Айгерим" required/></div>
      <button class="btn" type="submit">Войти в тетрадь</button>
      <a class="btn outline" href="http://127.0.0.1:5173/app/journey.html">Открыть Путь CJ</a>
    </form>
    <script>
      const API='http://127.0.0.1:${API_PORT}';
      document.getElementById('f').onsubmit=async(e)=>{
        e.preventDefault();
        const code=document.getElementById('code').value.trim().toUpperCase();
        const name=document.getElementById('name').value.trim();
        const res=await fetch(API+'/sessions/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,name})});
        if(!res.ok) return alert('Сессия не найдена');
        const data=await res.json();
        location.href='/ru/live/'+data.sessionId+'#cj_pt='+encodeURIComponent(data.participantToken);
      };
    </script></div>`);
}

function livePage(sessionId) {
  return pageShell("Live — Champion's Journey", `<div class="wrap">
    <div class="top"><div class="brand" style="margin:0"><div class="mark">CJ</div>Live workbook</div><span class="chip">● live</span></div>
    <div class="hero"><h1 id="title">Загрузка…</h1><p id="meta"></p></div>
    <div id="blocks"></div>
    <a class="btn outline" href="http://127.0.0.1:5173/app/journey.html">← Назад на Путь</a>
    <script>
      const API='http://127.0.0.1:${API_PORT}';
      (async()=>{
        const res=await fetch(API+'/sessions/'+${JSON.stringify(sessionId)});
        if(!res.ok){document.getElementById('title').textContent='Сессия не найдена';return;}
        const data=await res.json();
        document.getElementById('title').textContent=data.title||'Live-урок';
        document.getElementById('meta').textContent='Код '+data.code+(data.lessonId?' · '+data.lessonId:'');
        document.getElementById('blocks').innerHTML=(data.blocks||[]).map(b=>{
          const focus=b.id===data.focusedBlockId?' focus':'';
          let body='<p style="margin:8px 0 0;font-weight:700;color:#456">'+(b.body||'')+'</p>';
          if(b.type==='input_text') body+='<textarea rows="3" placeholder="Ваш ответ…"></textarea>';
          if(b.type==='input_select') body+='<select>'+(b.options||[]).map(o=>'<option>'+o+'</option>').join('')+'</select>';
          return '<div class="block'+focus+'"><div style="font-weight:900">'+b.title+'</div>'+body+'</div>';
        }).join('');
      })();
    </script></div>`);
}

function homePage() {
  return pageShell("LMS — Champion's Journey", `<div class="wrap">
    <div class="brand"><div class="mark">CJ</div>Champion's Journey LMS</div>
    <div class="hero"><h1>Live lessons + workbook</h1><p>Уроки Пути открывают тетрадь по lessonId</p></div>
    <div class="card">
      <a class="btn" href="/ru/join">Войти по коду</a>
      <a class="btn outline" href="http://127.0.0.1:5173/app/journey.html">Открыть Путь (:5173)</a>
      <p style="margin:0;color:var(--muted);font-weight:700;font-size:13px">Демо-код: <b>CJDEMO</b> · уроков в каталоге: ${Object.keys(LESSON_BOOKS).length}</p>
    </div></div>`);
}

const web = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${WEB_PORT}`);
  let html = homePage();
  if (url.pathname === '/ru/join' || url.pathname === '/join') html = joinPage();
  else if (url.pathname.startsWith('/ru/live/') || url.pathname.startsWith('/live/')) {
    html = livePage(url.pathname.split('/').pop());
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
});

api.listen(API_PORT, '127.0.0.1', () => console.log(`[lms-demo] API http://127.0.0.1:${API_PORT}`));
web.listen(WEB_PORT, '127.0.0.1', () => {
  console.log(`[lms-demo] WEB http://127.0.0.1:${WEB_PORT}`);
  console.log(`[lms-demo] Path lessons: ${Object.keys(LESSON_BOOKS).join(', ')}`);
});
