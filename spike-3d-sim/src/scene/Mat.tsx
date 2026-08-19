import { Grid } from '@react-three/drei';

/** Flat mat with faint 1×1 cm grid (SPEC §5). */
export function Mat() {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[0, 0, 0]}>
        <planeGeometry args={[200, 200]} />
        <meshStandardMaterial color="#e8e8ea" />
      </mesh>
      <Grid
        args={[200, 200]}
        cellSize={1}
        cellThickness={0.4}
        cellColor="#c8c8cc"
        sectionSize={10}
        sectionThickness={0.8}
        sectionColor="#b0b0b8"
        fadeDistance={120}
        fadeStrength={1}
        position={[0, 0.01, 0]}
      />
    </group>
  );
}
