import fs from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
const env=await fs.readFile(new URL('../../../.env', import.meta.url),'utf8')
const key=env.match(/^gemini_api_key=(.+)$/m)[1].trim().replace(/^"|"$/g,'')
const [voice,out,style,...rest]=process.argv.slice(2);const text=rest.join(' ')
const res=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent`,{method:'POST',headers:{'content-type':'application/json','x-goog-api-key':key},body:JSON.stringify({contents:[{parts:[{text:`${style}\n\n${text}`}]}],generationConfig:{responseModalities:['AUDIO'],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:voice}}}}})})
const data=await res.json()
if(data.error){console.error(JSON.stringify(data.error));process.exit(1)}
const part=data.candidates?.[0]?.content?.parts?.find(p=>p.inlineData)
if(!part){console.error(JSON.stringify(data).slice(0,500));process.exit(1)}
await fs.writeFile(out+'.pcm',Buffer.from(part.inlineData.data,'base64'))
execFileSync('ffmpeg',['-y','-v','error','-f','s16le','-ar','24000','-ac','1','-i',out+'.pcm',out])
await fs.unlink(out+'.pcm')
console.log(JSON.stringify({voice,out,usage:data.usageMetadata}))
