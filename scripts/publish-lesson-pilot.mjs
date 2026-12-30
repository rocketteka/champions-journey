/** Publish versioned lesson media, keeping binary assets outside Git and the app bundle. */
import { accessToken } from './cli-token.mjs'
import { readFile, writeFile, readdir } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
const source = resolve('artifacts/lesson-concepts/dimetrodon-pilot/publish')
const names = (await readdir(source)).sort()
const required = ['poster.png','hide.png',...Array.from({length:3},(_,i)=>`episode-${i+1}-ru.mp4`)]
for(const file of required) if(!names.includes(file)) throw new Error(`Missing required media: ${file}`)
const files = await Promise.all(names.map(async name => ({name,data:await readFile(resolve(source,name))})))
const digest = createHash('sha256'); for(const f of files) digest.update(f.name).update(f.data)
const revision = digest.digest('hex').slice(0,16)
const bucket = 'champions-journey-97f98.firebasestorage.app'
const prefix = `lesson-media/dimetrodon/${revision}/`
const token = randomUUID(), auth = await accessToken(), urls = {}
for(const {name,data} of files) {
 const object = prefix+name, contentType = name.endsWith('.png')?'image/png':name.endsWith('.mp3')?'audio/mpeg':'video/mp4'
 const boundary = `lesson_${randomUUID()}`
 const meta = {name:object,contentType,cacheControl:'public,max-age=31536000,immutable',metadata:{firebaseStorageDownloadTokens:token,sha256:createHash('sha256').update(data).digest('hex')}}
 const body = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`),data,Buffer.from(`\r\n--${boundary}--\r\n`)])
 const response=await fetch(`https://storage.googleapis.com/upload/storage/v1/b/${bucket}/o?uploadType=multipart&ifGenerationMatch=0`,{method:'POST',headers:{Authorization:`Bearer ${auth}`,'Content-Type':`multipart/related; boundary=${boundary}`},body})
 let downloadToken=token
 if(response.status===412){
  const existing=await fetch(`https://storage.googleapis.com/storage/v1/b/${bucket}/o/${encodeURIComponent(object)}`,{headers:{Authorization:`Bearer ${auth}`}})
  if(!existing.ok)throw new Error(`Cannot verify existing ${name}`)
  const record=await existing.json();if(record.metadata?.sha256!==meta.metadata.sha256)throw new Error(`Existing media differs: ${name}`)
  downloadToken=record.metadata.firebaseStorageDownloadTokens
 }else if(!response.ok)throw new Error(`Upload ${name}: ${response.status}`)
 const url=`https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(object)}?alt=media&token=${downloadToken}`
 const check=await fetch(url);if(!check.ok)throw new Error(`Download verification ${name}: ${check.status}`)
 const bytes=Buffer.from(await check.arrayBuffer());if(createHash('sha256').update(bytes).digest('hex')!==meta.metadata.sha256)throw new Error(`Download hash mismatch: ${name}`)
 urls[name]=url;console.log(`Published and verified ${name} (${data.length} bytes)`)
}
const audio=Object.fromEntries(names.filter(n=>n.endsWith('-ru.mp3')).map(n=>[n.slice(0,-7),urls[n]]))
await writeFile('shared/dimetrodon-pilot.json',JSON.stringify({version:1,revision,poster:urls['poster.png'],hide:urls['hide.png'],episodes:{ru:[1,2,3].map(i=>urls[`episode-${i}-ru.mp4`])},audio:{ru:audio},plannedLanguages:['ru','kk','en']},null,2)+'\n')
console.log('Pilot manifest saved; media stays outside Git')
