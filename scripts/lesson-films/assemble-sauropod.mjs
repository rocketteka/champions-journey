import fs from 'node:fs/promises'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {OUT} from './gemini.mjs'
import {LESSON,NARRATION} from './sauropod-lesson.mjs'
const run=args=>execFileSync('ffmpeg',['-y','-v','error',...args],{stdio:'inherit'})
const media=path.join(LESSON,'delivery');await fs.mkdir(media,{recursive:true})
const segmentDefs=[
 {id:'opening',duration:10,video:path.join(OUT,'forward-flight-single-test/ltx-forward-flight.mp4'),audio:path.join(LESSON,'opening-audio.mp4')},
 ...[['feeding-wide',10],['footsteps',6],['feeding-close',6],['departure',8]].map(([id,duration])=>({id,duration,video:path.join(LESSON,`${id}.mp4`)})),
 {id:'robot',duration:20,video:path.join(LESSON,'robot-reveal.webm'),robot:true},
]
const normalized=[]
for(const s of segmentDefs){
 const output=path.join(LESSON,`edit-${s.id}.mp4`),args=['-i',s.video]
 if(process.argv.includes('--reuse-edits')){await fs.access(output);normalized.push(output);continue}
 if(s.audio)args.push('-i',s.audio)
 if(s.robot)args.push('-f','lavfi','-i','anullsrc=r=48000:cl=stereo')
 const ai=s.audio||s.robot?1:0
 const af=s.robot?`atrim=duration=${s.duration},asetpts=PTS-STARTPTS`:`aresample=48000,atrim=duration=${s.duration},asetpts=PTS-STARTPTS,loudnorm=I=-26:TP=-5:LRA=9,aresample=48000,afade=t=in:st=0:d=0.10,afade=t=out:st=${s.duration-.15}:d=0.15`
 args.push('-filter_complex',`[0:v]fps=24,scale=1920:1080:flags=lanczos,setsar=1,tpad=stop_mode=clone:stop_duration=1,trim=duration=${s.duration},setpts=PTS-STARTPTS[v];[${ai}:a]${af}[a]`,'-map','[v]','-map','[a]','-t',String(s.duration),'-c:v','libx264','-preset','medium','-crf','18','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-ar','48000','-ac','2','-movflags','+faststart',output)
 run(args);normalized.push(output)
 console.log(`Edited segment: ${s.id}`)
}
// All sources have exact frame counts and common encoding. An edit cut never interpolates unrelated views.
const picture=path.join(LESSON,'picture-and-scene-audio.mp4'),joinArgs=normalized.flatMap(p=>['-i',p]),joinFilters=[]
for(let i=0;i<normalized.length;i++){
 const duration=segmentDefs[i].duration
 joinFilters.push(`[${i}:v]trim=end_frame=${duration*24},setpts=N/(24*TB),settb=AVTB,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709[v${i}]`)
 joinFilters.push(`[${i}:a]aresample=48000,atrim=end_sample=${duration*48000},asetpts=N/SR/TB[a${i}]`)
}
joinFilters.push(normalized.map((_,i)=>`[v${i}][a${i}]`).join('')+'concat=n=6:v=1:a=1[v][a]')
run([...joinArgs,'-filter_complex',joinFilters.join(';'),'-map','[v]','-map','[a]','-t','60','-c:v','libx264','-preset','medium','-crf','18','-pix_fmt','yuv420p','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-c:a','aac','-b:a','192k','-ar','48000','-movflags','+faststart',picture])
// A quiet continuous wind bed bridges scene cuts and the model reveal; scene-specific foley remains above it.
const bed=path.join(LESSON,'wind-bed.wav');run(['-i',path.join(LESSON,'opening-audio.mp4'),'-vn','-af','atrim=duration=10,asetpts=PTS-STARTPTS,loudnorm=I=-37:TP=-9:LRA=7,aresample=48000','-ac','2','-c:a','pcm_s24le',bed])
const full=path.join(media,'sauropod-60s-ambience.mp4')
run(['-i',picture,'-stream_loop','-1','-i',bed,'-filter_complex','[0:a]aresample=48000,atrim=end_sample=2880000,asetpts=N/SR/TB[a];[1:a]atrim=end_sample=2880000,asetpts=N/SR/TB,afade=t=in:st=0:d=0.35,afade=t=out:st=58.5:d=1.5[b];[a][b]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.5:level=false:latency=true,atrim=end_sample=2880000,asetpts=N/SR/TB[out]','-map','0:v','-map','[out]','-t','60','-c:v','copy','-c:a','aac','-b:a','192k','-ar','48000','-movflags','+faststart',full])
run(['-i',full,'-map','0:v','-an','-c:v','copy','-movflags','+faststart',path.join(media,'sauropod-60s-picture-only.mp4')])
run(['-i',full,'-vn','-t','60','-c:a','pcm_s24le','-ar','48000','-ac','2',path.join(media,'sauropod-60s-ambience.wav')])
for(let i=0;i<3;i++){
 run(['-ss',String(i*20),'-i',full,'-t','20','-c:v','libx264','-preset','medium','-crf','18','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-ar','48000','-movflags','+faststart',path.join(media,`episode-${i+1}-ambience.mp4`)])
 run(['-ss',String(i*20+19.95),'-i',full,'-frames:v','1',path.join(media,`episode-${i+1}-end.jpg`)])
}
await fs.copyFile(path.join(OUT,'forward-flight-single-test/approved-b-start.jpg'),path.join(media,'poster.jpg'))
for(const f of ['elevenlabs-script-ru.txt','narration-ru.json','narration-ru.srt'])await fs.copyFile(path.join(LESSON,f),path.join(media,f))
const videoCosts=[]
for(const id of ['opening-audio','feeding-wide','footsteps','feeding-close','departure']){const r=JSON.parse(await fs.readFile(path.join(LESSON,`${id}.json`),'utf8'));videoCosts.push({id,predictionId:r.predictionId,seconds:r.prediction.metrics?.video_output_duration_seconds,costUsd:r.calculatedVideoCostUsd})}
const manifest={lessonId:'sauropod',lessonNumber:2,title:'Зауропод — путешествие великанов',model:'LTX 2.3 Pro',seconds:60,resolution:'1920x1080',fps:24,narrationStatus:'Prepared Russian script; ElevenLabs voice intentionally not generated.',fullFilm:'sauropod-60s-ambience.mp4',pictureOnly:'sauropod-60s-picture-only.mp4',ambienceStem:'sauropod-60s-ambience.wav',episodes:[1,2,3].map(i=>`episode-${i}-ambience.mp4`),poster:'poster.jpg',interactions:[{afterSeconds:20,question:'Какая часть тела помогает зауроподу доставать листья далеко от туловища?',answer:'Длинная шея',visual:'episode-1-end.jpg'},{afterSeconds:40,question:'Покажи порядок: движение, пауза, снова движение.',answer:['move','pause','move'],visual:'episode-2-end.jpg'}],robotMission:'Движение, пауза и снова движение. Повтори два раза.',videoCosts,newLtxCostUsd:videoCosts.reduce((n,r)=>n+r.costUsd,0),costNote:'Rate-card calculation for new LTX work only. Excludes the earlier approved opening, image generation, automated audio analysis, ElevenLabs and tax.',robotSource:'Existing public/models/sauropod.mpd with final lesson part states. Static assembled model shown with camera motion and motor highlighting; no simulated physical robot performance.',status:'complete-film-for-creative-review'}
await fs.writeFile(path.join(media,'manifest.json'),JSON.stringify(manifest,null,2))
const readme=`# Зауропод — путешествие великанов\n\n60 seconds · 1920 × 1080 · 24 fps · LTX 2.3 Pro animal footage.\n\n## Files\n\n- sauropod-60s-ambience.mp4: full film with environmental sound.\n- episode-1/2/3-ambience.mp4: three exact 20-second sections, ready for the lesson pauses.\n- sauropod-60s-picture-only.mp4: clean picture for voice editing.\n- sauropod-60s-ambience.wav: separate 48 kHz stereo 24-bit ambience stem.\n- elevenlabs-script-ru.txt: 81-word Russian voice script.\n- narration-ru.json and narration-ru.srt: timing guide. Times are intended voice windows, not a forced-alignment transcript.\n- poster.jpg and episode-*-end.jpg: poster and pause images.\n- manifest.json: timing, interactive prompts, provenance and video costs.\n\n## ElevenLabs recording\n\nUse one warm, curious Russian character voice. Each dinosaur line is voiceover, with no need for lip sync. Record each timed cue separately, leave the breathing room provided, and keep the original 60-second picture timing. Do not automatically speed up the voice to force a long take into a cue. The voice is intentionally not generated here, as requested.\n\n${NARRATION.map(c=>`- ${c.start}–${c.end}s: ${c.text}`).join('\n')}\n\nMix the narration as a separate track above the environmental stem. Lower the ambience during speech, especially around the close footsteps. The file already has conservative ambience levels; final loudness depends on the chosen voice recording.\n\n## Lesson actions\n\nAt 20 seconds, let the child select the long neck on the paused feeding image. At 40 seconds, let the child arrange or tap movement, pause, movement. The final section leads into the existing 67-page sauropod build and the app's move–pause–move mission repeated twice. Interaction time is outside the 60-second film. These actions are specified for integration; the current production app has not been changed or published by this film export.\n\n## Source and quality notes\n\nThe first ten seconds reuse the user-approved LTX picture. Its soundtrack was generated using an LTX audio-only retake; the film uses the original opening picture. Four new animal shots use one starting image each. The final twenty seconds show the exact existing WeDo model with camera movement, motor highlighting and command pictograms. No animation of unverified robot mechanics is presented as a physical test.\n\nNew LTX cost: $${manifest.newLtxCostUsd.toFixed(5)} (about $${manifest.newLtxCostUsd.toFixed(2)}). Excludes images, audio analysis, the prior opening and taxes. No new Kling or Seedance runs.\n\nFacts: [NHM — why sauropods grew large](https://www.nhm.ac.uk/discover/why-were-dinosaurs-so-big.html), [AMNH — sauropod herding evidence](https://www.amnh.org/explore/videos/dinosaurs-and-fossils/did-dinosaurs-travel-in-herds-or-packs). Paper colors are artistic choices. The robot model is a teaching reconstruction, not a biological reconstruction of one named species.\n\nVisuals are ready for the user's creative review. No ElevenLabs recording, production deployment or physical robot test is claimed.\n`
await fs.writeFile(path.join(media,'README.md'),readme)
console.log(JSON.stringify({fullFilm:full,newVideoCostUsd:manifest.newLtxCostUsd,delivery:media}))
