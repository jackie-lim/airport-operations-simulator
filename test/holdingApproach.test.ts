import { expect, test } from 'vitest';
import { createPlaybackController } from '../src/playback/controller';
import { referenceHoldingApproach as reference } from '../src/scenarios/holdingApproach';
import { syntheticAirport } from '../src/scenarios/syntheticAirport';
import { advanceSimulation, createSimulation, getElapsedTimeMs } from '../src/simulation/engine';
import { getFootprintClearance, getMinimumRouteClearance } from '../src/simulation/holding';
import type { RouteSegment } from '../src/simulation/types';

const { aircraftDimensions, boundary } = reference.holding;
const totalDistance = 190 + 340 + 150 + 30 * Math.PI;
const finalAccelerationDistance = (8 ** 2 - 4 ** 2) / (2 * 0.5);
const finalBrakingDistance = 8 ** 2 / (2 * 0.75);
const finalCruiseDistance = 150 - finalAccelerationDistance - finalBrakingDistance;
const finalBrakingSeconds = 8 / 0.75;
const brakingBeginsSeconds = (
  8 / 0.5 + 94 / 8 + (8 - 4) / 0.75 +
  30 * Math.PI / 4 +
  (8 - 4) / 0.5 + 260 / 8 + (8 - 4) / 0.75 +
  (8 - 4) / 0.5 + finalCruiseDistance / 8
);
const arrivalSeconds = brakingBeginsSeconds + finalBrakingSeconds;

test('matches the independent reference calculation for distance, clearance and phase times', () => {
  const state = createSimulation(reference);
  const plan = state.speedPlan!;
  expect(state.route.lengthMetres).toBeCloseTo(totalDistance, 9);
  expect(state.route.segments.at(-1)?.lengthMetres).toBe(150);
  expect(getMinimumRouteClearance(state.route, aircraftDimensions, boundary)).toBe(5);
  const finalPhases = plan.slice(-3);
  expect(finalPhases.map(({ startSpeed, endSpeed }) => [startSpeed, endSpeed])).toEqual([[4, 8], [8, 8], [8, 0]]);
  const expectedDistances = [finalAccelerationDistance, finalCruiseDistance, finalBrakingDistance];
  for (const [index, phase] of finalPhases.entries()) {
    expect(phase.endProgressMetres - phase.startProgressMetres).toBeCloseTo(expectedDistances[index], 9);
  }
  const braking = finalPhases[2];
  expect(braking.rateMagnitude).toBeCloseTo(0.75, 12);
  expect(braking.rateMagnitude).toBeLessThanOrEqual(0.75);
  expect(braking.durationMs / 1_000).toBeCloseTo(finalBrakingSeconds, 9);
  const sumDuration = plan.reduce((sum, phase) => sum + phase.durationMs, 0) / 1_000;
  expect(sumDuration).toBeCloseTo(arrivalSeconds, 9);
  expect(sumDuration).toBeCloseTo(128.561944902, 8);
});

test('brakes progressively across full ticks and holds at the exact terminal pose from tick 1286', () => {
  let state = createSimulation(reference);
  const transitions = [{ tick: state.tick, state: state.aircraft.operationalState }];
  expect(state.aircraft).toMatchObject({ position: { x: 400, y: 520 }, groundSpeedMetresPerSecond: 0 });
  for (let tick = 1; tick <= 1_290; tick += 1) {
    const previous = state.aircraft;
    state = advanceSimulation(state);
    const { aircraft } = state;
    const seconds = getElapsedTimeMs(state) / 1_000;
    expect(state.tick).toBe(tick);
    expect(aircraft.routeProgressMetres).toBeGreaterThanOrEqual(previous.routeProgressMetres);
    expect(aircraft.routeProgressMetres).toBeLessThanOrEqual(totalDistance);
    expect(getFootprintClearance(aircraft, aircraftDimensions, boundary)).toBeGreaterThanOrEqual(5);
    if (aircraft.operationalState !== previous.operationalState) {
      transitions.push({ tick, state: aircraft.operationalState });
    }

    if (seconds < arrivalSeconds) {
      expect(aircraft.operationalState).toBe('taxiing');
      expect(aircraft.groundSpeedMetresPerSecond).toBeGreaterThan(0);
      expect(aircraft.segmentId).not.toBeNull();
      if (seconds >= brakingBeginsSeconds) {
        const timeBraking = seconds - brakingBeginsSeconds;
        const distanceBraking = 8 * timeBraking - 0.375 * timeBraking ** 2;
        expect(aircraft.segmentId).toBe('S5');
        expect(aircraft.routeProgressMetres).toBeCloseTo(totalDistance - finalBrakingDistance + distanceBraking, 9);
        expect(aircraft.position.y).toBeCloseTo(120 + finalBrakingDistance - distanceBraking, 9);
        expect(aircraft.groundSpeedMetresPerSecond).toBeCloseTo(8 - 0.75 * timeBraking, 9);
        if (seconds - 0.1 >= brakingBeginsSeconds) {
          expect(previous.groundSpeedMetresPerSecond - aircraft.groundSpeedMetresPerSecond).toBeCloseTo(0.075, 9);
          expect(aircraft.routeProgressMetres - previous.routeProgressMetres)
            .toBeCloseTo((previous.groundSpeedMetresPerSecond + aircraft.groundSpeedMetresPerSecond) * 0.05, 9);
        }
      }
    } else {
      expect(aircraft).toMatchObject({
        operationalState: 'holding-short', groundSpeedMetresPerSecond: 0, position: { x: 800, y: 120 },
        headingRadians: -Math.PI / 2, segmentId: null, nextWaypointIndex: null,
      });
      if (tick > 1_286) expect(aircraft).toBe(previous);
    }
  }
  expect(transitions).toEqual([
    { tick: 0, state: 'at-stand' }, { tick: 1, state: 'taxiing' }, { tick: 1_286, state: 'holding-short' },
  ]);
  expect(getElapsedTimeMs(state)).toBe(129_000);
});

test('works through every movement phase in one large tick and arrives partway through it', () => {
  const justBefore = advanceSimulation(createSimulation({ ...reference, timeStepMs: (arrivalSeconds - 0.001) * 1_000 }));
  expect(justBefore.aircraft).toMatchObject({ operationalState: 'taxiing', segmentId: 'S5' });
  expect(justBefore.aircraft.groundSpeedMetresPerSecond).toBeCloseTo(0.00075, 9);
  expect(justBefore.aircraft.position.y).toBeCloseTo(120 + 0.375 * 0.001 ** 2, 10);
  const within = advanceSimulation(createSimulation({ ...reference, timeStepMs: 130_000 }));
  const defaultStep = advanceSimulation(createSimulation(reference), 1_286);
  expect(within.aircraft).toStrictEqual(defaultStep.aircraft);
  expect(getElapsedTimeMs(within)).toBe(130_000);
  expect(advanceSimulation(within).aircraft).toBe(within.aircraft);
});

const exactTickApproach = {
  ...reference,
  segments: [
    { id: 'first', kind: 'straight', start: { x: 400, y: 119 }, end: { x: 440, y: 119 }, speedLimitMetresPerSecond: 8 },
    { id: 'last', kind: 'straight', start: { x: 440, y: 119 }, end: { x: 460, y: 119 }, speedLimitMetresPerSecond: 8 },
  ],
} as const;

function straightHoldingSegments(endsMetres: readonly number[], speedLimitMetresPerSecond: number): RouteSegment[] {
  return endsMetres.map((end, index) => ({
    id: `straight-${index + 1}`,
    kind: 'straight',
    start: { x: 400 + (endsMetres[index - 1] ?? 0), y: 119 },
    end: { x: 400 + end, y: 119 },
    speedLimitMetresPerSecond,
  }));
}

test.each([
  // 60 m reaches a 6 m/s peak, then stops in 12 + 8 s without cruising.
  { length: 60, joins: [2, 59.625], limit: 8, timeStepMs: 20_000, arrivalMs: 20_000, arrivalTick: 1 },
  // 36 m accelerating, 2,340 m cruising and 24 m braking take 12 + 390 + 8 s.
  { length: 2_400, joins: [100, 2_360], limit: 6, timeStepMs: 100, arrivalMs: 410_000, arrivalTick: 4_100 },
])('completes the $length m counterexample on tick $arrivalTick', ({
  length, joins, limit, timeStepMs, arrivalMs, arrivalTick,
}) => {
  const initial = createSimulation({ ...reference, segments: straightHoldingSegments([...joins, length], limit), timeStepMs });
  const before = advanceSimulation(initial, arrivalTick - 1);
  expect(before.aircraft.operationalState).toBe(arrivalTick === 1 ? 'at-stand' : 'taxiing');
  const arrived = advanceSimulation(before);
  const later = advanceSimulation(arrived);
  expect([arrived.aircraft.operationalState, later.aircraft.operationalState]).toEqual(['holding-short', 'holding-short']);
  expect(getElapsedTimeMs(arrived)).toBe(arrivalMs);
  expect(arrived.aircraft).toMatchObject({
    routeProgressMetres: length,
    position: { x: 400 + length, y: 119 },
    groundSpeedMetresPerSecond: 0,
    segmentId: null,
    nextWaypointIndex: null,
  });
  expect(arrived.aircraft.phase).toStrictEqual({ index: initial.speedPlan!.length, elapsedMs: 0 });
  expect(getMinimumRouteClearance(initial.route, aircraftDimensions, boundary)).toBe(5);
  expect(getFootprintClearance(arrived.aircraft, aircraftDimensions, boundary)).toBe(5);
  expect(advanceSimulation(initial, arrivalTick)).toStrictEqual(arrived);
  expect(later.aircraft).toBe(arrived.aircraft);
  expect(getElapsedTimeMs(later)).toBe(arrivalMs + timeStepMs);
});

test.each([
  { length: 60, limit: 8, timeStepMs: 20_000 / 1_200, arrivalTick: 1_200,
    splits: [[40], [2, 18.25, 36, 54, 59.625, 59.984375]] },
  { length: 180, limit: 6, timeStepMs: 62.5, arrivalTick: 640,
    splits: [[80], [4, 36, 82.25, 156, 174, 179.9375]] },
  { length: 300, limit: 5, timeStepMs: 125, arrivalTick: 547,
    splits: [[75, 225], [3.5, 25, 240, 295, 299.875]] },
  { length: 2_400, limit: 6, timeStepMs: 100, arrivalTick: 4_100,
    splits: [[100, 2_360], [6, 24, 36, 600, 1_200, 2_376, 2_398, 2_399.75]] },
])('preserves the $length m trajectory and arrival tick across segmentations', ({
  length, limit, timeStepMs, arrivalTick, splits,
}) => {
  const single = createSimulation({ ...reference, segments: straightHoldingSegments([length], limit), timeStepMs });
  // Allow roundoff from evaluating up to 410 s of movement, sampling positions
  // up to x = 2,800 m and re-anchoring at joins.
  const distanceToleranceMetres = 1e-11;
  const speedToleranceMetresPerSecond = 1e-12;
  for (const joins of splits) {
    const initial = createSimulation({ ...reference, segments: straightHoldingSegments([...joins, length], limit), timeStepMs });
    expect(getMinimumRouteClearance(initial.route, aircraftDimensions, boundary)).toBe(5);
    let unsegmented = single;
    let segmented = initial;
    for (let tick = 1; tick <= arrivalTick; tick += 1) {
      unsegmented = advanceSimulation(unsegmented);
      segmented = advanceSimulation(segmented);
      const expected = unsegmented.aircraft;
      const actual = segmented.aircraft;
      expect(expected.operationalState).toBe(tick < arrivalTick ? 'taxiing' : 'holding-short');
      expect(actual.operationalState).toBe(expected.operationalState);
      expect(Math.abs(actual.routeProgressMetres - expected.routeProgressMetres)).toBeLessThanOrEqual(distanceToleranceMetres);
      expect(Math.abs(actual.position.x - expected.position.x)).toBeLessThanOrEqual(distanceToleranceMetres);
      expect(actual.position.y).toBe(expected.position.y);
      expect(actual.headingRadians).toBe(expected.headingRadians);
      expect(Math.abs(actual.groundSpeedMetresPerSecond - expected.groundSpeedMetresPerSecond))
        .toBeLessThanOrEqual(speedToleranceMetresPerSecond);
      if (tick === arrivalTick - 1) expect(advanceSimulation(initial, tick)).toStrictEqual(segmented);
    }
    expect(advanceSimulation(initial, arrivalTick)).toStrictEqual(segmented);
  }
});

test('uses elapsed braking time when the pre-arrival position rounds to the destination', () => {
  const config = { ...reference, segments: straightHoldingSegments([2, 59.625, 60], 8) };
  const offsetMs = 0.0001;
  const before = advanceSimulation(createSimulation({ ...config, timeStepMs: 20_000 - offsetMs }));
  expect(before.aircraft).toMatchObject({ operationalState: 'taxiing', position: { x: 460, y: 119 } });
  expect(before.aircraft.segmentId).toBe('straight-3');
  expect(before.aircraft.routeProgressMetres).toBeLessThan(60);
  expect(before.aircraft.groundSpeedMetresPerSecond).toBeGreaterThan(0);
  expect(before.aircraft.groundSpeedMetresPerSecond).toBeCloseTo(0.75 * offsetMs / 1_000, 13);
  expect(advanceSimulation(before).aircraft.operationalState).toBe('holding-short');

  const after = advanceSimulation(createSimulation({ ...config, timeStepMs: 20_000 + offsetMs }));
  expect(after.aircraft).toMatchObject({
    operationalState: 'holding-short', routeProgressMetres: 60, groundSpeedMetresPerSecond: 0,
  });
});

test.each([
  [100, 200],
  [20_000, 1],
  [20_000 / 1_200, 1_200],
])('completes the 60 m approach at a step of %s ms on tick %s', (timeStepMs, arrivalTick) => {
  const initial = createSimulation({ ...exactTickApproach, timeStepMs });
  let sequential = initial;
  for (let tick = 1; tick < arrivalTick; tick += 1) {
    sequential = advanceSimulation(sequential);
    expect(sequential.aircraft.operationalState).toBe('taxiing');
  }
  const arrived = advanceSimulation(initial, arrivalTick);
  expect(getElapsedTimeMs(arrived)).toBe(20_000);
  expect(arrived.aircraft).toMatchObject({
    operationalState: 'holding-short',
    routeProgressMetres: 60,
    position: { x: 460, y: 119 },
    groundSpeedMetresPerSecond: 0,
    segmentId: null,
    nextWaypointIndex: null,
  });
  expect(arrived.aircraft.phase).toStrictEqual({ index: initial.speedPlan!.length, elapsedMs: 0 });
  expect(getFootprintClearance(arrived.aircraft, aircraftDimensions, boundary)).toBe(5);
  expect(arrived).toStrictEqual(advanceSimulation(sequential));
  const later = advanceSimulation(arrived, 3);
  expect(getElapsedTimeMs(later)).toBe((arrivalTick + 3) * timeStepMs);
  expect(later.aircraft).toBe(arrived.aircraft);
});

test('continues braking when arrival falls just after a tick boundary', () => {
  const secondsToArrival = 0.0005;
  const before = advanceSimulation(createSimulation({ ...exactTickApproach, timeStepMs: 19_999.5 }));
  expect(before.aircraft).toMatchObject({ operationalState: 'taxiing', segmentId: 'last' });
  expect(before.aircraft.groundSpeedMetresPerSecond).toBeCloseTo(0.75 * secondsToArrival, 12);
  expect(before.aircraft.routeProgressMetres).toBeCloseTo(60 - 0.375 * secondsToArrival ** 2, 12);
  expect(before.aircraft.routeProgressMetres).toBeLessThan(60);
  expect(advanceSimulation(before).aircraft.operationalState).toBe('holding-short');

  const after = advanceSimulation(createSimulation({ ...exactTickApproach, timeStepMs: 20_000.5 }));
  expect(after.aircraft).toMatchObject({
    operationalState: 'holding-short', routeProgressMetres: 60, groundSpeedMetresPerSecond: 0,
  });
});

test('completes an intermediate phase at the tick boundary and carries time past the join', () => {
  const [first, last] = exactTickApproach.segments;
  const firstJoin = { x: 446, y: 119 };
  const lastJoin = { x: 454, y: 119 };
  const segments = [
    { ...first, end: firstJoin },
    { ...last, id: 'middle', start: firstJoin, end: lastJoin },
    { ...last, start: lastJoin },
  ];
  // The same 60 m profile reaches the final join at 16 s with 3 m/s remaining.
  const atJoin = advanceSimulation(createSimulation({ ...exactTickApproach, segments, timeStepMs: 16_000 }));
  expect(atJoin.aircraft).toMatchObject({
    routeProgressMetres: 54,
    position: lastJoin,
    segmentId: 'last',
    groundSpeedMetresPerSecond: 3,
    phase: { index: 3, elapsedMs: 0 },
  });
  const afterJoin = advanceSimulation(createSimulation({ ...exactTickApproach, segments, timeStepMs: 16_250 }));
  expect(afterJoin.aircraft.segmentId).toBe('last');
  expect(afterJoin.aircraft.phase?.elapsedMs).toBeCloseTo(250, 9);
  expect(afterJoin.aircraft.groundSpeedMetresPerSecond).toBeCloseTo(3 - 0.75 * 0.25, 12);
  expect(afterJoin.aircraft.routeProgressMetres).toBeCloseTo(54 + 3 * 0.25 - 0.375 * 0.25 ** 2, 12);
});

const shortApproach = {
  ...reference,
  segments: [
    { id: 'first', kind: 'straight', start: { x: 0, y: 120 }, end: { x: 3, y: 120 }, speedLimitMetresPerSecond: 8 },
    { id: 'last', kind: 'straight', start: { x: 3, y: 120 }, end: { x: 6, y: 120 }, speedLimitMetresPerSecond: 8 },
  ],
} as const;

test('builds a triangular stop from rest on a short approach', () => {
  const state = createSimulation({ ...shortApproach, segments: [shortApproach.segments[0]] });
  const plan = state.speedPlan!;
  const peakSpeed = Math.sqrt(2 * 0.5 * 1.8);
  expect(plan).toHaveLength(2);
  expect(plan[0].endProgressMetres).toBeCloseTo(1.8, 10);
  expect(plan[0].endSpeed).toBeCloseTo(peakSpeed, 10);
  expect(plan[1].durationMs / 1_000).toBeCloseTo(peakSpeed / 0.75, 10);
  expect(advanceSimulation(state, 45).aircraft).toMatchObject({
    operationalState: 'holding-short', position: { x: 3, y: 120 }, groundSpeedMetresPerSecond: 0,
  });
});

test('propagates the terminal braking constraint across joins and rejects an infeasible rolling start', () => {
  const config = { ...shortApproach, initialSpeedMetresPerSecond: 3 };
  const state = createSimulation(config);
  expect(state.aircraft.operationalState).toBe('taxiing');
  expect(state.speedPlan).toHaveLength(2);
  expect(state.speedPlan![0].endSpeed).toBeCloseTo(Math.sqrt(2 * 0.75 * 3), 10);
  const braking = advanceSimulation(state, 30).aircraft;
  expect(braking).toMatchObject({ operationalState: 'taxiing', segmentId: 'last' });
  expect(braking.groundSpeedMetresPerSecond).toBeCloseTo(0.75, 10);
  expect(advanceSimulation(state, 41).aircraft).toMatchObject({
    operationalState: 'holding-short', position: { x: 6, y: 120 }, groundSpeedMetresPerSecond: 0,
  });
  expect(() => createSimulation({ ...config, initialSpeedMetresPerSecond: 3.01 })).toThrow(/braking distance/);
  expect(() => createSimulation({ ...config, segments: [shortApproach.segments[0]] })).toThrow(/braking distance/);
});

test('rejects a holding configuration on the transitional waypoint path', () => {
  const config = { ...syntheticAirport.simulation, holding: reference.holding };
  expect(() => createSimulation(config)).toThrow(/holding route requires/);
});

test('keeps playback commands independent of the operational state and resets to the stand', () => {
  const playback = createPlaybackController(reference, { processingNow: () => 0 });
  const initial = playback.snapshot;
  playback.dispatch('start', 50);
  expect(playback.snapshot).toBe(initial);
  playback.dispatch('pause', 70);
  expect(playback.snapshot).toBe(initial);
  playback.dispatch('start', 1_000);
  playback.update(1_080);
  const moving = playback.snapshot;
  expect(moving.aircraft.operationalState).toBe('taxiing');
  playback.dispatch('pause', 1_080);
  playback.update(5_000);
  expect(playback.snapshot).toBe(moving);
  playback.dispatch('start', 5_000);
  expect(playback.snapshot).toBe(moving);
  playback.update(133_500);
  while (playback.outstandingTicks > 0) playback.update(133_500);
  const holding = playback.snapshot;
  expect(holding.aircraft.operationalState).toBe('holding-short');
  playback.dispatch('pause', 133_500);
  playback.dispatch('start', 134_000);
  expect(playback.snapshot).toBe(holding);
  playback.update(135_000);
  expect(playback.snapshot.aircraft).toBe(holding.aircraft);
  expect(playback.snapshot.tick).toBe(1_296);
  playback.dispatch('reset', 135_000);
  expect(playback.status).toBe('ready');
  expect(playback.snapshot).toBe(initial);
  expect(playback.snapshot.aircraft.operationalState).toBe('at-stand');
});

test('replays exact full snapshots with individual ticks and mixed batches through arrival', () => {
  const initial = createSimulation(reference);
  let sequential = initial;
  let replay = createSimulation(reference);
  let partitioned = initial;
  for (let tick = 1; tick <= 1_310; tick += 1) {
    sequential = advanceSimulation(sequential);
    replay = advanceSimulation(replay);
    expect(replay).toStrictEqual(sequential);
    if ([1, 400, 500, 800, 1_000, 1_285, 1_286, 1_310].includes(tick)) {
      partitioned = advanceSimulation(partitioned, tick - partitioned.tick);
      expect(partitioned).toStrictEqual(sequential);
    }
  }
  expect(advanceSimulation(initial, 1_310)).toStrictEqual(sequential);
  expect(initial.aircraft.operationalState).toBe('at-stand');
  expect(Object.isFrozen(sequential.aircraft)).toBe(true);
});
