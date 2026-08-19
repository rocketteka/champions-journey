import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useSimStore } from '../sim/store';

/** Fading trail of driven path (SPEC §5). */
export function Trail() {
  const points = useRef<THREE.Vector3[]>([]);
  const lastStatus = useRef('idle');
  const geom = useMemo(() => new THREE.BufferGeometry(), []);
  const mat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: '#0090CC',
        transparent: true,
        opacity: 0.7,
      }),
    [],
  );
  const line = useMemo(() => new THREE.Line(geom, mat), [geom, mat]);

  useFrame(() => {
    // GUARD: see prompt §6.9 — read pose from store, no React state
    const { pose, status } = useSimStore.getState();
    if (status === 'idle' && lastStatus.current !== 'idle') {
      points.current = [];
      geom.setFromPoints([]);
    }
    lastStatus.current = status;

    const v = new THREE.Vector3(pose.x, 0.35, -pose.y);
    const last = points.current[points.current.length - 1];
    if (!last || last.distanceTo(v) > 0.35) {
      points.current.push(v);
      if (points.current.length > 600) points.current.shift();
      geom.setFromPoints(points.current);
    }
  });

  return <primitive object={line} />;
}
