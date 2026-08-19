import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { WHEEL_DIAMETER_CM } from '../sim/constants';
import { useSimStore } from '../sim/store';

const WHEEL_R = WHEEL_DIAMETER_CM / 2;

/**
 * Driving base from simple primitives (SPEC §5).
 * // GUARD: see prompt §6.9 — mesh refs subscribe to store; no per-frame React render
 */
export function Robot() {
  const root = useRef<Group>(null);
  const leftWheel = useRef<Group>(null);
  const rightWheel = useRef<Group>(null);

  useEffect(() => {
    return useSimStore.subscribe((state) => {
      const g = root.current;
      if (!g) return;
      const { pose } = state;
      g.position.set(pose.x, WHEEL_R, -pose.y);
      g.rotation.y = (pose.headingDeg * Math.PI) / 180;
      if (leftWheel.current) {
        leftWheel.current.rotation.x = (-pose.leftWheelDeg * Math.PI) / 180;
      }
      if (rightWheel.current) {
        rightWheel.current.rotation.x = (-pose.rightWheelDeg * Math.PI) / 180;
      }
    });
  }, []);

  // Also sample each frame in case subscribe batches oddly
  useFrame(() => {
    const pose = useSimStore.getState().pose;
    const g = root.current;
    if (!g) return;
    g.position.set(pose.x, WHEEL_R, -pose.y);
    g.rotation.y = (pose.headingDeg * Math.PI) / 180;
    if (leftWheel.current) {
      leftWheel.current.rotation.x = (-pose.leftWheelDeg * Math.PI) / 180;
    }
    if (rightWheel.current) {
      rightWheel.current.rotation.x = (-pose.rightWheelDeg * Math.PI) / 180;
    }
  });

  const track = 11.2;
  const hubY = WHEEL_R + 1.2;

  return (
    <group ref={root} castShadow>
      {/* Hub */}
      <mesh position={[0, hubY, 0]} castShadow>
        <boxGeometry args={[6.5, 4.5, 8]} />
        <meshStandardMaterial color="#1a1a1a" />
      </mesh>
      {/* Cyan top accent */}
      <mesh position={[0, hubY + 2.4, 0]} castShadow>
        <boxGeometry args={[5.5, 0.4, 7]} />
        <meshStandardMaterial color="#00D2FF" />
      </mesh>
      {/* Left wheel */}
      <group ref={leftWheel} position={[0, WHEEL_R, track / 2]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[WHEEL_R, WHEEL_R, 1.2, 24]} />
          <meshStandardMaterial color="#222" />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]} position={[0.7, 0, 0]}>
          <cylinderGeometry args={[WHEEL_R * 0.55, WHEEL_R * 0.55, 0.2, 16]} />
          <meshStandardMaterial color="#f5f5f5" />
        </mesh>
      </group>
      {/* Right wheel */}
      <group ref={rightWheel} position={[0, WHEEL_R, -track / 2]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[WHEEL_R, WHEEL_R, 1.2, 24]} />
          <meshStandardMaterial color="#222" />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]} position={[-0.7, 0, 0]}>
          <cylinderGeometry args={[WHEEL_R * 0.55, WHEEL_R * 0.55, 0.2, 16]} />
          <meshStandardMaterial color="#f5f5f5" />
        </mesh>
      </group>
      {/* Caster */}
      <mesh position={[-4.2, 0.9, 0]} castShadow>
        <sphereGeometry args={[0.9, 16, 16]} />
        <meshStandardMaterial color="#444" />
      </mesh>
    </group>
  );
}
