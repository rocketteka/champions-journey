/**
 * Дешёвые приметы качества игры — по коду, без модели-судьи.
 *
 * Вынесено из `lab-game.mjs` отдельным модулем, чтобы сводка
 * (`lab-table.mjs`) считала их заново по сохранённым файлам, а не верила
 * строке в `_runs.jsonl`. Это не педантизм: мерка ошибается и её приходится
 * править, а прогон стоит денег и повторять его ради опечатки в регулярке
 * никто не станет.
 *
 * Главная ловушка, из-за которой мерку и пришлось переписать: игра может
 * ничего не рисовать сама. Домашняя библиотека `/kit.js` даёт готовые
 * `useThree` (это и есть WebGLRenderer), `sound`, `Sparks`, `shake` — и
 * модель, взявшая их, выглядела по старой мерке как «без 3D и без звука»,
 * хотя и то и другое у неё есть. Поэтому каждая примета ищется в двух
 * местах: в собственном коде модели и среди того, что она взяла из кита.
 */

/** Что даёт `public/kit.js`: имя из импорта -> примета, которую оно закрывает. */
const KIT_GIVES = {
  useThree: ['three', 'webgl'],
  sound: ['audio'],
  Sparks: ['particles'],
  shake: ['shake'],
  ground: ['three'],
  palette: [],
}

export function measure(files) {
  const code = Object.values(files).join('\n')
  const has = (re) => new RegExp(re).test(code)
  const count = (re) => (code.match(new RegExp(re, 'gu')) ?? []).length

  // Что взято из кита: `import { useThree, sound } from './kit'`.
  const kit = new Set()
  for (const m of code.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"][./]*kit['"]/g)) {
    for (const name of m[1].split(',')) kit.add(name.trim())
  }
  const fromKit = new Set()
  for (const name of kit) for (const gives of KIT_GIVES[name] ?? []) fromKit.add(gives)

  const own = {
    three: has(`from 'three'|from "three"`),
    webgl: has('WebGLRenderer'),
    audio: has('AudioContext'),
    particles: has('particle|Particles|частиц|Points\\('),
    shake: has('shake|тряс'),
  }
  const both = (k) => own[k] || fromKit.has(k)

  return {
    chars: code.length,
    files: Object.keys(files).length,
    kit: [...kit],
    three: both('three'),
    webgl: both('webgl'),
    audio: both('audio'),
    particles: both('particles'),
    shake: both('shake'),
    emoji: count('[\\u{1F300}-\\u{1FAFF}\\u{2600}-\\u{27BF}]'),
    ramp: has('level|уровень|speed \\*|difficulty|сложност'),
    raf: has('requestAnimationFrame'),
    instanced: has('InstancedMesh'),
    fog: has('Fog'),
    lights: count('Light\\('),
  }
}
