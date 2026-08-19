/** Sensor stubs for later stages (SPEC §5 / Stage 5). */
export type SensorReading = {
  distanceCm: number;
  color: string;
  yawDeg: number;
};

export function defaultSensors(): SensorReading {
  return { distanceCm: 200, color: 'none', yawDeg: 0 };
}
