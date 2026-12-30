/** Replace lesson media URLs without rebuilding the web or iOS app. */
import {readFile,writeFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {accessToken} from './cli-token.mjs'
const file=process.argv[2]??'shared/dimetrodon-pilot.json'
const manifest=JSON.parse(await readFile(file,'utf8'))
const urls=[manifest.poster,manifest.hide,...(manifest.episodes?.ru??[]),...Object.values(manifest.audio?.ru??{})]
if(manifest.version!==1 || manifest.episodes?.ru?.length!==3 || !urls.every(u=>typeof u==='string'&&u.startsWith('https://')))throw new Error('Expected a complete pilot manifest with HTTPS media URLs')
const bucket='champions-journey-97f98.firebasestorage.app',name='lesson-media/dimetrodon/current.json',auth=await accessToken()
const old=await fetch(`https://storage.googleapis.com/storage/v1/b/${bucket}/o/${encodeURIComponent(name)}`,{headers:{Authorization:`Bearer ${auth}`}})
if(!old.ok&&old.status!==404)throw new Error(`Configuration lookup: ${old.status}`)
const existing=old.ok?await old.json():null,token=existing?.metadata?.firebaseStorageDownloadTokens??randomUUID(),generation=existing?.generation??'0'
const boundary='manifest_'+randomUUID(),meta={name,contentType:'application/json',cacheControl:'no-cache,max-age=0',metadata:{firebaseStorageDownloadTokens:token}}
const body=`--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(manifest)}\r\n--${boundary}--\r\n`
const r=await fetch(`https://storage.googleapis.com/upload/storage/v1/b/${bucket}/o?uploadType=multipart&ifGenerationMatch=${generation}`,{method:'POST',headers:{Authorization:`Bearer ${auth}`,'Content-Type':`multipart/related; boundary=${boundary}`},body})
if(!r.ok)throw new Error(`Configuration update: ${r.status}`)
const url=`https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(name)}?alt=media&token=${token}`
const check=await fetch(url,{cache:'no-store'});if(!check.ok || JSON.stringify(await check.json())!==JSON.stringify(manifest))throw new Error('Configuration readback failed')
await writeFile('shared/lesson-media-source.json',JSON.stringify({dimetrodon:url},null,2)+'\n')
console.log('Live lesson media configuration updated and verified')
