import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { OUT } from './gemini.mjs'
import { api } from './replicate.mjs'

export const FORWARD = path.join(OUT, 'forward-flight-single-test')
export const FORWARD_PROMPT = `One continuous ten-second forward-flying camera shot, starting exactly from this image. The camera is already beside the huge jade sauropod, on its right at shoulder height, looking forward down the river. Fly FORWARD briskly along the open river corridor while keeping the lens aimed ahead. During the first three seconds, pass the giant's shoulder, neck and head on our LEFT; its enormous paper folds move quickly past the left edge and then the whole giant is BEHIND the camera and out of view. It stays full-size and remains in the world behind us. Do not follow it, shrink it, turn back toward it or replace it with another giant. During seconds 3–10, keep flying onward down the river, overtaking the nearest smaller herd members from above and beside them, and finish much farther along the valley looking toward the warm light. The far river bend grows nearer as we travel. Nearby trees, paper banks and animal backs pass the camera quickly; distant forest moves slowly. This is real camera translation through a fixed landscape, with continuous perspective and occlusion, not a zoom, orbit, dissolve or a moving flat backdrop. The sauropods keep walking forward with slow weighted alternating steps and restrained neck and tail motion while the camera overtakes them. Preserve the existing herd, their fine pleated paper anatomy, matte fibers, ochre terraced banks, teal paper river and intricate forest. Calm majestic animals, exhilarating camera flight, stable scenery. No new animals entering the foreground, morphing, floating feet, cuts, text or audio.`

const recordFile = path.join(FORWARD, 'ltx.json')
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const save = async record => { await fs.writeFile(`${recordFile}.tmp`, JSON.stringify(record,null,2)); await fs.rename(`${recordFile}.tmp`,recordFile) }
function redact(prediction){for(const [k,v] of Object.entries(prediction.input||{}))if(typeof v==='string'&&v.startsWith('data:'))prediction.input[k]='[inline approved B reference; SHA256 saved separately]';return prediction}

async function submit(){
  await fs.mkdir(FORWARD,{recursive:true})
  try { await fs.access(recordFile); throw new Error('One-model economy test already has a submission record; no resubmission') } catch(e) { if(e.code!=='ENOENT')throw e }
  const original=path.join(OUT,'images/herd-reframe-b-flight-with-giants.png')
  const reference=path.join(FORWARD,'approved-b-start.jpg')
  execFileSync('ffmpeg',['-y','-v','error','-i',original,'-vf','scale=2752:1536','-q:v','2','-pix_fmt','yuvj444p','-frames:v','1',reference])
  const bytes=await fs.readFile(reference)
  const input={task:'image_to_video',image:`data:image/jpeg;base64,${bytes.toString('base64')}`,prompt:FORWARD_PROMPT,duration:10,resolution:'1080p',fps:24,aspect_ratio:'16:9',camera_motion:'dolly_in',generate_audio:false}
  // Deliberately use no last_frame_image: no independently invented endpoint can force scene morphing.
  const record={model:'lightricks/ltx-2.3-pro',name:'LTX 2.3 Pro',scope:'One corrected 10-second test only, per user economy instruction',input:{...input,image:'[approved B image inline]'},originalReference:original,reference,referenceSha256:hash(bytes),estimatedVideoCostUsd:0.8,ratePerSecond:0.08,status:'submitting',submittedAt:new Date().toISOString()}
  await fs.writeFile(path.join(FORWARD,'motion-prompt.txt'),FORWARD_PROMPT+'\n')
  await save(record)
  try{
    const prediction=redact(await api('/v1/models/lightricks/ltx-2.3-pro/predictions',{method:'POST',body:{input}}))
    Object.assign(record,{prediction,predictionId:prediction.id,status:prediction.status});await save(record)
    console.log(JSON.stringify({id:prediction.id,status:prediction.status,estimatedCostUsd:0.8,reference:'User-selected B only; no end image'}))
  }catch(e){Object.assign(record,{status:e.httpStatus?'rejected':'unknown',error:e.message});await save(record);throw e}
}

async function status(){
  const record=JSON.parse(await fs.readFile(recordFile,'utf8'))
  if(!record.predictionId){console.log(JSON.stringify({status:record.status,error:record.error}));return}
  if(!['succeeded','failed','canceled'].includes(record.status)){record.prediction=redact(await api(`/v1/predictions/${record.predictionId}`));record.status=record.prediction.status;await save(record)}
  if(record.status==='succeeded'&&!record.localOutput){
    const url=typeof record.prediction.output==='string'?record.prediction.output:record.prediction.output?.[0]
    if(!url?.startsWith('https://'))throw new Error('Unexpected output URL')
    const response=await fetch(url,{signal:AbortSignal.timeout(60000)})
    if(!response.ok)throw new Error(`Download HTTP ${response.status}`)
    const bytes=Buffer.from(await response.arrayBuffer())
    const localOutput=path.join(FORWARD,'ltx-forward-flight.mp4')
    await fs.writeFile(localOutput,bytes)
    Object.assign(record,{localOutput,outputUrl:url,outputBytes:bytes.length,outputSha256:hash(bytes),calculatedVideoCostUsd:0.08*(record.prediction.metrics?.video_output_duration_seconds??10)})
    await save(record)
  }
  console.log(JSON.stringify({status:record.status,error:record.prediction.error,output:record.localOutput,metrics:record.prediction.metrics,calculatedVideoCostUsd:record.calculatedVideoCostUsd}))
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(process.argv[2]==='submit')await submit()
  else if(process.argv[2]==='status')await status()
  else throw new Error('Choose submit or status')
}
