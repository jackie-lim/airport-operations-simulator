import { expect, test } from 'vitest';

import { createPlaybackController } from '../src/playback/controller';
import { representativeAirport as airport } from '../src/scenarios/representativeAirport';
import { representativeDeparture as config } from '../src/scenarios/representativeDeparture';
import { syntheticAirport } from '../src/scenarios/syntheticAirport';
import { advanceSimulation, createSimulation, getElapsedTimeMs } from '../src/simulation/engine';
import { getFootprintClearance, getMinimumRouteClearance } from '../src/simulation/holding';
import { measureRoute } from '../src/simulation/route';
import { advanceSpeedPlan } from '../src/simulation/speedPlan';
import type { SegmentSimulationConfig } from '../src/simulation/types';

const { departure } = airport;

const acceleration = 0.5;
const braking = 0.75;
const stepSeconds = 0.1;
const terminalClearance = 124 - 100 - 37.57 / 2;
const rateTolerance = 1e-9;

// Specification §4.3 gives the lengths, caps and start/stop conditions. Each
// straight has room to reach its cap and brake for the next constraint.
// Use v² − u² = 2as for the ramp distances and (v − u)/a for their times.
const arcLength = 15 * Math.PI;
const segmentReferences = [
  { id: 'S1', length: 220, entry: 0, peak: 8, exit: 4 },
  { id: 'S2', length: arcLength, entry: 4, peak: 4, exit: 4 },
  { id: 'S3', length: 80, entry: 4, peak: 8, exit: 4 },
  { id: 'S4', length: arcLength, entry: 4, peak: 4, exit: 4 },
  { id: 'S5', length: 1045, entry: 4, peak: 8, exit: 4 },
  { id: 'S6', length: arcLength, entry: 4, peak: 4, exit: 4 },
  { id: 'S7', length: 106, entry: 4, peak: 8, exit: 0 },
];
let cumulativeDistance = 0;
let cumulativeSeconds = 0;
const profile = segmentReferences.map((segment) => {
  const { length, entry, peak, exit } = segment;
  const accelerationDistance = (peak ** 2 - entry ** 2) / (2 * acceleration);
  const brakingDistance = (peak ** 2 - exit ** 2) / (2 * braking);
  const accelerationSeconds = (peak - entry) / acceleration;
  const cruiseSeconds = (length - accelerationDistance - brakingDistance) / peak;
  const brakingSeconds = (peak - exit) / braking;
  const startProgress = cumulativeDistance;
  const startSeconds = cumulativeSeconds;
  cumulativeDistance += length;
  cumulativeSeconds += accelerationSeconds + cruiseSeconds + brakingSeconds;
  return {
    ...segment, startProgress, startSeconds, accelerationDistance, brakingDistance,
    accelerationSeconds, cruiseSeconds, brakingSeconds, endSeconds: cumulativeSeconds,
  };
});
const routeLength = cumulativeDistance;
const arrivalSeconds = cumulativeSeconds;
const arrivalTick = Math.ceil(arrivalSeconds / stepSeconds);

function expectedMotionAt(seconds: number) {
  const segment = profile.find(({ endSeconds }) => seconds < endSeconds);
  if (!segment) return { progress: routeLength, speed: 0, segmentId: null };

  const { id: segmentId, startProgress, startSeconds, endSeconds, accelerationSeconds,
    accelerationDistance, brakingSeconds, length, entry, peak, exit } = segment;
  const localSeconds = seconds - startSeconds;
  if (localSeconds < accelerationSeconds) {
    return {
      segmentId,
      progress: startProgress + entry * localSeconds + acceleration * localSeconds ** 2 / 2,
      speed: entry + acceleration * localSeconds,
    };
  }
  const remainingSeconds = endSeconds - seconds;
  if (remainingSeconds <= brakingSeconds) {
    return {
      segmentId,
      progress: startProgress + length - (exit * remainingSeconds + braking * remainingSeconds ** 2 / 2),
      speed: exit + braking * remainingSeconds,
    };
  }
  return {
    segmentId,
    progress: startProgress + accelerationDistance + peak * (localSeconds - accelerationSeconds),
    speed: peak,
  };
}

test('constructs the headless departure from the shared B-R3 model', () => {
  const initial = createSimulation(config);
  expect(initial.config).toMatchObject({
    initialSpeedMetresPerSecond: 0,
    accelerationMetresPerSecondSquared: 0.5,
    brakingDecelerationMetresPerSecondSquared: 0.75,
    timeStepMs: 100,
    holding: {
      aircraftDimensions: { lengthMetres: 37.57, wingspanMetres: 35.80 },
      boundary: { yMetres: 100, approachSide: 'increasing-y' },
      minimumClearanceMetres: 5,
    },
  });
  expect(initial.route.segments).toMatchObject(departure.segments);
  expect(initial.tick).toBe(0);
  expect(getElapsedTimeMs(initial)).toBe(0);
  expect(initial.aircraft).toMatchObject({
    position: { x: 1200, y: 400 }, headingRadians: 0,
    groundSpeedMetresPerSecond: 0, routeProgressMetres: 0, segmentId: 'S1',
  });
});

test('initialises the stationary B-R3 departure ready to taxi', () => {
  const initial = createSimulation(config);
  expect(initial.aircraft.operationalState).toBe('ready-to-taxi');
  expect(initial.config).toHaveProperty('initialOperationalState', 'ready-to-taxi');
});

test.each([
  ['a moving start', { ...config, initialSpeedMetresPerSecond: 1 }],
  ['a segmented route without holding', { ...config, holding: undefined }],
  ['an unsupported state', { ...config, initialOperationalState: 'at-stand' as SegmentSimulationConfig['initialOperationalState'] }],
  ['a waypoint route', { ...syntheticAirport.simulation, initialOperationalState: config.initialOperationalState }],
] as const)('rejects an explicit initial operational state for %s', (_description, input) => {
  expect(() => createSimulation(input)).toThrow(RangeError);
  expect(() => createSimulation(input)).toThrow(/initial operational state/);
});

test('starts taxiing on the first movement tick', () => {
  const first = advanceSimulation(createSimulation(config));
  expect(first.tick).toBe(1);
  expect(first.aircraft.operationalState).toBe('taxiing');
  expect(first.aircraft.groundSpeedMetresPerSecond).toBeCloseTo(0.05, 12);
  expect(first.aircraft.routeProgressMetres).toBeCloseTo(0.0025, 12);
});

test('plans continuous speeds within each cap and the acceleration and braking limits', () => {
  const { speedPlan, route } = createSimulation(config);
  if (!speedPlan?.length) throw new Error('The segmented departure requires a speed plan.');
  expect(route.lengthMetres).toBeCloseTo(1592.3716694115408, 9);
  expect(speedPlan.at(-1)?.endTimeMs).toBeCloseTo(240_051.2506862185, 6);
  expect(route.segments.map(({ speedLimitMetresPerSecond }) => speedLimitMetresPerSecond))
    .toEqual([8, 4, 8, 4, 8, 4, 8]);
  let previousProgress = 0;
  let previousSpeed = 0;
  for (const phase of speedPlan) {
    expect(phase.startProgressMetres).toBeCloseTo(previousProgress, 9);
    expect(phase.startSpeed).toBeCloseTo(previousSpeed, 9);
    const duration = phase.durationMs / 1000;
    const speedChange = phase.endSpeed - phase.startSpeed;
    expect(speedChange).toBeGreaterThanOrEqual(-braking * duration - rateTolerance);
    expect(speedChange).toBeLessThanOrEqual(acceleration * duration + rateTolerance);
    for (const segment of route.segments) {
      const start = Math.max(phase.startProgressMetres, segment.startProgressMetres);
      const end = Math.min(phase.endProgressMetres, segment.endProgressMetres);
      if (start >= end) continue;
      // Speed squared is linear in distance at constant acceleration. Its
      // maximum on the section of the phase within this segment is at an end.
      for (const progress of [start, end]) {
        const fraction = (progress - phase.startProgressMetres) / (phase.endProgressMetres - phase.startProgressMetres);
        const speed = Math.sqrt((1 - fraction) * phase.startSpeed ** 2 + fraction * phase.endSpeed ** 2);
        expect(speed, segment.id).toBeLessThanOrEqual(segment.speedLimitMetresPerSecond + 1e-9);
      }
    }
    previousProgress = phase.endProgressMetres;
    previousSpeed = phase.endSpeed;
  }
  expect(previousProgress).toBe(route.lengthMetres);
  expect(previousSpeed).toBe(0);

  // Evaluate the continuous plan at analytical entry, peak, braking onset and
  // exit times. Brake onset on S1 and S5 is 32 m before each 4 m/s arc.
  for (const segment of profile) {
    const { id, startSeconds, startProgress, entry, peak, exit, accelerationDistance, accelerationSeconds,
      brakingDistance, brakingSeconds, length, endSeconds } = segment;
    for (const [seconds, progress, speed] of [
      [startSeconds, startProgress, entry],
      [startSeconds + accelerationSeconds, startProgress + accelerationDistance, peak],
      [endSeconds - brakingSeconds, startProgress + length - brakingDistance, peak],
      [endSeconds, startProgress + length, exit],
    ]) {
      const actual = advanceSpeedPlan(speedPlan, { index: 0, elapsedMs: 0 }, seconds * 1000);
      expect(actual.progress, `${id} at ${seconds} s`).toBeCloseTo(progress, 9);
      expect(actual.speed, `${id} at ${seconds} s`).toBeCloseTo(speed, 9);
    }
  }
});

test('uses all 80 m of S3 for the 4 → 8 → 4 m/s ramps', () => {
  const { speedPlan, route } = createSimulation(config);
  if (!speedPlan?.length) throw new Error('The segmented departure requires a speed plan.');
  const s3 = profile[2];
  expect(route.segments[2].lengthMetres).toBe(80);
  const entry = advanceSpeedPlan(speedPlan, { index: 0, elapsedMs: 0 }, s3.startSeconds * 1000);
  const peak = advanceSpeedPlan(speedPlan, { index: 0, elapsedMs: 0 }, (s3.startSeconds + 8) * 1000);
  const exit = advanceSpeedPlan(speedPlan, { index: 0, elapsedMs: 0 }, (s3.startSeconds + 40 / 3) * 1000);
  expect(entry.speed).toBeCloseTo(4, 9);
  expect(peak.speed).toBeCloseTo(8, 9);
  expect(exit.speed).toBeCloseTo(4, 9);
  expect(peak.progress - entry.progress).toBeCloseTo(48, 9);
  expect(exit.progress - peak.progress).toBeCloseTo(32, 9);
  // Sum physical cruise time inside S3 regardless of how phases are partitioned.
  const cruiseMs = speedPlan.reduce((total, phase) => {
    if (Math.abs(phase.startSpeed - 8) > 1e-9 || Math.abs(phase.endSpeed - 8) > 1e-9) return total;
    const startMs = Math.max(phase.endTimeMs - phase.durationMs, s3.startSeconds * 1000);
    const endMs = Math.min(phase.endTimeMs, s3.endSeconds * 1000);
    return total + Math.max(0, endMs - startMs);
  }, 0);
  expect(cruiseMs).toBeLessThanOrEqual(1e-6);
});

test('analytically validates 5.215 m as the continuous minimum at H5', () => {
  const { segments, holding } = config;
  const route = measureRoute(segments);
  // S1–S6 centreline y is at least 230 m. Even a full half-diagonal north
  // of the centre leaves ample clearance. Along northbound S7 the north edge
  // is y − length/2 and decreases monotonically until the terminal pose.
  const earlyLowerBound = 230 - Math.hypot(37.57 / 2, 35.80 / 2) - 100;
  expect(earlyLowerBound).toBeGreaterThan(terminalClearance);
  const minimum = getMinimumRouteClearance(route, holding.aircraftDimensions, holding.boundary);
  expect(minimum).toBeGreaterThanOrEqual(5);
  expect(minimum).toBeCloseTo(terminalClearance, 9);
  expect(() => createSimulation({ ...config, holding: { ...holding, minimumClearanceMetres: 5.216 } }))
    .toThrow(/footprint cannot maintain the required holding boundary clearance/);
});

test('matches the analytical trajectory on every tick and holds from tick 2401', () => {
  const { aircraftDimensions, boundary } = config.holding;
  expect(arrivalTick).toBe(2401);
  let state = createSimulation(config);
  for (let tick = 1; tick < arrivalTick; tick += 1) {
    const previous = state.aircraft;
    state = advanceSimulation(state);
    const { aircraft } = state;
    const expected = expectedMotionAt(tick * stepSeconds);
    expect(aircraft.operationalState, `tick ${tick}`).toBe('taxiing');
    expect(aircraft.segmentId, `tick ${tick}`).toBe(expected.segmentId);
    expect(aircraft.routeProgressMetres, `tick ${tick}`).toBeCloseTo(expected.progress, 8);
    expect(aircraft.routeProgressMetres).toBeGreaterThan(previous.routeProgressMetres);
    expect(aircraft.groundSpeedMetresPerSecond, `tick ${tick}`).toBeCloseTo(expected.speed, 9);
    expect(aircraft.groundSpeedMetresPerSecond).toBeGreaterThan(0);
    const rate = (aircraft.groundSpeedMetresPerSecond - previous.groundSpeedMetresPerSecond) / stepSeconds;
    expect(rate).toBeGreaterThanOrEqual(-braking - rateTolerance);
    expect(rate).toBeLessThanOrEqual(acceleration + rateTolerance);
    expect(getFootprintClearance(aircraft, aircraftDimensions, boundary)).toBeGreaterThanOrEqual(5);
  }
  expect(state.tick).toBe(2400);
  expect(state.aircraft.routeProgressMetres).toBeLessThan(state.route.lengthMetres);
  expect(state.aircraft.position.y).toBeGreaterThan(124);
  const arrived = advanceSimulation(state);
  expect(arrived.tick).toBe(2401);
  expect(arrived.aircraft).toMatchObject({
    position: { x: 2555, y: 124 }, headingRadians: -Math.PI / 2,
    groundSpeedMetresPerSecond: 0, routeProgressMetres: arrived.route.lengthMetres,
    operationalState: 'holding-short', segmentId: null, nextWaypointIndex: null,
  });
  const clearance = getFootprintClearance(arrived.aircraft, aircraftDimensions, boundary);
  expect(clearance).toBeGreaterThanOrEqual(5);
  expect(clearance).toBeCloseTo(terminalClearance, 9);
  // Every footprint is north-limited by H5 plus clearance; the runway lies
  // farther north. The analytical minimum covers the space between ticks.
  expect(boundary.yMetres).toBeGreaterThan(airport.runway.max.y);
  const later = advanceSimulation(arrived, 99);
  expect(later.aircraft).toStrictEqual(arrived.aircraft);
  expect(getElapsedTimeMs(later)).toBe(250_000);
});

test('replays full snapshots with individual ticks and batches without mutating snapshots or source data', () => {
  const airportBefore = structuredClone(airport);
  const configBefore = structuredClone(config);
  const initial = createSimulation(config);
  const initialBefore = structuredClone(initial);
  let sequential = initial;
  let batches = createSimulation(config);
  for (const tick of [1, 368, 486, 566, 620, 2200, 2400, 2401, 2500]) {
    while (sequential.tick < tick) sequential = advanceSimulation(sequential);
    batches = advanceSimulation(batches, tick - batches.tick);
    expect(batches).toStrictEqual(sequential);
    expect(advanceSimulation(createSimulation(config), tick)).toStrictEqual(sequential);
  }
  expect(initial).toStrictEqual(initialBefore);
  expect(config).toStrictEqual(configBefore);
  expect(airport).toStrictEqual(airportBefore);
  for (const value of [
    initial, initial.config, initial.route, initial.route.segments, initial.route.segments[1],
    initial.route.origin, initial.speedPlan, initial.speedPlan?.[0],
    initial.aircraft, initial.aircraft.position, initial.aircraft.phase,
    sequential, sequential.aircraft, sequential.aircraft.position, sequential.aircraft.phase,
  ]) {
    expect(value).toBeDefined();
    expect(Object.isFrozen(value)).toBe(true);
  }
  if (!('segments' in initial.config) || !initial.config.holding) {
    throw new Error('The configured holding approach must be retained.');
  }
  const { holding } = initial.config;
  for (const value of [holding, holding.aircraftDimensions, holding.boundary]) {
    expect(Object.isFrozen(value)).toBe(true);
  }
});

test('keeps playback status separate and restores the original taxi-ready snapshot on reset', () => {
  const playback = createPlaybackController(config, { processingNow: () => 0, maxTicksPerFrame: 2500 });
  const initial = playback.snapshot;
  const initialPresentation = playback.presentation;
  expect(playback.status).toBe('ready');
  playback.dispatch('start', 0);
  expect(playback.status).toBe('running');
  expect(playback.snapshot).toBe(initial);
  playback.update(150);
  const taxiing = playback.snapshot;
  const presentation = playback.presentation;
  expect(taxiing.aircraft.operationalState).toBe('taxiing');

  playback.dispatch('pause', 150);
  playback.update(1150);
  expect(playback.status).toBe('paused');
  expect(playback.snapshot).toBe(taxiing);
  expect(playback.presentation).toBe(presentation);
  playback.dispatch('start', 1150);
  playback.update(1200);
  expect(playback.status).toBe('running');
  expect(playback.activeRunningMs).toBe(200);
  expect(playback.snapshot.tick).toBe(2);
  expect(playback.snapshot.aircraft.operationalState).toBe('taxiing');

  playback.update(241_100);
  expect(playback.snapshot.tick).toBe(2401);
  expect(playback.snapshot.aircraft.operationalState).toBe('holding-short');
  expect(playback.status).toBe('running');
  expect(playback.presentation.aircraft).toEqual({ position: { x: 2555, y: 124 }, headingRadians: -Math.PI / 2 });
  playback.update(241_200);
  expect(playback.snapshot.tick).toBe(2402);
  expect(playback.presentation.aircraft).toEqual({ position: { x: 2555, y: 124 }, headingRadians: -Math.PI / 2 });

  playback.dispatch('reset', 241_200);
  expect(playback.status).toBe('ready');
  expect(playback.activeRunningMs).toBe(0);
  expect(playback.snapshot).toBe(initial);
  expect(playback.presentation).toBe(initialPresentation);
  expect(playback.snapshot.aircraft.operationalState).toBe('ready-to-taxi');
});

test('drains bounded playback catch-up and interpolates on S2 rather than across the arc chord', () => {
  const playback = createPlaybackController(config, { processingNow: () => 0, maxTicksPerFrame: 200 });
  const initial = playback.snapshot;
  playback.dispatch('start', 0);
  playback.update(40_050);
  expect(playback.snapshot.tick).toBe(200);
  expect(playback.outstandingTicks).toBe(200);
  expect(playback.catchingUp).toBe(true);
  expect(playback.presentation.alpha).toBe(1);
  expect(playback.presentation.routeProgressMetres).toBe(playback.snapshot.aircraft.routeProgressMetres);
  playback.update(40_050);
  expect(playback.snapshot).toStrictEqual(advanceSimulation(initial, 400));
  expect(playback.outstandingTicks).toBe(0);
  expect(playback.catchingUp).toBe(false);
  expect(playback.activeRunningMs).toBe(40_050);

  const expectedProgress = (expectedMotionAt(39.9).progress + expectedMotionAt(40).progress) / 2;
  const radialAngle = Math.PI / 2 - (expectedProgress - 220) / 30;
  const { aircraft, alpha, routeProgressMetres } = playback.presentation;
  expect(alpha).toBeCloseTo(0.5, 12);
  expect(routeProgressMetres).toBeCloseTo(expectedProgress, 9);
  expect(aircraft.position.x).toBeCloseTo(1420 + 30 * Math.cos(radialAngle), 9);
  expect(aircraft.position.y).toBeCloseTo(370 + 30 * Math.sin(radialAngle), 9);
  expect(aircraft.headingRadians).toBeCloseTo(radialAngle - Math.PI / 2, 9);
});
