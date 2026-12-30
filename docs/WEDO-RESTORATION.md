# WeDo lesson restoration

The WeDo implementation was removed by `2c0d6bd8c569bb51fab79b29bd34fc36bc22d1a8`
(`spike`). This restoration starts from that commit's parent and keeps the SPIKE
editor and MicroPython runtime.

- Historical WeDo protocol, devices, SmartHub, JavaScript generator, and Robot
  runtime return at their original paths. Its block definitions and runner are
  named `wedo-blocks.ts` and `wedo-runner.ts` so SPIKE remains separate.
- `CurriculumLesson.hardware` chooses WeDo or SPIKE. The eleven dinosaur lessons
  use WeDo; existing lessons without the field retain SPIKE.
- The dinosaur course offers `watch → build → code`. New six-slide intros show
  each imported model, explain the hub/motor connection, and include a picture
  question. These are new intros, not recovered video lessons. The historical
  Dimetrodon slide deck remains available for existing references.
- Each dinosaur has a finite motor exercise, an editable example, and a checklist.
  Existing build stars and step positions remain; previously started lessons stay
  accessible. New intro/code stages earn their own stars.

## Fixes needed when restoring the old runtime

Both browser and native transports explicitly use WeDo services and acknowledged
writes. Motor output uses direct mode `02` with signed percent, matching
[Node-PoweredUp Device.writeDirect](https://github.com/LEGO-Robotics/Node-PoweredUp/blob/master/src/devices/device.ts).
The old implementation sent signed percent using legacy mode `01`.
Other packet formats retain the historical
[WeDo protocol reference](https://github.com/cpseager/WeDo2-BLE-Protocol/blob/master/wedo2_summary.txt).

Stop interrupts waits and loops. Disconnect aborts the running program, so
reconnection does not resume motion. Native writes are serialized and queued
commands from a disconnected session are rejected. Native pending write/read
replies are released on disconnect. Tilt input is configured for raw angles,
matching the runtime's two-axis reader. Reconnection resets the LED mode cache.

Leaving the coding stage stops the program; returning preserves its editor and
event subscriptions. Backgrounding the page also stops execution. Mobile stage
buttons have accessible names even when their visible labels are hidden, and
the example button wraps inside the narrow phone sidebar.

## Verification

`npm run test:wedo` bundles the real Blockly modules and runs the eleven lesson
examples through SmartHub with a recording transport. It also checks motor
packets, stop during waits/in-flight writes, empty loops, disconnection, native
write ordering, and progress compatibility. SPIKE's lesson, empty workspace,
and two-motor samples are separately checked for valid Python syntax.

`JourneyUITests.testRestoredWedoIntroAndCoding` opens the completed Sauropod
lesson from the native map, loads the example, visits the intro/model, and
returns to the saved editor. The existing map/build tests remain in the suite.

Physical WeDo and SPIKE hardware still require a live classroom check. Simulator
and recording-transport tests cannot establish actual motor direction, load,
sensor calibration, or radio reliability.
