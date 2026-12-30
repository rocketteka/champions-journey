# Dinosaur World construction assets

All 11 requested builds are reconstructed from the authorized RoboRISEit WeDo DinoPark course: 885 PNG source pages and 871 canonical construction steps. Arthropleura is excluded at the user's request.

Open the individual `.ldr` files below in BrickLink Studio. The local `dinosaur-world-ldraw.zip` convenience archive is not versioned.

| Model | Physical parts | PNG pages | Construction steps |
|---|---:|---:|---:|
| [dimetrodon](dimetrodon/dimetrodon.ldr) | 115 | 74 | 73 |
| [sauropod](sauropod/sauropod.ldr) | 126 | 68 | 67 |
| [plesiosaurus](plesiosaurus/plesiosaurus.ldr) | 140 | 75 | 74 |
| [stegosaurus](stegosaurus/stegosaurus.ldr) | 150 | 87 | 86 |
| [pteranodon](pteranodon/pteranodon.ldr) | 157 | 96 | 94 |
| [parasaurolophus](parasaurolophus/parasaurolophus.ldr) | 158 | 98 | 96 |
| [meganeura](meganeura/meganeura.ldr) | 160 | 99 | 96 |
| [triceratops](triceratops/triceratops.ldr) | 155 | 89 | 88 |
| [meiolania](meiolania/meiolania.ldr) | 144 | 74 | 73 |
| [t-rex](t-rex/t-rex.ldr) | 161 | 90 | 89 |
| [dino-x](dino-x/dino-x.ldr) | 66 | 35 | 35 |

## Files and reconstruction

Each model directory contains an editable `.ldr`, reproducible `build-model.py`, `placements.json`, `timeline.json`, source records and the Firebase `storage-manifest.json`. The web-ready self-contained MPDs are in `public/models/`. PNG instructions, original image caches, review sheets and Studio `.io` session snapshots stay local and are ignored by Git. The `.ldr` is authoritative for the latest corrections.

Every part/color combination is from the user-selected **45300-1 WeDo 2.0 Core Set** palette. Ten models fit its listed quantities. **Pteranodon requires one additional red 2L axle (32062, red): five in the source, four in the palette.** Source pages 26, 74 and 75 use one, two and two respectively. This exception is explicit in `pteranodon/additional-parts.json` and the lesson summary; there are no substitute parts from another collection.

Plesiosaurus, Pteranodon and Meganeura include part-state timelines for removal, movement and reuse. Their `*-steps.mpd` retains every physical part; the final `.ldr` omits pieces removed by the final step. The step player restores earlier poses when navigating backwards.

These are visual reconstructions from PNG/JPG instructions, not original author CAD files. Rigid parts use the LDraw library and flexible drive belts use fitted geometry. Motor/sensor cables are represented by library connector stubs; their routing remains in the 2D instructions. Poses are static and subassemblies normally appear in their installed locations. Geometric transforms and selected linkages are checked, but this is not a physical collision/stability or motor-motion certification.

## Course, storage and iPad

`shared/dinosaur-world.json` is shared by web and native iOS. These 11 lessons have the construction stage and a programming stage; the programs, block-by-block guides and 3D-print homework live in `src/lesson/programs.ts` (see `docs/DINO-CODING.md`). Videos are outside this asset deliverable. The 2D and 3D views use the same canonical step and child bookmark.

PNG pages are stored outside the application bundle and served from Firebase Storage. Opening a lesson fetches its small manifest. The 2D view requests the current PNG; the step grid creates lazy thumbnails only when opened. The 3D view requests only the chosen packed model and names, not the full LDraw library. Versioned files have immutable cache headers. Initial use needs a network connection; this is not an offline-download feature.

Native iOS uses the same player inside WKWebView, with native progress and dismissal to the course map. Storage CORS permits its opaque origin. `npm run ios:web` refreshes the bundled web player and course data.

## Verified delivery

On 2026-09-12, all 929 published files (443,753,067 bytes) were downloaded and matched against their local SHA-256 hashes. The 52 asset, catalog and part-state checks passed; the web bundle and native iOS simulator build succeeded. Browser checks covered synchronized 2D/3D steps, Firebase image loading, deferred lazy thumbnails, and portrait/landscape layouts. On an iPad mini simulator running iOS 18.4, the native course showed all 11 lessons and the first 3D construction lesson rendered. Further simulator interactions were interrupted by changes to the simulator window, so native 2D switching and touch/rotation are not yet fully verified.

Studio became unresponsive while importing the final model. Existing open sessions were preserved; current `.io` exports for the full set are not complete. The local LDraw archive contains the latest model files and passed ZIP integrity checks.

## Rebuild and validation

```sh
python3 artifacts/dinosaurs/meganeura/build-model.py
node scripts/pack-ldraw.mjs artifacts/dinosaurs/meganeura/meganeura-steps.mpd --id meganeura
python3 scripts/prepare-build-lesson.py meganeura "Меганевра" 67 91 95
node scripts/publish-build-assets.mjs meganeura
node scripts/verify-build-assets.mjs meganeura
node --test scripts/build-assets.test.mjs scripts/model-state.test.mjs scripts/dinosaur-catalog.test.mjs
npm run ios:web
```

A fresh checkout builds and runs the asset tests without downloading the PNG archive. Tests compare versioned models/lessons with their publication hashes and check the PNG inventory against its source index; any locally restored PNGs are also hashed. To restore a model's PNG cache for editing or republishing, run `node scripts/verify-build-assets.mjs meganeura --restore-pngs`. This downloads and verifies the published assets before saving each PNG under `artifacts/dinosaurs/meganeura/instructions/`. The source JPEG/review caches require the original supplied images and are not needed to use the app.

For models without moved/removed parts, pack `<id>.ldr`. Excluded overview source pages: Dimetrodon 57; Sauropod 57; Plesiosaurus 68; Stegosaurus 64; Pteranodon 67/83; Parasaurolophus 75/85; Meganeura 67/91/95; Triceratops 71; Meiolania 56; T-Rex 71; Dino-X none. Overview PNGs remain in the archive.

Uploads are immutable, content-addressed versions under `lessons/<id>/versions/`. The publisher updates `shared/build-assets.json` only after every file succeeds. Verification downloads each asset, checks byte length/SHA-256 and iOS CORS. Private family uploads, bucket ACLs and Firebase Security Rules are unchanged.
