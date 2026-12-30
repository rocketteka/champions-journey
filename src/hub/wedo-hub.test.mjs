import { test } from 'node:test'
import assert from 'node:assert/strict'
import { WedoHub, WEDO_PORT, WEDO_OUTPUT } from './wedo-hub.ts'
class Transport {
 connected=false; writes=[]; listeners={}; disconnectHandlers=[]; gate=null
 has(){return true} onDisconnected(cb){this.disconnectHandlers.push(cb)}
 async connect(){this.connected=true}
 async disconnect(){this.connected=false;this.disconnectHandlers.forEach(f=>f())}
 async subscribe(id,cb){this.listeners[id]=cb}
 async write(id,data){this.writes.push([...data]);if(this.gate&&data[3])await this.gate}
 motor(port=1,type=1){this.listeners[WEDO_PORT](new DataView(new Uint8Array([port,1,0,type]).buffer))}
}
test('only exactly one announced WeDo motor can run; sensor is not treated as motor',async()=>{
 const t=new Transport(), h=new WedoHub(t);await h.connect();await assert.rejects(h.start());
 t.motor(1,35);await assert.rejects(h.start());t.motor(2);assert.equal(h.motorReady,true);
 await h.start(200);await h.stop();assert.deepEqual(t.writes.at(-3),[2,1,2,35]);assert.deepEqual(t.writes.slice(-2),[[1,1,2,0],[2,1,2,0]]);
})
test('release during an in-flight start sends stop after that write, never stale start',async()=>{
 const t=new Transport(),h=new WedoHub(t);await h.connect();t.motor();await h.stop();
 let release;t.gate=new Promise(r=>release=r);const start=h.start();await new Promise(r=>setImmediate(r));const stop=h.stop();release();await Promise.all([start,stop]);
 assert.deepEqual(t.writes.slice(-2),[[1,1,2,0],[2,1,2,0]]);
})
test('release before queued start prevents energizing the motor',async()=>{
 const t=new Transport(),h=new WedoHub(t);await h.connect();t.motor();await h.stop();t.writes=[];
 await Promise.all([h.start(),h.stop()]);assert.equal(t.writes.some(d=>d[3]!==0),false);
})
test('disconnect forgets discovered ports and disallows subsequent starts',async()=>{
 const t=new Transport(),h=new WedoHub(t);await h.connect();t.motor();await h.disconnect();assert.equal(h.motorReady,false);await assert.rejects(h.start());
})
test('motor automatically stops at its requested duration',async()=>{
 const t=new Transport(),h=new WedoHub(t);await h.connect();t.motor();await h.stop();await h.start(200);await new Promise(r=>setTimeout(r,240));assert.deepEqual(t.writes.slice(-2),[[1,1,2,0],[2,1,2,0]]);
})
