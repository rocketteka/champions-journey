/**
 * The motion clips of every lesson film: two or three LTX 2.3 Pro clips per
 * lesson, each from one approved hero still (`hero-shots.mjs`), for the beats
 * that need real movement; everything else moves in the compositor.
 *   node scripts/lesson-films/film/clips.mjs <lesson|all> [--dry] [--jobs=8]
 * Runs `ltx-clip.mjs` for every clip that has no record yet. Paid: $0.48 per 6 s clip.
 * Small motions only: LTX overshoots ("a little" became a full turn on Dimetrodon).
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { FILMS, ROOT } from './paths.mjs'

const KEEP = 'Preserve the exact character design, colours, pattern and proportions; no morphing, no extra limbs, no cuts, no text.'
const S6 = 'One continuous six-second shot.'
const c = (id, still, camera, motion, sound) => ({ id, still, camera, seconds: 6, prompt: `${S6} ${motion} ${KEEP} Sound: ${sound}; no music, no speech.` })

export const CLIPS = {
  sauropod: [
    c('foot', 's1-foot-down', 'static', 'The enormous foot of the sauropod finishes coming down onto the ground in front of the camera with a heavy soft thud, dust puffs up around it and drifts, the ferns shake once; the giant body above shifts its weight slowly forward, then everything settles.', 'one deep heavy footstep, drifting dust, rustling ferns'),
    c('walk', 's5-walk', 'dolly_left', 'The sauropod walks steadily from right to left across the valley in side view: slow, heavy, deliberate steps, one foot at a time, the long neck swaying very gently, the tail held out; the camera tracks sideways to follow it.', 'slow heavy footsteps, a light breeze, distant birds'),
    c('neck', 's3-neck-tree', 'static', 'The sauropod keeps all four feet planted and slowly stretches its neck a little higher into the tree crown, pulls off a mouthful of leaves and chews calmly, a few leaves flutter down; the tree sways slightly.', 'leaves rustling, a soft munching, a light breeze'),
  ],
  plesiosaurus: [
    c('surface', 's1-surface', 'static', "The plesiosaur's head and neck rise a little further out of the calm sea with water streaming off, it turns its head slowly toward the camera and blinks once, small waves ripple outward and drops sparkle; the body stays under the water.", 'water dripping, gentle waves, a sea breeze'),
    c('glide', 's3-glide', 'dolly_left', 'The plesiosaur glides forward through the clear blue water with one slow powerful stroke of all four flippers, trailing small bubbles, the small fish darting away ahead of it; the neck stays level; the camera drifts sideways to follow.', 'an underwater hush, bubbles, a soft whoosh'),
    c('gulp', 's5-fish-stop', 'static', 'The plesiosaur hangs almost still in the water, then makes one quick small snap forward with its head to catch the small silver fish right in front of its snout, a big bubble rises, and it settles back calmly, the flippers making tiny balancing movements.', 'an underwater hush, one soft gulp, rising bubbles'),
  ],
  stegosaurus: [
    c('tail', 's1-tail-swing', 'static', "The stegosaurus's spiked tail finishes one big sweep past the camera from right to left, leaves and dust flying, then swings back slowly to rest as the animal settles and glances toward the camera; the feet stay planted.", 'a whoosh, rustling leaves, drifting dust'),
    c('walk', 's5-walk', 'dolly_left', 'The stegosaurus walks steadily from right to left through the fern clearing in side view: slow heavy steps, one foot at a time, the plates swaying very slightly, the tail swinging gently; the camera tracks sideways to follow.', 'heavy footsteps on soft ground, ferns brushing, a breeze'),
    c('predator', 's3-predator', 'static', 'The stegosaurus keeps its feet planted and slowly raises its spiked tail a little higher, pointing it at the dark predator silhouette far behind; the predator takes two slow steps back into the mist and fades away; the stegosaurus lowers its tail slightly and relaxes.', 'a low hiss, wind in the trees, distant retreating footsteps'),
  ],
  pteranodon: [
    c('sky', 's1-sky', 'static', 'The pteranodon soars slowly overhead across the blue sky with its wings held wide, the wing tips flexing gently in the air, one slow easy wingbeat, the sun glowing through the wing membranes; the clouds drift slightly.', 'wind, a distant sea, one soft wing whoosh'),
    c('fish', 's2-fish-waves', 'dolly_left', 'The pteranodon glides low over the waves, dips its beak into the water for a moment and snatches the small silver fish with a splash, then lifts back up with one wingbeat, water drops flying; the camera tracks sideways.', 'waves, a splash, a wingbeat, sea wind'),
    c('flap', 's5-flap-side', 'dolly_left', 'The pteranodon flies from right to left low over calm water in side view with steady even wingbeats, body level, beak forward; the camera tracks sideways to follow.', 'rhythmic wingbeats, wind, lapping water'),
  ],
  parasaurolophus: [
    c('fog', 's1-fog-crest', 'static', 'Soft morning mist drifts slowly between the tree trunks of the forest; the parasaurolophus standing in the mist slowly lifts its crested head and turns it a little toward the camera, then holds still as the mist thins around it; the feet stay planted.', 'a soft wind, dripping water, a distant low animal call'),
    c('trumpet', 's3-trumpet-herd', 'static', 'The parasaurolophus in front tilts its head back and gives one long low trumpet call, its throat swelling slightly, a small puff of breath in the cool air; the others behind it in the fog slowly raise their heads and turn toward it; all feet stay planted.', 'one long low trumpet call like a tuba, then quieter answering calls, wind'),
    c('walk', 's5-walk-four', 'dolly_left', 'The parasaurolophus walks steadily from right to left along the riverbank on all four legs in side view: an easy calm gait, head level, crest pointing back, tail swaying gently; the camera tracks sideways to follow.', 'soft footsteps on wet ground, flowing water, distant birds'),
  ],
  meganeura: [
    c('landing', 's1-landing', 'static', 'The giant dragonfly settles onto the fern stalk with a soft buzzing flutter of its four wings, the stalk bending under its weight and bouncing gently; the wings slow down and stop, held flat; the head turns slightly.', 'a low buzzing hum that fades out, a fern rustling, swamp ambience'),
    c('hunt', 's2-hunt', 'dolly_left', 'The meganeura flies fast and low over the dark water chasing the small insect ahead of it, its wings a shimmering blur, darting slightly up and down; the camera tracks sideways; ferns pass in the foreground.', 'loud buzzing wings, lapping water, swamp ambience'),
    c('hover', 's3-hover', 'static', 'The meganeura hovers in place in mid-air, wings a fast shimmering blur, its body perfectly steady, then drifts a little forward and back like a tiny helicopter and holds still again; the ferns sway gently; reflections shimmer on the water.', 'a steady buzzing hum, soft swamp ambience'),
  ],
  triceratops: [
    c('burst', 's1-horns-bush', 'static', 'The triceratops pushes its huge horned head a little further out of the bush toward the camera, leaves and twigs bursting outward and falling, then stops and looks at the camera with one friendly snort, the frill filling the frame; the feet stay planted.', 'rustling and snapping leaves, one loud friendly snort'),
    c('charge', 's3-charge', 'dolly_left', 'The triceratops charges from right to left across the meadow with its head lowered and horns forward, heavy galloping strides, dust clouds billowing behind it, ferns flying; the camera tracks sideways to follow.', 'thundering hoofbeats, dust, one snort'),
    c('sleep', 's5-sleep', 'static', 'The triceratops sleeps peacefully on the grass, its flank rising and falling with slow breaths, the tail tip twitching once; then it opens its eyes, lifts its head slightly and gives one small snort, awake; the grass sways in a light breeze.', 'soft slow breathing, one small snort, a light breeze'),
  ],
  meiolania: [
    c('blink', 's1-blink', 'static', 'The meiolania holds still among the boulders, then blinks slowly twice and turns its horned head a little toward the camera with a calm curious look; a small breath; the shell stays perfectly still.', 'quiet desert wind, a tiny scrape of gravel'),
    c('crawl', 's5-crawl', 'dolly_left', 'The meiolania crawls slowly from right to left across the dusty ground in side view, one heavy leg at a time, the shell rocking gently, the tail club dragging a line in the dust; the camera tracks sideways to follow.', 'slow scraping footsteps on gravel, dust, wind'),
    c('freeze', 's3-freeze', 'static', 'The big lizard predator in the background walks slowly past from left to right, flicking its tongue, and moves out of the frame without noticing anything; the meiolania in the foreground stays perfectly still like a stone the whole time, only blinking once at the very end.', 'slow heavy reptile footsteps passing by, wind, then silence'),
  ],
  't-rex': [
    c('puddle', 's1-puddle', 'static', "The tyrannosaurus's huge foot presses down into the mud, water squeezing out around the toes, and the puddle in the foreground trembles with rings of ripples; then the foot slowly lifts and starts to step forward out of the frame; mist drifts in the light shafts.", 'one deep heavy footstep in mud, water ripples, a low rumble'),
    c('roar', 's1-roar', 'static', 'The tyrannosaurus opens its jaws wider and gives one big roar toward the camera, its head shaking slightly and its throat vibrating, then closes its mouth and blinks with a calm friendly look; the feet stay planted; mist drifts.', 'one big deep roar that is impressive but not frightening, then a quiet forest'),
    c('creep', 's5-creep', 'dolly_left', 'The tyrannosaurus creeps slowly from right to left through the misty forest in side view, body low and level, placing each huge foot down carefully and quietly, head forward, eyes scanning; the camera tracks sideways to follow.', 'very soft careful footsteps, dripping water, a forest hush'),
  ],
  finale: [
    c('trail', 's1-summit-trail', 'dolly_in', 'The clouds below the summit drift slowly, the grass along the mountain path sways in a light breeze, the small red flag on the summit flutters; the camera pushes in very slowly along the path toward the summit.', 'mountain wind, distant birds'),
    c('flag', 's9-summit-flag', 'static', 'The red flag on the summit flutters in the wind, the sea of clouds below drifts slowly and glows in the dusk light, and more stars gradually appear in the deep blue sky.', 'gentle mountain wind, the flag flapping softly'),
  ],
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
async function main() {
const args = process.argv.slice(2)
const which = args.find((a) => !a.startsWith('--')) || 'all'
const dry = args.includes('--dry'), jobs = Number(args.find((a) => a.startsWith('--jobs='))?.slice(7) || 8)
const lessons = which === 'all' ? Object.keys(CLIPS) : [which]
const todo = []
for (const l of lessons) for (const k of CLIPS[l] || []) {
  const record = path.join(FILMS, l, 'clips', `${k.id}.json`)
  let have = null; try { have = JSON.parse(await fs.readFile(record, 'utf8')) } catch {}
  if (have && have.status === 'succeeded') { console.log('have', l, k.id); continue }
  if (have && !dry) { console.log('SKIP (record exists, status ' + have.status + ') — inspect ' + record); continue }
  todo.push({ lesson: l, ...k })
}
if (dry) { for (const t of todo) console.log(`\n### ${t.lesson}/${t.id} ← ${t.still} [${t.camera}]\n${t.prompt}`); console.log(`\n${todo.length} clips, ~$${(todo.length * 0.48).toFixed(2)}`); return }
let running = 0, i = 0, failed = 0
await new Promise((done) => {
  const next = () => {
    if (i >= todo.length) { if (running === 0) done(); return }
    const t = todo[i++]; running++
    const still = path.join(FILMS, t.lesson, 'hero', `${t.still}.png`)
    const p = spawn('node', [path.join(ROOT, 'scripts/lesson-films/film/ltx-clip.mjs'), t.lesson, t.id, still, String(t.seconds), t.prompt, t.camera], { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d))
    p.on('close', (code) => { running--; if (code !== 0) failed++; console.log(code === 0 ? 'done' : 'FAILED', t.lesson, t.id, out.trim().split('\n').pop()?.slice(0, 200)); next() })
  }
  for (let n = 0; n < jobs; n++) next()
})
console.log(JSON.stringify({ submitted: todo.length, failed }))
}
