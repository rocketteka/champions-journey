/**
 * Три игры для стенда — по одной на форму.
 *
 * Написаны так, как их написала бы модель по подсказке строителя: React,
 * canvas, цикл на requestAnimationFrame, всё быстрое в useRef, и объект
 * `room` из обвязки. Это не образец красоты, это образец контракта:
 * ровно столько сетевого кода, сколько разрешено модели, и ни строчкой
 * больше. Тот же код показывает стенд ребёнку как «попробовать вдвоём».
 *
 * Держатся здесь текстом, а не модулями, потому что уезжают в песочницу
 * файлами — точно так же, как ответ модели.
 */

import type { GameFiles } from './types'
import type { Shape } from './net/types'

/** Общий мир: два героя на одном поле собирают яблоки. Ведущий считает всё. */
const WORLD = `import React, { useEffect, useRef, useState } from 'react'

const APPLES = 6
const SPEED = 240

export default function App({ room }) {
  const canvasRef = useRef(null)
  const meRef = useRef({ x: 0.3, y: 0.5, tx: 0.3, ty: 0.5 })
  const applesRef = useRef([])
  const scoresRef = useRef({})
  const [hud, setHud] = useState({ me: 0, others: [] })
  const [note, setNote] = useState('')

  useEffect(() => {
    const off = room.on('leave', (p) => setNote(p.name + ' ушёл — играем дальше!'))
    const on = room.on('join', (p) => setNote(p.name + ' пришёл!'))
    return () => { off(); on() }
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    let raf = 0
    let last = performance.now()
    let hudAt = 0

    const spawn = () => ({ x: 0.08 + Math.random() * 0.84, y: 0.1 + Math.random() * 0.8 })
    if (room.isHost) while (applesRef.current.length < APPLES) applesRef.current.push(spawn())

    const step = (now) => {
      const dt = Math.min(50, now - last) / 1000
      last = now
      const w = canvas.clientWidth, h = canvas.clientHeight
      const dpr = devicePixelRatio || 1
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) { canvas.width = w * dpr; canvas.height = h * dpr }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const me = meRef.current
      const dx = me.tx - me.x, dy = me.ty - me.y
      const dist = Math.hypot(dx, dy)
      const stepLen = Math.min(dist, (SPEED / Math.max(w, h)) * dt)
      if (dist > 0.001) { me.x += (dx / dist) * stepLen; me.y += (dy / dist) * stepLen }
      room.send({ x: me.x, y: me.y })

      // ВЕСЬ мир считает ведущий: где яблоки и кто их съел.
      if (room.isHost) {
        const players = [{ id: room.me.id, x: me.x, y: me.y }, ...room.others]
        for (const p of players) {
          applesRef.current = applesRef.current.filter((a) => {
            if (Math.hypot(a.x - p.x, a.y - p.y) < 0.05) { scoresRef.current[p.id] = (scoresRef.current[p.id] || 0) + 1; return false }
            return true
          })
        }
        while (applesRef.current.length < APPLES) applesRef.current.push(spawn())
        room.setWorld({ apples: applesRef.current, scores: scoresRef.current })
      }
      const world = room.isHost ? { apples: applesRef.current, scores: scoresRef.current } : (room.world || {})
      const apples = world.apples || []
      const scores = world.scores || {}

      ctx.fillStyle = '#bbf7d0'
      ctx.fillRect(0, 0, w, h)
      ctx.font = '34px system-ui'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const a of apples) ctx.fillText('🍎', a.x * w, a.y * h)
      for (const p of room.others) ctx.fillText('🐱', p.x * w, p.y * h)
      ctx.fillText('🦊', me.x * w, me.y * h)

      if (now - hudAt > 250) {
        hudAt = now
        const mine = scores[room.me.id] || 0
        room.score(mine)
        setHud({ me: mine, others: room.others.map((p) => ({ name: p.name, n: scores[p.id] || 0 })) })
      }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)

    const aim = (e) => {
      const r = canvas.getBoundingClientRect()
      const t = e.touches ? e.touches[0] : e
      meRef.current.tx = (t.clientX - r.left) / r.width
      meRef.current.ty = (t.clientY - r.top) / r.height
    }
    canvas.addEventListener('pointerdown', aim)
    canvas.addEventListener('pointermove', (e) => { if (e.buttons) aim(e) })
    const keys = (e) => {
      const me = meRef.current
      const s = 0.08
      if (e.key === 'ArrowLeft') me.tx = Math.max(0, me.x - s)
      if (e.key === 'ArrowRight') me.tx = Math.min(1, me.x + s)
      if (e.key === 'ArrowUp') me.ty = Math.max(0, me.y - s)
      if (e.key === 'ArrowDown') me.ty = Math.min(1, me.y + s)
      if (e.key.startsWith('Arrow')) e.preventDefault()
    }
    window.addEventListener('keydown', keys)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('keydown', keys) }
  }, [])

  return (
    <div className="w-full h-full relative overflow-hidden select-none">
      <canvas ref={canvasRef} className="w-full h-full block" />
      <div className="absolute top-2 left-3 text-2xl font-black text-green-900">🦊 {hud.me}</div>
      {hud.others.map((o) => <div key={o.name} className="absolute top-2 right-3 text-2xl font-black text-green-900">🐱 {o.name}: {o.n}</div>)}
      {note && <div className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-white/90 rounded-2xl px-4 py-2 text-lg font-bold">{note}</div>}
      {room.alone && <div className="absolute bottom-3 left-3 text-green-900 font-bold">Собирай яблоки! Тыкай, куда бежать</div>}
    </div>
  )
}
`

/** По очереди: крестики-нолики. Доску держит ведущий, ход отдаёт обвязка. */
const TURNS = `import React, { useEffect, useRef, useState } from 'react'

const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]]
const winner = (b) => { for (const [a,c,d] of LINES) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a]; return b.every(Boolean) ? 'draw' : null }

export default function App({ room }) {
  const [board, setBoard] = useState(Array(9).fill(''))
  const [mine, setMine] = useState(true)
  const [done, setDone] = useState(null)
  const [note, setNote] = useState('')
  const hostRef = useRef({ board: Array(9).fill(''), seen: {} })
  const moveRef = useRef({ cell: -1, n: 0 })

  useEffect(() => {
    const off = room.on('leave', (p) => setNote(p.name + ' ушёл. Играй дальше один!'))
    const timer = setInterval(() => {
      if (room.isHost) {
        const h = hostRef.current
        // Ход гостя приезжает как его состояние; повторы отсеиваем номером.
        for (const p of room.others) {
          if (typeof p.cell === 'number' && p.n && h.seen[p.id] !== p.n && p.cell >= 0 && !h.board[p.cell] && !winner(h.board)) {
            h.seen[p.id] = p.n
            h.board[p.cell] = 'O'
          }
        }
        room.setWorld({ board: h.board })
        setBoard([...h.board])
        setDone(winner(h.board))
      } else {
        const b = (room.world && room.world.board) || Array(9).fill('')
        setBoard(b)
        setDone(winner(b))
      }
      setMine(room.turn.isMine)
    }, 100)
    return () => { off(); clearInterval(timer) }
  }, [])

  const play = (i) => {
    if (done || !room.turn.isMine || board[i]) return
    if (room.isHost) {
      hostRef.current.board[i] = 'X'
    } else {
      moveRef.current = { cell: i, n: moveRef.current.n + 1 }
      room.send(moveRef.current)
    }
    // Сначала состояние, потом передача хода: обратный порядок теряет ход.
    room.turn.end()
  }

  const restart = () => {
    if (!room.isHost) return
    hostRef.current.board = Array(9).fill('')
  }

  return (
    <div className="w-full h-full flex flex-col items-center justify-center gap-4 bg-amber-100 select-none">
      <div className="text-2xl font-black text-amber-900">
        {done === 'draw' ? 'Ничья!' : done ? (done === (room.isHost ? 'X' : 'O') ? 'Ты победил! 🎉' : 'Ой! Ещё разок?') : mine ? 'Твой ход' : 'Ход друга…'}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {board.map((c, i) => (
          <button key={i} onClick={() => play(i)} className="w-24 h-24 rounded-2xl bg-white text-5xl font-black shadow-md active:scale-95">{c}</button>
        ))}
      </div>
      {done && room.isHost && <button onClick={restart} className="px-6 py-3 rounded-2xl bg-green-600 text-white text-xl font-bold">Играть ещё</button>}
      {note && <div className="text-amber-900 font-bold">{note}</div>}
    </div>
  )
}
`

/** Гонка за очками: каждый ловит свои звёзды, сравниваются только очки. */
const SCORE = `import React, { useEffect, useRef, useState } from 'react'

export default function App({ room }) {
  const canvasRef = useRef(null)
  const stateRef = useRef({ x: 0.5, stars: [], score: 0, t: 0 })
  const [score, setScore] = useState(0)
  const [others, setOthers] = useState([])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    let raf = 0
    let last = performance.now()
    let hudAt = 0
    const step = (now) => {
      const dt = Math.min(50, now - last) / 1000
      last = now
      const w = canvas.clientWidth, h = canvas.clientHeight
      const dpr = devicePixelRatio || 1
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) { canvas.width = w * dpr; canvas.height = h * dpr }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const s = stateRef.current
      s.t += dt
      if (s.t > 0.7) { s.t = 0; s.stars.push({ x: 0.05 + Math.random() * 0.9, y: -0.05 }) }
      for (const st of s.stars) st.y += dt * 0.35
      s.stars = s.stars.filter((st) => {
        if (st.y > 0.9 && Math.abs(st.x - s.x) < 0.08) { s.score += 1; room.score(s.score); return false }
        return st.y < 1.1
      })
      ctx.fillStyle = '#1e1b4b'
      ctx.fillRect(0, 0, w, h)
      ctx.font = '32px system-ui'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const st of s.stars) ctx.fillText('⭐', st.x * w, st.y * h)
      ctx.fillText('🧺', s.x * w, h * 0.93)
      if (now - hudAt > 250) {
        hudAt = now
        setScore(s.score)
        setOthers(room.others.map((p) => ({ name: p.name, n: p.score })))
      }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    const aim = (e) => {
      const r = canvas.getBoundingClientRect()
      const t = e.touches ? e.touches[0] : e
      stateRef.current.x = Math.max(0.05, Math.min(0.95, (t.clientX - r.left) / r.width))
    }
    canvas.addEventListener('pointerdown', aim)
    canvas.addEventListener('pointermove', (e) => { if (e.buttons) aim(e) })
    const keys = (e) => {
      if (e.key === 'ArrowLeft') stateRef.current.x = Math.max(0.05, stateRef.current.x - 0.06)
      if (e.key === 'ArrowRight') stateRef.current.x = Math.min(0.95, stateRef.current.x + 0.06)
      if (e.key.startsWith('Arrow')) e.preventDefault()
    }
    window.addEventListener('keydown', keys)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('keydown', keys) }
  }, [])

  return (
    <div className="w-full h-full relative overflow-hidden select-none">
      <canvas ref={canvasRef} className="w-full h-full block" />
      <div className="absolute top-2 left-3 text-3xl font-black text-yellow-300">⭐ {score}</div>
      {others.map((o) => <div key={o.name} className="absolute top-2 right-3 text-2xl font-black text-yellow-200">{o.name}: {o.n}</div>)}
    </div>
  )
}
`

export interface Demo {
  readonly shape: Exclude<Shape, 'solo'>
  readonly title: string
  readonly emoji: string
  readonly files: GameFiles
}

export const DEMOS: readonly Demo[] = [
  { shape: 'world', title: 'Яблоки на двоих', emoji: '🍎', files: { '/App.js': WORLD } },
  { shape: 'turns', title: 'Крестики-нолики', emoji: '❌', files: { '/App.js': TURNS } },
  { shape: 'score', title: 'Кто больше звёзд', emoji: '⭐', files: { '/App.js': SCORE } },
]
