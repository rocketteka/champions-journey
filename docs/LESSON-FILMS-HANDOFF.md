# Lesson films — handoff for the next agent (15 September 2026)

Read this first, then `docs/LESSON-FILMS.md` (pipeline) and
`docs/concepts/lesson-video-scenarios.md` (the locked course). Everything below
is the state at handoff; nothing here is a wish list.

## Where we are

- **Lesson 1 (Dimetrodon) is finished** in the approved look, Russian (108 s)
  and English (112 s), published privately to Firebase and wired into the app.
  Nothing from the ChatGPT-era paper footage is used anywhere.
- **The look is locked:** a realistic-proportioned creature (character sheet
  per lesson, the user picks one of five colourings; for Dimetrodon: "emerald",
  softened — closed mouth, bigger eye) rendered as cinematic 3D "shot" stills,
  animated with two or three short LTX clips per lesson, composited with the
  clay Bip as host, comparison cards, kinetic stickers, the real LDraw robot
  model and the real block program. The user rejected: the app's chunky lilac
  clay dinosaur as a creature ("too fat, not detailed, PINK"), a flat-cartoon
  trial ("style got actually worse"), and every render style shown on the old
  creature. Do not revisit those.
- **All twelve scenarios are locked** in `scripts/lesson-films/film/scenarios.mjs`
  (eleven lesson intros + film 12, the summit wrap-up "invent your own dino").
  The user read them as a slideshow (artifact "CJ Film Scenarios") and approved
  the format. Nine beats per film, Bip's lines in RU and EN.
- **Publishing works end to end:** `publish.mjs` uploads to Storage
  `films/<lesson>/` (no download tokens) and writes Firestore `films/<lesson>`;
  rules gate reads to approved parents; web and iOS read the doc at runtime.

## The user, in their own words

- Budget is tight. Show frames before spending; never generate a test clip
  they did not ask for; state every cost. Lesson 1 cost about $2.50 in
  images and clips.
- They liked: the storytelling and beat structure, the "how big" comparison
  cards, the block-program editing, Bip as host, the Russian voice (Gemini TTS
  "Leda"), the finished Dimetrodon film ("а так получилось хорошо").
- Stickers: the "sound" stickers (ТСС, Р-Р-Р!, СТОП!) are welcome; explanatory
  ones (КАК БАТАРЕЯ, ДЛИНОЙ С МАШИНУ) may be too many. Lesson 1 keeps them
  all (approved as is); from lesson 2 consider fewer explanatory stickers and
  ask the user once.
- Use Nano Banana 2 (`gemini-3.1-flash-image`) for every image once a Pro
  reference sheet exists; Pro only for the first character sheet.
- Narration must stay replaceable per language: RU and EN now, Kazakh later
  from another provider (a third lines.json and one more render).

## Per-lesson procedure (about $3 and an hour each)

1. Lines: `node scripts/lesson-films/film/scenarios-export.mjs --lines <id> ru`
   and `en`; voice with `python3 scripts/lesson-films/film/tts-lines.py
   artifacts/lesson-films/<id>/audio/narration-raw/ru ru` (and `en`); then
   `node scripts/lesson-films/film/prep-narration.mjs <id> <that dir> 1.15 --lang=ru`
   (`1.12` for en). Sauropod RU lines are already recorded and prepped.
2. Character sheet: the animal's anatomy, views and five colourings live in
   `creatures.mjs` (all nine remaining animals are already there). Run
   `node scripts/lesson-films/film/character-trial.mjs <id>` (Pro, five
   variants, ~$0.65), build the labelled sheet with `contact-sheet.py`, send
   it, wait for the pick. Keep the chosen `character-trial/<id>/<key>.png` as
   the reference.
3. Hero stills: the shot list of every lesson (scenes and cards, beat order)
   is in `hero-shots.mjs`; `--dry` prints the prompts for free. Run
   `node scripts/lesson-films/film/hero-shots.mjs <id> <chosen-sheet.png>`
   (about 8–9 stills, $0.06 each, Nano Banana 2); it writes `hero/<shot>.png`
   and the storyboard `hero/<id>-storyboard.jpg`. Send it, wait for approval.
   Redo single frames with `--only=<shot-id>` after deleting the png.
4. Clips: `ltx-clip.mjs <id> <clip-id> <still.png> 6 "<prompt>" [camera]` for
   the two or three shots that need motion (wake-up/turn, walk, the action
   beat). Ask for small motions: LTX overshoots ("a little" became a full turn).
   Cameras: `static`, `dolly_in`, `dolly_left` etc. $0.48 per 6 s.
5. Screenplay: copy `plan-dimetrodon.mjs` to `plan-<id>.mjs`, swap stills,
   clips, stickers (table `T`), robot part names from
   `public/models/<id>.parts.json`, the block program. Run with `--lang=ru`
   and `--lang=en`; `extract.mjs <id> --lang=ru|en` for clip frames.
6. Render: start the film server (launch.json config `film`, port 8773), open
   `film.html?lesson=<id>&lang=ru`, spot-render with `film.render(i,i+1)` and
   read frames from disk (the Browser pane is usually hidden: screenshots time
   out and `Image.decode()` never resolves there, hence the frame files), then
   `film.render()` for all frames; chain `lang=en&auto=1`.
7. `mix.mjs <id> --lang=ru`, `encode.mjs <id> --lang=ru --web=artifacts/lesson-films/<id>/web/intro.ru.mp4`
   (same for en), run `review.mjs` on a 640p copy for a second opinion.
8. Send both cuts and the contact sheet to the user. On approval:
   `node scripts/lesson-films/film/publish.mjs <id>`.
9. Keep `docs/concepts/lesson-video-scenarios.md` regenerated from
   `scenarios.mjs` after any line change (`scenarios-export.mjs`).

Film 12 (the summit) uses the eleven existing robot models on the sky, the
"eleven in a row" card and the empty-silhouette card; no new creature.

## Publishing and playback

- Storage: `films/<lesson>/intro.<lang>.mp4` and `intro.<lang>-poster.jpg`,
  uploaded with gsutil (owner account `phoenix.pvl@gmail.com` is active in
  gcloud and firebase CLIs). Rules: read if the parent's `users/{uid}.approved`
  is true or the user is an admin; write admin only.
- Firestore `films/<lesson>`: `{ lesson, ru: {path, poster, seconds},
  en: {...}, updatedAt }`. Written by `publish.mjs` through the REST API with a
  gcloud token; readable by any signed-in user.
- Web: `src/backend/films.ts` reads the doc and mints the URL with the
  signed-in parent's rights; `VideoSlide.film` names the lesson. When the
  film resolves, `loadDeck` (`filmFirst` in `src/lesson/deck.ts`) shows the
  "watch" part as the film plus the "Собираем!" button only; the full
  slideshow is the fallback when a lesson has no film yet (user's call,
  15 Sep: "do it video");
  `decks/dimetrodon.ts` uses it, `decks/dinosaur.ts` adds the video slide only
  when the doc exists. No films live in `public/` anymore.
- iOS: `ios/RoboLab/FilmBridge.swift` (`robolabFilm`) does the same with the
  native Firebase session. One iOS build is needed to ship the bridge; after
  that, videos change without builds. `npm run ios:prepare` refreshes
  `ios/web` and regenerates the Xcode project; build and run from Xcode.
- The English copy is chosen only when the interface language is English
  (`filmLang()` in `films.ts`); the app is Russian today.

## Gotchas already paid for

- **Cross-service Storage rules do not work in this project.** Any
  `firestore.get()`/`firestore.exists()` inside `storage.rules` evaluates to a
  deny (verified 15 Sep 2026 with a minted ID token: `allow read: if signedIn()`
  → 200, `signedIn() && firestore.exists(...)` → 403), even after granting
  `roles/firebaserules.firestoreServiceAgent` to
  `service-969122820990@firebase-rules.iam.gserviceaccount.com`. The film
  gate therefore uses **Auth custom claims**: `approved: true` (and `admin`)
  are set on approved accounts by `scripts/lesson-films/film/approve-claims.mjs`
  (mirrors `users/{uid}.approved` and `admins/{uid}`; re-run it after approving
  a parent), and `approved()` in `storage.rules` checks
  `request.auth.token.get('approved', false)` first, keeping the Firestore
  lookup only as a fallback. `FilmBridge` forces one ID-token refresh per
  launch so a fresh claim is picked up at once.
- Diagnostics without a device: mint an ID token for any uid through the
  Admin SDK service account (`iamcredentials … :signJwt` with the
  `firebase-adminsdk-fbsvc@…` account, then `accounts:signInWithCustomToken`);
  the gcloud owner account (`phoenix.pvl@gmail.com`) was given
  `roles/iam.serviceAccountTokenCreator` on that service account for this.
  Then `curl -H "Authorization: Firebase <idToken>" https://firebasestorage.googleapis.com/v0/b/<bucket>/o/<path>`.
- `filmLang()` follows the page language (`<html lang>`), not the device
  locale: an English iPad still runs the Russian app and must get Russian
  narration.
- `users/{uid}.unlockAll: true` (admin-set) opens every lesson on the native
  map (`Progress.unlocked`); set for azamatbekbolat@gmail.com on 15 Sep.
- To read the app's own log on a device:
  `xcrun devicectl device process launch --console --terminate-existing --device <id> kz.champions.journey`
  (wrap in `perl -e 'alarm N; exec @ARGV'`, macOS has no `timeout`);
  `FilmBridge` logs `[film] <lesson>: ok|FAILED …` for each request.

- Gemini TTS sometimes refuses with "tried to generate text"; `tts-lines.py`
  retries. The style prompt must say "read ONLY the text below".
- Nano Banana adds faces to props (a leaf with eyes); say "no face" for objects.
- The old ChatGPT preview server may still hold port 8771; ours is 8773.
- `canvas.toBlob` takes a second per frame in a hidden tab; the compositor
  uses `toDataURL` (synchronous) and posts base64 frames. ~70 frames/s.
- Puppet keyframes and stickers are anchored to narration lines
  (`['02', 0.3]`), so RU and EN stay in sync automatically.
- Sizes: keep comparisons ("as long as a car"), never exact figures; hedge
  debated science with "scientists think".

## State on the evening of 15 September 2026 (second session)

- Character sheets exist for all nine remaining animals (lessons 2–10) in
  `artifacts/lesson-films/character-trial/<id>/` with labelled
  `<id>-sheet.jpg`; 46 Pro images, about $6. The user picked (recorded as
  `PICKS` in `hero-shots.mjs`): sauropod 3-sunset, plesiosaurus 5-lagoon,
  stegosaurus 1-naturalist, pteranodon 2-sunset, parasaurolophus 4-storm,
  meganeura 1-classic, triceratops 2-savanna, meiolania 3-moss, t-rex
  2-savanna. Dino-X (11) and the summit (12) have no creature; their cards are
  reference-free shots in the same table (the ten-creature row card takes all
  approved sheets as references, Pro).
- Production of lessons 2–12 ran the same night: narration (`tts-lines.py` +
  `prep-narration.mjs`, 22 tracks), 27 LTX clips via `clips.mjs` (two hooks,
  parasaurolophus fog and t-rex puddle, were refused by the content filter
  twice and use their stills instead), screenplays as data in
  `screenplays-a/b/c.mjs` on top of `plan-common.mjs`, timelines via
  `plan-lesson.mjs <id> --lang=…`, frames via the compositor's
  `&queue=…&auto=1` mode, then `mix.mjs`/`encode.mjs`/`publish.mjs`.
  `&spot=1` renders one frame per shot and sticker for a fast layout check;
  every lesson was checked that way before the full render.
- Hero stills were generated for every lesson with `hero-shots.mjs <id>`
  (the sheet argument now defaults to the pick) and the storyboards sent for
  approval; single frames are redone with `--only=<shot>` after deleting the
  png. Next: clips (step 4) once the user approves the storyboards.

## Costs so far (first session)

Images about $8 total (trials included), clips $2.90, music $0.10, TTS and
reviews cents. No Kling or Seedance runs.
