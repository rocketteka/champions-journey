import fs from 'node:fs/promises'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { FLIGHT, MOTION_PROMPT } from './giant-flight.mjs'
import { FINALISTS } from './herd-scenes.mjs'

const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const money = n => `$${n.toFixed(2)}`
const rows=[]
for(const model of FINALISTS){
  let record
  try{record=JSON.parse(await fs.readFile(path.join(FLIGHT,`${model.key}.json`),'utf8'))}catch(e){if(e.code!=='ENOENT')throw e;record={status:'not-submitted'}}
  const settings=Object.fromEntries(Object.entries(record.input || model.input).filter(([key])=>!['prompt','start_image','image','end_image','last_frame_image'].includes(key)))
  const row={...model,input:settings,status:record.status,cost:10*model.rate,predictionId:record.predictionId}
  if(record.localOutput){
    const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',record.localOutput],{encoding:'utf8'}))
    const video=probe.streams.find(s=>s.codec_type==='video'),metrics=record.prediction.metrics||{}
    Object.assign(row,{file:path.basename(record.localOutput),width:video.width,height:video.height,fps:video.r_frame_rate,duration:Number(probe.format.duration),hasAudio:probe.streams.some(s=>s.codec_type==='audio'),metrics})
    row.cost=(metrics.video_output_duration_seconds??row.duration)*model.rate
  }
  rows.push(row)
}
const ready=rows.filter(r=>r.file).length,total=rows.filter(r=>r.file).reduce((n,r)=>n+r.cost,0)
await fs.writeFile(path.join(FLIGHT,'costs.json'),JSON.stringify({rows,ready,totalCalculatedVideoCostUsd:total,note:'Replicate rate-card calculation using returned duration metrics; not a billing receipt. Excludes still-image generation and tax.'},null,2))

if(process.argv.includes('--montage')){
  if(ready!==3)throw new Error('Wait for all three clips')
  const labels=rows.map(r=>`${r.name}  |  ${money(r.cost)} / 10s`)
  labels.push('B  |  selected destination frame')
  execFileSync('python3',['-c',`
import json,sys
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
d=json.load(sys.stdin)
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf',25)
for i,label in enumerate(d['labels']):
 im=Image.new('RGB',(960,52),'#183b35')
 ImageDraw.Draw(im).text((22,13),label,font=font,fill='#fff1cc')
 im.save(Path(d['folder'])/f'comparison-title-{i}.png')
`],{input:JSON.stringify({labels,folder:FLIGHT})})
  const args=['-y','-v','error']
  for(const row of rows)args.push('-i',path.join(FLIGHT,row.file))
  args.push('-loop','1','-i',path.join(FLIGHT,'end-reference.png'))
  for(let i=0;i<4;i++)args.push('-loop','1','-i',path.join(FLIGHT,`comparison-title-${i}.png`))
  const filters=[]
  for(let i=0;i<4;i++){
    filters.push(`[${i}:v]trim=duration=10,setpts=PTS-STARTPTS,fps=24,scale=960:540:force_original_aspect_ratio=decrease,pad=960:540:(ow-iw)/2:(oh-ih)/2:color=0x183b35,setsar=1[c${i}]`)
    filters.push(`[${i+4}:v]trim=duration=10,setpts=PTS-STARTPTS,fps=24,setsar=1[t${i}]`)
    filters.push(`[t${i}][c${i}]vstack=inputs=2[v${i}]`)
  }
  filters.push('[v0][v1][v2][v3]xstack=inputs=4:layout=0_0|960_0|0_592|960_592[out]')
  args.push('-filter_complex',filters.join(';'),'-map','[out]','-an','-t','10','-c:v','libx264','-preset','medium','-crf','19','-pix_fmt','yuv420p','-movflags','+faststart',path.join(FLIGHT,'giant-flight-comparison.mp4'))
  execFileSync('ffmpeg',args,{stdio:'inherit'})
}

const cards=rows.map(row=>`<article><div class="card-head"><h2>${esc(row.name)}</h2><strong>${money(row.cost)}</strong></div>${row.file?`<video src="${row.file}" poster="start-reference.png" preload="auto" controls muted playsinline aria-label="${esc(row.name)} flight"></video>`:`<div class="pending">${esc(row.status)}</div>`}<div class="card-foot"><span>${row.width?`${row.width} × ${row.height} · ${row.duration.toFixed(2)}s`:'10-second test'}</span>${row.file?`<a href="${row.file}" download>Original clip ↗</a>`:''}</div></article>`).join('')
const table=rows.map(row=>`<tr><th><a href="https://replicate.com/${row.model}#pricing">${esc(row.name)} ↗</a></th><td>${money(row.cost)}</td><td>${money(row.rate*660)}</td><td>${money(row.rate*990)}</td></tr>`).join('')
const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Flight among giants — three finalists</title><style>
:root{color-scheme:light;font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;color:#1b3c35;background:#f6f1e5}*{box-sizing:border-box}body{margin:0}main{max-width:1480px;margin:auto;padding:40px 28px 70px}.eyebrow{text-transform:uppercase;font-size:11px;letter-spacing:.15em;font-weight:750;color:#74806e}header{display:flex;justify-content:space-between;align-items:end;gap:25px}h1{font-size:clamp(38px,5.5vw,72px);line-height:1.04;letter-spacing:-.05em;margin:15px 0}header p{max-width:760px;font-size:16px;line-height:1.7;color:#647360}.total{font-size:32px;font-weight:750;text-align:right;white-space:nowrap}.total small{display:block;font-size:12px;font-weight:500;margin-top:5px;color:#788470}.toolbar{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:12px;background:#f6f1e5f2;backdrop-filter:blur(8px);padding:15px 0;margin:25px 0;border-block:1px solid #d9ddcc}button{cursor:pointer;background:#226f57;border:0;color:white;font:inherit;font-size:13px;font-weight:650;padding:13px 17px;border-radius:8px}.secondary{background:#e2e8d8;color:#325145}input[type=range]{accent-color:#237155;flex:1;min-width:70px}.time{font-size:13px;font-variant-numeric:tabular-nums;min-width:84px}.status{font-size:12px;color:#71826d}.grid{display:grid;grid-template-columns:1fr 1fr;gap:24px}article{border:1px solid #dce0cf;border-radius:12px;overflow:hidden;background:#fffdf5}.card-head{display:flex;justify-content:space-between;align-items:center;padding:18px 20px}h2{font-size:20px;margin:0}.card-head strong{font-size:20px}video,.reference{display:block;width:100%;aspect-ratio:16/9;object-fit:contain;background:#183b35}.card-foot{padding:13px 20px;display:flex;justify-content:space-between;gap:15px;font-size:12px;color:#71816e}a{color:#226f57;text-underline-offset:3px}.pending{aspect-ratio:16/9;display:grid;place-items:center;background:#e7ecdf}.route{padding:22px 26px;background:#e6eadc;border-radius:12px;margin:26px 0;font-size:15px;line-height:1.7}.route strong{display:block;margin-bottom:5px}.costs{margin-top:38px}.costs h2{font-size:28px;letter-spacing:-.02em}.table-wrap{overflow:auto;margin:17px 0}table{width:100%;border-collapse:collapse;white-space:nowrap;font-size:14px}th,td{padding:17px 15px;border-bottom:1px solid #d9e0cd;text-align:right}th:first-child{text-align:left;padding-left:0}thead th{font-size:11px;text-transform:uppercase;color:#788570}tbody th a{text-decoration:none;color:inherit}td{font-variant-numeric:tabular-nums}.note{font-size:13px;line-height:1.7;max-width:1050px;color:#71806b}details{margin-top:25px;font-size:13px;color:#6b7b67}summary{cursor:pointer;padding:8px 0}pre{white-space:pre-wrap;line-height:1.8;font-family:inherit;max-width:1000px}@media(max-width:760px){main{padding:28px 14px}.grid{grid-template-columns:1fr}header{align-items:start;flex-direction:column;gap:0}.total{text-align:left;font-size:25px}.toolbar{gap:7px;flex-wrap:wrap}button{padding:12px}.card-head{padding:15px}h2{font-size:18px}.card-foot{padding:12px 15px}}
</style></head><body><main><span class="eyebrow">Champions Journey / Sauropod / Final camera test</span><header><div><h1>Flight among giants.</h1><p>Start high above the herd. Descend beside the giant. Glide past its shoulder into the valley. Three models follow the same ten-second route using a new overhead view derived from your selected image B.</p></div><div class="total">${money(total)}<small>${ready}/3 complete · calculated video cost</small></div></header><div class="toolbar"><button id="play">▶ Play all from start</button><button id="pause" class="secondary">Pause all</button><input id="seek" type="range" min="0" max="10" step="0.05" value="0" aria-label="Seek all three videos"><span class="time" id="time">0.00 / 10s</span><span class="status" id="status"></span></div><section class="grid">${cards}<article><div class="card-head"><h2>B — selected destination</h2></div><img class="reference" src="end-reference.png" alt="Selected paper giant and valley, destination of the flight"><div class="card-foot"><span>The same destination frame guides all three models</span><a href="end-reference.png" download>Reference ↗</a></div></article></section><div class="route"><strong>The route</strong>0–3s: forward flight and descent above the back → 3–7s: sweep toward the right shoulder → 7–10s: close pass beside the neck and a view down the valley. Watch for walking animals, stable riverbanks and genuine camera travel.</div><section class="costs"><h2>Cost comparison</h2><div class="table-wrap"><table><thead><tr><th>Model / pricing source</th><th>This 10s test</th><th>11 × 60s</th><th>With 50% extra footage</th></tr></thead><tbody>${table}</tbody></table></div><p class="note">Calculated from official Replicate rates and reported output-duration metrics, not billing receipts. Production columns assume 660 seconds and exclude this test, still images, narration, the creative finale and tax. LTX uses its downward crane control; Kling and Seedance follow the camera instructions in the shared prompt. All use the same prepared start and end images. Judge these particular samples rather than treating one result as a general model ranking.</p><p><a href="giant-flight-comparison.mp4">Download the comparison video ↗</a></p></section><details><summary>Starting frame and shared motion prompt</summary><img class="reference" src="start-reference.png" alt="Overhead starting frame derived from the selected scene"><pre>${esc(MOTION_PROMPT)}</pre></details></main><script>
const videos=[...document.querySelectorAll('video')],seek=document.getElementById('seek'),time=document.getElementById('time'),status=document.getElementById('status');let tracking=false;
function display(t){seek.value=Math.min(t,10);time.textContent=Math.min(t,10).toFixed(2)+' / 10s'}
document.getElementById('play').onclick=async()=>{tracking=false;status.textContent='Loading…';videos.forEach(v=>{v.pause();v.muted=true;v.currentTime=0});await Promise.all(videos.map(v=>v.readyState>=3?Promise.resolve():new Promise(resolve=>{v.addEventListener('canplay',resolve,{once:true});v.addEventListener('error',resolve,{once:true})})));const results=await Promise.allSettled(videos.map(v=>v.play()));status.textContent=results.some(r=>r.status==='rejected')?'Use an individual play control if needed':'';tracking=true};document.getElementById('pause').onclick=()=>{tracking=false;videos.forEach(v=>v.pause())};seek.oninput=()=>{tracking=false;videos.forEach(v=>{v.pause();v.currentTime=Math.min(Number(seek.value),v.duration||10)});display(Number(seek.value))};function tick(){if(tracking&&videos[0]){const t=videos[0].currentTime;display(t);if(t>=9.98||videos[0].ended){videos.forEach(v=>v.pause());tracking=false}}requestAnimationFrame(tick)}tick();
</script></body></html>`
await fs.writeFile(path.join(FLIGHT,'index.html'),html)
console.log(JSON.stringify({ready,total,page:path.join(FLIGHT,'index.html')}))
