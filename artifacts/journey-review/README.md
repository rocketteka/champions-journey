# Dinosaur map — iPad review, 2026-09-13

Real screenshots from the native JourneyDemo running on the iPad Pro simulator (iOS 26.1). Demo progress has lessons 1 and 2 complete, with lesson 3 current. These are captured app renders, not mockups.

- [Neutral / 100%](ipad-neutral.png)
- [Zoomed out / 50%](ipad-zoomed-out.png)
- [Locked lesson preview](ipad-locked-preview.png)
- [Portrait](ipad-portrait.png)

Finale iteration:

- [T. rex boss — neutral](ipad-finale-neutral.png)
- [Finale — zoomed out](ipad-finale-zoomed-out.png)
- [Lesson 12 — create your dinosaur](ipad-create-your-dino.png)
- [Finale — portrait](ipad-finale-portrait.png)

The guided order now ends with Dino-X at lesson 10 and T. rex at lesson 11. Lesson IDs and saved completion keys are preserved. T. rex is larger, with a stone arena, expedition flags and a boss sign; lesson 12 is a giant 3D question mark over loose building pieces. Its card introduces the child's own dinosaur project. The creative stop is a preview of the planned final challenge; a playable authoring lesson is not yet implemented. Camera framing accounts for the larger final landmarks.

The focused finale UI check verifies the camera bound, lesson 11's actual robot preview, locked access, zoom/reset, lesson 12 selection and its creative card, and portrait rotation. Numbered touch targets take priority over nearby creatures and refresh after camera rendering, including immediate zoom with Reduce Motion. Result: `ios/build/journey-finale-ipad.xcresult`.

The scene now supports pinch and button zoom (50–160%), neutral reset, and return to the current lesson. Locked creatures retain a gray, still silhouette; availability comes from the same progress checks as lesson access. The creature geometry has facial details, scales, fins, sail ribs and a distinct armored turtle.

The iPad landscape card contains the actual bundled LDraw robot, final assembly poses, step count, discovery text and lesson action. Its renderer is isolated from account and hardware bridges, renders on demand, handles retry, and is released while the lesson is open. It uses bundled assets rather than downloading preview media.

Validation: web build and TypeScript checks pass; final model-state tests pass (2/2). The focused native UI test covers preview rendering, zoom buttons and limits, real pinch input, neutral reset, locked lesson selection, lesson open/close and preview restoration, and rotation. Its result is `ios/build/journey-detail-ipad.xcresult`.

The wider dinosaur catalog/model-state run passed 46 of 47 checks. Its existing construction-only catalog assertion expects `[build]`, whereas the pre-existing lesson work now supplies `[watch, build, code]`; that unrelated content and assertion were preserved.

This remains a review iteration in the existing Debug journey route. Release routing, publishing, physical-device performance certification, account data and hardware behavior are outside this visual review.

iPhone review: real portrait captures from the iPhone 17 Pro simulator (iOS 26.1), with the compact lesson card below the map.

- [iPhone — neutral](iphone-neutral.png)
- [iPhone — zoomed out](iphone-zoomed-out.png)
- [iPhone — T. rex boss](iphone-boss.png)
- [iPhone — create your dinosaur](iphone-create-your-dino.png)

The iPhone UI capture test passes: actual robot preview, 50% zoom and reset, pan to the final terrace, boss selection, and creative stop selection. Result: `ios/build/journey-iphone-review.xcresult`.
