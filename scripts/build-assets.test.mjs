import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { buildTimeline } from '../src/player/build-timeline.ts'
const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url)))
const frames = json('../artifacts/dinosaurs/dimetrodon/timeline.json')
const placements = json('../artifacts/dinosaurs/dimetrodon/placements.json')

test('Dimetrodon retains all numbered instruction steps, including assembly checks', () => {
  assert.equal(buildTimeline(51, frames).length, 73)
  assert.equal(frames[0].modelStep, 0)
  assert.equal(frames.at(-1).modelStep, 50)
  assert.deepEqual(frames.map(f => f.n), Array.from({length:73},(_,i)=>i+1))
  assert.equal(frames[56].sourcePage, 58) // Source page 57 is an unnumbered overview.
  const checking = frames.filter(f => !f.addsParts)
  assert.ok(checking.length > 0)
  for (const frame of checking) {
    assert.equal(frame.modelStep, frames[frame.n - 2].modelStep)
    assert.ok(frame.hint)
  }
})

test('timeline rejects backwards, missing and out-of-range geometry', () => {
  for (const source of [[], [{n:1,modelStep:51,addsParts:true}],
    [{n:1,modelStep:1,addsParts:true},{n:2,modelStep:0,addsParts:true}],
    [{n:1,modelStep:-1,addsParts:true}], [{n:1,modelStep:0.5,addsParts:true}]]) {
    assert.throws(() => buildTimeline(51,source))
  }
  assert.equal(buildTimeline(3).length,3)
})

test('every physical part and color fits one WeDo 2.0 Core Set', () => {
  const inventory = json('../artifacts/dinosaurs/wedo-45300-inventory.json').parts
  const available = new Map(inventory.map(p => [`${p.part}:${p.color}`,p.quantity]))
  const counts = new Map()
  for (const p of placements) {
    const key = `${p.part === '57909' ? '57909b' : p.part}:${p.color}`
    counts.set(key,(counts.get(key)??0)+1)
  }
  assert.equal(placements.length,115)
  for (const [key,count] of counts) assert.ok(available.has(key) && count <= available.get(key), `${key}: ${count}`)
})

test('packed plain LDraw has the model as its first FILE, with all 115 parts', () => {
  const mpd = readFileSync(new URL('../public/models/dimetrodon.mpd',import.meta.url),'utf8')
  const first = mpd.split(/^0 FILE /m)[1]
  assert.ok(first.startsWith('dimetrodon.ldr\n'))
  assert.equal(first.split('\n').filter(l => l.startsWith('1 ')).length,115)
  assert.equal(first.split('\n').filter(l => l === '0 STEP').length,50)
})

test('published image inventory and any restored PNGs match hashes outside the app bundle', () => {
  const manifest=json('../artifacts/dinosaurs/dimetrodon/storage-manifest.json')
  const images=manifest.files.filter(f=>f.file.startsWith('img/'))
  assert.equal(images.length,74)
  const index=json('../artifacts/dinosaurs/dimetrodon/image-index.json')
  for(const file of images) {
    assert.equal(index.find(i=>i.image===file.file.slice(4))?.sha256,file.sha256)
    const path=new URL(`../artifacts/dinosaurs/dimetrodon/instructions/${file.file.slice(4)}`,import.meta.url)
    if(existsSync(path))assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'),file.sha256)
  }
  assert.equal(existsSync(new URL('../public/lessons/dimetrodon/img',import.meta.url)),false)
})
