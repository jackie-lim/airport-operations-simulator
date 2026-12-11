// @vitest-environment node

import { expect, test } from 'vitest';
import { createPlaybackController, type PlaybackCommand } from '../src/playback/controller';
import { referenceHoldingApproach } from '../src/scenarios/holdingApproach';
import { syntheticAirport } from '../src/scenarios/syntheticAirport';
import { advanceSimulation, createSimulation } from '../src/simulation/engine';
import type { SegmentSimulationConfig } from '../src/simulation/types';

const { simulation } = syntheticAirport;
const controlledClock = { processingNow: () => 0 };

test('starts ready at the exact initial pose, then interpolates along a straight without mutating snapshots', () => {
  const playback = createPlaybackController(simulation, controlledClock);
  const initial = playback.snapshot;
  const initialPresentation = playback.presentation;
  playback.update(8_000);

  expect(playback.status).toBe('ready');
  expect(playback.snapshot).toBe(initial);
  expect(playback.presentation).toBe(initialPresentation);
  expect(playback.presentation.aircraft).toStrictEqual({
    position: { x: 480, y: 244 }, headingRadians: -Math.PI / 2,
  });
  expect(playback.presentation.alpha).toBe(0);
  playback.dispatch('start', 8_000);
  playback.update(8_099);
  expect(playback.snapshot).toBe(initial);
  expect(playback.presentation).toStrictEqual(initialPresentation);

  playback.update(8_100);
  expect(playback.snapshot.tick).toBe(1);
  expect(playback.presentation).toStrictEqual(initialPresentation);
  const current = playback.snapshot;
  const copies = structuredClone([initial, current]);

  playback.update(8_150);
  expect(playback.snapshot).toBe(current);
  expect(playback.presentation).toStrictEqual({
    aircraft: { position: { x: 480, y: 243.5 }, headingRadians: -Math.PI / 2 },
    routeProgressMetres: 0.5,
    alpha: 0.5,
  });
  playback.update(8_199.75);
  expect(playback.presentation.routeProgressMetres).toBeCloseTo(0.9975, 12);
  playback.update(8_200);
  expect(playback.presentation.routeProgressMetres).toBe(1);
  expect([initial, current]).toStrictEqual(copies);
});

test.each([1, -1])('follows a circular arc with turn direction %i through heading wraparound', (direction) => {
  const initialHeading = direction * (Math.PI - 0.1);
  const startAngleRadians = initialHeading - direction * Math.PI / 2;
  const config: SegmentSimulationConfig = {
    segments: [{
      id: 'arc', kind: 'arc', centre: { x: 20, y: 30 }, radiusMetres: 10, startAngleRadians,
      sweepRadians: direction * 1.2, speedLimitMetresPerSecond: 4,
    }],
    timeStepMs: 1_000,
    initialSpeedMetresPerSecond: 4,
    accelerationMetresPerSecondSquared: 0.5,
    brakingDecelerationMetresPerSecondSquared: 0.75,
  };
  const playback = createPlaybackController(config, controlledClock);
  const initial = playback.snapshot;
  playback.dispatch('start', 0);
  playback.update(1_500);

  const { aircraft, routeProgressMetres, alpha } = playback.presentation;
  expect(alpha).toBe(0.5);
  expect(routeProgressMetres).toBe(2);
  const radialMidpoint = startAngleRadians + direction * 0.2;
  expect(aircraft.position.x).toBeCloseTo(20 + 10 * Math.cos(radialMidpoint), 12);
  expect(aircraft.position.y).toBeCloseTo(30 + 10 * Math.sin(radialMidpoint), 12);
  expect(Math.hypot(aircraft.position.x - 20, aircraft.position.y - 30)).toBeCloseTo(10, 12);
  expect(initial.aircraft.headingRadians).toBeCloseTo(initialHeading, 12);
  expect(playback.snapshot.aircraft.headingRadians).toBeCloseTo(-direction * (Math.PI - 0.3), 12);
  expect(aircraft.headingRadians).toBeCloseTo(-direction * (Math.PI - 0.1), 12);
});

test('interpolates between the last two adjacent ticks and preserves the legacy waypoint corner', () => {
  const playback = createPlaybackController(simulation, { ...controlledClock, maxTicksPerFrame: 300 });
  playback.dispatch('start', 0);
  playback.update(22_050);
  expect(playback.snapshot.tick).toBe(220);
  expect(playback.snapshot.aircraft.position).toStrictEqual({ x: 480, y: 24 });
  expect(playback.presentation).toStrictEqual({
    aircraft: { position: { x: 480, y: 24.5 }, headingRadians: -Math.PI / 2 },
    routeProgressMetres: 219.5,
    alpha: 0.5,
  });

  playback.update(22_100);
  expect(playback.presentation.aircraft).toStrictEqual({ position: { x: 480, y: 24 }, headingRadians: Math.PI });
  playback.update(22_125);
  expect(playback.presentation.aircraft).toStrictEqual({ position: { x: 479.75, y: 24 }, headingRadians: Math.PI });
});

test('caps a long delayed frame and drains retained tick debt while preserving fractional time', () => {
  const playback = createPlaybackController(simulation, controlledClock);
  const initial = playback.snapshot;
  playback.dispatch('start', 0);
  playback.update(22_025);

  expect(playback.activeRunningMs).toBe(22_025);
  expect(playback.targetTick).toBe(220);
  expect(playback.snapshot.tick).toBe(100);
  expect(playback.outstandingTicks).toBe(120);
  expect(playback.catchingUp).toBe(true);
  expect(playback.presentation.alpha).toBe(1);
  expect(playback.presentation.routeProgressMetres).toBe(100);

  playback.update(22_025);
  expect(playback.snapshot.tick).toBe(200);
  expect(playback.outstandingTicks).toBe(20);
  expect(playback.presentation.routeProgressMetres).toBe(200);

  playback.update(22_025);
  expect(playback.outstandingTicks).toBe(0);
  expect(playback.catchingUp).toBe(false);
  expect(playback.activeRunningMs).toBe(22_025);
  expect(playback.presentation.alpha).toBe(0.25);
  expect(playback.presentation.routeProgressMetres).toBe(219.25);
  expect(playback.snapshot).toStrictEqual(advanceSimulation(initial, 220));
});

test('checks the default soft budget between ticks and completes one tick even if it overruns', () => {
  const readings = [10, 13, 14, 20, 30];
  const playback = createPlaybackController(simulation, {
    processingNow: () => {
      const reading = readings.shift();
      if (reading === undefined) throw new Error('Unexpected processing clock read.');
      return reading;
    },
  });
  playback.dispatch('start', 0);
  playback.update(550);
  expect(playback.snapshot.tick).toBe(2); // The second tick reaches the 4 ms budget.
  expect(playback.outstandingTicks).toBe(3);
  playback.update(550);
  expect(playback.snapshot.tick).toBe(3); // The first tick of this frame takes 10 ms.
  expect(playback.outstandingTicks).toBe(2);
  expect(readings).toHaveLength(0);
});

test('uses a configured soft budget and tick cap even when all due ticks would fit the other limit', () => {
  let processingTime = 0;
  const playback = createPlaybackController(simulation, {
    maxTicksPerFrame: 3, processingBudgetMs: 1, processingNow: () => processingTime++ * 0.5,
  });
  playback.dispatch('start', 0);
  playback.update(600);
  expect(playback.snapshot.tick).toBe(2);

  const byCount = createPlaybackController(simulation, { ...controlledClock, maxTicksPerFrame: 3 });
  byCount.dispatch('start', 0);
  byCount.update(600);
  expect(byCount.snapshot.tick).toBe(3);
  expect(byCount.outstandingTicks).toBe(3);
});

test('validates configurable work limits', () => {
  for (const maxTicksPerFrame of [0, 0.5, Infinity, NaN]) {
    expect(() => createPlaybackController(simulation, { maxTicksPerFrame })).toThrow(/Maximum ticks/);
  }
  for (const processingBudgetMs of [-1, Infinity, NaN]) {
    expect(() => createPlaybackController(simulation, { processingBudgetMs })).toThrow(/Processing budget/);
  }
});

test('progress stays monotone on entering and leaving catch-up, including a one-tick final batch', () => {
  const playback = createPlaybackController(simulation, { ...controlledClock, maxTicksPerFrame: 2 });
  playback.dispatch('start', 0);
  const progresses = [125, 425, 425, 475, 500].map((timestamp) => {
    playback.update(timestamp);
    const { alpha, routeProgressMetres } = playback.presentation;
    expect(alpha).toBeGreaterThanOrEqual(0);
    expect(alpha).toBeLessThanOrEqual(1);
    expect(routeProgressMetres).toBeLessThanOrEqual(playback.snapshot.aircraft.routeProgressMetres);
    if (!playback.catchingUp) {
      // This fixture moves at one metre per 100 ms tick.
      expect(timestamp / 100 - routeProgressMetres).toBeLessThanOrEqual(1);
    }
    return routeProgressMetres;
  });
  expect(progresses).toStrictEqual([0.25, 3, 3.25, 3.75, 4]);
});

test('pause freezes the last presented pose and preserves the fractional remainder', () => {
  const playback = createPlaybackController(simulation, controlledClock);
  playback.dispatch('start', 10.125);
  playback.update(135.125);
  const moving = playback.snapshot;
  const shown = playback.presentation;
  playback.dispatch('pause', 149.875);
  expect(playback.snapshot).toBe(moving);
  expect(playback.activeRunningMs).toBe(139.75);
  expect(playback.outstandingTicks).toBe(0);
  playback.update(250);
  expect(playback.presentation).toBe(shown);

  playback.dispatch('start', 250.125);
  expect(playback.presentation).toBe(shown);
  playback.update(310.25);
  expect(playback.snapshot).toBe(moving);
  expect(playback.presentation.routeProgressMetres).toBeGreaterThan(shown.routeProgressMetres);
  playback.update(310.375);
  expect(playback.snapshot.tick).toBe(2);
  expect(playback.activeRunningMs).toBe(200);
});

test('pause with a large backlog does no tick work and resume drains it without counting paused time', () => {
  const playback = createPlaybackController(simulation, {
    maxTicksPerFrame: 2, processingNow: () => 0,
  });
  playback.dispatch('start', 0);
  playback.update(125);
  const moving = playback.snapshot;
  const shown = playback.presentation;
  playback.dispatch('pause', 50_075);
  expect(playback.activeRunningMs).toBe(50_075);
  expect(playback.targetTick).toBe(500);
  expect(playback.outstandingTicks).toBe(499);
  expect(playback.catchingUp).toBe(false);
  playback.dispatch('pause', 80_000);
  playback.update(90_000);
  expect(playback.snapshot).toBe(moving);
  expect(playback.presentation).toBe(shown);
  expect(playback.outstandingTicks).toBe(499);

  playback.dispatch('start', 100_000);
  expect(playback.snapshot).toBe(moving);
  expect(playback.presentation).toBe(shown);
  expect(playback.catchingUp).toBe(true);
  playback.update(100_000);
  expect(playback.activeRunningMs).toBe(50_075);
  expect(playback.snapshot.tick).toBe(3);
  expect(playback.outstandingTicks).toBe(497);
  expect(playback.presentation.routeProgressMetres).toBe(3);
  playback.update(100_025);
  expect(playback.targetTick).toBe(501);
  expect(playback.snapshot.tick).toBe(5);
  expect(playback.outstandingTicks).toBe(496);
});

test.each([185, 60_175])('reset at %i ms clears authoritative and presentation history and all debt', (timestamp) => {
  const playback = createPlaybackController(simulation, controlledClock);
  const initial = playback.snapshot;
  const firstPose = playback.presentation;
  playback.dispatch('start', 10);
  playback.update(timestamp);
  expect(playback.snapshot.tick).toBeGreaterThan(0);
  expect(playback.presentation).not.toBe(firstPose);

  playback.dispatch('reset', timestamp + 100);
  expect(playback.status).toBe('ready');
  expect(playback.snapshot).toBe(initial);
  expect(playback.presentation).toBe(firstPose);
  expect(playback.activeRunningMs).toBe(0);
  expect(playback.targetTick).toBe(0);
  expect(playback.outstandingTicks).toBe(0);
  expect(playback.catchingUp).toBe(false);

  playback.dispatch('start', timestamp + 100);
  playback.update(timestamp + 199.75);
  expect(playback.snapshot).toBe(initial);
  playback.update(timestamp + 200);
  expect(playback.snapshot.tick).toBe(1);
  expect(playback.presentation).toStrictEqual(firstPose);
});

test('orders repeated and same-time commands without executing ticks in dispatch', () => {
  function replay(commands: readonly PlaybackCommand[]) {
    const playback = createPlaybackController(simulation, controlledClock);
    const initial = playback.snapshot;
    playback.dispatch('pause', 0);
    expect(playback.status).toBe('ready');
    playback.dispatch('start', 100);
    playback.dispatch('start', 225);
    const statuses = commands.map((command) => {
      playback.dispatch(command, 250);
      expect(playback.snapshot).toBe(initial);
      return playback.status;
    });
    playback.update(300);
    const { snapshot, activeRunningMs, outstandingTicks } = playback;
    playback.dispatch('reset', 300);
    playback.dispatch('reset', 400);
    expect(playback.snapshot).toBe(initial);
    expect(playback.status).toBe('ready');
    return { statuses, snapshot, activeRunningMs, outstandingTicks };
  }

  const running = replay(['pause', 'pause', 'start']);
  const paused = replay(['start', 'pause', 'pause']);
  expect(running.statuses).toStrictEqual(['paused', 'paused', 'running']);
  expect(running.snapshot.tick).toBe(2);
  expect(running.activeRunningMs).toBe(200);
  expect(running.outstandingTicks).toBe(0);
  expect(paused.statuses).toStrictEqual(['running', 'paused', 'paused']);
  expect(paused.snapshot.tick).toBe(0);
  expect(paused.activeRunningMs).toBe(150);
  expect(paused.outstandingTicks).toBe(1);
  expect(replay(['pause', 'pause', 'start'])).toStrictEqual(running);
});

const arrivedAtMs = 129_075;
test.each([
  ['30 FPS', [1000 / 30]],
  ['60 FPS', [1000 / 60]],
  ['144 FPS', [1000 / 144]],
  ['irregular', [21, 89, 630, 115, 24, 200]],
  ['delayed', [20, 40_035, 45, 26_045]],
] as const)('%s produces the same full snapshots as headless execution at equivalent ticks', (_label, intervals) => {
  const playback = createPlaybackController(referenceHoldingApproach, controlledClock);
  const initial = createSimulation(referenceHoldingApproach);
  playback.dispatch('start', 0);
  let timestamp = 0;
  let frame = 0;
  let checked = initial;
  while (timestamp < arrivedAtMs) {
    timestamp = Math.min(arrivedAtMs, timestamp + intervals[frame++ % intervals.length]);
    playback.update(timestamp);
    if (playback.snapshot.tick !== checked.tick) {
      checked = advanceSimulation(checked, playback.snapshot.tick - checked.tick);
      expect(playback.snapshot).toStrictEqual(checked);
    }
  }
  while (playback.outstandingTicks > 0) playback.update(arrivedAtMs);
  expect(playback.snapshot.tick).toBe(1290);
  expect(playback.snapshot).toStrictEqual(advanceSimulation(initial, 1290));
});

test('shows the exact holding pose on the first frame reaching arrival and keeps it while time advances', () => {
  expect(typeof window).toBe('undefined');
  expect(typeof document).toBe('undefined');
  const playback = createPlaybackController(referenceHoldingApproach, controlledClock);
  playback.dispatch('start', 0);
  playback.update(128_550);
  while (playback.outstandingTicks > 0) playback.update(128_550);
  expect(playback.snapshot.tick).toBe(1285);
  expect(playback.snapshot.aircraft.operationalState).toBe('taxiing');
  expect(playback.presentation.aircraft.position.y).toBeGreaterThan(120);
  playback.update(128_625);
  const arrived = playback.snapshot;
  expect(arrived.tick).toBe(1286);
  expect(arrived.aircraft).toMatchObject({
    position: { x: 800, y: 120 }, headingRadians: -Math.PI / 2,
    groundSpeedMetresPerSecond: 0, operationalState: 'holding-short',
  });
  expect(playback.presentation.aircraft).toStrictEqual({
    position: { x: 800, y: 120 }, headingRadians: -Math.PI / 2,
  });
  const terminal = playback.presentation;
  playback.update(128_675);
  playback.update(129_025);
  expect(playback.presentation).toStrictEqual(terminal);
  expect(playback.snapshot.tick).toBe(1290);
  expect(playback.snapshot.aircraft).toBe(arrived.aircraft);
  expect(playback.status).toBe('running');
});

test('rejects invalid or older timestamps without advancing or changing status', () => {
  const playback = createPlaybackController(simulation, controlledClock);
  playback.dispatch('start', 100);
  const initial = playback.snapshot;
  for (const invalid of [NaN, Infinity, -1, 99.5]) {
    expect(() => playback.dispatch('reset', invalid)).toThrow(/Playback timestamps/);
    expect(playback.status).toBe('running');
    expect(playback.snapshot).toBe(initial);
  }
  playback.update(200);
  expect(playback.snapshot.tick).toBe(1);
});
