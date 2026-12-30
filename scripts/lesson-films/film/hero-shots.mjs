/**
 * The shot list of every lesson film: the hero stills (scenes and explainer
 * cards) that the screenplay `plan-<lesson>.mjs` composes, in beat order.
 * Runs the approved character sheet through `renderStill` for each shot and
 * builds the storyboard sheet for review.
 *   node scripts/lesson-films/film/hero-shots.mjs <lesson> <approved-sheet.png> [--only=id,id] [--pro] [--dry] [--sheet-only]
 * Writes artifacts/lesson-films/<lesson>/hero/<id>.png and <lesson>-storyboard.jpg.
 * Paid: ~$0.06 per still (Nano Banana 2); --dry prints the prompts and costs nothing.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { FILMS, ROOT } from './paths.mjs'
import { renderStill } from './hero-still.mjs'

/** The approved design of every creature (the user's picks of 15 September 2026). */
export const PICKS = {
  dimetrodon: 'artifacts/lesson-films/dimetrodon/hero/e2-friendly.png',
  sauropod: 'artifacts/lesson-films/character-trial/sauropod/3-sunset.png',
  plesiosaurus: 'artifacts/lesson-films/character-trial/plesiosaurus/5-lagoon.png',
  stegosaurus: 'artifacts/lesson-films/character-trial/stegosaurus/1-naturalist.png',
  pteranodon: 'artifacts/lesson-films/character-trial/pteranodon/2-sunset.png',
  parasaurolophus: 'artifacts/lesson-films/character-trial/parasaurolophus/4-storm.png',
  meganeura: 'artifacts/lesson-films/character-trial/meganeura/1-classic.png',
  triceratops: 'artifacts/lesson-films/character-trial/triceratops/2-savanna.png',
  meiolania: 'artifacts/lesson-films/character-trial/meiolania/3-moss.png',
  't-rex': 'artifacts/lesson-films/character-trial/t-rex/2-savanna.png',
}
const ROW = ['meganeura', 'meiolania', 'dimetrodon', 'pteranodon', 'plesiosaurus', 'parasaurolophus', 'stegosaurus', 'triceratops', 't-rex', 'sauropod']

const CARD = 'EXPLAINER CARD, not a landscape: a plain warm cream studio background with one flat floor line and soft contact shadows.'
const CARD_END = 'Evenly spaced, poster-like, generous empty space in the upper third.'
const KID = 'a small child in a red cap'

export const SHOTS = {
  sauropod: {
    world: 'a wide green river valley with tall conifer trees, a shallow river and distant blue mountains, warm daylight',
    shots: [
      { id: 's1-foot-down', beat: 1, label: 'Hook: a giant foot comes down', scene: `SCENE (beat 1, hook): ${'a wide green river valley with tall conifers'}; the camera sits on the ground among ferns, looking up: one enormous round foot of the sauropod is coming down into the frame very close to the camera, dust puffing, the rest of the animal towering above out of focus against the sky; a sense of huge weight.` },
      { id: 's1-herd-valley', beat: 1, label: 'Hook: three sauropods cross the valley', scene: `SCENE (beat 1, hook): a wide green river valley with tall conifer trees and distant blue mountains, warm daylight; a herd of three of the same sauropod, one big adult, one medium and one small young one, walks in a line across the valley in side view from right to left, conifers looking tiny beside the adult; wide shot.` },
      { id: 'c1-house', beat: 2, label: 'Card: taller than a five-storey house', scene: `${CARD} The same sauropod stands in a true side view on the left, its head raised higher than the roof of a plain five-storey apartment building standing on the right; ${KID} stands at the building's front door, tiny. ${CARD_END}` },
      { id: 'c2-scale', beat: 2, label: 'Card: as heavy as ten elephants', scene: `${CARD} A large simple wooden balance scale: on the left pan stands the same sauropod, on the right pan stand ten grey elephants crowded together; the two pans hang level. ${CARD_END}` },
      { id: 's2-ant', beat: 2, label: 'Who: next to him you are like an ant', scene: `SCENE (beat 2, who is it): the green river valley in warm daylight; a low ground-level view of one enormous column-like leg and foot of the sauropod filling the left half of the frame, and ${KID} standing next to the foot looking up, no taller than the animal's ankle; ferns around.` },
      { id: 's3-neck-tree', beat: 3, label: 'Superpower: the neck reaches the treetop', scene: `SCENE (beat 3, superpower): the valley in warm daylight; the sauropod stands in a three-quarter side view with all four feet planted on the ground and stretches its long neck up to the very top of a tall tree, mouth closed around a bunch of leaves at the crown, a few leaves falling; the whole animal visible.` },
      { id: 's3-chew', beat: 3, label: 'Superpower: only plants, a mountain of leaves', scene: `SCENE (beat 3, superpower): a close-up of the sauropod's head in side view, calmly chewing a big mouthful of green leaves, a few leaves sticking out of its closed mouth, more leaves drifting down; soft friendly eye; the valley blurred behind.` },
      { id: 's4-stand-side', beat: 4, label: 'Ask: point at the neck (full side view)', scene: `SCENE (beat 4, ask): the valley in warm daylight; the sauropod stands still in a clean full side view facing left, the whole body from head to tail tip inside the frame with the neck raised high and clearly visible, calm; river and conifers behind.` },
      { id: 's5-walk', beat: 5, label: 'Rhythm: walk, stop, walk again', scene: `SCENE (beat 5, rhythm): the valley in warm daylight; the sauropod walks from right to left in a true side view, caught mid-step with one front leg lifted, the neck level and forward, tail slightly raised; a low camera so the legs look like four columns; small dust at the feet.` },
    ],
  },
  plesiosaurus: {
    world: 'a clear turquoise-blue sea seen underwater, sun rays from the surface, a sandy seabed with rocks and swaying seaweed',
    shots: [
      { id: 's1-bubbles-neck', beat: 1, label: 'Hook: bubbles, then a neck from the deep', scene: `SCENE (beat 1, hook): underwater in a clear turquoise-blue sea, sun rays from the surface above, sandy seabed below; streams of bubbles rise through the frame; from the darker deep water below, the plesiosaur's long neck and head glide upward into the light toward the camera, the body still half in shadow; calm and mysterious, not scary.` },
      { id: 's1-surface', beat: 1, label: 'Hook: the head breaks the surface', scene: `SCENE (beat 1, hook): the surface of a calm blue sea on a sunny day, seen from just above the water; the plesiosaur's head and long neck rise out of the water with sparkling drops and a small splash, its body clearly visible just under the clear water in the SAME turquoise-teal colouring as the neck (no dark, black or spotted body), a rocky coast far behind.` },
      { id: 'c1-boat', beat: 2, label: 'Card: as long as a boat', scene: `${CARD} The same plesiosaur floats in a true side view on the left, and a simple wooden rowing boat of exactly the same length lies on the floor on the right; ${KID} stands between them looking up. ${CARD_END}` },
      { id: 'c2-oars', beat: 2, label: 'Card: four flippers, four oars', scene: `${CARD} The same plesiosaur seen from above with all four flippers spread wide on the left; on the right a small rowing boat seen from above with four wooden oars sticking out, two on each side, arranged the same way as the flippers. ${CARD_END}` },
      { id: 'c3-penguin', beat: 2, label: 'Card: he flew underwater like a penguin', scene: `${CARD} The same plesiosaur gliding in a side view on the left with flippers spread like wings, and a small penguin gliding in the same pose on the right, both as if flying through water. ${CARD_END}` },
      { id: 's2-stone', beat: 2, label: 'Who: he swallowed stones', scene: `SCENE (beat 2, who is it): underwater near the sandy seabed, sun rays; the plesiosaur's head reaches down and picks up a smooth round grey pebble from the sand with its mouth, a few bubbles; small fish and seaweed around.` },
      { id: 's3-glide', beat: 3, label: 'Superpower: one stroke, forward; one stroke, turn', scene: `SCENE (beat 3, superpower): underwater in the clear blue sea; the plesiosaur glides through the frame in a three-quarter view with all four flippers spread mid-stroke, a trail of bubbles behind each flipper, a small silver fish darting away in front; sun rays and a sandy seabed with rocks.` },
      { id: 's4-count', beat: 4, label: 'Ask: count the flippers (all four visible)', scene: `SCENE (beat 4, ask): underwater, seen from slightly below and in front; the plesiosaur hangs almost still in the water facing the camera at a three-quarter angle, all four flippers spread wide and clearly separate (two front, two back), the neck curved gently toward the camera, the head smooth exactly as on the sheet with no crest, fin or frill, calm friendly eye; sun rays and bubbles.` },
      { id: 's5-fish-stop', beat: 5, label: 'Rhythm: row, gulp, wait', scene: `SCENE (beat 5, rhythm): underwater; the plesiosaur has stopped with its flippers spread and its head turned to a small silver fish hovering right in front of its snout, mouth slightly open, one big bubble rising; sandy seabed and seaweed.` },
    ],
  },
  stegosaurus: {
    world: 'a sunny fern clearing at the edge of a conifer forest with round boulders, warm afternoon light',
    shots: [
      { id: 's1-tail-swing', beat: 1, label: 'Hook: the spiked tail whooshes past', scene: `SCENE (beat 1, hook): a sunny fern clearing at the edge of a conifer forest; the stegosaurus's thick tail with its four long spikes swings right past the camera, very close, filling the right half of the frame with motion blur and flying dust and leaves, the animal's body partly visible behind it; exciting but not scary.` },
      { id: 's1-reveal', beat: 1, label: 'Hook: the dinosaur with plates on its back', scene: `SCENE (beat 1, hook): the fern clearing in warm afternoon light; the stegosaurus stands in a three-quarter side view in the middle ground, the two rows of plates catching the sun with glowing edges, head turned a little toward the camera; boulders and conifers behind.` },
      { id: 'c1-bus', beat: 2, label: 'Card: as long as a bus', scene: `${CARD} The same stegosaurus stands in a true side view on the left; a plain city bus of exactly the same length stands on the right; ${KID} stands between them looking up at the plates. ${CARD_END}` },
      { id: 'c2-dog-head', beat: 2, label: 'Card: a head as small as a dog\'s', scene: `${CARD} A close side view of the same stegosaurus's small head and neck on the left, and a sitting golden retriever dog on the right whose head is about the same size; the two look at each other calmly. ${CARD_END}` },
      { id: 'c3-spike-arm', beat: 2, label: 'Card: each spike as long as your arm', scene: `${CARD} ONLY two things in the picture: one single giant bone-coloured tail spike of the same stegosaurus standing upright on the floor on the left, as tall as the child's arm is long, and ${KID} standing on the right holding one arm out straight sideways toward it; do NOT show the whole animal. ${CARD_END}` },
      { id: 's2-plates-sun', beat: 2, label: 'Who: plates, warming up or showing off?', scene: `SCENE (beat 2, who is it): the fern clearing, low warm sun behind the animal; a close view of the stegosaurus's back with the tall plates lit from behind so their edges glow warm, the head low in the foreground looking calm; conifers blurred behind.` },
      { id: 's3-predator', beat: 3, label: 'Superpower: turns its tail toward the predator', scene: `SCENE (beat 3, superpower): the fern clearing in late light; the stegosaurus stands with its back to a dark two-legged predator dinosaur silhouette that approaches out of the misty forest edge in the far background, the spiked tail raised and pointed straight at it, feet braced, head turned back to look; the predator small and blurred in the distance, not scary.` },
      { id: 's4-tail-count', beat: 4, label: 'Ask: count the four spikes', scene: `SCENE (beat 4, ask): a close-up of only the stegosaurus's tail end seen from a high three-quarter rear angle so that all FOUR long spikes are visible and separate, two on the left side and two on the right, easy to count, against the soft blurred green of the clearing, warm light.` },
      { id: 's5-walk', beat: 5, label: 'Rhythm: walk, hiss, back up', scene: `SCENE (beat 5, rhythm): the fern clearing in daylight; the stegosaurus walks from right to left in a true side view, caught mid-step with one front leg lifted, head low, plates upright, tail slightly raised; ferns in the near foreground, boulders behind.` },
    ],
  },
  pteranodon: {
    world: 'a sunny sea coast with pale cliffs, a sandy beach with cycads and palms, blue sky with a few clouds and gentle waves',
    shots: [
      { id: 's1-shadow', beat: 1, label: 'Hook: a shadow slides over the sand', scene: `SCENE (beat 1, hook): a sandy beach with ferns and a few shells, seen from above at a slant in bright sun; the big sharp shadow of the pteranodon with spread wings and long crest slides across the sand; the animal itself is NOT in the frame, only its shadow.` },
      { id: 's1-sky', beat: 1, label: 'Hook: a plane? No, a pteranodon!', scene: `SCENE (beat 1, hook): looking almost straight up from the beach at a bright blue sky with a few small clouds; the pteranodon soars high overhead with wings fully spread, seen from below, sunlight glowing through the wing membranes; pale cliffs at the edge of the frame.` },
      { id: 'c1-car-wingspan', beat: 2, label: 'Card: wings wider than a car', scene: `${CARD} The same pteranodon hovers with wings fully spread in a front view above the floor, and directly beneath it a modern family car stands in a true side view; the wingspan is wider than the car is long; ${KID} stands beside the car looking up. ${CARD_END}` },
      { id: 'c2-head', beat: 2, label: 'Card: no teeth at all, and a crest', scene: `${CARD} A large close-up of only the same pteranodon's head in profile, the long beak slightly open showing that it has no teeth at all, the long crest pointing back; calm friendly eye. ${CARD_END}` },
      { id: 's2-fish-waves', beat: 2, label: 'Who: catching fish above the waves', scene: `SCENE (beat 2, who is it): low over a blue sea in bright sun; the pteranodon flies just above the wave tops with wings spread, beak dipping down toward a small silver fish leaping out of the water, spray flying; the coast far behind.` },
      { id: 's3-flap-trees', beat: 3, label: 'Superpower: one flap, higher than the trees', scene: `SCENE (beat 3, superpower): the sunny coast; the pteranodon flaps hard, wings raised high mid-beat, climbing steeply above the tops of tall palms and cycads, seen from a low angle; blue sky, the beach below.` },
      { id: 's4-flap-front', beat: 4, label: 'Ask: flap your arms like him', scene: `SCENE (beat 4, ask): the pteranodon flies straight toward the camera in a front view over the sea, wings spread wide in the middle of a beat, crest and beak centred, friendly eye; bright blue sky and clouds behind.` },
      { id: 's5-flap-side', beat: 5, label: 'Rhythm: flap, see the fish, flap faster', scene: `SCENE (beat 5, rhythm): a clean side view of the pteranodon flying from right to left low over calm water, wings level in the middle of a beat, beak pointing forward, the coast blurred behind; bright daylight.` },
    ],
  },
  parasaurolophus: {
    world: 'a misty swampy forest with tall cypress-like trees, a slow brown river and soft morning fog',
    shots: [
      { id: 's1-fog-crest', beat: 1, label: 'Hook: who trumpets in the fog?', scene: `SCENE (beat 1, hook): a misty swampy forest at dawn, thick soft fog between tall tree trunks, cool light; the parasaurolophus is only a dim silhouette in the fog in the middle ground, the long tube crest on its raised head the clearest shape; mysterious and calm.` },
      { id: 's1-reveal-trumpet', beat: 1, label: 'Hook: the dinosaur with a trumpet on its head', scene: `SCENE (beat 1, hook): the misty forest, the fog thinning around the animal; the parasaurolophus stands on all fours in a three-quarter view with its head raised high and mouth slightly open as if trumpeting, the long tube crest clearly visible; warm light breaking through the fog behind.` },
      { id: 'c1-crest-child', beat: 2, label: 'Card: the crest is almost as long as you', scene: `${CARD} A close side view of the same parasaurolophus's head with its long tube crest lying horizontally on the left, and ${KID} standing on the right, the crest almost as long as the child is tall. ${CARD_END}` },
      { id: 'c2-tube-tuba', beat: 2, label: 'Card: hollow inside, like a tuba', scene: `${CARD} On the left the same parasaurolophus's head in profile with its long crest drawn as a simple cut-open diagram showing a hollow curved tube inside it; on the right a big brass tuba standing on the floor. ${CARD_END}` },
      { id: 'c3-two-poses', beat: 2, label: 'Card: on two legs and on four', scene: `${CARD} The same parasaurolophus twice, side by side in true side view: on the left walking on all four legs, on the right standing up on its two hind legs with the small front legs held in front; same size, same colours. ${CARD_END}` },
      { id: 's2-herd', beat: 2, label: 'Who: he lived in a herd', scene: `SCENE (beat 2, who is it): the swampy forest by the river in soft morning light; a herd of five of the same parasaurolophus, adults and one young one, some on four legs, some on two, walking along the riverbank in a loose group; mist over the water.` },
      { id: 's3-trumpet-herd', beat: 3, label: 'Superpower: one trumpets, the herd hears', scene: `SCENE (beat 3, superpower): the misty forest; in the foreground one parasaurolophus stands on its hind legs with head raised and mouth open trumpeting; farther back in the fog several others of the same kind raise their heads and turn toward the sound; soft light rays.` },
      { id: 's5-walk-four', beat: 5, label: 'Rhythm: walking on four legs', scene: `SCENE (beat 5, rhythm): the riverbank in soft light; the parasaurolophus walks from right to left on all four legs in a true side view, caught mid-step, head level, crest pointing back; ferns in front, mist behind.` },
    ],
  },
  meganeura: {
    world: 'a Carboniferous swamp with giant ferns, tall horsetails, still dark water and soft green light',
    shots: [
      { id: 's1-shadow-fern', beat: 1, label: 'Hook: a shadow over the fern', scene: `SCENE (beat 1, hook): a close view of a big fern frond in soft green swamp light; a huge dragonfly-shaped shadow with four wings falls across the frond; the animal itself is NOT in the frame, only its shadow.` },
      { id: 's1-landing', beat: 1, label: 'Hook: a dragonfly the size of a seagull', scene: `SCENE (beat 1, hook): the swamp with giant ferns and horsetails; the meganeura lands on a thick fern stalk in a three-quarter view, wings still spread, as big as a seagull compared with the fern; still water and mist behind, soft light.` },
      { id: 'c1-crow', beat: 2, label: 'Card: wings wider than your arm', scene: `${CARD} The same meganeura hovers with wings spread wide on the left, a black crow with spread wings hovers on the right at the same height, the dragonfly's wingspan clearly wider; ${KID} stands below with one arm held out straight sideways. ${CARD_END}` },
      { id: 'c2-time-road', beat: 2, label: 'Card: long before the dinosaurs', scene: `${CARD} A long winding sand-coloured road seen from above runs from the far top of the picture to the near bottom. At the far end of the road hovers the same meganeura, small. In the middle of the road stands a green long-necked dinosaur, medium size. At the near end stands ${KID} seen from behind, looking down the road. A few ferns beside the road. ${CARD_END}` },
      { id: 's2-hunt', beat: 2, label: 'Who: hunting in flight like a tiny helicopter', scene: `SCENE (beat 2, who is it): the swamp in soft light; the meganeura flies fast and low over the dark water in a three-quarter view, wings a blur of motion, chasing a small flying insect just ahead of it; giant ferns and horsetails around.` },
      { id: 's3-four-wings', beat: 3, label: 'Superpower: four wings, close', scene: `SCENE (beat 3, superpower): a close-up of the meganeura hovering in place seen from a high three-quarter angle so all four transparent wings with their dark veins are clearly visible and separate, sunlight sparkling through them; the swamp blurred below.` },
      { id: 's3-hover', beat: 3, label: 'Superpower: forward, back, hover', scene: `SCENE (beat 3, superpower): the meganeura hovers perfectly still in mid-air in a clean side view among giant ferns, wings spread flat, long body horizontal, compound eyes catching the light; still water with reflections below.` },
      { id: 's4-tilt', beat: 4, label: 'Ask: tilt like you are flying', scene: `SCENE (beat 4, ask): the meganeura in flight facing the camera at a three-quarter angle, banking with its body tilted to one side as it turns, wings spread; giant ferns and soft green light behind.` },
    ],
  },
  triceratops: {
    world: 'a fern meadow with low flowering bushes at the edge of a forest, golden afternoon light',
    shots: [
      { id: 's1-horns-bush', beat: 1, label: 'Hook: three horns burst out of the bush', scene: `SCENE (beat 1, hook): a fern meadow in golden light; the triceratops's huge head bursts out of a big leafy bush straight toward the camera, three horns pointing at the viewer, leaves and twigs flying, the frill filling the frame; startling but friendly, not scary.` },
      { id: 's1-reveal', beat: 1, label: 'Hook: one horn on the nose, two above the eyes', scene: `SCENE (beat 1, hook): the fern meadow in golden afternoon light; the triceratops stands in a three-quarter front view in the middle ground, the three horns and the frill clearly visible, head slightly lowered, calm; forest edge behind.` },
      { id: 'c1-horn-arm', beat: 2, label: 'Card: a horn longer than your arm', scene: `${CARD} ONLY two things in the picture: one single giant bone-coloured brow horn of the same triceratops standing upright on the floor on the left, taller than the child's arm is long, and ${KID} standing on the right holding one arm out straight sideways toward it; do NOT show the whole animal. ${CARD_END}` },
      { id: 'c2-scale-elephant', beat: 2, label: 'Card: heavier than an elephant', scene: `${CARD} A large simple wooden balance scale: on the left pan stands the same triceratops, on the right pan stands one grey elephant; the triceratops's pan hangs lower. ${CARD_END}` },
      { id: 's2-trex-shield', beat: 2, label: 'Who: lived next to T. rex and was not afraid', scene: `SCENE (beat 2, who is it): the fern meadow at sunset; the triceratops stands its ground in a three-quarter view facing right with its head lowered and frill up, while far away at the misty forest edge a dark two-legged tyrannosaur silhouette watches; the predator small and blurred, the triceratops calm and solid.` },
      { id: 's3-charge', beat: 3, label: 'Superpower: head down and charge', scene: `SCENE (beat 3, superpower): the fern meadow; the triceratops charges from right to left in a side view, head lowered, horns forward, all four legs in a running stride, a big cloud of dust behind it and ferns flying; strong warm light.` },
      { id: 's4-head-count', beat: 4, label: 'Ask: how many horns? (front close-up)', scene: `SCENE (beat 4, ask): a big front close-up of only the triceratops's head, straight on, the nose horn and both brow horns clearly separate and countable, the frill filling the frame behind them, calm friendly eyes; the meadow blurred behind.` },
      { id: 's5-sleep', beat: 5, label: 'Rhythm: sleeping (tail up, snort, charge)', scene: `SCENE (beat 5, rhythm): the fern meadow in soft light; the triceratops lies curled up asleep on the grass in a side view, eyes closed, chin resting on the ground, tail stretched out behind; very calm.` },
    ],
  },
  meiolania: {
    world: 'a dry rocky scrubland with big grey boulders, dusty ground and sparse shrubs, warm light',
    shots: [
      { id: 's1-boulder', beat: 1, label: 'Hook: a boulder... an ordinary boulder', scene: `SCENE (beat 1, hook): a dry rocky scrubland with several big grey rounded boulders and sparse shrubs, warm light; among the boulders sits the meiolania with its head and legs pulled in so that only its big domed shell shows, looking almost exactly like one more boulder; the shell must be readable as the same animal's shell; calm wide shot.` },
      { id: 's1-blink', beat: 1, label: 'Hook: the boulder blinked!', scene: `SCENE (beat 1, hook): the same rocky scrubland, closer; the meiolania has just stretched its horned head out from its shell and opened its eyes, looking at the camera with a friendly surprised look, the shell still among the boulders; warm light.` },
      { id: 'c1-sofa', beat: 2, label: 'Card: as long as a sofa', scene: `${CARD} The same meiolania stands in a true side view on the left, and a plain three-seat living-room sofa of exactly the same length stands on the right; ${KID} sits on the sofa looking at the turtle. ${CARD_END}` },
      { id: 'c2-shield', beat: 2, label: 'Card: a shell like a shield', scene: `${CARD} The same meiolania seen from a high three-quarter angle on the left showing its big domed shell, and a big round medieval knight's shield standing upright on the floor on the right. ${CARD_END}` },
      { id: 'c3-time-road', beat: 2, label: 'Card: she lived after the dinosaurs', scene: `${CARD} A long winding sand-coloured road seen from above runs from the far top of the picture to the near bottom. At the far end of the road stands a green long-necked dinosaur, small. Halfway along the road, nearer to the viewer, walks the same meiolania. At the near end stands ${KID} seen from behind, looking down the road. A few shrubs beside the road. ${CARD_END}` },
      { id: 's2-club-tail', beat: 2, label: 'Who: horns, a club on the tail, a shield', scene: `SCENE (beat 2, who is it): the rocky scrubland; the meiolania walks slowly away from the camera at a three-quarter rear angle, so the spiked club at the end of its tail, the domed shell and its sideways horns are all clearly visible; warm light, dust.` },
      { id: 's3-freeze', beat: 3, label: 'Superpower: turns into a stone', scene: `SCENE (beat 3, superpower): the rocky scrubland in late light; a big monitor-lizard-like predator walks past in the middle ground looking the other way, while in the foreground the meiolania sits perfectly still with its head and legs pulled into its shell, looking like one of the grey boulders next to it; the predator not scary.` },
      { id: 's5-crawl', beat: 5, label: 'Rhythm: crawl, freeze, crawl', scene: `SCENE (beat 5, rhythm): the rocky scrubland in warm light; the meiolania crawls slowly from right to left in a true side view, caught mid-step with one front leg lifted, head out and forward, tail club dragging a line in the dust; boulders behind.` },
    ],
  },
  't-rex': {
    world: 'a dim conifer forest with a muddy floor and puddles, shafts of sunlight through mist',
    shots: [
      { id: 's1-puddle', beat: 1, label: 'Hook: a step, the puddle trembles', scene: `SCENE (beat 1, hook): the muddy floor of a dim conifer forest at ground level; in the foreground a puddle with rings trembling across it; behind it one huge three-toed foot of the tyrannosaurus has just stepped down, the leg rising out of the frame; shafts of light in the mist; suspense but not scary.` },
      { id: 's1-roar', beat: 1, label: 'Hook: ROAR!', scene: `SCENE (beat 1, hook): the misty forest; a big close-up of the tyrannosaurus's head in a three-quarter view roaring toward the camera with its mouth open wide showing its big teeth, eyes open and bright; dramatic light from the side; powerful but still friendly enough for children.` },
      { id: 'c1-tooth-banana', beat: 2, label: 'Card: a tooth as long as a banana', scene: `${CARD} One single big curved tyrannosaurus tooth stands upright on the floor on the left, and a yellow banana stands upright on the right, exactly the same length; the same tyrannosaurus's head is NOT needed, only the tooth and the banana. ${CARD_END}` },
      { id: 'c2-bus', beat: 2, label: 'Card: as long as a bus', scene: `${CARD} The same tyrannosaurus stands in a true side view on the left; a plain city bus of exactly the same length stands on the right; ${KID} stands between them looking up. ${CARD_END}` },
      { id: 'c3-bike', beat: 2, label: 'Card: as fast as you on a bike', scene: `${CARD} The same tyrannosaurus walks briskly from right to left in a side view on the left, and ${KID} rides a small bicycle in the same direction on the right, side by side as if keeping the same pace. ${CARD_END}` },
      { id: 's2-arms-nose', beat: 2, label: 'Who: tiny arms, an excellent nose', scene: `SCENE (beat 2, who is it): the misty forest; the tyrannosaurus in a three-quarter view with its head raised and nostrils lifted as if sniffing the air, mouth closed, the tiny two-fingered arms clearly visible against the chest; soft light rays.` },
      { id: 's3-jaws', beat: 3, label: 'Superpower: the bite and the nose', scene: `SCENE (beat 3, superpower): a close-up of the tyrannosaurus's head in side view, jaws open showing the rows of big teeth as it bites down on a large old bone held between them; the forest blurred behind; strong but not scary.` },
      { id: 's5-creep', beat: 5, label: 'Rhythm: creep, roar, run', scene: `SCENE (beat 5, rhythm): the dim forest; the tyrannosaurus creeps slowly from right to left in a true side view, body low and level, head forward, one foot lifted mid-step, tail out straight; puddles on the floor, mist and light shafts.` },
    ],
  },
  'dino-x': {
    world: 'no creature of its own: the headless robot is the real model in the compositor; only cards here',
    shots: [
      { id: 'c1-thousand', beat: 2, label: 'Card: more than a thousand kinds', noRef: true, scene: `${CARD} Dozens of different dinosaur silhouettes in many shapes and sizes (long necks, horns, crests, sails, plates, wings, tails) scattered in loose rows across the card as flat dark-teal cut-out shapes on the cream background, no two alike, small at the top and larger at the bottom. ${CARD_END}` },
      { id: 'c2-parade', beat: 2, label: 'Card: with horns, a crest, a sail, a long neck', noRef: true, scene: `${CARD} Four different small friendly dinosaurs standing in a row in true side view, rendered in the same stylised 3D animation-film look with fine scale texture: one with three horns and a frill, one with a long tube crest, one with a tall sail on its back, one with a very long neck; evenly spaced, the same height. ${CARD_END}` },
      { id: 'c3-empty-silhouette', beat: 2, label: 'Card: an empty silhouette (the ? is added in the compositor)', noRef: true, scene: `${CARD} One large empty dinosaur-shaped silhouette drawn as a dashed dark-teal outline in the middle of the card, its inside blank cream, and a short yellow pencil lying on the floor beside it. ${CARD_END}` },
      { id: 'c4-printer-heads', beat: 3, label: 'Card: the printer prints a head', noRef: true, scene: `${CARD} A small desktop 3D printer standing on the floor in the middle, mid-print, with a half-finished little dinosaur head in bright orange plastic growing on its print bed; beside it on the floor three finished small printed heads of the same orange plastic: one with horns, one with a tube crest, one with a sail. ${CARD_END}` },
    ],
  },
  finale: {
    world: 'the summit: a mountain trail above the clouds; the creatures come from all the approved sheets',
    shots: [
      { id: 's1-summit-trail', beat: 1, label: 'Hook: the trail up the mountain', noRef: true, scene: `SCENE (beat 1, hook): a winding stony trail climbs a green mountain toward a rounded summit that pokes above soft white clouds, a small red flag on the very top, warm morning light, blue sky; no animals and no people; a wide shot with the trail leading from the bottom of the frame up to the top.` },
      { id: 'c1-ten-row', beat: 2, label: 'Card: all the creatures in a row, small to big', pro: true, refs: ROW.map((k) => PICKS[k]), noRef: true, scene: `${CARD} The reference images are the approved designs of ten creatures; keep each one exactly as designed (species, colours, pattern). All ten stand in one row on one floor line in true side view facing left, ordered from the smallest on the left to the biggest on the right: the giant dragonfly, the horned turtle, the dimetrodon with the sail, the pteranodon standing with folded wings, the plesiosaur, the parasaurolophus, the stegosaurus, the triceratops, the tyrannosaurus, and the huge sauropod towering over them all; ${KID} stands at the far right end looking at them. ${CARD_END}` },
      { id: 'c2-your-dino', beat: 6, label: 'Card: your dinosaur (silhouette, pencil, printer)', noRef: true, scene: `${CARD} One large empty dinosaur-shaped silhouette drawn as a dashed dark-teal outline in the middle, blank cream inside; a yellow pencil lying on the floor to its left and a small desktop 3D printer standing on the floor to its right. ${CARD_END}` },
      { id: 's9-summit-flag', beat: 9, label: 'Go: on the summit at dusk, a flag, the first stars', noRef: true, scene: `SCENE (beat 9, go): standing on the rounded rocky summit above a sea of soft clouds at dusk, a small red flag on a pole planted between the rocks, the first stars in a deep blue-violet sky with a warm orange glow on the horizon; no animals and no people.` },
    ],
  },
}

const args = process.argv.slice(2)
const [lesson, refArg] = args.filter((a) => !a.startsWith('--'))
const ref = refArg ?? (PICKS[lesson] && path.join(ROOT, PICKS[lesson]))
const only = args.find((a) => a.startsWith('--only='))?.slice(7).split(',')
const dry = args.includes('--dry'), pro = args.includes('--pro'), sheetOnly = args.includes('--sheet-only')
if (!lesson || !SHOTS[lesson]) throw new Error(`usage: hero-shots.mjs <lesson> [sheet.png]; known: ${Object.keys(SHOTS).join(', ')}`)
const shots = SHOTS[lesson].shots.filter((s) => !only || only.includes(s.id))
const dir = path.join(FILMS, lesson, 'hero')

if (dry) { for (const s of shots) console.log(`\n### ${s.id} — ${s.label}\n${s.scene}`); process.exit(0) }
if (!sheetOnly) {
  if (!ref && shots.some((s) => !s.noRef)) throw new Error('need the approved sheet png')
  let running = 0; const queue = [...shots]
  await new Promise((done) => {
    const next = async () => {
      if (!queue.length) { if (running === 0) done(); return }
      const s = queue.shift(); running++
      try { await fs.access(path.join(dir, `${s.id}.png`)); console.log('have', s.id) } catch {
        const info = await renderStill({ lesson, ref: s.noRef ? null : ref, refs: (s.refs ?? []).map((r) => path.join(ROOT, r)), id: s.id, scene: s.scene, pro: pro || !!s.pro })
        console.log(info.status === 'complete' ? 'done' : 'FAILED', s.id, info.error ?? '')
      }
      running--; next()
    }
    for (let i = 0; i < 3; i++) next()
  })
}
const tiles = SHOTS[lesson].shots.map((s) => `${s.beat} - ${s.label}=${path.join(dir, `${s.id}.png`)}`)
const sheet = path.join(dir, `${lesson}-storyboard.jpg`)
execFileSync('python3', [path.join(ROOT, 'scripts/lesson-films/film/contact-sheet.py'), sheet, '--cols', '3', '--width', '900', ...tiles], { stdio: 'inherit' })
