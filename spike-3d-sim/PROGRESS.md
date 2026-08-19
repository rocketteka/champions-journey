# Progress — SPIKE Prime 3D Simulator

## Done
- Stage 1 scaffold: Vite + React 18 + TS strict, R3F v8, zustand
- Compiler (fixture → IR), generator VM, fixed 120 Hz loop, kinematics
- Bare 3D scene (mat, robot primitives, trail, orbit)
- Permanent «Загрузить пример» canary + ▶ / ■ / ⟲
- Unit tests for conversions, steering, 1-rot drive, Stage 1 gate pose
- `npm run verify` green

## Verified
- `npm run verify` — typecheck + oxlint + 5 vitest + build OK
- Browser canary at `http://127.0.0.1:5177/`: after ▶, `__sim.getPose()` →
  `{ x: 35.186…, y: 0, headingDeg: -180 }` (gate: ~35.19 cm then ~in-place spin)

## Broken / deferred
- Blockly not started (Stage 2+)
- Sensors stub only
- No Playwright yet

## Next
- Wait for human “go” before Stage 2 (Blockly workspace)
