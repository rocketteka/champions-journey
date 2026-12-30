import test from 'node:test'
import assert from 'node:assert/strict'
import * as Blockly from 'blockly/core'
import { registerWedoBlocks } from '../src/editor/wedo-blocks.ts'
import { WedoRunner } from '../src/editor/wedo-runner.ts'
import { SmartHub } from '../src/hub/smarthub.ts'
import { NativeBridgeTransport } from '../src/transport/native-bridge.ts'
import { encodeMotorPower } from '../src/protocol/messages.ts'
import { CHAR_OUTPUT_COMMAND, CHAR_PORT_TYPE, CHAR_SENSOR_VALUE, WEDO_CONNECTION } from '../src/protocol/uuids.ts'
import { programFor } from '../src/lesson/programs.ts'
import { dinosaurDeck } from '../src/lesson/decks/dinosaur.ts'
import course from '../shared/dinosaur-world.json'
import { lessonDone, markStage, rememberStep, replaceProgress, unlocked } from '../src/curriculum/progress.ts'

registerWedoBlocks()
globalThis.localStorage = { getItem: () => null, setItem() {} }
globalThis.dispatchEvent = () => true

class Transport {
  connected = false
  deviceName = 'LPF2 test'
  callbacks = new Map()
  writes = []
  beforeWrite = async () => {}
  disconnectListeners = []
  async connect() { this.connected = true }
  async reconnect() { await this.connect() }
  async disconnect() { this.connected = false; for (const cb of this.disconnectListeners) cb() }
  has(uuid) { return [CHAR_OUTPUT_COMMAND, CHAR_PORT_TYPE, CHAR_SENSOR_VALUE].includes(uuid) }
  async subscribe(uuid, cb) {
    this.callbacks.set(uuid, cb)
    if (uuid === CHAR_PORT_TYPE) cb(new DataView(Uint8Array.from([1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0]).buffer))
  }
  async write(uuid, data) { await this.beforeWrite(data); this.writes.push([uuid, [...data]]) }
  onDisconnected(cb) { this.disconnectListeners.push(cb) }
  emit(uuid, bytes) { this.callbacks.get(uuid)?.(new DataView(Uint8Array.from(bytes).buffer)) }
}

async function rig(state) {
  const transport = new Transport()
  const hub = new SmartHub(transport)
  await hub.connect()
  const workspace = new Blockly.Workspace()
  workspace.highlightBlock = () => {}
  Blockly.serialization.workspaces.load(state, workspace)
  const messages = []
  const runner = new WedoRunner(workspace, hub, (message, error) => messages.push({ message, error }))
  return { transport, hub, workspace, runner, messages, close: async () => { runner.dispose(); workspace.dispose(); await hub.disconnect() } }
}
const motors = (transport) => transport.writes.filter(([uuid, data]) => uuid === CHAR_OUTPUT_COMMAND && data[0] === 1).map(([, data]) => data)
const tick = () => new Promise((resolve) => setTimeout(resolve, 10))

test('WeDo direct motor mode uses signed percent, zero stop, and clamps extremes', () => {
  assert.deepEqual([...encodeMotorPower(1, 35)], [1, 1, 2, 35])
  assert.deepEqual([...encodeMotorPower(2, -40)], [2, 1, 2, 216])
  assert.deepEqual([...encodeMotorPower(1, 0)], [1, 1, 2, 0])
  assert.deepEqual([...encodeMotorPower(1, 500)], [1, 1, 2, 100])
})

test('all eleven lesson examples execute through restored Blockly → runtime → WeDo packets', async () => {
  for (const lesson of course.lessons) {
    assert.deepEqual(lesson.stages, ['watch', 'build', 'code'])
    assert.equal(lesson.hardware, 'wedo')
    const deck = await dinosaurDeck(lesson.id)
    assert.equal(deck.slides.find((slide) => slide.kind === 'model').model.ldraw, lesson.model)
    assert.equal(deck.slides.at(-1).kind, 'finish')
    const program = programFor(lesson.id)
    const r = await rig(program.workspace)
    const waits = []
    r.runner.robot.wait = async (seconds) => { assert.ok(seconds > 0 && seconds <= 4); waits.push(seconds) }
    await r.runner.run()
    assert.equal(r.messages.filter((message) => message.error).length, 0, lesson.id)
    assert.ok(motors(r.transport).some((data) => data[3] > 0), lesson.id)
    assert.equal(motors(r.transport).at(-1)[3], 0, lesson.id)
    assert.ok(waits.length >= 2)
    assert.equal(r.runner.isRunning, false)
    await r.close()
  }
})

test('stop interrupts a long wait and never reaches the next motor command', async () => {
  const r = await rig(programFor('dimetrodon').workspace)
  const running = r.runner.run({ kind: 'text', code: 'await robot.forward(); await robot.wait(60); await robot.backward();' })
  await tick()
  r.runner.stop()
  await running
  assert.deepEqual(motors(r.transport).map((data) => data[3]), [60, 0])
  assert.equal(r.runner.isRunning, false)
  await r.close()
})

test('stop during an in-flight motor write prevents any following motion', async () => {
  const r = await rig(programFor('dimetrodon').workspace)
  let release
  const gate = new Promise((resolve) => { release = resolve })
  r.transport.beforeWrite = async (data) => { if (data[0] === 1 && data[3] !== 0) await gate }
  const running = r.runner.run({ kind: 'text', code: 'await robot.forward(); await robot.backward();' })
  await tick(); r.runner.stop(); release(); await running
  assert.deepEqual(motors(r.transport).map((data) => data[3]), [60, 0])
  await r.close()
})

test('an empty forever block yields to Stop instead of freezing the editor', async () => {
  const r = await rig({ blocks: { languageVersion: 0, blocks: [{ type: 'robolab_start', next: { block: { type: 'robolab_forever' } } }] } })
  const running = r.runner.run()
  await tick(); r.runner.stop(); await running
  assert.equal(r.runner.isRunning, false)
  assert.ok(!r.messages.some((message) => message.error))
  await r.close()
})

test('disconnect aborts the program; disposing while awaiting does not touch a dead workspace', async () => {
  const r = await rig(programFor('dimetrodon').workspace)
  const running = r.runner.run({ kind: 'text', code: 'await robot.forward(); await robot.wait(60); await robot.backward();' })
  await tick()
  await r.transport.disconnect()
  r.runner.dispose()
  r.workspace.highlightBlock = () => { throw new Error('disposed workspace') }
  await running
  assert.equal(r.runner.isRunning, false)
  assert.equal(motors(r.transport).length, 1)
  await r.close()
})

test('native WeDo discovery, acknowledged write queue, and cancellation across reconnect', async () => {
  const calls = []
  let release
  const gate = new Promise((resolve) => { release = resolve })
  globalThis.window = { webkit: { messageHandlers: { robolabHub: { postMessage: async (args) => {
    calls.push(args)
    if (args.method === 'connect') return { name: 'LPF2', found: [{ characteristic: CHAR_OUTPUT_COMMAND }] }
    if (args.method === 'write') await gate
    return {}
  } } } } }
  const transport = new NativeBridgeTransport(WEDO_CONNECTION)
  await transport.connect()
  assert.equal(calls[0].services[0], WEDO_CONNECTION.services[0])
  const first = transport.write(CHAR_OUTPUT_COMMAND, new Uint8Array([1, 1, 2, 35]))
  const queued = transport.write(CHAR_OUTPUT_COMMAND, new Uint8Array([1, 1, 2, 40]))
  const rejected = assert.rejects(queued, /Хаб отключён/)
  await tick()
  assert.equal(calls.filter((call) => call.method === 'write').length, 1)
  assert.equal(calls.find((call) => call.method === 'write').noResponse, false)
  window.__robolabHub.onDisconnected()
  await transport.connect()
  release(); await first; await rejected
  assert.equal(calls.filter((call) => call.method === 'write').length, 1)
})

test('adding intro and coding preserves old build progress and access to started lessons', () => {
  replaceProgress({ champion: 'dino', lessons: { dimetrodon: { build: true }, plesiosaurus: { step: 7 } } })
  assert.equal(lessonDone('dimetrodon'), false)
  assert.equal(unlocked(3, course), true)
  assert.equal(unlocked(4, course), false)
  markStage('dimetrodon', 'watch')
  assert.equal(lessonDone('dimetrodon'), false)
  markStage('dimetrodon', 'code')
  assert.equal(lessonDone('dimetrodon'), true)
  assert.equal(unlocked(2, course), true)
  rememberStep('sauropod', 5)
  assert.equal(unlocked(2, course), true)
})
