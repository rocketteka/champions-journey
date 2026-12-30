# Lesson films: visual review, 14 September 2026

The user requested a higher-quality series of 11 lesson films plus the creative finale, using Nano Banana 2, with visuals shared during production. They chose the paper direction, revised sauropod image B and corrected B-only forward flight, then selected LTX to complete the sauropod lesson film. The finished 60-second film is now ready for creative review.

## Current delivery: complete sauropod film with ambience

The user explicitly chose LTX and requested the complete sauropod (lesson 2) film. Their narration decision is **ambience plus an ElevenLabs-ready Russian script**, with no temporary voice. This authorization supersedes the historical test-only limits below for this one lesson. No other lesson production or live deployment is authorized by this delivery.

The final 60-second film follows the approved forward flight, reaching leaves, heavy footsteps, feeding and rejoining the herd, then reveals the exact existing WeDo model and its movement–pause–movement mission. The final robot segment uses the real CAD build with camera motion and instructional symbols; it does not simulate an articulated walking gait. All animal shots use one starting reference image. The original approved opening picture is retained, with new LTX environmental audio added.

Deliverables are under `artifacts/lesson-concepts/production-v2/sauropod-lesson-v1/delivery/`: full 1080p film, three exact 20-second cuts, clean picture, separate 48 kHz stereo ambience, timed Russian script, SRT/VTT cue files, pause images, manifest, verification and a complete ZIP package. Review locally at <http://127.0.0.1:8771/artifacts/lesson-concepts/production-v2/sauropod-lesson-v1/delivery/>. Chapter playback and matching Russian cues were checked in the browser. Technical checks confirm exactly 60 seconds / 1,440 frames and 20 seconds / 480 frames at 24 fps, and no black frames. Automated audio analysis detected no speech or music; it is not a human listening test. The final ambience measures −27.4 LUFS and −5.3 dBFS true peak, leaving room for the requested ElevenLabs voice.

Exactly five new LTX calls and four Nano Banana 2 stills completed, with no generation retries. Calculated new cost is **$3.629008 ≈ $3.63**: $3.2168 video, $0.409548 still images and $0.00266 audio analysis. This excludes the previously approved opening, ElevenLabs and tax; it is a rate/usage calculation, not an invoice. Final provenance and costs are in the delivery manifest. Creative approval and the user's ElevenLabs voice remain outside this completed ambience-film handoff.

## Historical authorization: approved forward route, two remaining finalists

The user said “yeah now we talking” about `forward-flight-single-test/ltx-forward-flight.mp4`, then explicitly requested the other two models. This supersedes the earlier one-model economy restriction for exactly these two tests. Use the identical `approved-b-start.jpg` and forward motion prompt; no ending image. The user also asked about native environmental sounds, with narration planned in ElevenLabs. The assistant stated that native ambience would be enabled on these two new clips: river, wind, heavy footfalls and subtle paper rustling, with no speech or music. The visual prompt is unchanged except removing the no-audio clause and appending sound direction. The approved LTX reference remains silent; this is a practical visual and audio review, not a strictly identical audio-setting benchmark.

Two ten-second predictions completed successfully, submitted by `forward-flight-finalists.mjs`: Kling 3 Pro `x0gakjwwd5rmw0d0m0jssdb9cm`, estimated $3.36; Seedance 1.5 Pro `0zjzhkn03hrmy0d0m0jtdn3q68`, estimated $1.20. Both request 1080p-class output and native audio. Records are alongside the approved LTX output under `forward-flight-single-test/`. Both outputs have AAC stereo soundtracks and 24 fps video; Kling is 1928 × 1072 and Seedance 1920 × 1080. Total calculated new video cost is $4.56, excluding tax. Temporal review: Kling completes the fly-past and appears to preserve paper detail well; Seedance makes the giant leap/float and chase ahead, failing the grounded-motion requirement. LTX remains the approved economical reference. The new comparison is `forward-flight-single-test/index.html`, served locally at port 8770. Do not submit further trials or produce full lessons before this review.

All three finalists support native synchronized audio. Current Replicate 1080p per-second rates: Kling Pro $0.224 silent / $0.336 with audio; Seedance $0.06 silent / $0.12 with audio; LTX Pro $0.08 with no separate audio surcharge listed. Keep ElevenLabs narration on a separate track and reduce ambience underneath speech. These are published rate calculations, not invoice amounts. Historical sections below preserve earlier decisions and rejected work; the current authorization above takes precedence.

## Current review: five completed animation tests

### Latest steering: final motion round paused for better stills

**Latest correction and spending constraint:** The user rejected all three `giant-flight-final` results because the start/end camera setup was wrong: the ending close view forced an approach rather than finishing farther along the fly-past. This was an assistant staging error. Withdraw the model ranking inferred from that invalid setup. The corrected route starts from selected B itself, travels forward past the foreground giant, and ends farther down the same river with that giant behind the camera. Only a new forward endpoint is being generated (`giant-flight-forward-end-v1.png`), using B as its sole reference. The user then explicitly requested **one model only for economy**. Use only LTX for the next corrected ten-second test (about $0.80); do not repeat the three-model round or launch additional trials without further direction. Check and show the corrected frame sequence before the single new render.

The attempted forward ending still was visually inspected and rejected internally: it mostly removed the foreground giant while leaving the background projection too similar, so it was not a sound final camera frame. The assistant explained this to the user and changed the one-model test to **selected B as its only image**, with no forced last frame. The motion prompt explicitly flies forward past the giant on the left, leaves it behind the camera, and continues downriver; LTX uses `dolly_in`. Exactly one new prediction was submitted: `y3m2sycgwdrmy0d0m0babqfqa8`, via `forward-flight-test.mjs`, with outputs under `forward-flight-single-test/`. The price is about $0.80. Do not submit more tests while reviewing this result. This single-input route avoids mixing or interpolating independently invented views.

That single test completed successfully: `forward-flight-single-test/ltx-forward-flight.mp4`, H.264, 1920 × 1080, 24 fps, 10.041667 seconds, no audio, 12,435,314 bytes. Reported billable duration is 10.042 seconds, giving a calculated video cost of $0.80336 at $0.08/s (not an invoice receipt). Temporal samples show the intended forward route: the initial giant exits at the left, the camera overtakes the existing herd, and the final view is farther along the river with the herd behind. Paper surfaces and some animal shapes still change during the movement; this is a review test, not an approved final lesson clip. Share this one output and await the user's creative feedback. No other models or additional video trials were run after the economy instruction.

The user subsequently selected **B — Flying past a giant**. They suggested starting overhead and descending to fly past the giant, while explicitly pointing out that the independently generated A and B cannot simply serve as matching frames because they depict different scenes. The new authorized benchmark is a single ten-second continuous flight on Kling, Seedance and LTX, using B as the world/design reference. An overhead starting view is being derived from B; the unrelated A image is not an input. The first derivation mostly widened the original view and was rejected internally as insufficiently aerial; a second derivation uses a steeper overhead camera instruction. New work is isolated under `giant-flight-final/` with `giant-flight.mjs` and `build-flight-review.mjs`, preserving the previous canceled records. The three planned videos cost $3.64 before returned-duration rounding, plus images. All three model schemas support start/end frames; LTX also exposes an explicit downward camera control.

The second derived frame, `giant-flight-b-derived-overhead-v2.png`, was visually checked and shared in progress. It retains the broad river layout, both terraced banks, the foreground giant and six animals ahead with a higher viewpoint. The original independent A frame is not supplied anywhere. High-quality 2752 × 1536 JPEG delivery copies of the derived starting frame and selected B ending frame were sent identically to all three models, with hashes saved in `giant-flight-final/plan.json`. PNG previews and full-resolution originals are preserved. Ten-second predictions were submitted: Kling `sq814mt8zdrmt0d0m07tskw5vm`, Seedance `wft8wm2emxrmy0d0m07rhg6d1c`, LTX `a9h7v12n3srmt0d0m07tawsaj4`. LTX uses `jib_down`; all three use the same 2,430-character motion prompt and are silent. Verify the actual videos before judging whether the interpolated terrain and animals remain coherent.

The user rejected the fern scenario, shortlisted Kling, Seedance and LTX, and explicitly clarified that only these three models should run. They asked for an exciting moving herd of enormous dinosaurs seen from a bird's-eye view. The Sauropod lesson (lesson 2 in `shared/dinosaur-world.json`) fits this premise; AMNH trackway material supports sauropod group travel.

Two Nano Banana 2 reference frames were generated: `herd-01-above-the-giants.png` and `herd-02-among-their-footsteps.png`. The aerial image was shown while preparing the second. Three aerial predictions were submitted, then the user said the image was not good enough. All three were immediately canceled and confirmed `canceled`: Kling `ywf13cq0gxrmy0d0m02sz2g9wm`, Seedance `12jvjy76z1rmw0d0m02s73tr9r`, LTX `gefk057gjnrmy0d0m02rz2fafg`. No footsteps video was submitted. Do not resume video generation from either draft without resolving the user's starting-frame feedback.

The next work is still-image composition refinement and user selection. The first aerial attempt reads too much as a posed arrangement; it does not yet deliver the desired flight viewpoint, enormous scale or natural herd spacing. Scripts for the proposed two-shot, three-model round are `herd-scenes.mjs`, `herd-benchmark.mjs` and `build-herd-review.mjs`; state and canceled prediction records are preserved under `artifacts/lesson-concepts/production-v2/herd-final-round/`. The planned six successful videos would cost about $7.28 before rounding of returned duration metrics, plus image costs. That round has not been completed.

The user clarified that all three aspects were wrong: composition, toy-like dinosaur design and paper-material quality. Two fresh Nano Banana 2 stills were generated without references to avoid repeating those defects: A `herd-reframe-a-high-above.png` (steep overhead view through a richly cut-paper landscape) and B `herd-reframe-b-flight-with-giants.png` (close giant in the foreground with the herd receding through a forested valley). Both are 5504 × 3072 PNGs and were visually inspected. They use more natural adult proportions, small eyes, curved and finely pleated paper construction, and stronger depth. The assistant favors B for cinematic scale, while A has the clearer overhead viewpoint. Neither is selected yet. `herd-reframe.mjs` records generation; the exact prompts are also saved in `herd-final-round/revised-image-prompts.md`. Keep video generation paused until the user selects a revised frame.

The user explicitly clarified their selection as “Origami Expedition — angular folded-paper Dima beside a curled fern.” All five tests use the exact same PNG and shared ten-second prompt: notice the fern, one careful step, nose contact, fern rebounds, amused blink and settle, with a restrained lateral camera move. This is an animation test, not the final lesson screenplay.

Outputs, the exact prompt, input records, prediction IDs, hashes, saved live pricing, a synchronized comparison page and a six-panel comparison video are in `artifacts/lesson-concepts/production-v2/origami-model-comparison/`. Generation scripts are `scripts/lesson-films/replicate.mjs` and `origami-benchmark.mjs`; `build-comparison.mjs` and `build-video-montage.mjs` assemble the review outputs.

| Model | Actual dimensions | Ten-second test | 11 × 60s base | With 50% extra generation |
| --- | --- | --- | --- | --- |
| Kling 3.0 Pro | 1928 × 1072 | $2.24 | $147.84 | $221.76 |
| Seedance 1.5 Pro | 1920 × 1080 | $0.60 | $39.60 | $59.40 |
| Wan 2.6 | 1928 × 1076 | $1.50 | $99.00 | $148.50 |
| LTX 2.3 Pro | 1920 × 1080 | $0.80 | $52.80 | $79.20 |
| Hailuo 2.3 | 1376 × 768 | $0.56 | $36.96 | $55.44 |

Total calculated test generation cost is $5.70336, rounded to $5.70. These are rate-card calculations from the official Replicate model pages and returned duration/target metrics, not billing receipts. Two initial Seedance/Wan attempts failed during image delivery and were explicitly retried with identical PNG bytes inline; Replicate's published policy does not charge failed runs. No ambiguous or successful submission was repeated.

The eleven-film projection assumes 660 seconds of generated footage, excludes the creative finale, these tests, images, narration, editing and tax, and is not a guaranteed finished-production quote. If the finale is also 60 seconds, multiply the production columns by 12/11. Hailuo's 1080p option supports six-second clips; 110 such clips would be $53.90 before retries, and that mode has not been tested. Wan includes an audio stream; all review players are muted. The other four outputs have no audio stream.

Initial visual assessment from temporal frame samples: Kling keeps a readable character and fern interaction, but exceeds the proposed full-course budget. Seedance retains the paper design well at a much lower price; the fern drops too far at the end and needs refinement. Wan repeats head motions. LTX changes Dima's body proportions and drifts to tighter framing. Hailuo is expressive but deforms the folded face markedly. These are observations about one sample per model, not reliability rankings. Seedance is the practical next refinement candidate; await the user's taste and model choice before more paid generations.

Pricing sources, checked 14 September 2026: [Kling](https://replicate.com/kwaivgi/kling-v3-video#pricing), [Seedance](https://replicate.com/bytedance/seedance-1.5-pro#pricing), [Wan](https://replicate.com/wan-video/wan-2.6-i2v#pricing), [LTX](https://replicate.com/lightricks/ltx-2.3-pro#pricing), [Hailuo](https://replicate.com/minimax/hailuo-2.3#pricing). [Failed-run billing policy](https://replicate.com/docs/topics/billing).

The earlier sections below preserve the history of the still-image review rounds.

## First review round

Three 2752 × 1536 PNG frames generated with `gemini-3.1-flash-image` using the earlier user-selected hand-drawn Dima as the character reference:

- A — Painted Adventure: `artifacts/lesson-concepts/production-v2/images/style-a-painted-adventure.png`
- B — Luminous Storybook: `artifacts/lesson-concepts/production-v2/images/style-b-luminous-storybook.png`
- C — Graphic Expedition: `artifacts/lesson-concepts/production-v2/images/style-c-graphic-expedition.png`

All three were visually inspected and shared for review. They are alternatives, not approved production designs. A and B retain very similar character treatment; C simplifies the environmental shapes more noticeably. The assistant prefers B's warmer expression and A's environmental depth, pending the user's response. Final framing should keep enough room for the tail as well as the sail.

The prompts, reference roles, output hashes, model response IDs and usage metadata are saved beside each image. `scripts/lesson-films/style-study.mjs` describes the round; `scripts/lesson-films/gemini.mjs` reads the existing project key privately and records submissions without automatically retrying ambiguous requests.

## Animation access

The official Kling CLI 0.2.0 authenticated successfully. The live account reported 2,400 available credits, and its live model descriptions were saved under the ignored production directory. No Kling credits were spent during this review round. The user also permits considering Replicate if Kling quality is insufficient; Replicate access and pricing have not been checked.

Preserve the existing project and pilot while developing the replacement. The currently published pilot remains unchanged. Do not mistake these images for finished films or marketing-ready deliverables.

## Second review round: distinct media

The user rejected the narrowness of the first round: "try super different styles ... try pixar, try clay". The earlier hand-drawn preference therefore does not constrain the current exploration. Four fresh Nano Banana 2 images were generated without reference images, allowing different character proportions, materials, staging and environments:

- 1 — Pixar-style cinematic 3D: `artifacts/lesson-concepts/production-v2/images/breakout-01-pixar-3d.png`
- 2 — Handmade plasticine clay: `artifacts/lesson-concepts/production-v2/images/breakout-02-handmade-clay.png`
- 3 — Needle-felted puppet world: `artifacts/lesson-concepts/production-v2/images/breakout-03-felt-puppet.png`
- 4 — Layered cut-paper theatre: `artifacts/lesson-concepts/production-v2/images/breakout-04-paper-theatre.png`

All four are 2752 × 1536 PNGs, visually inspected. The visual media are clearly different. Prompts and provenance are saved beside the images; the generator is `scripts/lesson-films/style-breakout.mjs`. Await the user's creative feedback before animation or series production. No direction has been selected or approved.

## Third review round: explore around paper theatre

The user called the paper theatre direction "decent" and asked for similar but different styles. They want to settle the look together, then develop a strong approximately 10-second prompt to compare video models. This is a preference for the paper family, not final approval of the existing image or permission to skip visual feedback.

Four new Nano Banana 2 studies were generated without image references, all sharing the simple premise of Dima examining a curled fern beside a stream:

- 1 — Origami Expedition: `artifacts/lesson-concepts/production-v2/images/paper-01-origami-expedition.png`
- 2 — Painted Paper Storybook: `artifacts/lesson-concepts/production-v2/images/paper-02-gouache-storybook.png`
- 3 — Felt-and-Paper Collage: `artifacts/lesson-concepts/production-v2/images/paper-03-felt-paper-collage.png`
- 4 — Pop-up Wonderworld: `artifacts/lesson-concepts/production-v2/images/paper-04-popup-wonderworld.png`

All four 2752 × 1536 PNGs were visually inspected. The assistant's front-runner is 4 for its curved paper construction and immersive layered setting; its detached cartoon eyebrows should be resolved when preparing the actual animation reference. No visual style is yet locked. Generation code: `scripts/lesson-films/paper-exploration.mjs`; provenance and prompts are beside the images.

Candidate future animation test: Dima notices the fern, gently nudges it with his snout, reacts with a blink and amused expression as it rebounds, then settles. A restrained lateral camera move would expose the layered scenery. Use the same approved reference and action across models so their treatment of identity, paper materials, contact and timing can be compared. Adapt duration controls to each model's live schema; no video generation has been submitted yet.
