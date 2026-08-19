# Cursor Agent Prompt — SPIKE Prime 3D Simulator with Scratch Word Blocks

> Paste everything below the line into Cursor (Agent mode, max context). Keep it in one message.

---

## 0. How you must work

First, read and follow my installed **airl-skills** (project conventions, file layout, styling rules, commit style). If a skill contradicts anything below, the skill wins on *style*, this document wins on *architecture and behavior*.

Rules of engagement:

1. **Build in the stages defined in §7. Do not start a stage until the previous stage's gate passes.** After each gate, run the app, verify with your own eyes/tests, and report the result in the format from §10.
2. **Never claim something works without running it.** No "should work now." Run `npm run build`, run the dev server, run the tests, paste real output.
3. If you hit an error, fix the root cause. Do not add `try/catch` swallowers, `setTimeout` hacks, or `any` casts to make errors disappear.
4. Keep a running `PROGRESS.md` with what's done, what's verified, what's broken.
5. Ask me before adding any dependency not listed in §2.

---

## 1. What we are building

A browser-based **LEGO SPIKE Prime simulator** for teaching robotics. Two panels side by side:

- **Left:** a Scratch-style block editor (Russian UI) where a student assembles a program by dragging blocks from a category palette onto a canvas and snapping them together.
- **Right:** a **3D scene** with a SPIKE Prime driving base robot on a flat mat. Pressing ▶ executes the assembled block program and the robot physically drives/turns in 3D accordingly. ■ stops it. ⟲ resets it to origin.

Target user: 11–15 year old students, on desktop Chrome, UI language **Russian**.

**The single most important requirement:** a student must be able to (a) drag blocks out of the palette, (b) snap them into a stack under the hat block, (c) edit the numeric fields, (d) press ▶, and (e) see the 3D robot move exactly as programmed. If any link in that chain is broken, the project is worth zero. This chain is what previous attempts broke — see §6.

---

## 2. Locked technology decisions (do not substitute)

| Concern | Use | Notes |
|---|---|---|
| Build | **Vite + React 18 + TypeScript** (strict) | |
| Block editor | **`blockly`** (npm, latest 11.x) | `renderer: 'zelos'` — this is the Scratch look. |
| Block editor locale | `blockly/msg/ru` via `Blockly.setLocale` | |
| 3D | **`three` + `@react-three/fiber` + `@react-three/drei`** | |
| State | **`zustand`** | |
| Tests | **`vitest`** (unit) + **`@playwright/test`** (E2E) | |
| Styling | per airl-skills; otherwise Tailwind | |

**Explicitly forbidden:**

- ❌ Hand-rolled drag-and-drop, `react-dnd`, `dnd-kit`, HTML5 drag events, absolutely-positioned divs pretending to be blocks. Blockly already solves snapping, connection validation, undo, zoom, serialization. Building it yourself is the #1 cause of the "blocks won't drop / won't connect" bug.
- ❌ `scratch-blocks` / `scratch-vm` (unmaintained, painful build). Blockly `zelos` gives us the same visual language.
- ❌ A rigid-body physics engine (cannon/rapier/ammo) for v1. We use **deterministic kinematics** (§5) so "проехать 10 см" means exactly 10 cm. Physics is a later optional flag.

---

## 3. Architecture — four layers, strictly separated

```
[ Blockly Workspace ]
        │  workspace serialization (JSON)
        ▼
[ Compiler ]  blocks → flat, typed IR (Instruction[])
        │
        ▼
[ VM / Runtime ]  generator-based interpreter, cooperative yielding
        │  emits MotorCommand { leftDegPerSec, rightDegPerSec } each tick
        ▼
[ Robot Model ]  differential-drive kinematics, fixed 120 Hz timestep
        │  writes RobotPose { x, y, headingDeg, wheelAngles }
        ▼
[ R3F Scene ]  reads pose, renders. Owns NO simulation state.
```

Hard rules:

- The **simulation loop is not the render loop.** Run the VM + kinematics on a fixed timestep accumulator (`dt = 1/120 s`). React Three Fiber's `useFrame` only *reads* the latest pose and writes it to mesh refs.
- **Never call `setState` per frame.** Pose lives in a zustand store updated by the sim loop; the 3D meshes subscribe via `useRef` + `store.subscribe`, not via re-render. Re-rendering React 120×/sec will tank the app.
- The VM must be **interruptible**. Implement each block as a JS **generator** that yields until its condition is met (`yield` per tick). This is what makes `ждать 1 секунд`, `повторить`, `всегда`, and the ■ stop button all work correctly. Do **not** implement waits with chained `setTimeout` or `await sleep()` — you will not be able to stop or reset cleanly.
- Compiler output (IR) must be plain serializable data. Write it to a `debugIR` panel behind a dev flag so we can inspect exactly what the blocks compiled to.

---

## 4. Block set (Russian labels — match these strings exactly)

Categories in palette order, with SPIKE colors: СОБЫТИЯ (yellow `#FFBF00`), ДВИЖЕНИЕ (magenta `#FF3399` / `#E6197F`), МОТОРЫ (blue `#0090CC`), УПРАВЛЕНИЕ (orange `#FFAB19`), ДАТЧИКИ (teal `#00A1A1`), ОПЕРАТОРЫ (green `#40BF4A`), ПЕРЕМЕННЫЕ (orange `#FF8C1A`), МОИ БЛОКИ (purple `#8E44AD`).

### СОБЫТИЯ (hat blocks)
| Block | Semantics |
|---|---|
| `когда запускается программа` | entry point on ▶ |
| `когда запускается подпрограмма` | entry point for a named sub-stack |
| `когда я получаю [сообщение1]` | broadcast receiver |
| `передать [сообщение1]` | broadcast sender |

### ДВИЖЕНИЕ
| Block | Semantics |
|---|---|
| `установить моторы для движения [A+B ▾]` | binds the drive pair. Dropdown: A+B, A+C, A+D, A+E, B+C, B+D, B+E, C+D, C+E, D+E |
| `переместить [↑ ▾] на (1) [обороты ▾]` | direction dropdown: ↑ вперёд / ↓ назад / ↻ вправо / ↺ влево. Units dropdown: обороты / градусы / секунды / см / дюймы |
| `переместить [влево: -100] на (1) [обороты ▾]` | **steering variant.** Same block, but the direction field is a *steering dial* (see §4.1) with value −100…100 |
| `начать движение [↑ ▾]` | start driving indefinitely |
| `остановить движение` | stop drive motors |
| `установить скорость движения (50) %` | 0–100 |

### МОТОРЫ
| Block | Semantics |
|---|---|
| `[A ▾] запустить [↻ ▾] на (1) [обороты ▾]` | single motor, blocking |
| `[A ▾] запустить мотор [↻ ▾]` / `[A ▾] остановить мотор` | non-blocking |
| `[A ▾] установить скорость (75) %` | |
| `[A ▾] положение` / `[A ▾] скорость` | reporter (round) blocks |

### УПРАВЛЕНИЕ
`ждать (1) секунд` · `ждать до <>` · `повторить (10) {}` · `всегда {}` · `повторять пока <> {}` · `если <> то {}` · `если <> то {} иначе {}` · `остановить [эту программу ▾]`

### ДАТЧИКИ
`расстояние [A ▾] [см ▾]` (reporter) · `[A ▾] цвет` (reporter) · `угол наклона [рыскание ▾]` (reporter) · `<расстояние [A ▾] < (15) [см ▾]>` (boolean) · `<[A ▾] это цвет [красный ▾]?>` (boolean)

### ОПЕРАТОРЫ / ПЕРЕМЕННЫЕ / МОИ БЛОКИ
Standard Blockly math (`+ − × ÷`), comparison, `и/или/не`, random. Variables via Blockly's built-in variable category (Russian labels). "Мои блоки" = Blockly procedures.

### 4.1 The steering dial field

The magenta direction field in `переместить` has two modes, exactly like real SPIKE:

- **Direction mode:** dropdown of four arrows.
- **Steering mode:** a custom Blockly field rendering a circular dial with a draggable handle plus `(−)` / `(+)` buttons, showing text `влево: -100` / `вправо: 100` / `прямо: 0`.

Implement the dial as a **custom `Blockly.FieldNumber` subclass with a custom dropdown editor** (`showEditor_` renders an SVG dial into `Blockly.DropDownDiv`). Do **not** try to render it with React inside the Blockly SVG — that fights Blockly's own DOM lifecycle and is a known source of ghost/detached fields.

Label formatting: `v < 0 → "влево: " + v`, `v > 0 → "вправо: " + v`, `v === 0 → "прямо: 0"`.

---

## 5. Robot model & kinematics (exact spec — make these constants, in `src/sim/constants.ts`)

```ts
export const WHEEL_DIAMETER_CM = 5.6;                    // SPIKE standard wheel
export const WHEEL_CIRCUMFERENCE_CM = Math.PI * 5.6;     // ≈ 17.593
export const TRACK_WIDTH_CM = 11.2;                      // distance between wheel contact points
export const MAX_MOTOR_DEG_PER_SEC = 1050;               // motor at 100% ≈ 175 rpm
export const SIM_DT = 1 / 120;                           // fixed timestep, seconds
```

**Unit conversion for `переместить ... на N [units]`:**
- `обороты` → target motor rotation = `N * 360` degrees
- `градусы` → `N` degrees
- `см` → `N / WHEEL_CIRCUMFERENCE_CM * 360` degrees
- `дюймы` → `N * 2.54 / WHEEL_CIRCUMFERENCE_CM * 360` degrees
- `секунды` → time-based, not degree-based

**Steering → per-wheel speed (EV3/SPIKE convention):**
```
s = steering (-100..100), p = drive speed % (0..100)
outer = p
inner = p * (1 - Math.abs(s) / 50)     // s=0 → inner=p (straight)
                                        // s=±50 → inner=0 (pivot on one wheel)
                                        // s=±100 → inner=-p (spin in place)
s > 0 (вправо): left = outer, right = inner
s < 0 (влево):  left = inner, right = outer
```
Rotation target is counted on the **outer** (larger |speed|) motor. Document this in a code comment.

**Differential drive integration, per tick:**
```
vL = leftDegPerSec  / 360 * WHEEL_CIRCUMFERENCE_CM   // cm/s
vR = rightDegPerSec / 360 * WHEEL_CIRCUMFERENCE_CM
v = (vL + vR) / 2
ω = (vR - vL) / TRACK_WIDTH_CM                        // rad/s
heading += ω * dt
x += v * Math.cos(heading) * dt
y += v * Math.sin(heading) * dt
```
Ramp motor speed with a short acceleration constant (~0.15 s to full) so motion looks real, but **the distance/angle target must still be hit exactly** — decelerate into the target, then clamp to the exact value. A student typing `на 1 обороты` must see the robot travel 17.59 cm, not 17.4.

**3D scene contents:** grey/white mat plane with a 1×1 cm faint grid, a driving base built from simple primitives (hub box, two large wheels, one caster ball, colored accents matching SPIKE cyan/white/black), soft shadows, orbit controls, and a fading trail line showing the path driven. Robot geometry does not need to be a real LEGO model — readable and cute beats accurate.

---

## 6. Known failure modes — these are the exact bugs that killed previous attempts. Read carefully.

These are non-negotiable. Add a comment `// GUARD: see prompt §6.N` at each site.

1. **React 18 StrictMode double-injection.** `Blockly.inject()` called twice on the same div produces a dead workspace: palette renders but blocks cannot be dragged or dropped. Guard: inject inside `useEffect(() => {...}, [])` using a `useRef` sentinel, and **always `workspace.dispose()` in the cleanup function.** Verify by adding a `console.count('blockly-inject')` — it must print exactly once in the browser.

2. **Zero-height container.** Blockly needs a container with a resolved, non-zero pixel size at inject time. A flex child with `height: 100%` inside a parent with no height gives 0px → blocks are invisible or undraggable. Guard: give the Blockly div explicit sizing (`position: absolute; inset: 0` inside a `position: relative` parent with a real height), and attach a `ResizeObserver` calling `Blockly.svgResize(workspace)`.

3. **Blocks registered after inject, or registered twice.** Register every custom block via `Blockly.common.defineBlocks` / `Blockly.Blocks[...]` at **module top level**, imported before the component that injects. Duplicate registration on hot-reload throws and leaves a half-built toolbox. Guard with an idempotent registration function.

4. **Toolbox references a block type that doesn't exist.** One bad `type` in the toolbox JSON silently kills the whole category. Add a startup assertion that walks the toolbox JSON and throws a loud, named error for any type not in `Blockly.Blocks`.

5. **CSS from the app leaking into Blockly's SVG.** Global rules like `svg { width: 100% }`, `* { box-sizing }` overrides, or a Tailwind preflight touching `svg`/`path` can break block hit areas so drops don't register. Scope app styles; never style bare `svg`.

6. **Blockly inside a CSS `transform`/`filter` container.** Breaks drag coordinate math — blocks jump or refuse to attach. No `transform`, `scale`, `filter`, or `backdrop-filter` on any ancestor of the workspace div.

7. **The 3D canvas stealing pointer events.** If the R3F `<Canvas>` or a fullscreen overlay sits above the editor in z-order, drops land on nothing. Keep the two panels as true siblings in a grid; no overlays with `pointer-events: auto` spanning the editor.

8. **Program never reaching the VM.** Wire the pipeline *first* and prove it (Stage 1 gate). A common failure is the compiler reading a stale workspace snapshot; always serialize the live workspace at ▶ press.

9. **Re-render storms.** Do not put pose in React state. See §3.

10. **The connection checks.** Statement blocks must have `previousStatement`/`nextStatement` set; reporters must have `output`. A missing `previousStatement` means the block visually drags but never snaps — looks exactly like "drag and drop is broken."

---

## 7. Build stages and gates

**Stage 1 — Pipeline skeleton (no drag-and-drop yet).**
Build compiler + VM + kinematics + a bare 3D scene. Add a temporary "Загрузить пример" button that loads a hard-coded program JSON (`установить моторы A+B` → `установить скорость 50%` → `переместить ↑ на 2 обороты` → `переместить вправо: 100 на 1 обороты`).
**Gate:** pressing ▶ drives the 3D robot 35.19 cm forward then spins ~in place. Unit test asserts final pose within 0.1 cm / 0.5°. *Keep this button permanently — it is our canary. If drag-and-drop ever breaks, this still proves the engine is alive.*

**Stage 2 — Blockly workspace.**
Inject Blockly, zelos renderer, Russian locale, all §6 guards, empty toolbox, one hat block.
**Gate:** I can drag the hat block from palette to canvas, move it, and it stays. `console.count('blockly-inject')` prints once. Screenshot it.

**Stage 3 — Full block set.**
All blocks from §4 including the steering dial field.
**Gate:** every block drags out, snaps into a stack, and all dropdowns/number fields are editable. Serialize the workspace and log the JSON.

**Stage 4 — Compiler wired to the live workspace.**
Replace the hard-coded example with real compilation.
**Gate:** I build the Stage-1 program *by hand with the mouse* and get identical robot motion. **This is the gate that matters most — do not report the project as done before this passes.**

**Stage 5 — Control flow + sensors.**
Loops, conditionals, waits, broadcasts, variables, my blocks, ultrasonic/color/gyro reading from the 3D world (raycast for distance, mat color sampling for color).
**Gate:** a `повторять пока <расстояние < 15 см>` program makes the robot stop in front of an obstacle.

**Stage 6 — Polish.**
Save/load program to localStorage, export/import JSON, speed slider (0.5×/1×/2×), path trail, camera presets (следом / сверху / свободная), stop/reset correctness, error toasts in Russian ("Не установлены моторы для движения").

---

## 8. Testing — required, not optional

- **Unit (vitest):** unit conversions, steering math, kinematics integration (drive 1 rotation → 17.593 cm), compiler snapshot tests for each block type, VM tests for loops/waits/stop.
- **Integration:** load fixture program JSON → run VM headlessly → assert final pose. Fast, deterministic, no browser.
- **E2E (Playwright):** at minimum one test that uses Blockly's own API via `page.evaluate` to place and connect blocks, presses ▶, and asserts `window.__sim.getPose()` changed. Expose a small `window.__sim` debug API (`getPose`, `loadProgram`, `run`, `stop`, `reset`) guarded by `import.meta.env.DEV`.
- Plus one real drag test using Playwright mouse events on the palette → canvas, asserting `workspace.getAllBlocks().length` increased. Flaky drag tests are acceptable here *as a signal* — if it can't drag, students can't either.

`npm run verify` must run typecheck + lint + unit + build. It must be green before you tell me anything is finished.

---

## 9. File structure

```
src/
  blocks/       definitions.ts, toolbox.ts, fields/FieldSteering.ts, theme.ts, registry.ts
  compiler/     compile.ts, ir.ts
  sim/          constants.ts, vm.ts, robot.ts, loop.ts, sensors.ts, store.ts
  scene/        Scene.tsx, Robot.tsx, Mat.tsx, Trail.tsx
  ui/           App.tsx, BlocklyPanel.tsx, Toolbar.tsx, Console.tsx
  fixtures/     example-programs.json
tests/
```

---

## 10. Report format after every stage

```
STAGE N — [pass/fail]
Commands run:      <exact commands + real output tail>
Gate verification: <what you actually observed>
Files changed:     <list>
Known issues:      <honest list, or "none">
Next:              <one line>
```

If a gate fails, say so plainly and fix it before moving on. I would much rather read "Stage 3 failed, the steering field's dropdown closes on mousedown, investigating" than a confident summary of a broken app.

Start with Stage 1 now. Confirm your understanding of §6 in one short paragraph first.
