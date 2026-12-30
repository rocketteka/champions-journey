import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {api} from './replicate.mjs'
import {OUT} from './gemini.mjs'
import {LESSON} from './sauropod-lesson.mjs'

const ambience='Sound: only soft natural river ambience, a light breeze, gentle dry paper rustling and the visible action sounds. No speech, voices, singing, score, instrumental music or loud dinosaur roars. Warm, quiet, child-friendly environmental audio.'
const clips={
 'opening-audio':{duration:10,task:'retake',prompt:'Keep the existing video completely unchanged. Replace only its audio with a spacious quiet forest and river ambience. Soft rushing water and a gentle moving breeze accompany a camera flying past huge walking sauropods. A few soft low heavy footfalls recede behind the camera. Subtle paper rustle. Environmental sound only; no music, speech, narrator, singing or roars.'},
 'feeding-wide':{duration:10,image:'sauropod-feeding-wide-v1',camera:'dolly_in',prompt:`One continuous ten-second shot of this exact paper sauropod in this exact forest. The camera pushes in very slowly and gently toward the animal's shoulder and long neck, keeping all four feet visible. The sauropod is STANDING STILL, supported by four planted feet. Its feet, legs, torso and tail remain in the same place for the entire shot. Only its neck extends gently forward toward the RIGHT-hand branch, its small head reaches the nearest leaf cluster, and the mouth takes one delicate bite. The branch bends slightly on contact and returns softly. Its long neck visibly bridges the distance while the body does not move. The neck stays the same length and thickness. A tiny blink and a subtle swallow, calm and majestic. Preserve all papercraft curves, crisp folds, matte fibers, four-legged anatomy, forest layout and warm lighting. The two far background animals walk slowly away. No extra legs, body sliding, new animals, abrupt turns, morphs, cuts, text or teeth baring. ${ambience}`},
 'footsteps':{duration:6,image:'sauropod-footsteps-v1',camera:'static',prompt:`A single six-second ground-level close-up of this exact paper sauropod's feet, walking slowly from LEFT TO RIGHT. The camera remains beside the ground with only a tiny matching sideways drift. The raised front foot descends a few centimeters and settles firmly onto the ground. The animal's weight moves over the planted foot. Then the near rear foot lifts a little and advances in one measured step. At least three feet remain supporting the body during each slow step. The torso advances gently, no bouncing, jumping, running, floating feet, new legs or sliding planted feet. A few tiny paper grains move at the foot's edge, a nearby fern trembles very slightly. Preserve the broad rounded feet and layered jade paper. Keep the same environment and shadows. No cuts or text. Sound: two soft deep footfalls, faint paper creaks and fern rustle, light river ambience. No music, speech, narration or dramatic impacts.`},
 'feeding-close':{duration:6,image:'sauropod-feeding-close-v1',camera:'static',prompt:`One continuous six-second close-up of the same paper sauropod's small head beside the leafy branch. The camera is steady. The animal gently brings its mouth to one nearby leaf cluster, grips one small cluster and draws its head back only a few centimeters. The thin branch bends then releases softly. A subtle natural mouth closure and swallow, one relaxed blink. The head, eye, paper pleats and neck remain stable and the same shape. Quiet, elegant animal motion, restrained and unhurried. No speaking mouth, grin, tongue display, violent chewing, duplicated foliage, melting paper, aggressive expression or cuts. ${ambience}`},
 'departure':{duration:8,image:'sauropod-departure-v1',camera:'dolly_in',prompt:`One continuous eight-second wide shot of the same immense paper sauropod moving AWAY from the camera along the open river terrace toward the existing distant herd. The camera advances only slowly so the animal gradually becomes smaller, keeping its full body visible. It takes three slow weighted alternating steps. The body stays supported by planted legs, has almost no vertical bounce, and never leaps or runs. The tail makes a restrained counter-swing and the neck remains stable. It follows the open bank in the direction it already faces, with no turn toward the camera. The three existing distant animals continue walking along the same river route. Preserve the same anatomy, size, paper materials and fixed landscape. Camera translation creates gentle forest parallax. No additional animals, changing body proportions, terrain morphing, text or cuts. ${ambience}`},
}
const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
const file=id=>path.join(LESSON,`${id}.json`)
const save=async(id,r)=>{await fs.writeFile(file(id)+'.tmp',JSON.stringify(r,null,2));await fs.rename(file(id)+'.tmp',file(id))}
const redact=p=>{for(const[k,v]of Object.entries(p.input||{}))if(typeof v==='string'&&v.startsWith('data:'))p.input[k]='[inline local reference]';return p}
const [action,id]=process.argv.slice(2),c=clips[id]
if(!c)throw new Error('Unknown clip')
if(action==='submit'){
 try{await fs.access(file(id));throw new Error('Record exists: do not resubmit')}catch(e){if(e.code!=='ENOENT')throw e}
 const existing=[];for(const name of Object.keys(clips)){try{existing.push(JSON.parse(await fs.readFile(file(name),'utf8')))}catch(e){if(e.code!=='ENOENT')throw e}}
 const committed=existing.filter(r=>r.status!=='rejected').reduce((n,r)=>n+r.estimatedVideoCostUsd,0)
 if(committed+.08*c.duration>8)throw new Error('Lesson video budget exceeded')
 let input={task:c.task??'image_to_video',prompt:c.prompt,resolution:'1080p',fps:24,aspect_ratio:'16:9'},reference,referenceSha256
 if(c.task==='retake'){
  const prior=JSON.parse(await fs.readFile(path.join(OUT,'forward-flight-single-test/ltx.json'),'utf8'))
  reference=prior.localOutput;referenceSha256=prior.outputSha256
  Object.assign(input,{video:prior.outputUrl,retake_mode:'replace_audio',retake_start_time:0,retake_duration:10})
 }else{
  reference=path.join(OUT,'images',`${c.image}.png`)
  const jpeg=path.join(LESSON,`${id}-start.jpg`)
  execFileSync('ffmpeg',['-y','-v','error','-i',reference,'-q:v','2','-pix_fmt','yuvj444p','-frames:v','1',jpeg])
  const bytes=await fs.readFile(jpeg);referenceSha256=hash(bytes)
  Object.assign(input,{image:`data:image/jpeg;base64,${bytes.toString('base64')}`,duration:c.duration,camera_motion:c.camera,generate_audio:true})
 }
 const record={model:'lightricks/ltx-2.3-pro',input:{...input,...(input.image?{image:'[inline local reference]'}:{})},reference,referenceSha256,duration:c.duration,ratePerSecond:.08,estimatedVideoCostUsd:.08*c.duration,status:'submitting',submittedAt:new Date().toISOString()}
 await save(id,record)
 try{const prediction=redact(await api('/v1/models/lightricks/ltx-2.3-pro/predictions',{method:'POST',body:{input}}));Object.assign(record,{prediction,predictionId:prediction.id,status:prediction.status});await save(id,record);console.log(JSON.stringify({clip:id,predictionId:prediction.id,status:prediction.status,estimatedCostUsd:record.estimatedVideoCostUsd}))}
 catch(e){Object.assign(record,{status:e.httpStatus?'rejected':'unknown',error:e.message});await save(id,record);throw e}
}else if(action==='status'){
 const record=JSON.parse(await fs.readFile(file(id),'utf8'))
 if(!record.predictionId)throw new Error(`No prediction ID: ${record.status}`)
 if(!['succeeded','failed','canceled'].includes(record.status)){record.prediction=redact(await api(`/v1/predictions/${record.predictionId}`));record.status=record.prediction.status;await save(id,record)}
 if(record.status==='succeeded'&&!record.localOutput){
  const url=typeof record.prediction.output==='string'?record.prediction.output:record.prediction.output?.[0]
  if(!url?.startsWith('https://'))throw new Error('Unexpected media URL')
  const res=await fetch(url,{signal:AbortSignal.timeout(60000)});if(!res.ok)throw new Error(`Download HTTP ${res.status}`)
  const bytes=Buffer.from(await res.arrayBuffer()),localOutput=path.join(LESSON,`${id}.mp4`);await fs.writeFile(localOutput,bytes)
  const media=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','format=duration:stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate,channels','-of','json',localOutput],{encoding:'utf8'}))
  Object.assign(record,{localOutput,outputUrl:url,outputBytes:bytes.length,outputSha256:hash(bytes),media,calculatedVideoCostUsd:.08*(record.prediction.metrics?.video_output_duration_seconds??c.duration)})
  await save(id,record)
 }
 console.log(JSON.stringify({clip:id,status:record.status,error:record.prediction.error,output:record.localOutput,media:record.media,cost:record.calculatedVideoCostUsd}))
}else throw new Error('Choose submit or status')
