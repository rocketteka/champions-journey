import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { api, BENCH } from './replicate.mjs'
import { FORWARD, FORWARD_PROMPT } from './forward-flight-test.mjs'

const AUDIO_PROMPT = FORWARD_PROMPT.replace('cuts, text or audio.', 'cuts or text.') + ' Sound: environmental ambience and foley only. Gentle river water, wind through the forest, deep soft footfalls from the walking giants and subtle dry paper rustling. The nearest footsteps recede behind us as we fly past. Natural spacious sound, gentle enough for children. No speech, narration, singing or music.'
const MODELS = {
  'kling-3': { model:'kwaivgi/kling-v3-video', name:'Kling 3 Pro', rate:0.336, schema:'kwaivgi--kling-v3-video.json', fields:{mode:'pro'}, imageField:'start_image' },
  'seedance-1-5': { model:'bytedance/seedance-1.5-pro', name:'Seedance 1.5 Pro', rate:0.12, schema:'bytedance--seedance-1.5-pro-ui-schema.json', fields:{resolution:'1080p',fps:24,camera_fixed:false}, imageField:'image' },
}
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const recordFile = id => path.join(FORWARD,`${id}.json`)
async function save(id,record){await fs.writeFile(`${recordFile(id)}.tmp`,JSON.stringify(record,null,2));await fs.rename(`${recordFile(id)}.tmp`,recordFile(id))}
function redact(p){for(const [k,v] of Object.entries(p.input||{}))if(typeof v==='string'&&v.startsWith('data:'))p.input[k]='[inline approved B reference; SHA256 saved separately]';return p}

async function prepare(id){
  const m=MODELS[id];if(!m)throw new Error('Choose kling-3 or seedance-1-5')
  if(AUDIO_PROMPT.length>2500)throw new Error('Prompt exceeds Kling character limit')
  const prior=JSON.parse(await fs.readFile(path.join(FORWARD,'ltx.json'),'utf8'))
  const reference=path.join(FORWARD,'approved-b-start.jpg'),bytes=await fs.readFile(reference)
  if(hash(bytes)!==prior.referenceSha256)throw new Error('Approved reference changed')
  const input={...m.fields,[m.imageField]:`data:image/jpeg;base64,${bytes.toString('base64')}`,prompt:AUDIO_PROMPT,duration:10,generate_audio:true}
  const schemaFile=JSON.parse(await fs.readFile(path.join(BENCH,'schemas',m.schema),'utf8'))
  const schema=(schemaFile.latest_version?.openapi_schema??schemaFile).components.schemas.Input
  for(const k of Object.keys(input))if(!schema.properties[k])throw new Error(`Unsupported field ${k}`)
  if(input.end_image||input.last_frame_image)throw new Error('This approved test must have one starting image only')
  return {m,input,reference,referenceSha256:hash(bytes)}
}

async function submit(id){
  try{await fs.access(recordFile(id));throw new Error('Submission record exists; use status, do not resubmit')}catch(e){if(e.code!=='ENOENT')throw e}
  const {m,input,reference,referenceSha256}=await prepare(id)
  const record={model:m.model,name:m.name,scope:'User approved LTX forward route and requested same test on remaining two finalists. Native ambience enabled for audio evaluation.',input:{...input,[m.imageField]:'[approved B image inline]'},reference,referenceSha256,visualPromptMatches:path.join(FORWARD,'motion-prompt.txt'),audioDifference:'Removed no-audio instruction and appended environmental sound direction; original LTX benchmark is silent.',ratePerSecond:m.rate,estimatedVideoCostUsd:m.rate*10,status:'submitting',submittedAt:new Date().toISOString()}
  await save(id,record)
  await fs.writeFile(path.join(FORWARD,'motion-and-ambience-prompt.txt'),AUDIO_PROMPT+'\n')
  try{
    const prediction=redact(await api(`/v1/models/${m.model}/predictions`,{method:'POST',body:{input}}))
    Object.assign(record,{prediction,predictionId:prediction.id,status:prediction.status});await save(id,record)
    console.log(JSON.stringify({model:m.name,id:prediction.id,status:prediction.status,estimatedCostUsd:record.estimatedVideoCostUsd,audio:true,reference:'Same approved B only; no end image'}))
  }catch(e){Object.assign(record,{status:e.httpStatus?'rejected':'unknown',error:e.message});await save(id,record);throw e}
}

async function status(id){
  const record=JSON.parse(await fs.readFile(recordFile(id),'utf8'))
  if(!record.predictionId){console.log(JSON.stringify({model:id,status:record.status,error:record.error}));return}
  if(!['succeeded','failed','canceled'].includes(record.status)){record.prediction=redact(await api(`/v1/predictions/${record.predictionId}`));record.status=record.prediction.status;await save(id,record)}
  if(record.status==='succeeded'&&!record.localOutput){
    const url=typeof record.prediction.output==='string'?record.prediction.output:record.prediction.output?.[0]
    if(!url?.startsWith('https://'))throw new Error('Unexpected output URL')
    const response=await fetch(url,{signal:AbortSignal.timeout(60000)})
    if(!response.ok)throw new Error(`Download HTTP ${response.status}`)
    const bytes=Buffer.from(await response.arrayBuffer()),localOutput=path.join(FORWARD,`${id}-forward-flight.mp4`)
    await fs.writeFile(localOutput,bytes)
    const media=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','format=duration:stream=index,codec_type,codec_name,width,height,r_frame_rate,sample_rate,channels','-of','json',localOutput],{encoding:'utf8'}))
    Object.assign(record,{localOutput,outputUrl:url,outputBytes:bytes.length,outputSha256:hash(bytes),media,calculatedVideoCostUsd:record.ratePerSecond*(record.prediction.metrics?.video_output_duration_seconds??10),costBasis:record.prediction.metrics?.video_output_duration_seconds?'Published rate multiplied by provider duration metric; not an invoice':'Published rate multiplied by requested duration; not an invoice'})
    await save(id,record)
  }
  console.log(JSON.stringify({model:id,status:record.status,error:record.prediction.error,output:record.localOutput,metrics:record.prediction.metrics,media:record.media,calculatedVideoCostUsd:record.calculatedVideoCostUsd}))
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [action,id]=process.argv.slice(2)
  if(!MODELS[id])throw new Error('Choose kling-3 or seedance-1-5')
  if(action==='submit')await submit(id)
  else if(action==='status')await status(id)
  else if(action==='check'){const {m,referenceSha256}=await prepare(id);console.log(JSON.stringify({model:m.name,promptCharacters:AUDIO_PROMPT.length,referenceSha256,estimatedCostUsd:m.rate*10,valid:true}))}
  else throw new Error('Choose check, submit or status')
}
