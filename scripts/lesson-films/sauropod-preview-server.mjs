import fs from 'node:fs/promises'
import path from 'node:path'
import {createServer} from 'vite'
import {ROOT} from './gemini.mjs'
import {LESSON} from './sauropod-lesson.mjs'
const exportPlugin={name:'film-export',configureServer(server){server.middlewares.use('/__film_export',async(req,res)=>{
 if(req.method!=='POST'){res.statusCode=405;res.end();return}
 const name=new URL(req.url,'http://127.0.0.1').searchParams.get('name')
 if(!['robot-reveal.webm','robot-poster.png','robot-details.json'].includes(name)){res.statusCode=400;res.end();return}
 try{
  const chunks=[];let size=0
  for await(const c of req){size+=c.length;if(size>150_000_000)throw new Error('Export too large');chunks.push(c)}
  await fs.writeFile(path.join(LESSON,name),Buffer.concat(chunks))
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify({saved:name,bytes:size}))
 }catch(e){res.statusCode=500;res.end(e.message)}
})}}
const server=await createServer({configFile:false,root:ROOT,plugins:[exportPlugin],server:{host:'127.0.0.1',port:8771,strictPort:true},appType:'mpa'})
await server.listen();console.log('Sauropod film review: http://127.0.0.1:8771/artifacts/lesson-concepts/production-v2/sauropod-lesson-v1/robot-render.html')
