import { build } from 'rolldown'
import { mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'

// Bundle the actual TS/Blockly modules; jsdom must resolve beside node_modules.
const directory = path.resolve('node_modules/.cache/robolab-wedo')
mkdirSync(directory, { recursive: true })
const file = path.join(directory, 'tests.cjs')

// `dinosaurDeck` asks Firestore whether a lesson has a film. Tests stay offline: no films.
const noFilms = {
  name: 'no-films',
  load(id) {
    if (id.replaceAll('\\', '/').endsWith('/src/backend/films.ts')) return 'export const filmFor = async () => null'
  },
}

await build({
  input: 'scripts/_wedo-tests.mjs', platform: 'node', external: ['jsdom'], plugins: [noFilms],
  // Vite fills `import.meta.env` in the app; outside Vite it is undefined.
  transform: { define: { 'import.meta.env': '{"DEV":false,"PROD":true}' } },
  // Dynamic imports in the app would split the bundle, and `file` allows one chunk only.
  output: { file, format: 'cjs', codeSplitting: false },
})
execFileSync(process.execPath, ['--test', file], { stdio: 'inherit' })
