/**
 * The film creatures — one entry per lesson animal, shared by the paid image
 * scripts: `character-trial.mjs` (five-colouring design sheets) and
 * `hero-still.mjs` / `hero-shots.mjs` (film stills from the approved sheet).
 *
 * Every creature keeps the look locked on Dimetrodon: realistic proportions
 * softened for children aged 7–11, a closed calm mouth, a friendly eye with a
 * warm highlight, no pink, rendered as a stylised 3D animation-film character.
 */

const VIEWS_STANDING = 'on the left a full side profile facing left, on the right a three-quarter front view, both standing'

export const CREATURES = {
  dimetrodon: {
    name: 'Dimetrodon', views: VIEWS_STANDING,
    anatomy: 'a long low robust body, a large deep head with a strong jaw, four sturdy sprawling legs with clawed feet, a long thick tail, and a tall sail on the back made of long spines with membrane stretched between them (the spine ribs visible through it).',
    skin: 'Fine scale texture on the skin, small folds at the joints.',
    keep: 'the same species, body shape, colours, pattern, sail and scale texture',
    designs: {
      '1-naturalist': 'Colouring: olive-green body with darker green mottling on the back, a sandy-cream belly, a deep red-orange sail with dark spine ribs, pale claws.',
      '2-desert': 'Colouring: sandy tan body with chocolate-brown stripes like a desert monitor lizard, a lighter belly, a warm amber sail with dark brown bars and rust-red edges.',
      '3-forest': 'Colouring: dark teal-green body with small yellow spots, a pale yellow belly, a vivid crimson sail with black spine ribs and a thin yellow rim.',
      '4-storm': 'Colouring: slate blue-grey body with darker charcoal back, an ochre-yellow belly and throat, a sail that fades from dark red at the base to bright orange at the tips, dark claws.',
      '5-emerald': 'Colouring: emerald green body with a faint darker diamond pattern, a cream underside, a bright orange sail with black spine tips; slightly sleeker, more athletic proportions with a little muscle definition.',
    },
  },
  sauropod: {
    name: 'sauropod dinosaur (a Brachiosaurus-type high browser)', views: VIEWS_STANDING,
    anatomy: 'an enormous four-legged sauropod: a very long neck held high, a small rounded head with a gentle bump on top and large nostrils, a deep barrel-shaped body, front legs longer than the hind legs so the back slopes down into a long thick tapering tail, four column-like legs with rounded elephant-like feet and small blunt claws.',
    skin: 'Fine pebbly scale texture on the skin, deep folds at the neck and joints, a sense of great weight.',
    keep: 'the same species, body shape, colours, pattern, neck and scale texture',
    designs: {
      '1-savanna': 'Colouring: warm grey-brown body like an elephant, a paler cream belly and throat, a row of soft darker brown blotches along the back and tail, dark grey feet.',
      '2-forest': 'Colouring: mossy green body with darker green mottling on the back, a pale yellow-cream underside, a line of small ochre spots running from the head down the neck, a dark green stripe along the spine.',
      '3-sunset': 'Colouring: sandy ochre body with bold chocolate-brown bands across the back and along the top of the tail, a cream belly, a slightly darker brown head with a warm amber patch on the bump on top.',
      '4-lagoon': 'Colouring: soft blue-grey body with a teal sheen on the back, a warm cream belly, small pale spots on the neck and flanks, a dark slate stripe from the head to the tail tip.',
      '5-jade': 'Colouring: deep jade-green body with a faint darker diamond pattern on the back, a butter-cream underside, warm amber-brown on the top of the head and along the spine; slightly sleeker proportions with a little muscle definition.',
    },
  },
  plesiosaurus: {
    name: 'long-necked plesiosaur (a marine reptile, not a dinosaur)',
    views: 'on the left a full side view gliding as if floating in clear water, facing left; on the right a three-quarter front view gliding toward the camera; both with all four flippers spread',
    anatomy: 'a smooth streamlined teardrop-shaped body, a very long slender neck, a small neat head with a gentle closed mouth, four large paddle-shaped flippers (two front, two back) and a short pointed tail.',
    skin: 'Smooth, faintly glossy skin like a dolphin, with a fine subtle scale texture and a soft gradient from back to belly.',
    keep: 'the same species, body shape, colours, pattern, neck, four flippers and skin texture',
    designs: {
      '1-ocean': 'Colouring: deep blue-grey back, a pale silvery-white belly like a dolphin, a soft gradient between them, darker flipper tips.',
      '2-reef': 'Colouring: sea-green body with dark green mottling on the back, a cream belly, small pale spots along the neck, flippers edged in dark teal.',
      '3-sand': 'Colouring: warm sandy-tan body with darker brown spots on the back like a leopard seal, a pale cream belly, dark brown on the tops of the flippers.',
      '4-night': 'Colouring: dark navy back with faint lighter streaks, a soft white underside, a dark stripe through the eye, pale flipper undersides.',
      '5-lagoon': 'Colouring: turquoise-teal body with a faint darker diamond pattern along the back, a cream underside, a warm amber patch on top of the head and a dark stripe down the neck; slightly sleeker, more athletic proportions.',
    },
  },
  stegosaurus: {
    name: 'Stegosaurus', views: VIEWS_STANDING,
    anatomy: 'a large four-legged Stegosaurus: a small narrow head held low with a beak-like mouth, a tall arched back with two staggered rows of large upright kite-shaped bony plates, front legs shorter than the hind legs, a thick tail carrying exactly four long spikes at the end (the thagomizer), rounded feet with blunt claws.',
    skin: 'Fine pebbly scale texture on the skin, small folds at the joints, the plates with a subtle surface grain.',
    keep: 'the same species, body shape, colours, pattern, plates, four tail spikes and scale texture',
    designs: {
      '1-naturalist': 'Colouring: olive-green body with darker green mottling on the back, a sandy-cream belly, dusky red plates with darker edges, bone-white tail spikes.',
      '2-desert': 'Colouring: sandy tan body with chocolate-brown stripes, a lighter belly, amber-orange plates with dark brown bases, pale spikes.',
      '3-forest': 'Colouring: dark teal-green body with small yellow spots, a pale yellow belly, crimson plates with a thin yellow rim, dark spikes.',
      '4-storm': 'Colouring: slate blue-grey body with a charcoal back, an ochre belly and throat, plates that fade from dark red at the base to bright orange at the tips, dark claws.',
      '5-copper': 'Colouring: rust-brown body with a darker brown back and faint ochre stripes, a cream belly, teal-blue plates with dark edges, bone-white spikes; slightly sleeker proportions with a little muscle definition.',
    },
  },
  pteranodon: {
    name: 'Pteranodon (a flying reptile, not a bird and not a dinosaur)',
    views: 'on the left a full side view standing on the ground on all fours with the wings folded, facing left; on the right a three-quarter view in flight with both wings fully spread',
    anatomy: 'a long toothless beak, a long backward-pointing bony crest on the head, a compact body covered in short fine fuzz, huge membrane wings each supported by one very long finger with three small clawed fingers halfway along the wing, short legs. Membrane wings only, no feathers.',
    skin: 'Leathery wing membranes with faint visible fibres, short soft fuzz on the body, a smooth beak.',
    keep: 'the same species, body shape, colours, pattern, crest, beak and wing membranes',
    designs: {
      '1-gull': 'Colouring: white-grey body and neck with a dark grey back and wing tops, pale cream wing membranes underneath, a dark grey crest with a warm orange tip, a pale yellow beak.',
      '2-sunset': 'Colouring: warm ochre body, rust-brown wing membranes with darker finger bones, a crest that fades from brown to bright orange, a cream throat.',
      '3-sea': 'Colouring: slate-blue body with a darker blue back, teal wing membranes with darker veins, a crest with a bright yellow stripe, a grey beak.',
      '4-forest': 'Colouring: olive-green body, dark green wing membranes fading to cream at the trailing edge, a crest with a crimson tip, a pale beak.',
      '5-emerald': 'Colouring: emerald green body with a faint darker pattern, a cream throat and belly, dark green wing membranes with orange along the leading edge, a bright orange crest with a dark tip; slightly sleeker, more athletic proportions.',
    },
  },
  parasaurolophus: {
    name: 'Parasaurolophus (a duck-billed dinosaur)',
    views: 'on the left a full side profile facing left, walking on all fours; on the right a three-quarter front view standing up on its hind legs',
    anatomy: 'a long hollow tube-like crest sweeping back from the top of the head, a broad duck-like beak, a sturdy body that walks on two legs or four, strong hind legs with three-toed feet, smaller front legs with hoof-like hands, a deep flattened tail.',
    skin: 'Fine pebbly scale texture on the skin, small folds at the joints, the crest smooth.',
    keep: 'the same species, body shape, colours, pattern, tube crest, beak and scale texture',
    designs: {
      '1-naturalist': 'Colouring: warm brown body with darker brown mottling, a cream belly, a crest fading from brown to bright red-orange at the tip, dark hoof-like hands.',
      '2-savanna': 'Colouring: sandy ochre body with chocolate-brown stripes on the back and tail, a lighter belly, a dark brown crest with an amber tip.',
      '3-forest': 'Colouring: dark green body with small yellow spots, a pale yellow belly, a crimson crest with a black stripe along it.',
      '4-storm': 'Colouring: slate blue-grey body, an ochre belly and throat, a crest that fades from dark blue to bright orange at the tip.',
      '5-emerald': 'Colouring: emerald green body with a faint darker diamond pattern, a cream underside, a bright orange crest with a dark tip; slightly sleeker, more athletic proportions.',
    },
  },
  meganeura: {
    name: 'Meganeura (a giant prehistoric dragonfly)',
    views: 'on the left a full side view perched on a thick fern stalk with the four wings held flat out, facing left; on the right a three-quarter front view hovering in the air with the wings spread (exactly two insects in the whole picture, one per view)',
    anatomy: 'a giant dragonfly: four long transparent wings with a fine dark vein network, a long slender segmented abdomen, a compact thorax, six thin legs, a rounded head with two large compound eyes and small mouthparts.',
    skin: 'A faintly glossy shell-like body with visible segments, wings transparent with a subtle rainbow sheen; the compound eyes have a warm highlight so they read as friendly.',
    keep: 'the same species, body shape, colours, pattern, four transparent wings and compound eyes',
    designs: {
      '1-classic': 'Colouring: glossy dark green thorax and a long emerald-and-black banded abdomen, transparent wings with dark brown veins and a small dark patch at each wing tip, big green compound eyes.',
      '2-amber': 'Colouring: amber-brown body with dark bands, wings with a faint golden tint and dark veins, orange-brown compound eyes.',
      '3-sapphire': 'Colouring: metallic blue thorax and a blue-and-black banded abdomen, clear wings with black veins, big blue-green compound eyes.',
      '4-copper': 'Colouring: copper-red body with black bands, clear wings with rust-coloured veins near the body, warm amber compound eyes.',
      '5-emerald': 'Colouring: emerald green body with a faint darker pattern and a pale yellow underside, wings with fine dark veins and a faint orange tint at the tips, green compound eyes; slightly sleeker proportions.',
    },
  },
  triceratops: {
    name: 'Triceratops', views: VIEWS_STANDING,
    anatomy: 'a massive head with a large bony frill, one short horn on the nose and two long horns above the eyes, a parrot-like beak, a bulky body on four sturdy legs with rounded feet, a short thick tail.',
    skin: 'Fine pebbly scale texture on the skin, small folds at the joints, the frill with a subtle surface grain.',
    keep: 'the same species, body shape, colours, pattern, three horns, frill and scale texture',
    designs: {
      '1-naturalist': 'Colouring: grey-brown body like a rhinoceros, a cream belly, a frill with warm brown edges and faint darker spots, bone-white horns with dark tips.',
      '2-savanna': 'Colouring: sandy tan body with chocolate-brown stripes, a lighter belly, a frill with dark brown bars and rust-red eye-spots, pale horns.',
      '3-forest': 'Colouring: dark teal-green body with small yellow spots, a pale yellow belly, a crimson-edged frill with a thin yellow rim, dark horns.',
      '4-storm': 'Colouring: slate blue-grey body with a charcoal back, an ochre belly and throat, a frill that fades from dark red at the base to bright orange at the edge, dark horns.',
      '5-emerald': 'Colouring: emerald green body with a faint darker diamond pattern, a cream underside, a frill edged in bright orange with dark scallops, bone-white horns; slightly sleeker proportions with a little muscle definition.',
    },
  },
  meiolania: {
    name: 'Meiolania (a giant horned turtle)', views: VIEWS_STANDING,
    anatomy: 'a giant land turtle: a huge high domed shell with clear scute plates, a broad head with two large horns pointing out sideways like a cow and two smaller ones behind, a thick tail ending in a ring of bony spikes like a club, four sturdy elephant-like legs with blunt claws.',
    skin: 'Wrinkled leathery skin on the legs and neck, the shell with a subtle surface grain and lighter edges on each scute.',
    keep: 'the same species, body shape, colours, pattern, domed shell, sideways horns and tail club',
    designs: {
      '1-naturalist': 'Colouring: olive-brown domed shell with lighter scute edges, greenish-grey skin, a cream throat, bone-white horns and tail club.',
      '2-desert': 'Colouring: sandy tan shell with chocolate-brown scute patterns, tan skin with brown speckles, pale horns.',
      '3-moss': 'Colouring: dark green shell with a mossy texture and yellow-rimmed scutes, teal-green skin, a yellow throat, dark horns.',
      '4-slate': 'Colouring: slate blue-grey shell with charcoal scute lines, blue-grey skin, an ochre throat and belly, pale horns.',
      '5-emerald': 'Colouring: emerald green shell with a darker diamond pattern on each scute, green skin with a cream underside, warm amber horns and tail club.',
    },
  },
  't-rex': {
    name: 'Tyrannosaurus rex', views: VIEWS_STANDING,
    anatomy: 'a massive deep head with a strong jaw, lips covering the teeth while the mouth is closed, a thick neck, a big body balanced horizontally on two powerful legs with three-toed feet, tiny two-fingered arms, a long heavy tail held level.',
    skin: 'Fine pebbly scale texture on the skin, small folds at the neck and joints, a little muscle definition on the legs.',
    keep: 'the same species, body shape, colours, pattern, head and scale texture',
    designs: {
      '1-naturalist': 'Colouring: warm brown body with darker brown mottling on the back, a sandy-cream belly and throat, dark bands on the tail, dark grey claws.',
      '2-savanna': 'Colouring: sandy ochre body with chocolate-brown tiger-like stripes on the back and tail, a lighter belly, rust-red patches above the eyes.',
      '3-forest': 'Colouring: dark teal-green body with small yellow spots, a pale yellow belly, a crimson patch on the brow ridge and a yellow throat.',
      '4-storm': 'Colouring: slate blue-grey body with a charcoal back, an ochre belly and throat, a red-orange patch above each eye, dark claws.',
      '5-emerald': 'Colouring: emerald green body with a faint darker diamond pattern, a cream underside, warm orange along the brows and the ridge of the back; slightly sleeker, more athletic proportions.',
    },
  },
}

/** The design-sheet prompt for one colouring: same wording family as the approved Dimetrodon sheet. */
export function sheetPrompt(creature, design) {
  const c = CREATURES[creature]
  if (!c) throw new Error(`unknown creature ${creature}; known: ${Object.keys(CREATURES).join(', ')}`)
  return `Character design sheet for a children's science show, 16:9, plain light warm-grey studio background with a faint floor shadow. Show the SAME ${c.name} twice: ${c.views}. Anatomy true to real ${c.name} reconstructions but softened for children aged 7–11: ${c.anatomy} ${c.skin} Detailed but not scary: the mouth is closed with a calm, friendly expression, and the eye is alert and friendly with a warm highlight, a little larger than life but not cartoon-huge. High-quality stylised 3D animation-film render with soft studio lighting and crisp detail. No text, letters, digits or logos.\n${design}`
}

/** The still prompt: the approved sheet as reference, one scene. Same wording as the Dimetrodon stills. */
export function stillPrompt(creature, scene) {
  const c = CREATURES[creature]
  const people = /\bchild\b/i.test(scene) ? ' or people other than the one child described' : ' or people'
  const tail = `\n${scene}\nNo text, letters, digits, logos${people}. No faces on objects.`
  // Films without a creature of their own (Dino-X, the summit) and multi-reference cards: the same look, no sheet to keep.
  if (!c) return `Render a single cinematic film still, 16:9, in a high-quality stylised 3D animation-film look (soft detail, cinematic lighting, gentle depth of field), the same look as the rest of the series.${tail}`
  return `The reference image is the approved character design sheet. Keep EXACTLY this creature: ${c.keep}. Now render it as a single cinematic film still, 16:9, in the same high-quality stylised 3D animation-film look (soft skin detail, cinematic lighting, gentle depth of field), NOT a design sheet: one animal in a real environment.${tail}`
}
