// @vitest-environment node

import { expect, test, vi } from 'vitest';
import { advanceSimulation, createSimulation, getElapsedTimeMs } from '../src/simulation/engine';
import * as movement from '../src/simulation/movement';

const referenceConfig = {
  waypoints: [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }],
  speedMetresPerSecond: 10,
};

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
  waypoints: [{ x: 2, y: -3 }, { x: -1, y: 1 }, { x: 5, y: 3 }],
  speedMetresPerSecond: 7,
  timeStepMs: 73,
};

test('replays identical snapshots and gives the same result when ticks are batched', () => {
  function run() {
    let state = createSimulation(fractionalConfig);
    return Array.from({ length: 18 }, () => {
      state = advanceSimulation(state);
      return state;
    });
  }

  const firstRun = run();
  expect(run()).toStrictEqual(firstRun);
  expect(advanceSimulation(createSimulation(fractionalConfig), 18)).toStrictEqual(firstRun[17]);
});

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

test.each([-1, NaN, Infinity])('rejects an invalid speed of %s', (speedMetresPerSecond) => {
  expect(() => createSimulation({ ...referenceConfig, speedMetresPerSecond })).toThrow(/Speed/);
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
  const arrived = advanceSimulation(createSimulation(referenceConfig), 7);
  // After arrival only the clock changes. Exercise the limit with a one-tick request.
  const nearLimit = Object.freeze({ ...arrived, tick: Number.MAX_SAFE_INTEGER - 1 });
  const lastSafeTick = advanceSimulation(nearLimit);
  expect(lastSafeTick.tick).toBe(Number.MAX_SAFE_INTEGER);
  expect(getElapsedTimeMs(lastSafeTick)).toBe(Number.MAX_SAFE_INTEGER * nearLimit.config.timeStepMs);
  expect(lastSafeTick.aircraft).toBe(arrived.aircraft);
  expect(() => advanceSimulation(lastSafeTick)).toThrow(/out of range/);

  const longStep = createSimulation({ ...referenceConfig, timeStepMs: Number.MAX_VALUE });
  expect(() => advanceSimulation(longStep, 2)).toThrow(/out of range/);
});
