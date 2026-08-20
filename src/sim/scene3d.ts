import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { ChallengeDef } from './challenges';
import { createSpikePrimeRobot } from './spike-model';
import { GRID_SQUARES } from './units';
import { freshWorldState, type WorldState } from './world';

/** Three.js arena + SPIKE Prime driving base. */
export class SpikeScene3D {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private robot: THREE.Group;
  private pathLine: THREE.Line;
  private pathPositions: Float32Array;
  private goalMesh: THREE.Mesh;
  private wallGroup = new THREE.Group();
  private host: HTMLElement;
  private disposed = false;
  private sizeWatch: ResizeObserver | null = null;

  constructor(host: HTMLElement, challenge: ChallengeDef) {
    this.host = host;
    const w = host.clientWidth || 480;
    const h = host.clientHeight || 420;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xdceee8);
    this.scene.fog = new THREE.Fog(0xdceee8, 220, 420);

    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.5, 800);
    // High enough to count floor squares: one square is one wheel rotation.
    this.camera.position.set(28, 140, 110);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.innerHTML = '';
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI * 0.48;
    this.controls.minDistance = 40;
    this.controls.maxDistance = 260;

    this.addLights();
    this.addTable(challenge.arena);
    this.scene.add(this.wallGroup);

    this.goalMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 0.4, 48),
      new THREE.MeshStandardMaterial({
        color: 0x58cc02,
        transparent: true,
        opacity: 0.45,
        roughness: 0.6,
      }),
    );
    this.goalMesh.receiveShadow = true;
    this.scene.add(this.goalMesh);

    const goalRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.15, 8, 48),
      new THREE.MeshStandardMaterial({ color: 0x46a302, roughness: 0.4 }),
    );
    goalRing.rotation.x = Math.PI / 2;
    goalRing.position.y = 0.35;
    this.goalMesh.add(goalRing);

    this.robot = createSpikePrimeRobot();
    this.scene.add(this.robot);

    this.pathPositions = new Float32Array(500 * 3);
    const pathGeom = new THREE.BufferGeometry();
    pathGeom.setAttribute('position', new THREE.BufferAttribute(this.pathPositions, 3));
    pathGeom.setDrawRange(0, 0);
    this.pathLine = new THREE.Line(
      pathGeom,
      new THREE.LineBasicMaterial({ color: 0x2d7ff9, transparent: true, opacity: 0.85 }),
    );
    this.scene.add(this.pathLine);

    this.applyChallenge(challenge);
    this.sync(freshWorldState(challenge), 0);

    window.addEventListener('resize', this.onResize);
    // The host often starts at 0×0 while the grid settles; without this the
    // WebGL canvas stays a tiny box and the robot looks like it vanished.
    this.sizeWatch = new ResizeObserver(() => this.onResize());
    this.sizeWatch.observe(host);
    this.onResize();
  }

  applyChallenge(challenge: ChallengeDef): void {
    this.goalMesh.position.set(challenge.goal.x, 0.2, -challenge.goal.y);
    this.goalMesh.scale.set(challenge.goal.r, 1, challenge.goal.r);

    while (this.wallGroup.children.length) {
      const c = this.wallGroup.children[0];
      this.wallGroup.remove(c);
      (c as THREE.Mesh).geometry?.dispose?.();
    }
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xc4a35a, roughness: 0.75 });
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x6b4f24 });
    for (const w of challenge.walls || []) {
      const geom = new THREE.BoxGeometry(w.w, 12, w.h);
      const mesh = new THREE.Mesh(geom, wallMat);
      mesh.position.set(w.x + w.w / 2, 6, -(w.y + w.h / 2));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.wallGroup.add(mesh);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geom), edgeMat);
      edges.position.copy(mesh.position);
      this.wallGroup.add(edges);
    }
  }

  sync(state: WorldState, _dt: number): void {
    if (this.disposed) return;
    const { x, y, heading } = state.robot;
    this.robot.position.set(x, 0.08, -y);
    this.robot.rotation.y = (heading * Math.PI) / 180;

    const wl = this.robot.getObjectByName('wheelL');
    const wr = this.robot.getObjectByName('wheelR');
    if (wl) wl.rotation.z = -state.wheelAngle;
    if (wr) wr.rotation.z = -state.wheelAngle;

    const n = Math.min(state.path.length, 500);
    for (let i = 0; i < n; i++) {
      const p = state.path[i];
      this.pathPositions[i * 3] = p.x;
      this.pathPositions[i * 3 + 1] = 0.6;
      this.pathPositions[i * 3 + 2] = -p.y;
    }
    const attr = this.pathLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.needsUpdate = true;
    this.pathLine.geometry.setDrawRange(0, n);

    const target = new THREE.Vector3(x, 0, -y);
    this.controls.target.lerp(target, 0.04);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.disposed = true;
    window.removeEventListener('resize', this.onResize);
    this.sizeWatch?.disconnect();
    this.sizeWatch = null;
    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.host) {
      this.host.removeChild(this.renderer.domElement);
    }
  }

  private onResize = (): void => {
    if (this.disposed) return;
    const w = this.host.clientWidth || 480;
    const h = this.host.clientHeight || 420;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.renderer.render(this.scene, this.camera);
  };

  private addLights(): void {
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    this.scene.add(new THREE.HemisphereLight(0xe8fff0, 0xb0a890, 0.55));
    const sun = new THREE.DirectionalLight(0xffffff, 1.15);
    sun.position.set(60, 120, 40);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 300;
    sun.shadow.camera.left = -140;
    sun.shadow.camera.right = 140;
    sun.shadow.camera.top = 140;
    sun.shadow.camera.bottom = -140;
    this.scene.add(sun);
  }

  private addTable(arena: number): void {
    const size = arena * 2 + 40;
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xdceee8,
      roughness: 0.92,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(size, size), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const field = arena * 2;
    const squares = GRID_SQUARES * 2;
    const mat = new THREE.MeshStandardMaterial({
      map: checkerboardTexture(squares),
      roughness: 0.95,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const fieldMesh = new THREE.Mesh(new THREE.PlaneGeometry(field, field), mat);
    fieldMesh.rotation.x = -Math.PI / 2;
    fieldMesh.position.y = 0.02;
    fieldMesh.receiveShadow = true;
    this.scene.add(fieldMesh);

    const grid = new THREE.GridHelper(field, squares, 0x4a8c2a, 0x7bb84a);
    grid.position.y = 0.06;
    this.scene.add(grid);

    this.scene.add(
      new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(field, 0.2, field)),
        new THREE.LineBasicMaterial({ color: 0x2f6b00 }),
      ),
    );
  }
}

/** Light/dark squares so a child can count: one square equals GRID_CM. */
function checkerboardTexture(squares: number): THREE.CanvasTexture {
  const cell = 32;
  const canvas = document.createElement('canvas');
  canvas.width = squares * cell;
  canvas.height = squares * cell;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2d context unavailable');
  for (let y = 0; y < squares; y++) {
    for (let x = 0; x < squares; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#d8efc4' : '#b7d98f';
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}
