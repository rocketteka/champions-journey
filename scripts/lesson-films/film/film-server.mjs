/**
 * Film compositor server.
 *
 * Vite dev server over the project root (so `/src`, `/art`, `/blocks`,
 * `/fonts`, `/models` and `/artifacts` are all reachable from the page), plus
 * one middleware that accepts rendered frames from `film.html`:
 *
 *   POST /__frames?lesson=<id>&i=<n>[&ext=jpg][&b64=1]   body = PNG/JPEG bytes (or base64) of frame n
 *   GET  /__frames?lesson=<id>           { count }
 *   GET  /__frames?lesson=<id>&reset=1   deletes all frames of the lesson
 *
 * Frames land in `artifacts/lesson-films/<lesson>/frames/<n>.jpg` (q 0.94; PNG was
 * three times slower to encode and invisible after H.264); ffmpeg
 * encodes them afterwards (`node scripts/lesson-films/film/encode.mjs`).
 *
 *   node scripts/lesson-films/film/film-server.mjs
 *   → http://127.0.0.1:8773/scripts/lesson-films/film/film.html?lesson=sauropod&auto=1
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { createServer } from 'vite'
import { ROOT, FILMS, PORT } from './paths.mjs'

const safe = (s) => (/^[a-z0-9-]+$/.test(s || '') ? s : null)

const framesPlugin = {
  name: 'film-frames',
  configureServer(server) {
    server.middlewares.use('/__frames', async (req, res) => {
      try {
        const url = new URL(req.url, 'http://127.0.0.1')
        const lesson = safe(url.searchParams.get('lesson'))
        if (!lesson) { res.statusCode = 400; res.end('lesson?'); return }
        const lang = safe(url.searchParams.get('lang') || '') || ''
        const dir = path.join(FILMS, lesson, lang ? `frames-${lang}` : 'frames')
        await fs.mkdir(dir, { recursive: true })
        if (req.method === 'POST') {
          const i = Number(url.searchParams.get('i'))
          if (!Number.isInteger(i) || i < 0) { res.statusCode = 400; res.end('i?'); return }
          const chunks = []; let size = 0
          for await (const c of req) { size += c.length; if (size > 30_000_000) throw new Error('frame too large'); chunks.push(c) }
          const ext = url.searchParams.get('ext') === 'jpg' ? 'jpg' : 'png'
          const file = path.join(dir, `${String(i).padStart(5, '0')}.${ext}`)
          const body = Buffer.concat(chunks)
          await fs.writeFile(file + '.tmp', url.searchParams.get('b64') === '1' ? Buffer.from(body.toString('latin1'), 'base64') : body)
          await fs.rename(file + '.tmp', file)
          res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ i, bytes: size }))
          return
        }
        if (url.searchParams.get('reset') === '1') {
          for (const f of await fs.readdir(dir)) if (/\.(png|jpg|tmp)$/.test(f)) await fs.unlink(path.join(dir, f))
        }
        const count = (await fs.readdir(dir)).filter((f) => /\.(png|jpg)$/.test(f)).length
        res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ lesson, count }))
      } catch (e) { res.statusCode = 500; res.end(e.message) }
    })
  },
}

const server = await createServer({
  configFile: false, root: ROOT, plugins: [framesPlugin], appType: 'mpa',
  server: { host: '127.0.0.1', port: PORT, strictPort: true },
})
await server.listen()
console.log(`Film compositor: http://127.0.0.1:${PORT}/scripts/lesson-films/film/film.html?lesson=sauropod`)
