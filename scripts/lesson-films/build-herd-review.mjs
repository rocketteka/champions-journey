import fs from 'node:fs/promises'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { HERD, SCENES, FINALISTS } from './herd-scenes.mjs'

const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const dollars = n => `$${n.toFixed(2)}`
await fs.mkdir(HERD, { recursive: true })
const rows = []
for (const scene of SCENES) {
  for (const model of FINALISTS) {
    let record
    try { record = JSON.parse(await fs.readFile(path.join(HERD, `${scene.key}-${model.key}.json`), 'utf8')) }
    catch (error) { if (error.code !== 'ENOENT') throw error; record = { status: 'not-submitted' } }
    const row = { scene: scene.key, sceneTitle: scene.title, key: model.key, name: model.name, model: model.model, status: record.status, cost: model.rate * 10, rate: model.rate, predictionId: record.predictionId }
    if (record.localOutput) {
      const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', record.localOutput], { encoding: 'utf8' }))
      const video = probe.streams.find(stream => stream.codec_type === 'video')
      const metrics = record.prediction.metrics || {}
      Object.assign(row, { file: path.basename(record.localOutput), width: video.width, height: video.height, fps: video.r_frame_rate, duration: Number(probe.format.duration), hasAudio: probe.streams.some(s => s.codec_type === 'audio'), metrics })
      row.billableSeconds = metrics.video_output_duration_seconds ?? row.duration
      if (model.key === 'seedance-1-5') row.rate = { '480p': 0.013, '720p': 0.026, '1080p': 0.06 }[metrics.resolution_target] ?? model.rate
      row.cost = row.rate * row.billableSeconds
    }
    rows.push(row)
  }
}
const total = rows.filter(r => r.file).reduce((sum, row) => sum + row.cost, 0)
const ready = rows.filter(r => r.file).length
await fs.writeFile(path.join(HERD, 'costs.json'), JSON.stringify({ rows, totalCalculatedVideoCostUsd: total, ready, note: 'Calculated from saved official Replicate rates and returned duration/target metrics; not a billing receipt. Image generation and tax excluded. Course projections assume eleven 60-second films and exclude the finale, tests, stills and narration.' }, null, 2))

if (process.argv.includes('--montage')) {
  if (ready !== 6) throw new Error('All six clips must finish before montage assembly')
  const labels = rows.map(row => `${row.name}  /  ${row.sceneTitle}  /  ${dollars(row.cost)}`)
  execFileSync('python3', ['-c', `
import json,sys
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
d=json.load(sys.stdin)
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf',18)
for i,label in enumerate(d['labels']):
 im=Image.new('RGB',(640,46),'#183a35')
 ImageDraw.Draw(im).text((16,13),label,font=font,fill='#fff4d5')
 im.save(Path(d['directory'])/f'title-{i}.png')
`], { input: JSON.stringify({ labels, directory: HERD }) })
  const args = ['-y', '-v', 'error']
  for (const row of rows) args.push('-i', path.join(HERD, row.file))
  for (let i = 0; i < rows.length; i++) args.push('-loop', '1', '-i', path.join(HERD, `title-${i}.png`))
  const filters = []
  for (let i = 0; i < rows.length; i++) {
    filters.push(`[${i}:v]trim=duration=10,setpts=PTS-STARTPTS,fps=24,scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:(ow-iw)/2:(oh-ih)/2:color=0x183a35,setsar=1[c${i}]`)
    filters.push(`[${i + 6}:v]trim=duration=10,setpts=PTS-STARTPTS,fps=24,setsar=1[t${i}]`)
    filters.push(`[t${i}][c${i}]vstack=inputs=2[v${i}]`)
  }
  filters.push('[v0][v1][v2][v3][v4][v5]xstack=inputs=6:layout=0_0|640_0|1280_0|0_406|640_406|1280_406[out]')
  args.push('-filter_complex', filters.join(';'), '-map', '[out]', '-an', '-t', '10', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(HERD, 'final-round-comparison.mp4'))
  execFileSync('ffmpeg', args, { stdio: 'inherit' })
  for (const model of FINALISTS) {
    const clips = rows.filter(row => row.key === model.key)
    const args = ['-y', '-v', 'error']
    clips.forEach(row => args.push('-i', path.join(HERD, row.file)))
    const filters = clips.map((_,i) => `[${i}:v]trim=duration=10,setpts=PTS-STARTPTS,fps=24,scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x183a35,setsar=1[v${i}]`)
    filters.push('[v0][v1]concat=n=2:v=1:a=0[out]')
    args.push('-filter_complex', filters.join(';'), '-map', '[out]', '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(HERD, `${model.key}-two-shots.mp4`))
    execFileSync('ffmpeg', args, { stdio: 'inherit' })
  }
}

const cards = scene => rows.filter(row => row.scene === scene.key).map(row => `<article><div class="card-head"><h3>${esc(row.name)}</h3><strong>${dollars(row.cost)}</strong></div>${row.file ? `<video src="${row.file}" poster="${scene.key}-reference.png" preload="auto" controls muted playsinline aria-label="${esc(row.name)} — ${esc(scene.title)}"></video>` : `<div class="pending">${esc(row.status)}</div>`}<div class="card-foot"><span>${row.width ? `${row.width} × ${row.height} · ${row.duration.toFixed(2)}s` : '10-second test'}</span>${row.file ? `<a download href="${row.file}">Original clip ↗</a>` : ''}</div></article>`).join('')
const sections = SCENES.map((scene, i) => `<section class="scene" id="${scene.key}"><div class="scene-heading"><div><span class="eyebrow">Shot 0${i+1} · 10 seconds</span><h2>${esc(scene.title)}</h2></div><button data-play="${scene.key}">▶ Play this row</button></div><p>${i === 0 ? 'Travel above the moving herd and rise into a wide view of the valley. Look for real strides, stable silhouettes and convincing camera flight.' : 'Track beside the giants at water level. Look for weight, planted feet and paper ripples that follow contact.'}</p><div class="grid">${cards(scene)}</div><details><summary>Starting frame and shared prompt</summary><img class="reference" src="${scene.key}-reference.png" alt="${esc(scene.title)} starting frame"><p class="prompt">${esc(scene.videoPrompt)}</p></details></section>`).join('')
const costs = FINALISTS.map(model => { const clips = rows.filter(r => r.key === model.key); const cost = clips.reduce((n,r) => n + r.cost, 0); return `<tr><th><a href="https://replicate.com/${model.model}#pricing" target="_blank" rel="noreferrer">${esc(model.name)} ↗</a></th><td>${dollars(cost)}</td><td>${dollars(model.rate * 660)}</td><td>${dollars(model.rate * 990)}</td><td><a href="${model.key}-two-shots.mp4">Watch both shots ↗</a></td></tr>` }).join('')
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Valley of Giants — final animation round</title><style>
:root{font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;color:#193c35;background:#f7f3e7;color-scheme:light}*{box-sizing:border-box}body{margin:0}main{max-width:1640px;margin:auto;padding:44px 30px 70px}.eyebrow{text-transform:uppercase;letter-spacing:.14em;font-size:11px;font-weight:750;color:#758576}h1{font-size:clamp(40px,6vw,78px);letter-spacing:-.055em;line-height:1.03;margin:16px 0}header{display:flex;align-items:end;justify-content:space-between;gap:24px}header p{max-width:820px;font-size:17px;line-height:1.65;color:#5c7568;margin:0}.total{font-size:35px;font-weight:750;white-space:nowrap;text-align:right}.total small{display:block;font-size:12px;font-weight:500;color:#697d6d;margin-top:4px}.toolbar{position:sticky;top:0;z-index:2;padding:14px 0;background:#f7f3e7f2;backdrop-filter:blur(8px);border-block:1px solid #d9ddce;display:flex;gap:12px;align-items:center;margin:30px 0}button{font:inherit;font-size:14px;border:0;border-radius:8px;background:#1b6d54;color:white;padding:13px 18px;cursor:pointer;font-weight:650}.secondary{background:#e4e9db;color:#244a3c}input[type=range]{min-width:70px;flex:1;accent-color:#23715a}.time{font-variant-numeric:tabular-nums;font-size:13px;min-width:82px}.scene{margin-top:40px}.scene-heading{display:flex;justify-content:space-between;align-items:center;gap:20px}h2{font-size:32px;letter-spacing:-.035em;margin:7px 0}.scene>p{color:#65776a;font-size:14px;line-height:1.7;margin:4px 0 20px}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}article{border:1px solid #dce2d2;border-radius:12px;background:#fffef7;overflow:hidden}.card-head{display:flex;justify-content:space-between;align-items:center;padding:16px}h3{font-size:18px;margin:0}.card-head strong{font-size:18px}.card-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:11px;padding:13px 16px;color:#6a7d6a}video{display:block;width:100%;aspect-ratio:16/9;object-fit:contain;background:#16342e}a{color:#1c7258;text-underline-offset:3px}.pending{aspect-ratio:16/9;display:grid;place-items:center;background:#e4eada}.reference{width:min(100%,1000px);display:block;border-radius:9px;margin:20px 0}.prompt{white-space:pre-wrap;max-width:1000px;line-height:1.8}details{font-size:13px;color:#657968;margin-top:15px}summary{cursor:pointer;padding:8px 0}.costs{margin-top:50px;border-top:1px solid #d3dccb;padding-top:30px}.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;font-size:14px;white-space:nowrap}th,td{border-bottom:1px solid #dce3d1;text-align:right;padding:18px 14px}th:first-child{text-align:left;padding-left:0}thead{font-size:11px;text-transform:uppercase;color:#6c7e6d}td{font-variant-numeric:tabular-nums}tbody th a{color:inherit;text-decoration:none}.note{font-size:13px;color:#6a7b69;line-height:1.8;max-width:1050px}.status{font-size:12px;color:#72826d}@media(max-width:1000px){.grid{grid-template-columns:1fr}.card-head{padding:17px 20px}.card-foot{font-size:13px}.scene-heading button{white-space:nowrap}header{align-items:start;flex-direction:column}.total{text-align:left;font-size:27px}main{padding:30px 18px}.toolbar{gap:8px;flex-wrap:wrap}button{font-size:12px;padding:12px}}
</style></head><body><main><span class="eyebrow">Champions Journey / Sauropod / Final model round</span><header><div><h1>Valley of Giants.</h1><p>Two camera setups. Three finalists. A moving herd, an enormous landscape, and a close look at the weight of each step. Both scenes keep our folded-paper world.</p></div><div class="total">${dollars(total)}<small>${ready}/6 clips complete · calculated video cost</small></div></header><div class="toolbar"><button id="play">▶ Play all six</button><button id="pause" class="secondary">Pause all</button><input type="range" id="seek" min="0" max="10" step="0.05" value="0" aria-label="Seek all clips"><span id="time" class="time">0.00 / 10s</span><span id="status" class="status"></span></div>${sections}<section class="costs"><h2>The cost of the course</h2><p class="note">Eleven one-minute films = 660 seconds. All three finalists were requested at 1080p; actual output dimensions appear on the cards.</p><div class="table-wrap"><table><thead><tr><th>Model / pricing</th><th>Both tests</th><th>11 × 60s</th><th>With 50% extra footage</th><th>20-second review</th></tr></thead><tbody>${costs}</tbody></table></div><p class="note">Rates and reported billable durations are used to calculate costs; these are not billing receipts. Course columns exclude this test round, the creative finale, still images, narration and tax. Extra footage is a planning allowance for retakes, not a guarantee of finished quality. The 20-second reviews join the two scenes with a simple cut; original generated clips are available above.</p><p><a href="final-round-comparison.mp4">Download the six-panel comparison ↗</a></p></section></main><script>
const videos=[...document.querySelectorAll('video')],seek=document.getElementById('seek'),clock=document.getElementById('time'),status=document.getElementById('status');let active=[],tracking=false;
function display(t){seek.value=Math.min(t,10);clock.textContent=Math.min(t,10).toFixed(2)+' / 10s'}
async function play(group){tracking=false;videos.forEach(v=>v.pause());active=group;status.textContent='Loading…';for(const v of group){v.muted=true;v.currentTime=0}await Promise.all(group.map(v=>v.readyState>=3?Promise.resolve():new Promise(resolve=>{v.addEventListener('canplay',resolve,{once:true});v.addEventListener('error',resolve,{once:true})})));const results=await Promise.allSettled(group.map(v=>v.play()));status.textContent=results.some(r=>r.status==='rejected')?'Use the individual play controls if needed':'';tracking=true}
document.getElementById('play').onclick=()=>play(videos);document.getElementById('pause').onclick=()=>{tracking=false;videos.forEach(v=>v.pause())};document.querySelectorAll('[data-play]').forEach(button=>button.onclick=()=>play([...document.getElementById(button.dataset.play).querySelectorAll('video')]));seek.oninput=()=>{tracking=false;videos.forEach(v=>{v.pause();v.currentTime=Math.min(Number(seek.value),v.duration||10)});display(Number(seek.value))};function tick(){if(tracking&&active[0]){const t=active[0].currentTime;display(t);if(t>=9.98||active[0].ended){active.forEach(v=>v.pause());tracking=false}}requestAnimationFrame(tick)}tick();
</script></body></html>`
await fs.writeFile(path.join(HERD, 'index.html'), html)
console.log(JSON.stringify({ ready, calculatedVideoCost: total, page: path.join(HERD, 'index.html') }))
