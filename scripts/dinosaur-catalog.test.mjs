import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { buildTimeline } from '../src/player/build-timeline.ts'
const root=new URL('../',import.meta.url)
const read=p=>readFileSync(new URL(p,root))
const json=p=>JSON.parse(read(p))
const course=json('shared/dinosaur-world.json')
const expected={dimetrodon:[115,74,73,51],sauropod:[126,68,67,46],plesiosaurus:[140,75,74,45],stegosaurus:[150,87,86,44],pteranodon:[157,96,94,61],parasaurolophus:[158,98,96,62],meganeura:[160,99,96,57],triceratops:[155,89,88,56],meiolania:[144,74,73,45],'dino-x':[66,35,35,21],'t-rex':[161,90,89,63]}
test('the complete construction course contains exactly the 11 requested builds',()=>{
 assert.deepEqual(course.lessons.map(l=>l.id),Object.keys(expected))
 assert.deepEqual(course.lessons.map(l=>l.n),Array.from({length:11},(_,i)=>i+1))
 for(const l of course.lessons){assert.equal(l.ready,true);assert.equal(l.synchronizedBuild,true);assert.deepEqual(l.stages,['watch','build','code'])}
})
for(const [id,[partCount,pageCount,frameCount,geometryCount]] of Object.entries(expected)){
 const dir=`artifacts/dinosaurs/${id}/`,parts=json(dir+'placements.json'),frames=json(dir+'timeline.json')
 test(`${id}: complete source pages and canonical 2D/3D timeline`,()=>{
  assert.equal(parts.length,partCount)
  const images=existsSync(new URL(dir+'image-index.json',root))?json(dir+'image-index.json'):json(dir+'source-manifest.json').images.map((image,i)=>({...image,sourcePage:i+1}));assert.equal(images.length,pageCount)
  const lesson=json(`public/lessons/${id}/lesson.json`)
  assert.equal(lesson.tabs[0].steps.length,frameCount)
  assert.equal(buildTimeline(geometryCount,frames).length,frameCount)
  assert.equal(frames.at(-1).modelStep,geometryCount-1)
  const pages=[...new Set(parts.map(p=>p.step))].sort((a,b)=>a-b)
  assert.equal(pages.length,geometryCount)
  for(const f of frames){
   assert.equal(f.modelStep,pages.filter(p=>p<=f.sourcePage).length-1)
   assert.ok(images.some(i=>i.sourcePage===f.sourcePage))
   assert.equal(f.addsParts,pages.includes(f.sourcePage))
  }
  assert.equal(existsSync(new URL(`public/lessons/${id}/img`,root)),false)
  const mpd=read(`public/models/${id}.mpd`).toString(), first=mpd.split(/^0 FILE /m)[1]
  assert.ok(first.startsWith(`${id}.ldr\n`))
  assert.equal(first.split('\n').filter(l=>l.startsWith('1 ')).length,partCount)
  assert.equal(first.split('\n').filter(l=>l==='0 STEP').length,geometryCount-1)
 })
 test(`${id}: only WeDo parts, colors and declared quantities`,()=>{
  const available=new Map(json('artifacts/dinosaurs/wedo-45300-inventory.json').parts.map(p=>[`${p.part}:${p.color}`,p.quantity]))
  const extras=existsSync(new URL(dir+'additional-parts.json',root))?json(dir+'additional-parts.json'):[]
  assert.deepEqual(extras,id==='pteranodon'?[{part:'32062',color:4,quantity:1}]:[])
  for(const p of extras)available.set(`${p.part}:${p.color}`,available.get(`${p.part}:${p.color}`)+p.quantity)
  const counts=new Map()
  for(const p of parts){
   const key=`${p.part==='57909'?'57909b':p.part}:${p.color}`
   counts.set(key,(counts.get(key)??0)+1)
   assert.equal(p.position.length,3);assert.equal(p.rotation.length,9)
   assert.ok([...p.position,...p.rotation].every(Number.isFinite))
   for(let i=0;i<3;i++)for(let j=0;j<3;j++){
    const dot=[0,1,2].reduce((n,k)=>n+p.rotation[k*3+i]*p.rotation[k*3+j],0)
    assert.ok(Math.abs(dot-(i===j?1:0))<1e-5,`${id}: non-rigid transform for ${p.part}`)
   }
  }
  for(const [key,n] of counts)assert.ok(available.has(key)&&n<=available.get(key),`${key}: ${n}`)
 })
 test(`${id}: removed/reused parts retain their identity and final pose`,()=>{
  const path=dir+'part-states.json';if(!existsSync(new URL(path,root)))return
  const events=json(path),last=new Map()
  for(const e of events){
   const p=parts.find(p=>p.instance===e.id);assert.ok(p,`Missing ${e.id}`)
   assert.ok(e.page>=p.step)
   if(!last.has(e.id)){assert.equal(e.page,p.step);assert.equal(e.visible,true)}
   last.set(e.id,e)
  }
  for(const [id,e] of last){
   const p=parts.find(p=>p.instance===id)
   if(e.visible){assert.deepEqual(p.position,e.position);assert.deepEqual(p.rotation,e.rotation)}
  }
  const final=read(dir+`${id}.ldr`).toString().split(/^0 FILE /m)[1]
  for(const [name,e] of last)assert.equal(final.split('\n').some(l=>l.startsWith('1 ')&&l.endsWith(' '+name)),e.visible)
 })
 test(`${id}: published manifest matches versioned assets and any restored PNGs`,()=>{
  const manifest=json(dir+'storage-manifest.json'),registry=json('shared/build-assets.json')
  assert.equal(manifest.prefix,registry.builds[id].prefix)
  assert.equal(manifest.files.filter(f=>f.file.startsWith('img/')).length,pageCount)
  assert.equal(manifest.files.length,pageCount+4)
  const images=json(dir+'image-index.json')
  for(const f of manifest.files){
   const path=f.file.startsWith('img/')?dir+'instructions/'+f.file.slice(4):f.file==='thumb.png'?`public/art/lesson-${id}.png`:f.file==='lesson.json'?`public/lessons/${id}/lesson.json`:`public/models/${f.file}`
   if(f.file.startsWith('img/')){
    assert.match(f.file,/^img\/[a-zA-Z0-9_-]+\.png$/)
    assert.match(f.sha256,/^[a-f0-9]{64}$/);assert.ok(f.bytes>0)
    assert.equal(images.find(i=>i.image===f.file.slice(4))?.sha256,f.sha256)
    if(!existsSync(new URL(path,root)))continue // PNGs are restored from Firebase, not Git.
   }
   const data=read(path);assert.equal(data.length,f.bytes)
   assert.equal(createHash('sha256').update(data).digest('hex'),f.sha256,`${id}/${f.file}`)
  }
 })
}
