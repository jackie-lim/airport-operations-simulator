import { expect, test } from 'vitest';
import { calculateKinematicStep } from '../src/simulation/kinematics';

const ANALYTICAL_TOLERANCE = 1e-9;

test.each([
  { current: 0, target: 8, durationMs: 10_000, speed: 5, distance: 25 },
  { current: 0, target: 8, durationMs: 16_000, speed: 8, distance: 64 },
  { current: 8, target: 0, durationMs: 32_000 / 3, speed: 0, distance: 128 / 3 },
  { current: 8, target: 4, durationMs: 16_000 / 3, speed: 4, distance: 32 },
  { current: 7.98, target: 8, durationMs: 100, speed: 8, distance: 0.7996 },
  { current: 0.03, target: 0, durationMs: 100, speed: 0, distance: 0.0006 },
])('moves $distance m from $current m/s towards $target m/s over $durationMs ms', ({
  current, target, durationMs, speed, distance,
}) => {
  const step = calculateKinematicStep(current, target, 0.5, 0.75, durationMs);

  expect(Math.abs(step.speedMetresPerSecond - speed)).toBeLessThanOrEqual(ANALYTICAL_TOLERANCE);
  expect(Math.abs(step.distanceMetres - distance)).toBeLessThanOrEqual(ANALYTICAL_TOLERANCE);
  expect(step.speedMetresPerSecond).toBeGreaterThanOrEqual(0);
});

test.each([0, 8])('maintains a target speed already reached at %s m/s', (speed) => {
  expect(calculateKinematicStep(speed, speed, 0.5, 0.75, 250)).toEqual({
    speedMetresPerSecond: speed,
    distanceMetres: speed / 4,
  });
});
