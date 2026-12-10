// @vitest-environment node

import { expect, test } from 'vitest';
import { advanceSimulation, createSimulation } from '../src/simulation/engine';

const POSITION_TOLERANCE_METRES = 1e-9;

test('follows the analytical horizontal and vertical positions from tick 0 through tick 8', () => {
  let state = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }],
    speedMetresPerSecond: 10,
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
    state = advanceSimulation(state);
  }
});

test('moves diagonally by the correct distance on a 5-12-13 triangle', () => {
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: -5, y: 12 }],
    speedMetresPerSecond: 1,
    timeStepMs: 1_000,
  });
  const { x, y } = advanceSimulation(initial).aircraft.position;

  expect(Math.abs(x - (-5 / 13))).toBeLessThanOrEqual(POSITION_TOLERANCE_METRES);
  expect(Math.abs(y - (12 / 13))).toBeLessThanOrEqual(POSITION_TOLERANCE_METRES);
});

test('selects the next segment on exact intermediate waypoint arrival', () => {
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }],
    speedMetresPerSecond: 10,
  });

  expect(advanceSimulation(initial, 3).aircraft).toEqual({
    position: { x: 3, y: 0 },
    nextWaypointIndex: 2,
  });
});

test('carries remaining distance across multiple intermediate waypoints in one tick', () => {
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 2 }, { x: 5, y: 2 }],
    speedMetresPerSecond: 50,
  });

  expect(advanceSimulation(initial).aircraft).toEqual({
    position: { x: 3, y: 2 },
    nextWaypointIndex: 3,
  });
});

test('stops exactly at the destination when movement exceeds the remaining distance', () => {
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }],
    speedMetresPerSecond: 40,
  });

  const approach = advanceSimulation(initial);
  expect(approach.aircraft.position).toEqual({ x: 3, y: 1 });

  const arrived = advanceSimulation(approach);
  expect(arrived.aircraft).toEqual({ position: { x: 3, y: 4 }, nextWaypointIndex: null });

  const later = advanceSimulation(arrived, 10);
  expect(later.tick).toBe(12);
  expect(later.aircraft).toEqual(arrived.aircraft);
});

test('arrives at exactly 63 metres on tick seven at 90 metres per second', () => {
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: 63, y: 0 }],
    speedMetresPerSecond: 90,
    timeStepMs: 100,
  });
  const approach = advanceSimulation(initial, 6);
  expect(approach.aircraft).toEqual({ position: { x: 54, y: 0 }, nextWaypointIndex: 1 });

  const arrived = advanceSimulation(approach);
  expect(arrived.tick).toBe(7);
  expect(arrived.aircraft.nextWaypointIndex).toBeNull();
  expect(arrived.aircraft.position).toBe(initial.config.waypoints[1]);
});

test('remains in transit when the computed destination is one representable value farther', () => {
  const destinationX = 63 + 2 ** -47;
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: destinationX, y: 0 }],
    speedMetresPerSecond: 90,
    timeStepMs: 100,
  });
  const approach = advanceSimulation(initial, 7);

  expect(approach.aircraft).toEqual({ position: { x: 63, y: 0 }, nextWaypointIndex: 1 });
  expect(advanceSimulation(approach).aircraft).toEqual({
    position: { x: destinationX, y: 0 },
    nextWaypointIndex: null,
  });
});

test('preserves representable movement when converting the time step first would underflow', () => {
  const expectedDistance = 2 ** -51 / 1_000;
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: 2 * expectedDistance, y: 0 }],
    speedMetresPerSecond: 2 ** 1023,
    timeStepMs: Number.MIN_VALUE,
  });

  expect(advanceSimulation(initial).aircraft).toEqual({
    position: { x: expectedDistance, y: 0 },
    nextWaypointIndex: 1,
  });
});

test('preserves finite movement when the product before unit conversion would overflow', () => {
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: Number.MAX_VALUE, y: 0 }],
    speedMetresPerSecond: 500,
    timeStepMs: Number.MAX_VALUE,
  });

  expect(advanceSimulation(initial).aircraft).toEqual({
    position: { x: Number.MAX_VALUE / 2, y: 0 },
    nextWaypointIndex: 1,
  });
});

test('skips consecutive identical points at the start, within the path, and at the end', () => {
  const initial = createSimulation({
    waypoints: [
      { x: 0, y: 0 }, { x: 0, y: 0 },
      { x: 1, y: 0 }, { x: 1, y: 0 },
      { x: 1, y: 2 }, { x: 1, y: 2 },
    ],
    speedMetresPerSecond: 10,
  });

  expect(initial.aircraft.nextWaypointIndex).toBe(2);
  expect(advanceSimulation(initial).aircraft).toEqual({
    position: { x: 1, y: 0 },
    nextWaypointIndex: 4,
  });
  expect(advanceSimulation(initial, 3).aircraft).toEqual({
    position: { x: 1, y: 2 },
    nextWaypointIndex: null,
  });
});

test.each([
  { waypoints: [{ x: 2, y: -4 }] },
  { waypoints: [{ x: 2, y: -4 }, { x: 2, y: -4 }] },
])('starts at the destination when the path has zero total length', ({ waypoints }) => {
  const initial = createSimulation({ waypoints, speedMetresPerSecond: 10 });

  expect(initial.aircraft).toEqual({ position: { x: 2, y: -4 }, nextWaypointIndex: null });
  expect(advanceSimulation(initial).aircraft).toEqual(initial.aircraft);
});

test('keeps a zero-speed aircraft stationary on a non-degenerate path', () => {
  const initial = createSimulation({
    waypoints: [{ x: -2, y: 3 }, { x: 10, y: 1 }],
    speedMetresPerSecond: 0,
  });

  const later = advanceSimulation(initial, 100);
  expect(later.tick).toBe(100);
  expect(later.aircraft).toEqual({ position: { x: -2, y: 3 }, nextWaypointIndex: 1 });
});
