/**
 * Exports the locked scenarios (scenarios.mjs) into human-readable forms and
 * production inputs:
 *
 *   node scripts/lesson-films/film/scenarios-export.mjs                 # docs + slideshow html
 *   node scripts/lesson-films/film/scenarios-export.mjs --lines <id> <ru|en>   # lines.json for TTS
 *
 * Outputs: docs/concepts/lesson-video-scenarios.md,
 *          artifacts/lesson-films/scenarios/cj-film-scenarios.html (review slideshow),
 *          artifacts/lesson-films/<id>/audio/narration-raw/<lang>/lines.json
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { LESSONS, BEATS } from './scenarios.mjs'
import { FILMS, ROOT } from './paths.mjs'

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const args = process.argv.slice(2)

if (args[0] === '--lines') {
  const [, id, lang] = args
  const lesson = LESSONS.find((l) => l.id === id); if (!lesson) throw new Error(`no lesson ${id}`)
  const lines = []
  for (const [key] of BEATS) for (const line of lesson.beats[key].lines) lines.push({ id: String(lines.length + 1).padStart(2, '0'), text: line[lang] })
  const dir = path.join(FILMS, id, 'audio/narration-raw', lang); await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, 'lines.json'), JSON.stringify(lines, null, 1))
  console.log(JSON.stringify({ id, lang, lines: lines.length, file: path.join(dir, 'lines.json') }))
  process.exit(0)
}

// ---------- Markdown (Russian, project doc) ----------
const md = []
md.push(`# Сценарии роликов «Мира динозавров»

Дата: 15.09.2026. Одиннадцать интро к урокам, порядок курса: …, 10 —
Тираннозавр, 11 — Дино-X («собери своего динозавра», финал). Источник —
\`scripts/lesson-films/film/scenarios.mjs\`; этот файл и страница-слайдшоу
генерируются из него (\`scenarios-export.mjs\`), реплики для озвучки — оттуда же
(\`--lines <урок> <язык>\`). Формат выведен из разведки
(\`docs/concepts/video-references.md\`), конвейер — \`docs/LESSON-FILMS.md\`.
Стиль курса — пластилин приложения; первый готовый ролик — «Диметродон».

## Скелет ролика (одинаковый у всех, ~90–110 секунд)

| Бит | Что происходит | Что на экране |
| --- | --- | --- |
| 1. Крючок | Сюрприз или вопрос в первые три секунды, Бип пугается/удивляется | Самый динамичный кадр, тряска, «бум», стикер с именем |
| 2. Кто это | Два-три факта-сравнения («выше дома», «как десять слонов») | Карточки-сравнения, счётчик, стикеры |
| 3. Суперсила | Черта зверя, которую копирует робот | Слово «СУПЕРСИЛА», подсветка |
| 4. Вопрос ребёнку | Один вопрос вслух, честная пауза 1,5–2 с, подтверждение | Бип думает → радуется, кольцо |
| 5. Ритм | Поведение, которое станет программой, кричалка | Пиктограммы ▶ ■ 🔊 поверх живого зверя |
| 6. Твой робот | Ирис на небо, модель собирается сама | Бип машет, стикер «ТВОЙ …» |
| 7. Механизм | Мотор → передача → рабочая часть, «раз-два-три»; датчик | Настоящая модель урока, подсветка деталей |
| 8. Программа | Кубики в такт голосу; новый приём урока | Плитки блоков, пиктограммы ритма |
| 9. Поехали | «Жми зелёную кнопку — собираем!» | Бип, зелёная кнопка, белый уход |

Правила реплик Бипа: фраза до восьми слов, «ты», ни слова про взрослого;
один факт — одно слово на стикере; ровно один вопрос с паузой; кричалка
звучит трижды; спорные факты — с «учёные думают»; без точных цифр по виду,
только сравнения; новое слово урока — детское («шестерёнка-червячок», не
«червячная передача»).

---
`)
for (const l of LESSONS) {
  md.push(`## ${l.n}. ${l.title.ru} — ${l.status === 'built' ? 'собран' : 'зафиксирован'}\n`)
  md.push(`${l.learn.ru}\n`)
  md.push(`- **Суперсила:** ${l.superpower.ru}. **Новый приём:** ${l.trick.ru}.\n- **Механизм:** ${l.mechanism.ru}.\n- **Программа:** ${l.program.ru}.\n- **Карточки:** ${l.cards.map((c) => c.ru).join('; ')}.\n- **Вопрос:** ${l.ask.ru}. **Кричалка:** «${l.chant.ru}».\n- **Домашка:** ${l.homework.ru}.\n`)
  md.push(`| Бит | На экране | Бип говорит (ru) | Bip says (en) |\n| --- | --- | --- | --- |`)
  for (const [key, ru] of BEATS) {
    const b = l.beats[key]
    md.push(`| ${ru} | ${b.screen.ru} | ${b.lines.map((x) => x.ru).join(' ')} | ${b.lines.map((x) => x.en).join(' ')} |`)
  }
  md.push('')
}
md.push(`---\n\nЗамечания: курсовой финал-«парад» отдельным роликом не планируется — финал курса это урок 11. Кадры к каждому биту появятся в слайдшоу после производства.`)
await fs.writeFile(path.join(ROOT, 'docs/concepts/lesson-video-scenarios.md'), md.join('\n') + '\n')

// ---------- HTML slideshow ----------
const css = `
  :root { --sky-1:#cfeaff; --sky-2:#eef7ff; --bg:#eef5fc; --panel:#ffffff; --panel-2:#f4f8fd; --line:#d6e2ee; --line-strong:#b9cadb; --text:#0f2540; --muted:#5b6f8a; --act:#1fa457; --act-soft:#ddf5e6; --star:#ffc531; --star-soft:#fff1c6; --path:#3ea7f2; --path-soft:#dcf0ff; --home:#e8639b; --shadow:0 14px 34px rgba(15,37,64,.12); }
  @media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --sky-1:#12243d; --sky-2:#0f1e33; --bg:#0d1a2b; --panel:#16294a; --panel-2:#1b3156; --line:#2a4268; --line-strong:#3a5680; --text:#eaf2ff; --muted:#9db2d2; --act:#25b862; --act-soft:#143b26; --star:#ffcd3f; --star-soft:#5a5340; --path:#5fb8f7; --path-soft:#244673; --shadow:0 14px 34px rgba(0,0,0,.4); } }
  :root[data-theme="dark"] { --sky-1:#12243d; --sky-2:#0f1e33; --bg:#0d1a2b; --panel:#16294a; --panel-2:#1b3156; --line:#2a4268; --line-strong:#3a5680; --text:#eaf2ff; --muted:#9db2d2; --act:#25b862; --act-soft:#143b26; --star:#ffcd3f; --star-soft:#5a5340; --path:#5fb8f7; --path-soft:#244673; --shadow:0 14px 34px rgba(0,0,0,.4); }
  body { margin:0; color:var(--text); background:linear-gradient(180deg,var(--sky-1) 0%,var(--sky-2) 42%,var(--bg) 100%) fixed; font-family:Nunito,"Segoe UI Rounded",ui-rounded,system-ui,sans-serif; font-weight:700; font-size:17px; line-height:1.5; }
  a { color:var(--path); text-decoration:none; font-weight:800; } a:hover { text-decoration:underline; }
  header.top { position:sticky; top:0; z-index:5; background:color-mix(in srgb, var(--panel) 86%, transparent); backdrop-filter:blur(10px); border-bottom:2px solid var(--line); }
  .top-in { max-width:1180px; margin:0 auto; padding:10px 18px; display:flex; align-items:center; gap:14px; flex-wrap:wrap; }
  .brand { font-weight:900; letter-spacing:-.02em; font-size:18px; margin-right:auto; }
  .chips { display:flex; gap:6px; flex-wrap:wrap; }
  .chips a { width:38px; height:38px; border-radius:50%; display:grid; place-items:center; background:var(--panel-2); border:2px solid var(--line); color:var(--text); font-weight:900; font-variant-numeric:tabular-nums; }
  .chips a.built { background:var(--act-soft); border-color:var(--act); }
  .hint { color:var(--muted); font-size:14px; font-weight:800; }
  main { max-width:1180px; margin:0 auto; padding:26px 18px 90px; }
  .intro { max-width:70ch; }
  h1 { font-size:36px; font-weight:900; letter-spacing:-.02em; line-height:1.1; margin:6px 0 10px; text-wrap:balance; }
  .lead { color:var(--muted); font-size:18px; margin:0 0 8px; }
  section.slide { margin-top:34px; background:var(--panel); border:3px solid var(--line); border-bottom-width:8px; border-radius:28px; padding:26px 28px 30px; scroll-margin-top:84px; }
  .eyebrow { font-size:13px; letter-spacing:.08em; text-transform:uppercase; color:var(--muted); font-weight:800; display:flex; gap:10px; align-items:center; flex-wrap:wrap; }
  .pill { padding:3px 11px; border-radius:999px; font-size:12px; font-weight:900; letter-spacing:.03em; }
  .pill.built { background:var(--act-soft); color:var(--act); } .pill.locked { background:var(--star-soft); color:#7a5200; }
  h2 { font-size:30px; font-weight:900; letter-spacing:-.02em; margin:6px 0 4px; line-height:1.1; }
  h2 small { color:var(--muted); font-size:18px; font-weight:800; margin-left:8px; }
  .learn { max-width:75ch; margin:6px 0 16px; }
  .learn .ru { color:var(--muted); font-size:15px; margin-top:4px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(250px,1fr)); gap:12px; margin:0 0 18px; }
  .cell { background:var(--panel-2); border-radius:18px; padding:12px 14px; }
  .cell .k { font-size:12px; letter-spacing:.08em; text-transform:uppercase; color:var(--muted); font-weight:800; }
  .cell .v { margin-top:3px; } .cell .v .ru { color:var(--muted); font-size:14px; }
  .beats { overflow-x:auto; }
  table { border-collapse:collapse; width:100%; min-width:900px; }
  th, td { text-align:left; vertical-align:top; padding:10px 10px; border-top:2px solid var(--line); font-size:15px; }
  th { font-size:12px; letter-spacing:.06em; text-transform:uppercase; color:var(--muted); border-top:0; }
  td.beat { font-weight:900; white-space:nowrap; width:120px; } td.beat small { display:block; color:var(--muted); font-weight:800; }
  td.screen { color:var(--muted); width:29%; } td.ru { width:33%; } td.en { width:33%; color:var(--muted); }
  .frame { margin-top:14px; border:2px dashed var(--line-strong); border-radius:16px; padding:10px 14px; color:var(--muted); font-size:14px; }
  .nav { display:flex; justify-content:space-between; margin-top:16px; }
  .nav a { padding:8px 14px; border-radius:14px; background:var(--panel-2); border:2px solid var(--line); color:var(--text); }
  footer { margin-top:36px; color:var(--muted); font-size:14px; }
  @media (max-width:640px) { h1 { font-size:28px; } section.slide { padding:18px 16px 22px; } }
`
const H = []
H.push(`<title>CJ Film Scenarios</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Nunito:wght@700;800;900&display=swap">
<style>${css}</style>
<header class="top"><div class="top-in"><span class="brand">CJ · Мир динозавров · lesson intros</span><nav class="chips">${LESSONS.map((l) => `<a href="#l${l.n}" class="${l.status}" title="${esc(l.title.en)}">${l.n}</a>`).join('')}</nav><span class="hint">← → keys move between lessons</span></div></header>
<main>
<div class="intro"><h1>Eleven lesson intros, locked</h1>
<p class="lead">One skeleton, nine beats, Bip hosting; the course runs 1 to 11 with T-rex tenth and “build your own dino” last. Every line Bip says is here in Russian (the film language) and English (the second voice track). Frames will appear in each card after production; for now this is the text to read and approve.</p>
<p class="lead">Green chips are built; yellow are locked for production. Summary fields are in English; on-screen words and the chant are given in Russian too, because they are what the child will see.</p></div>`)
for (const l of LESSONS) {
  const prev = LESSONS.find((x) => x.n === l.n - 1), next = LESSONS.find((x) => x.n === l.n + 1)
  H.push(`<section class="slide" id="l${l.n}"><div class="eyebrow"><span>Lesson ${l.n} of 11</span><span class="pill ${l.status}">${l.status === 'built' ? 'built' : 'locked'}</span><span>${esc(l.beats.hook.lines.length + l.beats.who.lines.length + l.beats.power.lines.length + l.beats.ask.lines.length + l.beats.rhythm.lines.length + l.beats.robot.lines.length + l.beats.mechanism.lines.length + l.beats.program.lines.length + l.beats.go.lines.length)} lines · ~95–110 s</span></div>
<h2>${esc(l.title.en)}<small>${esc(l.title.ru)}</small></h2>
<div class="learn"><div>${esc(l.learn.en)}</div><div class="ru">${esc(l.learn.ru)}</div></div>
<div class="grid">
${[['Superpower', l.superpower], ['New coding trick', l.trick], ['Mechanism', l.mechanism], ['Program', l.program], ['Comparison cards', { en: l.cards.map((c) => c.en).join('; '), ru: l.cards.map((c) => c.ru).join('; ') }], ['Ask the child', l.ask], ['Chant (×3)', l.chant], ['Homework tie-in', l.homework]].map(([k, v]) => `<div class="cell"><div class="k">${k}</div><div class="v">${esc(v.en)}<div class="ru">${esc(v.ru)}</div></div></div>`).join('\n')}
</div>
<div class="beats"><table><thead><tr><th>Beat</th><th>On screen</th><th>Bip says · RU</th><th>Bip says · EN</th></tr></thead><tbody>
${BEATS.map(([key, ru, en], i) => { const b = l.beats[key]; return `<tr><td class="beat">${i + 1}. ${esc(en)}<small>${esc(ru)}</small></td><td class="screen">${esc(b.screen.en)}</td><td class="ru">${b.lines.map((x) => esc(x.ru)).join('<br>')}</td><td class="en">${b.lines.map((x) => esc(x.en)).join('<br>')}</td></tr>` }).join('\n')}
</tbody></table></div>
<div class="frame">Frames from the finished film go here (nine stills, one per beat) once lesson ${l.n} is rendered.</div>
<div class="nav">${prev ? `<a href="#l${prev.n}">← ${prev.n}. ${esc(prev.title.en)}</a>` : '<span></span>'}${next ? `<a href="#l${next.n}">${next.n}. ${esc(next.title.en)} →</a>` : '<span></span>'}</div>
</section>`)
}
H.push(`<footer>Generated from scripts/lesson-films/film/scenarios.mjs. Facts hedged with “scientists think” where the science is debated; sizes given as comparisons, never as exact figures for the stylised character.</footer>
</main>
<script>
  const ids = ${JSON.stringify(LESSONS.map((l) => 'l' + l.n))};
  function current() { const y = window.scrollY + 120; let cur = 0; ids.forEach((id, i) => { const el = document.getElementById(id); if (el && el.offsetTop <= y) cur = i }); return cur }
  addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT') return; if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const i = Math.max(0, Math.min(ids.length - 1, current() + (e.key === 'ArrowRight' ? 1 : -1))); document.getElementById(ids[i]).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); e.preventDefault() } })
</script>`)
const outDir = path.join(FILMS, 'scenarios'); await fs.mkdir(outDir, { recursive: true })
await fs.writeFile(path.join(outDir, 'cj-film-scenarios.html'), H.join('\n'))
console.log(JSON.stringify({ lessons: LESSONS.length, markdown: 'docs/concepts/lesson-video-scenarios.md', html: path.join(outDir, 'cj-film-scenarios.html'), bytes: H.join('\n').length }))
