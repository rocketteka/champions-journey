import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Mat } from './Mat';
import { Robot } from './Robot';
import { Trail } from './Trail';

/**
 * R3F scene reads pose only — owns no simulation state (SPEC §3).
 * Sibling panel to the editor; no fullscreen overlay over the left pane.
 * // GUARD: see prompt §6.7
 */
export function Scene() {
  return (
    <Canvas
      shadows
      camera={{ position: [40, 45, 55], fov: 42, near: 0.1, far: 500 }}
      style={{ width: '100%', height: '100%', display: 'block' }}
    >
      <color attach="background" args={['#dfe3ea']} />
      <ambientLight intensity={0.55} />
      <directionalLight
        castShadow
        intensity={1.1}
        position={[40, 60, 20]}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <Mat />
      <Robot />
      <Trail />
      <OrbitControls makeDefault target={[20, 0, 0]} />
    </Canvas>
  );
}
