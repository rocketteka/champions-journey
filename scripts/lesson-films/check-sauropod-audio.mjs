import fs from 'node:fs/promises'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {readKey} from './gemini.mjs'
import {LESSON} from './sauropod-lesson.mjs'
const ids=process.argv.slice(2)
if(!ids.length||ids.some(id=>!/^[a-z-]+$/.test(id)))throw new Error('Provide clip IDs')
const report=path.join(LESSON,'audio-review-'+ids.join('_')+'.json')
try{await fs.access(report);throw new Error('Audio review record already exists')}catch(e){if(e.code!=='ENOENT')throw e}
const parts=[]
for(const id of ids){
 const wav=path.join(LESSON,`${id}-qa.wav`)
 execFileSync('ffmpeg',['-y','-v','error','-i',path.join(LESSON,`${id}.mp4`),'-vn','-ac','1','-ar','16000','-c:a','pcm_s16le',wav])
 parts.push({text:`Audio clip ID: ${id}`},{inlineData:{mimeType:'audio/wav',data:(await fs.readFile(wav)).toString('base64')}})
}
parts.push({text:'Review only the actual audio in each labeled clip; do not infer sounds from the clip ID. Return a JSON object with a clips array. Each item must have id, speechDetected (boolean), speechTranscript (exact words if intelligible, otherwise empty), musicDetected (boolean), musicalElements (describe only if present), dominantSounds (array), harshOrStartlingSounds (boolean), usableAsGentleEnvironmentalBed (boolean), uncertainty (string). Distinguish rhythmic footsteps, rustling, wind and water from instrumental or sung music. Do not assume that every sustained tone is music. Be candid when unsure. These will accompany separate narration, so flag any human voice or unwanted musical score.'})
const record={model:'gemini-2.5-flash',ids,method:'Automated audio analysis, not human listening',status:'submitting',startedAt:new Date().toISOString()};await fs.writeFile(report,JSON.stringify(record,null,2))
try{
 const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',{method:'POST',headers:{'content-type':'application/json','x-goog-api-key':await readKey()},body:JSON.stringify({contents:[{parts}],generationConfig:{responseMimeType:'application/json',temperature:.1,thinkingConfig:{thinkingBudget:0}}}),signal:AbortSignal.timeout(60000)})
 const data=await response.json();if(!response.ok)throw new Error(`Audio analysis HTTP ${response.status}`)
 const answer=JSON.parse(data.candidates?.[0]?.content?.parts?.filter(p=>p.text&&!p.thought).map(p=>p.text).join(''))
 Object.assign(record,{status:'complete',answer,usage:data.usageMetadata,completedAt:new Date().toISOString()});console.log(JSON.stringify(answer))
}catch(e){Object.assign(record,{status:'unknown-or-failed',error:e.message});throw e}finally{await fs.writeFile(report,JSON.stringify(record,null,2))}
