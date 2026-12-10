// @vitest-environment node

import { expect, test, vi } from 'vitest';
import { advanceSimulation, createSimulation, getElapsedTimeMs } from '../src/simulation/engine';
import * as movement from '../src/simulation/movement';
import type { SimulationConfig } from '../src/simulation/types';

const referenceConfig = {
  waypoints: [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }],
  initialSpeedMetresPerSecond: 10,
  targetSpeedMetresPerSecond: 10,
  accelerationMetresPerSecondSquared: 0.5,
  brakingDecelerationMetresPerSecondSquared: 0.75,
} satisfies SimulationConfig;

const kinematicReferenceConfig = {
  ...referenceConfig,
  waypoints: [{ x: 0, y: 0 }, { x: 200, y: 0 }],
  initialSpeedMetresPerSecond: 0,
  targetSpeedMetresPerSecond: 8,
  timeStepMs: 100,
} satisfies SimulationConfig;

const ANALYTICAL_TOLERANCE = 1e-9;

function expectAircraftMotion(
  { aircraft }: ReturnType<typeof createSimulation>,
  expectedSpeed: number,
  expectedDistance: number,
) {
  expect(Math.abs(aircraft.groundSpeedMetresPerSecond - expectedSpeed)).toBeLessThanOrEqual(ANALYTICAL_TOLERANCE);
  expect(Math.abs(aircraft.routeProgressMetres - expectedDistance)).toBeLessThanOrEqual(ANALYTICAL_TOLERANCE);
  expect(Math.abs(aircraft.position.x - expectedDistance)).toBeLessThanOrEqual(ANALYTICAL_TOLERANCE);
  expect(aircraft.position.y).toBe(0);
  expect(aircraft.nextWaypointIndex).toBe(1);
}

test.each([100, 250])('accelerates from rest and then cruises with a %s ms step', (timeStepMs) => {
  const initial = createSimulation({ ...kinematicReferenceConfig, timeStepMs });
  const first = advanceSimulation(initial);
  const firstBefore = structuredClone(first);
  const afterTenSeconds = advanceSimulation(first, 10_000 / timeStepMs - 1);
  const afterSixteenSeconds = advanceSimulation(afterTenSeconds, 6_000 / timeStepMs);
  const cruising = advanceSimulation(afterSixteenSeconds, 2_000 / timeStepMs);

  expectAircraftMotion(initial, 0, 0);
  const firstTickSeconds = timeStepMs / 1_000;
  expectAircraftMotion(first, 0.5 * firstTickSeconds, 0.25 * firstTickSeconds ** 2);
  expectAircraftMotion(afterTenSeconds, 5, 25);
  expectAircraftMotion(afterSixteenSeconds, 8, 64);
  expectAircraftMotion(cruising, 8, 80);
  expect(cruising.aircraft.groundSpeedMetresPerSecond).toBe(8);
  expect(getElapsedTimeMs(cruising)).toBe(18_000);
  expect(first).toStrictEqual(firstBefore);
  expect(Object.isFrozen(first.aircraft)).toBe(true);
});

test('brakes from 8 m/s to 4 m/s and then maintains the lower speed', () => {
  const initial = createSimulation({
    ...kinematicReferenceConfig,
    initialSpeedMetresPerSecond: 8,
    targetSpeedMetresPerSecond: 4,
  });
  const first = advanceSimulation(initial);
  expectAircraftMotion(first, 7.925, 0.79625);

  const atTarget = advanceSimulation(first, 53);
  expectAircraftMotion(atTarget, 4, 32 + 4 * (5.4 - 16 / 3));
  const cruising = advanceSimulation(atTarget, 10);
  expectAircraftMotion(cruising, 4, 32 + 4 * (6.4 - 16 / 3));
  expect(cruising.aircraft.groundSpeedMetresPerSecond).toBe(4);
});

test('brakes to rest on the route and only advances the clock after stopping', () => {
  const initial = createSimulation({
    ...kinematicReferenceConfig,
    initialSpeedMetresPerSecond: 8,
    targetSpeedMetresPerSecond: 0,
  });
  const braking = advanceSimulation(initial, 106);
  expectAircraftMotion(braking, 0.05, 42.665);

  const stopped = advanceSimulation(braking);
  expectAircraftMotion(stopped, 0, 128 / 3);
  const later = advanceSimulation(stopped, 100);
  expect(later.tick).toBe(207);
  expect(later.aircraft).toBe(stopped.aircraft);
  expect(advanceSimulation(initial, 207)).toStrictEqual(later);
});

test.each([
  { targetSpeed: 8, expectedSpeed: 2.3125, expectedDistance: 0.5390625 },
  { targetSpeed: 0, expectedSpeed: 1.375, expectedDistance: 0.421875 },
])('uses the configured rate to move towards $targetSpeed m/s', ({ targetSpeed, expectedSpeed, expectedDistance }) => {
  const initial = createSimulation({
    ...kinematicReferenceConfig,
    initialSpeedMetresPerSecond: 2,
    targetSpeedMetresPerSecond: targetSpeed,
    accelerationMetresPerSecondSquared: 1.25,
    brakingDecelerationMetresPerSecondSquared: 2.5,
    timeStepMs: 250,
  });

  expectAircraftMotion(advanceSimulation(initial), expectedSpeed, expectedDistance);
});

test('preserves a speed change when displacement is too small to represent', () => {
  const initial = createSimulation({ ...kinematicReferenceConfig, timeStepMs: 1e-165 });
  const next = advanceSimulation(initial);

  expect(next.aircraft.groundSpeedMetresPerSecond).toBeGreaterThan(0);
  expect(next.aircraft.routeProgressMetres).toBe(0);
  expect(next.aircraft.position).toBe(initial.aircraft.position);
});

test('creates the initial aircraft state and assigns it the immutable configured route', () => {
  const state = createSimulation(referenceConfig);

  expect(state.tick).toBe(0);
  expect(getElapsedTimeMs(state)).toBe(0);
  expect(state.config.timeStepMs).toBe(100);
  expect(state.aircraft).toStrictEqual({
    id: 'aircraft-1',
    position: { x: 0, y: 0 },
    headingRadians: 0,
    groundSpeedMetresPerSecond: 10,
    routeProgressMetres: 0,
    nextWaypointIndex: 1,
  });
  expect(state.aircraft.position).toBe(state.config.waypoints[0]);
});

test('runs synchronously in Node and derives exactly 10,000 ms from 100 default ticks', () => {
  expect(typeof window).toBe('undefined');
  expect(typeof document).toBe('undefined');

  const state = advanceSimulation(createSimulation(referenceConfig), 100);

  expect(state.tick).toBe(100);
  expect(getElapsedTimeMs(state)).toBe(10_000);
  expect(state.aircraft).toStrictEqual({
    id: 'aircraft-1',
    position: { x: 3, y: 4 },
    headingRadians: Math.PI / 2,
    groundSpeedMetresPerSecond: 0,
    routeProgressMetres: 7,
    nextWaypointIndex: null,
  });
});

test('uses speed and the configured time step to determine movement', () => {
  const initial = createSimulation({ ...referenceConfig, timeStepMs: 62.5 });
  const state = advanceSimulation(initial, 2);

  expect(state.tick).toBe(2);
  expect(getElapsedTimeMs(state)).toBe(125);
  expect(state.aircraft.position).toEqual({ x: 1.25, y: 0 });
});

test('feeds each active tick the aircraft state produced by the preceding tick', () => {
  const initial = createSimulation(referenceConfig);
  const move = vi.spyOn(movement, 'moveAircraft');

  try {
    const state = advanceSimulation(initial, 8);

    expect(move).toHaveBeenCalledTimes(7);
    expect(move.mock.calls[0][0]).toBe(initial.aircraft);
    for (let index = 1; index < 7; index += 1) {
      expect(move.mock.calls[index][0]).toBe(move.mock.results[index - 1].value);
    }
    expect(move.mock.calls.map(([aircraft]) => aircraft.routeProgressMetres)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(state.aircraft).toBe(move.mock.results[6].value);
    expect(state.tick).toBe(8);
    expect(getElapsedTimeMs(state)).toBe(800);
  } finally {
    move.mockRestore();
  }
});

test('reinitialises at tick zero after an earlier run', () => {
  const initial = createSimulation(referenceConfig);
  const firstRun = advanceSimulation(initial, 7);
  const restarted = createSimulation(referenceConfig);

  expect(firstRun.aircraft.nextWaypointIndex).toBeNull();
  expect(restarted.tick).toBe(0);
  expect(getElapsedTimeMs(restarted)).toBe(0);
  expect(restarted.aircraft).toStrictEqual(initial.aircraft);
  expect(restarted.aircraft.id).toBe(firstRun.aircraft.id);
});

const fractionalConfig = {
  ...referenceConfig,
  waypoints: [{ x: 2, y: -3 }, { x: -1, y: 1 }, { x: 5, y: 3 }],
  initialSpeedMetresPerSecond: 7,
  targetSpeedMetresPerSecond: 7,
  timeStepMs: 73,
};

test.each([fractionalConfig, kinematicReferenceConfig])(
  'replays identical snapshots and gives the same result when ticks are batched from $initialSpeedMetresPerSecond to $targetSpeedMetresPerSecond m/s',
  (config) => {
    function run() {
      let state = createSimulation(config);
      return Array.from({ length: 18 }, () => {
        state = advanceSimulation(state);
        return state;
      });
    }

    const firstRun = run();
    expect(run()).toStrictEqual(firstRun);
    const batched = advanceSimulation(createSimulation(config), 18);
    expect(batched).toStrictEqual(firstRun[17]);
    let state = createSimulation(config);
    for (const count of [3, 0, 9, 6]) {
      state = advanceSimulation(state, count);
    }
    expect(state).toStrictEqual(batched);
  },
);

test.each([
  { partitions: [3, 10, 5] },
  { partitions: [9, 0, 1, 8] },
  { partitions: [11, 7] },
])('matches the full snapshot for fractional progress partitioned as $partitions', ({ partitions }) => {
  const initial = createSimulation(fractionalConfig);
  const whole = advanceSimulation(initial, 18);
  const partitioned = partitions.reduce((snapshot, count) => advanceSimulation(snapshot, count), initial);

  expect(partitioned).toStrictEqual(whole);
  expect(partitioned.aircraft.nextWaypointIndex).toBe(2);
});

test('matches the complete snapshot when a batch starts mid-route and crosses the destination', () => {
  const start = advanceSimulation(createSimulation(referenceConfig), 2);
  const tickCount = 6;
  const batched = advanceSimulation(start, tickCount);
  let individual = start;
  for (let index = 0; index < tickCount; index += 1) {
    individual = advanceSimulation(individual);
  }

  expect(batched).toStrictEqual(individual);
  expect(batched.tick).toBe(8);
  expect(batched.aircraft.nextWaypointIndex).toBeNull();
  expect(batched.aircraft.position).toBe(start.config.waypoints[2]);
});

test('copies caller-owned coordinates and preserves earlier frozen snapshots', () => {
  const waypoints = [{ x: 0, y: 0 }, { x: 3, y: 0 }];
  const initial = createSimulation({ ...referenceConfig, waypoints });
  waypoints[0].x = 20;
  waypoints[1].x = 40;
  waypoints.push({ x: 50, y: 0 });

  const advanced = advanceSimulation(initial);
  const before = structuredClone(advanced);
  const arrived = advanceSimulation(advanced, 2);

  expect(initial.tick).toBe(0);
  expect(initial.aircraft.position).toEqual({ x: 0, y: 0 });
  expect(advanced.aircraft.position).toEqual({ x: 1, y: 0 });
  expect(advanced).toStrictEqual(before);
  expect(arrived.config).toBe(initial.config);
  expect(arrived.aircraft.id).toBe(initial.aircraft.id);
  expect(initial.config.waypoints).toEqual([{ x: 0, y: 0 }, { x: 3, y: 0 }]);
  expect(Object.isFrozen(advanced)).toBe(true);
  expect(Object.isFrozen(advanced.aircraft)).toBe(true);
  expect(Object.isFrozen(advanced.aircraft.position)).toBe(true);
  expect(Object.isFrozen(initial.config)).toBe(true);
  expect(Object.isFrozen(initial.config.waypoints)).toBe(true);
  expect(Object.isFrozen(initial.config.waypoints[1])).toBe(true);
  expect(Object.isFrozen(initial.waypointDistancesMetres)).toBe(true);
});

test('returns the same snapshot for zero ticks, including mid-route and after arrival', () => {
  const initial = createSimulation(referenceConfig);
  const midRoute = advanceSimulation(initial, 1);
  const arrived = advanceSimulation(midRoute, 6);

  for (const state of [initial, midRoute, arrived]) {
    expect(advanceSimulation(state, 0)).toBe(state);
  }
});

test('validates and copies each getter-backed coordinate from the same read', () => {
  let xReads = 0;
  let yReads = 0;
  const waypoint = {
    get x() {
      xReads += 1;
      return xReads === 1 ? 2 : Infinity;
    },
    get y() {
      yReads += 1;
      return yReads === 1 ? -4 : NaN;
    },
  };
  const state = createSimulation({ ...referenceConfig, waypoints: [waypoint] });

  expect(xReads).toBe(1);
  expect(yReads).toBe(1);
  expect(state.aircraft.position).toEqual({ x: 2, y: -4 });
  expect(Object.isFrozen(state.aircraft.position)).toBe(true);
});

test.each([0, -1, NaN, Infinity])('rejects an invalid time step of %s', (timeStepMs) => {
  expect(() => createSimulation({ ...referenceConfig, timeStepMs })).toThrow(/Time step/);
});

test.each([-1, NaN, Infinity])('rejects an invalid initial or target speed of %s', (speed) => {
  expect(() => createSimulation({ ...referenceConfig, initialSpeedMetresPerSecond: speed })).toThrow(/Initial speed/);
  expect(() => createSimulation({ ...referenceConfig, targetSpeedMetresPerSecond: speed })).toThrow(/Target speed/);
});

test.each([0, -1, NaN, Infinity])('rejects an invalid acceleration or braking magnitude of %s', (rate) => {
  expect(() => createSimulation({ ...referenceConfig, accelerationMetresPerSecondSquared: rate })).toThrow(/Acceleration/);
  expect(() => createSimulation({
    ...referenceConfig,
    brakingDecelerationMetresPerSecondSquared: rate,
  })).toThrow(/Braking deceleration/);
});

test('rejects an empty path, sparse entries and non-finite coordinates', () => {
  expect(() => createSimulation({ ...referenceConfig, waypoints: [] })).toThrow(/at least one waypoint/);
  expect(() => createSimulation({ ...referenceConfig, waypoints: Array(1) })).toThrow(/finite coordinates/);
  expect(() => createSimulation({
    ...referenceConfig,
    waypoints: [{ x: 0, y: NaN }],
  })).toThrow(/finite coordinates/);
});

test.each([
  { waypoints: [{ x: -Number.MAX_VALUE, y: 0 }, { x: Number.MAX_VALUE, y: 0 }] },
  { waypoints: [{ x: 0, y: 0 }, { x: 1e16, y: 0 }, { x: 1e16, y: 1 }] },
])('rejects paths with unrepresentable cumulative distances', ({ waypoints }) => {
  expect(() => createSimulation({ ...referenceConfig, waypoints })).toThrow(/Waypoint distances/);
});

test.each([-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
  'rejects an invalid tick count of %s',
  (tickCount) => {
    expect(() => advanceSimulation(createSimulation(referenceConfig), tickCount)).toThrow(/Tick count/);
  },
);

test('rejects a tick range that would overflow the counter or elapsed time', () => {
  const initial = createSimulation(referenceConfig);
  const arrived = advanceSimulation(initial, 7);
  const lastSafeTick = advanceSimulation(initial, Number.MAX_SAFE_INTEGER);
  expect(lastSafeTick.tick).toBe(Number.MAX_SAFE_INTEGER);
  expect(getElapsedTimeMs(lastSafeTick)).toBe(Number.MAX_SAFE_INTEGER * initial.config.timeStepMs);
  expect(lastSafeTick.aircraft).toStrictEqual(arrived.aircraft);
  const nearLimit = advanceSimulation(arrived, Number.MAX_SAFE_INTEGER - 1 - arrived.tick);
  const lastSafeTickFromArrival = advanceSimulation(nearLimit);
  expect(lastSafeTickFromArrival.aircraft).toBe(arrived.aircraft);
  expect(lastSafeTickFromArrival).toStrictEqual(lastSafeTick);
  expect(() => advanceSimulation(lastSafeTick)).toThrow(/out of range/);

  const longStep = createSimulation({ ...referenceConfig, timeStepMs: Number.MAX_VALUE });
  expect(() => advanceSimulation(longStep, 2)).toThrow(/out of range/);
});
