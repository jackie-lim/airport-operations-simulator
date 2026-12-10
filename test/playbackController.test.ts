// @vitest-environment node

import { expect, test, vi } from 'vitest';
import { createPlaybackController, type PlaybackCommand } from '../src/playback/controller';
import { syntheticAirport } from '../src/scenarios/syntheticAirport';
import * as engine from '../src/simulation/engine';

const { simulation } = syntheticAirport;

test('starts ready, at the stand, with a zero simulation clock', () => {
  const playback = createPlaybackController(simulation);
  const initial = playback.snapshot;
  playback.update(8_000);

  expect(playback.status).toBe('ready');
  expect(playback.snapshot).toBe(initial);
  expect(initial.tick).toBe(0);
  expect(initial.config.timeStepMs).toBe(100);
  expect(initial.aircraft.groundSpeedMetresPerSecond).toBe(10);
  expect(engine.getElapsedTimeMs(initial)).toBe(0);
  expect(initial.aircraft.position).toEqual({ x: 480, y: 244 });
});

test('accounts for ticks up to pause, then resumes without counting paused time', () => {
  const playback = createPlaybackController(simulation);
  playback.dispatch('start', 1_000);
  expect(playback.status).toBe('running');
  playback.update(1_100);
  playback.dispatch('pause', 1_200);

  const paused = playback.snapshot;
  expect(playback.status).toBe('paused');
  expect(engine.getElapsedTimeMs(paused)).toBe(200);
  expect(paused.aircraft.position).toEqual({ x: 480, y: 242 });
  playback.update(19_000);
  expect(playback.snapshot).toBe(paused);

  playback.dispatch('start', 20_000);
  expect(playback.status).toBe('running');
  playback.update(20_099.75);
  expect(playback.snapshot).toBe(paused);
  playback.update(20_100);
  expect(engine.getElapsedTimeMs(playback.snapshot)).toBe(300);
  expect(playback.snapshot.aircraft.position).toEqual({ x: 480, y: 241 });
});

test('preserves the fractional remainder across pause and resume', () => {
  const playback = createPlaybackController(simulation);
  playback.dispatch('start', 10.125);
  playback.dispatch('pause', 149.875);
  expect(playback.snapshot.tick).toBe(1);

  playback.dispatch('start', 250.125);
  playback.update(310.25);
  expect(playback.snapshot.tick).toBe(1);
  playback.update(310.375);
  expect(playback.snapshot.tick).toBe(2);
});

test('reset restores the original snapshot, clears the remainder and stops playback', () => {
  const playback = createPlaybackController(simulation);
  const initial = playback.snapshot;
  playback.dispatch('start', 10);
  playback.update(185);
  expect(playback.snapshot.tick).toBe(1);

  playback.dispatch('reset', 260);
  expect(playback.status).toBe('ready');
  expect(playback.snapshot).toBe(initial);
  playback.update(1_000);
  expect(playback.snapshot).toBe(initial);

  playback.dispatch('start', 2_000);
  playback.update(2_099.75);
  expect(playback.snapshot).toBe(initial);
  playback.update(2_100);
  expect(playback.snapshot.tick).toBe(1);
});

test('repeated commands preserve the running origin, paused remainder and reset state', () => {
  const playback = createPlaybackController(simulation);
  const initial = playback.snapshot;
  playback.dispatch('pause', 0);
  expect(playback.status).toBe('ready');
  playback.dispatch('start', 100);
  playback.dispatch('start', 225);
  expect(playback.snapshot.tick).toBe(1);
  playback.dispatch('pause', 250);
  playback.dispatch('pause', 500);
  expect(playback.status).toBe('paused');
  expect(playback.snapshot.tick).toBe(1);
  playback.dispatch('start', 1_000);
  playback.update(1_050);
  expect(playback.snapshot.tick).toBe(2);

  playback.dispatch('reset', 1_050);
  playback.dispatch('reset', 1_250);
  expect(playback.status).toBe('ready');
  expect(playback.snapshot).toBe(initial);
});

test('batches all ticks due across irregular and delayed frames', () => {
  const playback = createPlaybackController(simulation);
  const advance = vi.spyOn(engine, 'advanceSimulation');
  try {
    playback.dispatch('start', 500.125);
    playback.update(510.3);
    expect(playback.snapshot.tick).toBe(0);
    playback.update(628.2);
    expect(playback.snapshot.tick).toBe(1);
    playback.update(764.9);
    expect(playback.snapshot.tick).toBe(2);

    const beforeDelay = playback.snapshot;
    advance.mockClear();
    playback.update(22_500.125);
    expect(advance).toHaveBeenCalledExactlyOnceWith(beforeDelay, 218);
    expect(playback.snapshot.tick).toBe(220);
    expect(engine.getElapsedTimeMs(playback.snapshot)).toBe(22_000);
    expect(playback.snapshot.aircraft).toMatchObject({
      position: { x: 480, y: 24 },
      headingRadians: Math.PI,
      groundSpeedMetresPerSecond: 10,
      routeProgressMetres: 220,
      nextWaypointIndex: 2,
    });
  } finally {
    advance.mockRestore();
  }
});

test('different frame partitions match through fractional pause, junction and arrival boundaries', () => {
  const sparse = createPlaybackController(simulation);
  const dense = createPlaybackController(simulation);
  const initial = sparse.snapshot;

  function command(command: PlaybackCommand, timestampMs: number) {
    sparse.dispatch(command, timestampMs);
    dense.dispatch(command, timestampMs);
    expect(dense.snapshot).toStrictEqual(sparse.snapshot);
  }

  function compareAt(timestampMs: number, tick: number) {
    sparse.update(timestampMs);
    dense.update(timestampMs);
    expect(sparse.snapshot.tick).toBe(tick);
    expect(dense.snapshot).toStrictEqual(sparse.snapshot);
    expect(sparse.snapshot).toStrictEqual(engine.advanceSimulation(initial, tick));
  }

  command('start', 0.25);
  [1.3, 100.25, 9_845.63, 21_900.25].forEach(dense.update);
  command('pause', 22_000); // 21,999.75 ms of active time.
  expect(sparse.snapshot.tick).toBe(219);

  dense.update(30_000.1);
  command('start', 40_000.125);
  dense.update(40_000.27);
  compareAt(40_000.375, 220);
  command('pause', 40_000.5); // 22,000.125 ms of active time.

  command('start', 50_000.25);
  [50_100.2, 53_782.55, 72_499.2, 87_999.95].forEach(dense.update);
  compareAt(88_000, 599);
  compareAt(88_000.125, 600);
});

test('processes ticks due before commands and applies simultaneous commands in arrival order', () => {
  const pauseThenStart = createPlaybackController(simulation);
  const startThenPause = createPlaybackController(simulation);
  pauseThenStart.dispatch('start', 0);
  startThenPause.dispatch('start', 0);

  pauseThenStart.dispatch('pause', 100);
  expect(pauseThenStart.snapshot.tick).toBe(1);
  pauseThenStart.dispatch('start', 100);
  startThenPause.dispatch('start', 100);
  expect(startThenPause.snapshot.tick).toBe(1);
  startThenPause.dispatch('pause', 100);
  expect(pauseThenStart.status).toBe('running');
  expect(startThenPause.status).toBe('paused');

  pauseThenStart.update(200);
  startThenPause.update(200);
  expect(pauseThenStart.snapshot.tick).toBe(2);
  expect(startThenPause.snapshot.tick).toBe(1);
});

test('applies due ticks before reset and clears the state before a same-time start', () => {
  const playback = createPlaybackController(simulation);
  const initial = playback.snapshot;
  const advance = vi.spyOn(engine, 'advanceSimulation');
  try {
    playback.dispatch('start', 0);
    playback.dispatch('reset', 200);
    expect(advance).toHaveBeenCalledExactlyOnceWith(initial, 2);
    expect(playback.snapshot).toBe(initial);

    playback.dispatch('start', 200);
    expect(playback.status).toBe('running');
    playback.update(300);
    expect(playback.snapshot.tick).toBe(1);
  } finally {
    advance.mockRestore();
  }
});

test('replays an identical sequence of timestamped commands and frames', () => {
  const sequence: readonly [PlaybackCommand | 'frame', number][] = [
    ['start', 2.125], ['frame', 22_002.125], ['pause', 22_003.5],
    ['start', 40_000.75], ['frame', 78_000.75], ['reset', 80_000],
    ['start', 80_000], ['frame', 80_170.25], ['pause', 80_200],
  ];

  function replay() {
    const playback = createPlaybackController(simulation);
    return sequence.map(([action, timestamp]) => {
      if (action === 'frame') {
        playback.update(timestamp);
      } else {
        playback.dispatch(action, timestamp);
      }
      return { status: playback.status, snapshot: playback.snapshot };
    });
  }

  const recorded = replay();
  expect(recorded.map(({ snapshot }) => snapshot.tick)).toEqual([0, 220, 220, 220, 600, 0, 0, 1, 2]);
  expect(replay()).toStrictEqual(recorded);
});

test('matches headless arrival and continues advancing time with the aircraft stationary', () => {
  expect(typeof window).toBe('undefined');
  expect(typeof document).toBe('undefined');
  const playback = createPlaybackController(simulation);
  playback.dispatch('start', 250);
  playback.update(60_249.5);
  expect(playback.snapshot.tick).toBe(599);
  expect(playback.snapshot.aircraft).toMatchObject({ position: { x: 101, y: 24 }, nextWaypointIndex: 2 });

  playback.update(60_250);
  const arrived = playback.snapshot;
  expect(arrived.tick).toBe(600);
  expect(engine.getElapsedTimeMs(arrived)).toBe(60_000);
  expect(arrived.aircraft).toMatchObject({
    position: { x: 100, y: 24 },
    headingRadians: Math.PI,
    groundSpeedMetresPerSecond: 0,
    routeProgressMetres: 600,
    nextWaypointIndex: null,
  });
  expect(arrived).toStrictEqual(engine.advanceSimulation(engine.createSimulation(simulation), 600));

  playback.update(65_250);
  expect(playback.status).toBe('running');
  expect(playback.snapshot.tick).toBe(650);
  expect(engine.getElapsedTimeMs(playback.snapshot)).toBe(65_000);
  expect(playback.snapshot.aircraft).toBe(arrived.aircraft);
});

test('rejects invalid or older timestamps without advancing or changing status', () => {
  const playback = createPlaybackController(simulation);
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
