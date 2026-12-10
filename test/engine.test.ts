// @vitest-environment node

import { expect, test, vi } from 'vitest';
import { advanceSimulation, createSimulation, getElapsedTimeMs } from '../src/simulation/engine';
import * as movement from '../src/simulation/movement';

const referenceConfig = {
  waypoints: [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }],
  speedMetresPerSecond: 10,
};

test('creates the aircraft at the first waypoint at tick zero', () => {
  const state = createSimulation(referenceConfig);

  expect(state.tick).toBe(0);
  expect(getElapsedTimeMs(state)).toBe(0);
  expect(state.config.timeStepMs).toBe(100);
  expect(state.aircraft).toEqual({ position: { x: 0, y: 0 }, nextWaypointIndex: 1 });
});

test('runs synchronously in Node and derives exactly 10,000 ms from 100 default ticks', () => {
  expect(typeof window).toBe('undefined');
  expect(typeof document).toBe('undefined');

  const state = advanceSimulation(createSimulation(referenceConfig), 100);

  expect(state.tick).toBe(100);
  expect(getElapsedTimeMs(state)).toBe(10_000);
  expect(state.aircraft).toEqual({ position: { x: 3, y: 4 }, nextWaypointIndex: null });
});

test('uses speed and the configured time step to determine movement', () => {
  const initial = createSimulation({ ...referenceConfig, timeStepMs: 62.5 });
  const state = advanceSimulation(initial, 2);

  expect(state.tick).toBe(2);
  expect(getElapsedTimeMs(state)).toBe(125);
  expect(state.aircraft.position).toEqual({ x: 1.25, y: 0 });
});

test('advances one billion ticks over one second with a single movement evaluation', () => {
  const initial = createSimulation({
    waypoints: [{ x: 0, y: 0 }, { x: 2, y: 0 }],
    speedMetresPerSecond: 1,
    timeStepMs: 0.000001,
  });
  const { moveAircraft } = movement;
  // Abort on a second evaluation so a per-tick loop fails without blocking the test runner.
  const move = vi.spyOn(movement, 'moveAircraft')
    .mockImplementationOnce(moveAircraft)
    .mockImplementation(() => {
      throw new Error('A batch must evaluate movement only once.');
    });

  try {
    const state = advanceSimulation(initial, 1_000_000_000);

    expect(move).toHaveBeenCalledTimes(1);
    expect(state.tick).toBe(1_000_000_000);
    expect(getElapsedTimeMs(state)).toBe(1_000);
    expect(state.aircraft).toEqual({ position: { x: 1, y: 0 }, nextWaypointIndex: 1 });
  } finally {
    move.mockRestore();
  }
});

test('reinitialises at tick zero after an earlier run', () => {
  const firstRun = advanceSimulation(createSimulation(referenceConfig), 7);
  const restarted = createSimulation(referenceConfig);

  expect(firstRun.aircraft.nextWaypointIndex).toBeNull();
  expect(restarted.tick).toBe(0);
  expect(getElapsedTimeMs(restarted)).toBe(0);
  expect(restarted.aircraft).toEqual({ position: { x: 0, y: 0 }, nextWaypointIndex: 1 });
});

test('replays identical snapshots and gives the same result when ticks are batched', () => {
  const config = {
    waypoints: [{ x: 2, y: -3 }, { x: -1, y: 1 }, { x: 5, y: 3 }],
    speedMetresPerSecond: 7,
    timeStepMs: 73,
  };

  function run() {
    let state = createSimulation(config);
    return Array.from({ length: 18 }, () => {
      state = advanceSimulation(state);
      return state;
    });
  }

  const firstRun = run();
  expect(run()).toEqual(firstRun);
  expect(advanceSimulation(createSimulation(config), 18)).toEqual(firstRun[17]);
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
  expect(initial.tick).toBe(0);
  expect(initial.aircraft.position).toEqual({ x: 0, y: 0 });
  expect(advanced.aircraft.position).toEqual({ x: 1, y: 0 });
  expect(initial.config.waypoints).toEqual([{ x: 0, y: 0 }, { x: 3, y: 0 }]);
  expect(Object.isFrozen(advanced)).toBe(true);
  expect(Object.isFrozen(advanced.aircraft)).toBe(true);
  expect(Object.isFrozen(advanced.aircraft.position)).toBe(true);
  expect(Object.isFrozen(initial.config)).toBe(true);
  expect(Object.isFrozen(initial.config.waypoints)).toBe(true);
  expect(Object.isFrozen(initial.config.waypoints[1])).toBe(true);
  expect(Object.isFrozen(initial.waypointDistancesMetres)).toBe(true);
  expect(advanceSimulation(initial, 0)).toBe(initial);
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
  const initial = createSimulation(referenceConfig);
  const lastSafeTick = advanceSimulation(initial, Number.MAX_SAFE_INTEGER);
  expect(lastSafeTick.tick).toBe(Number.MAX_SAFE_INTEGER);
  expect(() => advanceSimulation(lastSafeTick)).toThrow(/out of range/);

  const longStep = createSimulation({ ...referenceConfig, timeStepMs: Number.MAX_VALUE });
  expect(() => advanceSimulation(longStep, 2)).toThrow(/out of range/);
});
