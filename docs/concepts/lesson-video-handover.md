# Lesson video handover — 14 September 2026

> **Continuation, 15 September 2026.** The paper-craft direction below is
> retired: the user asked for films in the app's own clay style, without the
> ChatGPT-era footage. The first such film is the Dimetrodon intro (Russian and
> English), built with a new compositor (`scripts/lesson-films/film/`, see
> `docs/LESSON-FILMS.md`); a 99-second sauropod cut made on the footage below
> exists only as a technical trial (`artifacts/lesson-films/sauropod/`) and is
> not wired into the app. Scenarios for all twelve films:
> `docs/concepts/lesson-video-scenarios.md`; reference research:
> `docs/concepts/video-references.md`. Everything below stays valid as history.

## Start here

Project: `/Users/bekbolatazamat/mobileprojects/robolab`.

The user chose **LTX 2.3 Pro** and asked to complete **lesson 2, the sauropod / “giraffe dinosaur”**, in the paper world developed together. The complete 60-second film with ambience has been delivered for creative review. **The user has not yet approved this complete cut.** They explicitly chose an **ElevenLabs-ready Russian script with ambience only**, so no narration was generated. The latest request was to preserve everything and prepare this handover. No paid work is running.

Read this document, then inspect the current film and its local records before making changes. Continue from the user's next feedback. Do not restart the model tests or generate the remaining course as a consequence of reading this handover.

## Access, Git and transfer

All local generated materials remain in `artifacts/lesson-concepts/`, including the old Dimetrodon pilot, still studies, rejected trials, comparison films, approved source footage and complete sauropod deliverables. Nothing was moved out of its original location, so existing relative references still work. This folder is about 1 GB.

- **Current delivery:** `artifacts/lesson-concepts/production-v2/sauropod-lesson-v1/delivery/`.
- **All assets:** `artifacts/lesson-concepts/`.
- **Inventory with relative paths, sizes and SHA-256 hashes:** `artifacts/lesson-concepts/handover/asset-inventory.json`.
- **Local handover copy:** `artifacts/lesson-concepts/handover/HANDOVER.md`.
- **Full transfer ZIP:** `artifacts/lesson-video-handover.zip`; checksum beside it as `.zip.sha256`.
- **Generation and editing scripts:** `scripts/lesson-films/`.
- **Detailed decision history:** `docs/concepts/video-art-direction-2026-09-14.md`.

The project `.gitignore` explicitly excludes the generated asset folder, full transfer ZIP and checksum. It previously relied only on `.git/info/exclude`; the shared rule now documents the intended behavior. Scripts and this handover are not ignored. No commit or push was made during this handover.

**Ignored files are local: a fresh clone or new worktree does not automatically contain them.** Prefer continuing in this existing project directory. If using another checkout or machine, transfer the full ZIP, extract it into a temporary directory, then copy its `artifacts/lesson-concepts/` into the destination project and merge the included scripts/docs. The archive preserves project-relative paths. It is a media-and-workflow snapshot, not a full source-code checkout. `.env`, `.git`, installed dependencies and credentials are excluded. Keep the destination project's own `.gitignore`; merge the supplied ignore rules if needed. Some provenance JSON contains the original absolute paths; the actual media is local, and runtime scripts derive their project root from their location.

Use `python3 scripts/lesson-films/package-handover.py` to refresh the inventory and transfer ZIP after future edits. This performs no provider calls and does not modify source media. Check its saved manifest to verify what was packaged. The small delivery ZIP contains only the finished lesson; the full transfer ZIP includes the experiments and editable production work too.

## Current film

Review page: <http://127.0.0.1:8771/artifacts/lesson-concepts/production-v2/sauropod-lesson-v1/delivery/>.

The local server was running at handover. If it is down, start it from the project root:

```sh
node scripts/lesson-films/sauropod-preview-server.mjs
```

Use the delivery URL above; the server's console message points at the separate robot renderer. For a read-only review without Node/Vite, serve the delivery folder instead:

```sh
python3 -m http.server 8772 --bind 127.0.0.1 --directory artifacts/lesson-concepts/production-v2/sauropod-lesson-v1/delivery
```

Then open <http://127.0.0.1:8772/>. Do not kill unrelated processes if a port is occupied.

Delivery contents:

| File | Purpose |
| --- | --- |
| `sauropod-60s-ambience.mp4` | Complete film, exactly 60 seconds, 1920 × 1080, 24 fps, stereo ambience |
| `episode-1-ambience.mp4`, `episode-2-ambience.mp4`, `episode-3-ambience.mp4` | Three exact 20-second sections |
| `sauropod-60s-picture-only.mp4` | Picture without sound |
| `sauropod-60s-ambience.wav` | Separate 48 kHz stereo 24-bit PCM environmental track |
| `elevenlabs-script-ru.txt` | Russian narration, eight timed cues, 81 words |
| `narration-ru.json`, `.srt`, `.vtt` | Intended voice windows; not a forced-aligned recording |
| `poster.jpg`, `episode-1-end.jpg`, `episode-2-end.jpg`, `episode-3-end.jpg` | Poster and pause frames |
| `manifest.json`, `verification.json`, `README.md`, `CREDITS.txt` | Provenance, costs, QA, voice and integration notes |
| `index.html` | Review player with working chapter jumps and matching Russian cues |
| `sauropod-lesson-package.zip` | Finished lesson handoff package, about 156 MB |

Timeline:

| Time | Picture |
| --- | --- |
| 0–10 s | Exact user-approved forward flight beside the giant and along the herd |
| 10–20 s | Full-body feeding view; long neck reaches leaves with feet planted |
| 20–26 s | Ground-level heavy footsteps |
| 26–32 s | Close feeding shot |
| 32–40 s | Rejoin the herd |
| 40–47 s | Reveal the actual existing WeDo sauropod build |
| 47–53 s | Closer build angle, motor highlight and rotation symbol |
| 53–60 s | Movement / pause / movement symbols, repeat twice |

The robot segment shows the real assembled CAD model with camera movement, motor highlighting and command symbols. It does **not** simulate an articulated walking mechanism or establish that the physical build has been tested.

## Creative decisions and the mistake not to repeat

The user wanted genuinely different styles, rejected the previous Dimetrodon quality, and asked to see visuals during production. Early styles included painted, storybook, graphic, Pixar-like, clay and paper directions. The initial selected option was **Origami Expedition — angular folded-paper Dima beside a curled fern**. After motion tests, the user wanted a much more interesting giant-herd flight and preferred revised image B.

**Current art reference:** `production-v2/images/herd-reframe-b-flight-with-giants.png` and its delivery reference `production-v2/forward-flight-single-test/approved-b-start.jpg` (paths relative to `artifacts/lesson-concepts/`). Muted sage dinosaurs, warm ochre terrain, richly layered/folded paper, enormous scale and cinematic depth.

The earlier `production-v2/giant-flight-final/` clips are **rejected**. They used unrelated wide/close start and end views, forcing an approach instead of a forward fly-past. The user was rightly frustrated with this staging mistake. Do not reuse those clips or rank the models based on that invalid test.

**Approved motion:** start from image B only, fly forward past the foreground giant on its left, leave it behind the camera, and continue downriver past the herd. **No forced end image.** Approved output: `production-v2/forward-flight-single-test/ltx-forward-flight.mp4`. User response: “yeah now we talking.” Later same-route tests for Kling and Seedance exist in the same folder. The user then selected LTX. Seedance's sample visibly made the giant leap/float; that is an observation about this sample, not a universal model rating.

All new sauropod animal shots use one starting image. Four new reference stills in `production-v2/images/` have IDs `sauropod-feeding-wide-v1`, `sauropod-footsteps-v1`, `sauropod-feeding-close-v1`, and `sauropod-departure-v1`; their `.json` files retain the prompts, source references, usage and hashes. Scene stills and episode previews were shared during production. The user has not provided creative feedback on the final full film yet.

## Sound, budget and generation records

The original approved LTX flight was silent. One LTX audio-only retake generated its environment track; the final film uses the **original approved picture** with the retake sound. Other LTX scenes have native environmental audio. No speech or music was requested. Keep the user's ElevenLabs voice separate and reduce ambience under speech.

Five new LTX calls completed successfully for this lesson, with no retries:

| Local record in `production-v2/sauropod-lesson-v1/` | Prediction ID | Reported seconds |
| --- | --- | --- |
| `opening-audio.json` | `md0mq1wrwsrmw0d0m0qs5hm7rw` | 10.042 |
| `feeding-wide.json` | `r5yj9k26bhrmw0d0m0rbfdc2a4` | 10.042 |
| `footsteps.json` | `wp89dk29psrmy0d0m0r81v5pp0` | 6.042 |
| `feeding-close.json` | `zecbsgx9jsrmr0d0m0s9hxtajr` | 6.042 |
| `departure.json` | `z9vb8xaf05rmy0d0m0rb22wkwc` | 8.042 |

Calculated new production cost: **$3.629008 ≈ $3.63** — $3.2168 LTX, $0.409548 four Nano Banana 2 images, $0.00266 two automated audio checks. This excludes previous tests/opening, ElevenLabs and tax. It is a usage/rate calculation, not a billing receipt. Exact breakdown and pricing sources are in the delivery manifest. The user mentioned roughly $50 in Replicate and a desired $100 total for 11 films; current account balance was not verified, and prior tests also cost money. Preserve economy and do not assume $100 remains available.

Models used: Nano Banana 2 `gemini-3.1-flash-image`; Replicate `lightricks/ltx-2.3-pro`; audio review `gemini-2.5-flash`. The project root `.env` supplies `gemini_api_key` and `replicate` (helpers also support uppercase environment variables). Never print their values or include `.env` in an archive. Future agents in another checkout need their own authorized credentials; viewing/editing the saved media does not require provider access. Provider URLs may expire, so use the downloaded files. Request records prevent accidental duplicate submissions; inspect existing/unknown predictions before any retry.

## Editing and verification

Relevant scripts in `scripts/lesson-films/`:

- `gemini.mjs`, `replicate.mjs`: provider helpers, private credential loading and durable records.
- `sauropod-lesson.mjs`: art prompts, narration and production plan; image generation is a paid action.
- `sauropod-ltx.mjs`: LTX submit/status workflow; IDs match the table above.
- `sauropod-preview-server.mjs`: local Vite review and robot-export server.
- `assemble-sauropod.mjs`: full edit/export; `--reuse-edits` reuses the six existing normalized clips.
- `build-sauropod-delivery.mjs`: review page, VTT and credits.
- `check-sauropod-audio.mjs`: paid automated audio analysis; existing results are already saved.
- `package-handover.py`: local inventory and full transfer ZIP only; no generation.

Robot renderer source and intermediate files are in `production-v2/sauropod-lesson-v1/`, including `robot-render.html`, `robot-render.js`, `robot-reveal.webm`, `edit-*.mp4`, the continuous wind bed and final-review contact sheet. It uses the project's installed Three/Vite stack and `src/player/model.ts`. The normalizer/exporter requires `ffmpeg` and `ffprobe`.

**Preserve finished delivery files before rebuilding.** The assembler rewrites `manifest.json` and `README.md` and does not retain the later image/audio cost additions automatically. The plan command can also overwrite completed state. After an intentional rebuild, restore/update the total cost notes, rerun relevant media QA, refresh the delivery ZIP and refresh the full handover archive. The current delivery files already contain the correct final data.

Export fixes already applied: use a concat **filter** with canonical frame counts, color metadata and timestamps, not demuxer/stream-copy concatenation of independently encoded clips; explicitly trim audio samples to avoid AAC padding; limiter has `level=false` and `latency=true`. Do not regress these changes. Source video durations are slightly over nominal; final exports are exact.

Verified: full master and picture-only are 60.000 seconds / 1,440 frames; all episodes are 20.000 seconds / 480 frames; 1080p at 24 fps; WAV is exactly 60.000 seconds; no black frames detected. Final ambience measures −27.4 LUFS integrated and −5.3 dBFS true peak. Temporal image samples were visually inspected. Gemini audio analysis found no speech or music across all five generated soundtracks; this is **automated analysis, not a human listening test**. Review-page chapter playback at 0, 20 and 40 seconds and matching voice cues were checked. See `delivery/verification.json` and `sauropod-lesson-v1/review-state.json`.

## Lesson integration and remaining scope

This work completed the **film package**, not a live application deployment. The two planned interactions are specified in the manifest: after 20 seconds identify the long neck; after 40 seconds order move, pause, move. Interaction time is outside the 60-second runtime. Neither was integrated into the live lesson by this film task.

Existing project sources: `shared/dinosaur-world.json` (sauropod lesson 2), `public/models/sauropod.mpd`, `public/lessons/sauropod/lesson.json` (67 build pages), `src/player/model.ts`, and `src/lesson/dinosaur-missions.ts`. The current mission is movement, rest, movement, twice; existing parameters are 2 seconds, speed 40, 2 repeats, 1-second pause. The film remains generic “зауропод”; avoid inventing exact species, weight or fossil-age claims from the stylized model.

The user wants collaborative progress visuals and has not asked to batch-produce the rest of the course. The next substantive step depends on their feedback on the final sauropod cut. Narration is intentionally left for their ElevenLabs workflow. No marketing messages, uploads, production deployment, full-course completion or physical robot verification are claimed.

## Earlier materials retained

All paths below are relative to `artifacts/lesson-concepts/`:

- `dimetrodon-pilot/`: older pilot, Russian voice attempts, published-export snapshots and UI captures; user rejected its quality as the new standard.
- `dimetrodon-style-study/`: earlier visual studies and prompts.
- `source-review/`: reference material across the course lessons.
- `production-v2/images/`: generated visual studies, revisions and current shot references.
- `production-v2/provider/`: provider discovery/metadata.
- `production-v2/origami-model-comparison/`: original five-model fern test, prompts, schemas and comparison outputs.
- `production-v2/herd-final-round/`: revised herd still review materials.
- `production-v2/giant-flight-final/`: rejected two-image flight round; historical evidence only.
- `production-v2/forward-flight-single-test/`: approved LTX single-image route and same-route Kling/Seedance finalists.
- `production-v2/sauropod-lesson-v1/`: current full production, editable renderer, source clips, reports and delivery.

Do not delete rejected/history assets; their status is documented so future work does not confuse them with approved footage.
