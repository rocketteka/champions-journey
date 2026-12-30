import test from 'node:test'
import assert from 'node:assert/strict'
import { Group } from 'three'
import { applyPartStates } from '../src/player/model-state.ts'
import { buildTimeline } from '../src/player/build-timeline.ts'
const rotation=[1,0,0,0,1,0,0,0,1]
test('a support disappears, is reused elsewhere, and returns when stepping backwards',()=>{
 const root=new Group(), part=new Group();part.name='build-part-0001.ldr';root.add(part)
 const state=(visible,position)=>[{id:part.name,visible,position,rotation}]
 applyPartStates(root,state(true,[0,24,0]));assert.deepEqual(part.position.toArray(),[0,24,0])
 part.visible=true;applyPartStates(root,state(false,[0,24,0]));assert.equal(part.visible,false)
 part.visible=true;applyPartStates(root,state(true,[80,-48,20]));assert.equal(part.visible,true)
 assert.deepEqual(part.position.toArray(),[80,-48,20])
 part.visible=true;applyPartStates(root,state(true,[0,24,0]));assert.deepEqual(part.position.toArray(),[0,24,0])
 part.visible=false;applyPartStates(root,state(true,[0,24,0]));assert.equal(part.visible,false)
})
test('invalid part transforms and unknown physical parts fail clearly',()=>{
 const frame={n:1,modelStep:0,addsParts:false}
 const valid={id:'build-part-0001.ldr',visible:true,position:[1,2,3],rotation}
 assert.throws(()=>buildTimeline(1,[{...frame,partStates:[{...valid,position:[1,NaN,3]}]}]))
 assert.throws(()=>buildTimeline(1,[{...frame,partStates:[valid,valid]}]))
 assert.throws(()=>applyPartStates(new Group(),[valid]))
})
