import * as THREE from 'three';

const YELLOW = 0xffd100;
const YELLOW_DARK = 0xe0b000;
const HUB_BLACK = 0x1a1d21;
const HUB_FACE = 0x2b3036;
const TIRE = 0x1c1c1c;
const RIM = 0xffd100;
const TEAL = 0x00c2a8;
const WHITE = 0xf4f6f8;
const PORT = 0x3a4048;

export const WHEEL_RADIUS = 5.6;

/** Simplified LEGO SPIKE Prime driving base (cm units). Wheels sit on y=0. */
export function createSpikePrimeRobot(): THREE.Group {
  const robot = new THREE.Group();
  robot.name = 'spikePrime';

  const yellowMat = new THREE.MeshStandardMaterial({ color: YELLOW, roughness: 0.45, metalness: 0.08 });
  const yellowDarkMat = new THREE.MeshStandardMaterial({ color: YELLOW_DARK, roughness: 0.5, metalness: 0.1 });
  const hubMat = new THREE.MeshStandardMaterial({ color: HUB_BLACK, roughness: 0.35, metalness: 0.25 });
  const hubFaceMat = new THREE.MeshStandardMaterial({ color: HUB_FACE, roughness: 0.3, metalness: 0.2 });
  const tireMat = new THREE.MeshStandardMaterial({ color: TIRE, roughness: 0.92, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: RIM, roughness: 0.4, metalness: 0.15 });
  const tealMat = new THREE.MeshStandardMaterial({
    color: TEAL,
    roughness: 0.35,
    metalness: 0.2,
    emissive: TEAL,
    emissiveIntensity: 0.12,
  });
  const whiteMat = new THREE.MeshStandardMaterial({ color: WHITE, roughness: 0.4 });
  const portMat = new THREE.MeshStandardMaterial({ color: PORT, roughness: 0.5 });

  const y0 = WHEEL_RADIUS;

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(16, 2.2, 12), yellowMat);
  chassis.position.set(0, y0 - 2.4, 0);
  robot.add(chassis);

  for (const z of [-5.2, 5.2]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(18, 2.6, 1.6), yellowDarkMat);
    beam.position.set(0, y0 - 2.2, z);
    robot.add(beam);
  }

  const bumper = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.4, 11), yellowMat);
  bumper.position.set(8.2, y0 - 2.1, 0);
  robot.add(bumper);

  const hub = new THREE.Mesh(new THREE.BoxGeometry(8.8, 5.2, 8.8), hubMat);
  hub.position.set(-0.5, y0 + 1.2, 0);
  robot.add(hub);

  const hubTop = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.35, 7.6), hubFaceMat);
  hubTop.position.set(-0.5, y0 + 3.9, 0);
  robot.add(hubTop);

  const screen = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.2, 3.6), tealMat);
  screen.position.set(-1.6, y0 + 4.1, 0);
  robot.add(screen);

  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.45), tealMat);
      led.position.set(-2.8 + c * 0.6, y0 + 4.22, -1.2 + r * 0.6);
      robot.add(led);
    }
  }

  const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.25, 16), whiteMat);
  btn.position.set(1.6, y0 + 4.1, 0);
  robot.add(btn);

  for (let i = 0; i < 3; i++) {
    const pL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 0.5), portMat);
    pL.position.set(-3 + i * 2.2, y0 + 0.9, -4.7);
    robot.add(pL);
    const pR = pL.clone();
    pR.position.z = 4.7;
    robot.add(pR);
  }

  for (const z of [-5.8, 5.8]) {
    const motor = new THREE.Mesh(new THREE.BoxGeometry(5.2, 4.2, 3.4), tealMat);
    motor.position.set(1.2, y0 - 1.0, z);
    robot.add(motor);
  }

  const leftWheel = makeWheel(tireMat, rimMat, yellowMat);
  leftWheel.name = 'wheelL';
  leftWheel.position.set(1.5, y0, -7.2);
  robot.add(leftWheel);

  const rightWheel = makeWheel(tireMat, rimMat, yellowMat);
  rightWheel.name = 'wheelR';
  rightWheel.position.set(1.5, y0, 7.2);
  robot.add(rightWheel);

  const casterArm = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.2, 2.5), yellowDarkMat);
  casterArm.position.set(-7.5, 2.4, 0);
  robot.add(casterArm);
  const casterR = 1.25;
  const caster = new THREE.Mesh(new THREE.SphereGeometry(casterR, 16, 12), tireMat);
  caster.position.set(-8.2, casterR + 0.05, 0);
  robot.add(caster);

  for (const z of [-2.5, 2.5]) {
    const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 1.2, 12), whiteMat);
    eye.rotation.z = Math.PI / 2;
    eye.position.set(9.6, y0 - 1.4, z);
    robot.add(eye);
  }

  robot.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return robot;
}

function makeWheel(
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  hubMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 2.4, 32),
    tireMat,
  );
  tire.rotation.x = Math.PI / 2;
  g.add(tire);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 2.6, 24), rimMat);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 2.8, 12), hubMat);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  return g;
}
