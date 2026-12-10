// @vitest-environment node

import { expect, test } from 'vitest';
import { advanceSimulation, createSimulation } from '../src/simulation/engine';

const POSITION_TOLERANCE_METRES = 1e-9;

function constantSpeed(speedMetresPerSecond: number) {
  return {
    initialSpeedMetresPerSecond: speedMetresPerSecond,
    targetSpeedMetresPerSecond: speedMetresPerSecond,
    accelerationMetresPerSecondSquared: 0.5,
    brakingDecelerationMetresPerSecondSquared: 0.75,
  };
}

test('follows the analytical horizontal and vertical positions from tick 0 through tick 8', () => {
  let state = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }],
    ...constantSpeed(10),
    timeStepMs: 100,
  });
  const expectedPositions = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 3, y: 0 },
    { x: 3, y: 1 },
    { x: 3, y: 2 },
    { x: 3, y: 3 },
    { x: 3, y: 4 },
    { x: 3, y: 4 },
  ];

  for (const [tick, position] of expectedPositions.entries()) {
    expect(state.tick).toBe(tick);
    expect(state.aircraft.position).toEqual(position);
    expect(state.aircraft.routeProgressMetres).toBe(Math.min(tick, 7));
    expect(state.aircraft.headingRadians).toBe(tick < 3 ? 0 : Math.PI / 2);
    expect(state.aircraft.groundSpeedMetresPerSecond).toBe(tick < 7 ? 10 : 0);
    state = advanceSimulation(state);
  }
});

test('moves diagonally by the correct distance on a 5-12-13 triangle', () => {
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: -5, y: 12 }],
    ...constantSpeed(1),
    timeStepMs: 1_000,
  });
  const { x, y } = advanceSimulation(initial).aircraft.position;

  expect(Math.abs(x - (-5 / 13))).toBeLessThanOrEqual(POSITION_TOLERANCE_METRES);
  expect(Math.abs(y - (12 / 13))).toBeLessThanOrEqual(POSITION_TOLERANCE_METRES);
});

test('selects the next segment on exact intermediate waypoint arrival', () => {
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }],
    ...constantSpeed(10),
  });

  const junction = advanceSimulation(initial, 3);
  expect(junction.aircraft).toMatchObject({
    position: { x: 3, y: 0 },
    headingRadians: Math.PI / 2,
    routeProgressMetres: 3,
    nextWaypointIndex: 2,
  });
  expect(junction.aircraft.position).toBe(initial.config.waypoints[1]);
});

test('carries remaining distance across multiple intermediate waypoints in one tick', () => {
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 2 }, { x: 5, y: 2 }],
    ...constantSpeed(50),
  });

  expect(advanceSimulation(initial).aircraft).toMatchObject({
    position: { x: 3, y: 2 },
    headingRadians: 0,
    groundSpeedMetresPerSecond: 50,
    routeProgressMetres: 5,
    nextWaypointIndex: 3,
  });
});

test('stops exactly at the destination when movement exceeds the remaining distance', () => {
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }],
    ...constantSpeed(40),
  });

  const approach = advanceSimulation(initial);
  expect(approach.aircraft.position).toEqual({ x: 3, y: 1 });

  const arrived = advanceSimulation(approach);
  expect(arrived.aircraft).toMatchObject({
    position: { x: 3, y: 4 },
    headingRadians: Math.PI / 2,
    groundSpeedMetresPerSecond: 0,
    routeProgressMetres: 7,
    nextWaypointIndex: null,
  });

  const later = advanceSimulation(arrived, 10);
  expect(later.tick).toBe(12);
  expect(later.aircraft).toBe(arrived.aircraft);
});

test('arrives at exactly 63 metres on tick seven at 90 metres per second', () => {
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: 63, y: 0 }],
    ...constantSpeed(90),
    timeStepMs: 100,
  });
  const approach = advanceSimulation(initial, 6);
  expect(approach.aircraft).toMatchObject({ position: { x: 54, y: 0 }, nextWaypointIndex: 1 });

  const arrived = advanceSimulation(approach);
  expect(arrived.tick).toBe(7);
  expect(arrived.aircraft.nextWaypointIndex).toBeNull();
  expect(arrived.aircraft.position).toBe(initial.config.waypoints[1]);
});

test('remains in transit when the computed destination is one representable value farther', () => {
  const destinationX = 63 + 2 ** -47;
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: destinationX, y: 0 }],
    ...constantSpeed(90),
    timeStepMs: 100,
  });
  const approach = advanceSimulation(initial, 7);

  expect(approach.aircraft).toMatchObject({ position: { x: 63, y: 0 }, nextWaypointIndex: 1 });
  expect(advanceSimulation(approach).aircraft).toMatchObject({
    position: { x: destinationX, y: 0 },
    nextWaypointIndex: null,
  });
});

test('preserves representable movement when converting the time step first would underflow', () => {
  const expectedDistance = 2 ** -51 / 1_000;
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: 2 * expectedDistance, y: 0 }],
    ...constantSpeed(2 ** 1023),
    timeStepMs: Number.MIN_VALUE,
  });

  expect(advanceSimulation(initial).aircraft).toMatchObject({
    position: { x: expectedDistance, y: 0 },
    routeProgressMetres: expectedDistance,
    nextWaypointIndex: 1,
  });
});

test('preserves finite movement when the product before unit conversion would overflow', () => {
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: Number.MAX_VALUE, y: 0 }],
    ...constantSpeed(500),
    timeStepMs: Number.MAX_VALUE,
  });

  expect(advanceSimulation(initial).aircraft).toMatchObject({
    position: { x: Number.MAX_VALUE / 2, y: 0 },
    routeProgressMetres: Number.MAX_VALUE / 2,
    nextWaypointIndex: 1,
  });
});

test('clamps an overflowing displacement to the exact final waypoint', () => {
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: Number.MAX_VALUE, y: 0 }],
    ...constantSpeed(Number.MAX_VALUE),
    timeStepMs: 2_000,
  });

  const arrived = advanceSimulation(initial);
  expect(arrived.aircraft.position).toBe(initial.config.waypoints[1]);
  expect(arrived.aircraft).toMatchObject({
    groundSpeedMetresPerSecond: 0,
    routeProgressMetres: Number.MAX_VALUE,
    nextWaypointIndex: null,
  });
});

test('skips consecutive identical points at the start, within the path, and at the end', () => {
  const initial = createSimulation({
    waypoints: [
      { x: 0, y: 0 }, { x: 0, y: 0 },
      { x: 1, y: 0 }, { x: 1, y: 0 },
      { x: 1, y: 2 }, { x: 1, y: 2 },
    ],
    ...constantSpeed(10),
  });

  expect(initial.aircraft.nextWaypointIndex).toBe(2);
  expect(initial.aircraft.headingRadians).toBe(0);
  expect(advanceSimulation(initial).aircraft).toMatchObject({
    position: { x: 1, y: 0 },
    headingRadians: Math.PI / 2,
    nextWaypointIndex: 4,
  });
  expect(advanceSimulation(initial, 3).aircraft).toMatchObject({
    position: { x: 1, y: 2 },
    headingRadians: Math.PI / 2,
    nextWaypointIndex: null,
  });
});

test('uses the final non-zero segment heading when a single tick crosses the entire route', () => {
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: -2 }, { x: 1, y: -2 }],
    ...constantSpeed(40),
  });

  expect(initial.aircraft.headingRadians).toBe(0);
  const { aircraft } = advanceSimulation(initial);
  expect(aircraft.position).toBe(initial.config.waypoints[3]);
  expect(aircraft).toMatchObject({
    headingRadians: -Math.PI / 2,
    groundSpeedMetresPerSecond: 0,
    routeProgressMetres: 3,
    nextWaypointIndex: null,
  });
});

test.each([
  { waypoints: [{ x: 2, y: -4 }] },
  { waypoints: [{ x: 2, y: -4 }, { x: 2, y: -4 }] },
])('starts at the destination when the path has zero total length', ({ waypoints }) => {
  const initial = createSimulation({ waypoints, ...constantSpeed(10) });

  expect(initial.aircraft).toMatchObject({
    position: { x: 2, y: -4 },
    headingRadians: 0,
    groundSpeedMetresPerSecond: 0,
    routeProgressMetres: 0,
    nextWaypointIndex: null,
  });
  expect(advanceSimulation(initial).aircraft).toBe(initial.aircraft);
});

test('keeps a zero-speed aircraft stationary on a non-degenerate path', () => {
  const initial = createSimulation({
    waypoints: [{ x: -2, y: 3 }, { x: 10, y: 1 }],
    ...constantSpeed(0),
  });

  const later = advanceSimulation(initial, 100);
  let individual = initial;
  for (let tick = 0; tick < 100; tick += 1) {
    individual = advanceSimulation(individual);
  }

  expect(later.tick).toBe(100);
  expect(later).toStrictEqual(individual);
  expect(later.aircraft).toBe(initial.aircraft);
  expect(later.aircraft).toMatchObject({
    position: { x: -2, y: 3 },
    headingRadians: Math.atan2(-2, 12),
    groundSpeedMetresPerSecond: 0,
    routeProgressMetres: 0,
    nextWaypointIndex: 1,
  });
});
