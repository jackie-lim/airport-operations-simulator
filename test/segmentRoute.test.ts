import { expect, test } from 'vitest';
import { advanceSimulation, createSimulation, getElapsedTimeMs } from '../src/simulation/engine';
import { measureRoute, sampleRoute } from '../src/simulation/route';
import type { Point, RouteSegment, SegmentSimulationConfig } from '../src/simulation/types';

const quarterTurn = Math.PI / 2;

function straight(id: string, start: Point, end: Point, speedLimitMetresPerSecond = 8): RouteSegment {
  return { id, kind: 'straight', start, end, speedLimitMetresPerSecond };
}

function arc(id: string, centre: Point, startAngleRadians: number, sweepRadians: number): RouteSegment {
  return { id, kind: 'arc', centre, radiusMetres: 30, startAngleRadians, sweepRadians, speedLimitMetresPerSecond: 4 };
}

const reference: SegmentSimulationConfig = {
  segments: [
    straight('S1', { x: 400, y: 520 }, { x: 400, y: 330 }),
    arc('S2', { x: 430, y: 330 }, Math.PI, quarterTurn),
    straight('S3', { x: 430, y: 300 }, { x: 770, y: 300 }),
    arc('S4', { x: 770, y: 270 }, quarterTurn, -quarterTurn),
    straight('S5', { x: 800, y: 270 }, { x: 800, y: 120 }),
  ],
  initialSpeedMetresPerSecond: 0,
  accelerationMetresPerSecondSquared: 0.5,
  brakingDecelerationMetresPerSecondSquared: 0.75,
  timeStepMs: 100,
};

function close(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1e-9);
}

function expectPose(actual: { position: Point; headingRadians: number }, x: number, y: number, heading: number) {
  close(actual.position.x, x);
  close(actual.position.y, y);
  const difference = actual.headingRadians - heading;
  close(Math.atan2(Math.sin(difference), Math.cos(difference)), 0);
}

test('measures straights and both arc directions and samples their midpoints and tangents', () => {
  const route = measureRoute(reference.segments);
  const curveLength = 15 * Math.PI;
  route.segments.forEach((segment, index) => close(segment.lengthMetres, [190, curveLength, 340, curveLength, 150][index]));
  close(route.lengthMetres, 680 + 30 * Math.PI);
  const offset = 30 / Math.sqrt(2);
  expectPose(sampleRoute(route, 95), 400, 425, -quarterTurn);
  expectPose(sampleRoute(route, 190 + curveLength / 2), 430 - offset, 330 - offset, -Math.PI / 4);
  expectPose(sampleRoute(route, 530 + 1.5 * curveLength), 770 + offset, 270 + offset, -Math.PI / 4);
});

test('uses the outgoing segment at each exact join and samples the final tangent at arrival', () => {
  const route = measureRoute(reference.segments);
  const joins = [[400, 330, -quarterTurn], [430, 300, 0], [770, 300, 0], [800, 270, -quarterTurn]];
  for (const [index, [x, y, heading]] of joins.entries()) {
    const progress = route.segments[index].endProgressMetres;
    const atJoin = sampleRoute(route, progress);
    expect(atJoin.segment?.id).toBe(reference.segments[index + 1].id);
    expectPose(atJoin, x, y, heading);
    expectPose(sampleRoute(route, progress - 1e-10), x, y, heading);
    expectPose(sampleRoute(route, progress + 1e-10), x, y, heading);
  }
  const finish = sampleRoute(route, route.lengthMetres);
  expect(finish.segment).toBeNull();
  expectPose(finish, 800, 120, -quarterTurn);
});

test('compares wrapped headings geometrically across the signed-angle boundary', () => {
  const route = measureRoute([
    arc('turn', { x: 0, y: 0 }, 2 * Math.PI, quarterTurn),
    straight('west', { x: 0, y: 30 }, { x: -50, y: 30 - 1e-12 }),
  ]);
  const join = route.segments[0].endProgressMetres;
  expect(sampleRoute(route, join - 1e-8).headingRadians).toBeGreaterThan(3);
  expect(sampleRoute(route, join).headingRadians).toBeLessThan(-3);
  expectPose(sampleRoute(route, join), 0, 30, Math.PI);
});

test('rejects disconnected and non-tangent joins independently of speed planning', () => {
  const first = straight('a', { x: 0, y: 0 }, { x: 1, y: 0 });
  expect(() => measureRoute([first, straight('b', { x: 1 + 1e-7, y: 0 }, { x: 2, y: 0 })]))
    .toThrow(/connected/);
  expect(() => measureRoute([first, straight('b', { x: 1, y: 0 }, { x: 1, y: 1 })]))
    .toThrow(/tangents/);
  expect(() => measureRoute([first, straight('b', { x: 1, y: 0 }, { x: 0, y: 0 })]))
    .toThrow(/tangents/);
});

test('rejects invalid IDs, limits, dimensions, angles and unrepresentable lengths', () => {
  const line = straight('a', { x: 0, y: 0 }, { x: 1, y: 0 });
  const turn = arc('b', { x: 0, y: 0 }, 0, quarterTurn);
  expect(() => measureRoute([])).toThrow(RangeError);
  expect(() => measureRoute([line, line])).toThrow(/identifier/);
  for (const invalid of [
    { ...line, id: ' ' }, { ...line, speedLimitMetresPerSecond: 0 }, { ...line, speedLimitMetresPerSecond: Infinity },
    straight('bad', { x: 0, y: 0 }, { x: Infinity, y: 0 }),
    straight('bad', { x: 0, y: 0 }, { x: 0, y: 0 }),
    straight('bad', { x: -Number.MAX_VALUE, y: 0 }, { x: Number.MAX_VALUE, y: 0 }),
    { ...turn, radiusMetres: -1 }, { ...turn, radiusMetres: Infinity }, { ...turn, startAngleRadians: NaN },
    { ...turn, sweepRadians: 0 }, { ...turn, sweepRadians: 3 * Math.PI }, { ...turn, sweepRadians: Infinity },
    { ...turn, centre: { x: 1e300, y: 0 } },
  ]) {
    expect(() => measureRoute([invalid])).toThrow(RangeError);
  }
  expect(() => measureRoute([
    straight('long', { x: -1e16, y: 0 }, { x: 0, y: 0 }),
    straight('erased', { x: 0, y: 0 }, { x: 0.5, y: 0 }),
  ])).toThrow(/representable/);
});

test('derives all reference phases and meets restrictions throughout the speed profile', () => {
  const state = createSimulation(reference);
  const plan = state.speedPlan!;
  const curveLength = 15 * Math.PI;
  const expected = [
    [64, 0, 8], [158, 8, 8], [190, 8, 4], [190 + curveLength, 4, 4],
    [238 + curveLength, 4, 8], [498 + curveLength, 8, 8], [530 + curveLength, 8, 4],
    [530 + 2 * curveLength, 4, 4], [578 + 2 * curveLength, 4, 8], [680 + 2 * curveLength, 8, 8],
  ];
  expect(plan).toHaveLength(expected.length);
  let elapsedMs = 0;
  for (const [index, phase] of plan.entries()) {
    const [progress, startSpeed, endSpeed] = expected[index];
    close(phase.endProgressMetres, progress);
    expect(phase.startSpeed).toBe(startSpeed);
    expect(phase.endSpeed).toBe(endSpeed);
    const duration = phase.durationMs / 1_000;
    const acceleration = startSpeed < endSpeed ? 0.5 : startSpeed > endSpeed ? -0.75 : 0;
    close(endSpeed, startSpeed + acceleration * duration);
    const middle = advanceSimulation(createSimulation({ ...reference, timeStepMs: elapsedMs + phase.durationMs / 2 }));
    const halfTime = duration / 2;
    close(middle.aircraft.groundSpeedMetresPerSecond, startSpeed + acceleration * halfTime);
    close(middle.aircraft.routeProgressMetres,
      phase.startProgressMetres + startSpeed * halfTime + acceleration * halfTime ** 2 / 2);
    expect(middle.aircraft.groundSpeedMetresPerSecond)
      .toBeLessThanOrEqual(sampleRoute(state.route, middle.aircraft.routeProgressMetres).segment!.speedLimitMetresPerSecond);
    elapsedMs += phase.durationMs;
  }
});

test('brakes before an in-tick curve entry and accelerates only after exiting', () => {
  const entrySeconds = 16 + 94 / 8 + 4 / 0.75;
  const exitSeconds = entrySeconds + 15 * Math.PI / 4;
  const at = (seconds: number) => advanceSimulation(createSimulation({ ...reference, timeStepMs: seconds * 1_000 })).aircraft;

  const beforeEntry = at(entrySeconds - 0.01);
  expect(beforeEntry.segmentId).toBe('S1');
  close(beforeEntry.groundSpeedMetresPerSecond, 4.0075);
  close(beforeEntry.routeProgressMetres, 190 - 0.0400375);
  const afterEntry = at(entrySeconds + 0.01);
  expect(afterEntry.segmentId).toBe('S2');
  expect(afterEntry.groundSpeedMetresPerSecond).toBe(4);
  close(afterEntry.routeProgressMetres, 190.04);
  close(afterEntry.headingRadians, -quarterTurn + 0.04 / 30);

  const beforeExit = at(exitSeconds - 0.01);
  expect(beforeExit.segmentId).toBe('S2');
  expect(beforeExit.groundSpeedMetresPerSecond).toBe(4);
  const afterExit = at(exitSeconds + 0.01);
  expect(afterExit.segmentId).toBe('S3');
  close(afterExit.groundSpeedMetresPerSecond, 4.005);
  close(afterExit.routeProgressMetres, 190 + 15 * Math.PI + 0.040025);
});

function linearSegments(ends: readonly number[], limits: readonly number[]) {
  return ends.map((end, index) => straight(
    String(index + 1), { x: ends[index - 1] ?? 0, y: 0 }, { x: end, y: 0 }, limits[index],
  ));
}

test('looks beyond a short intervening segment and uses residual time across several segments', () => {
  const segments = linearSegments([31, 32, 33, 40], [8, 8, 4, 8]);
  const config = { ...reference, segments, initialSpeedMetresPerSecond: 8 };
  const start = createSimulation(config);
  expect(start.speedPlan?.[0].endProgressMetres).toBe(31);
  close(start.speedPlan![0].endSpeed, Math.sqrt(16 + 1.5));
  const atRestriction = advanceSimulation(createSimulation({ ...config, timeStepMs: (4 / 0.75) * 1_000 }));
  close(atRestriction.aircraft.routeProgressMetres, 32);
  close(atRestriction.aircraft.groundSpeedMetresPerSecond, 4);
  const across = advanceSimulation(createSimulation({ ...config, timeStepMs: (4 / 0.75 + 0.5) * 1_000 }));
  expect(across.aircraft.segmentId).toBe('4');
  close(across.aircraft.groundSpeedMetresPerSecond, 4.125);
  close(across.aircraft.routeProgressMetres, 34.015625);
});

test('rejects initial conditions that exceed the first limit or cannot brake for a later limit', () => {
  expect(() => createSimulation({ ...reference, initialSpeedMetresPerSecond: 8.01 })).toThrow(/Initial speed/);
  expect(() => createSimulation({
    ...reference, segments: linearSegments([30, 31, 100], [8, 8, 4]), initialSpeedMetresPerSecond: 8,
  })).toThrow(/braking distance/);
});

test('starts braking directly at a join when the acceleration phase rounds away', () => {
  const config = { ...reference, segments: linearSegments([100, 130.8, 140.8], [7.6, 9.6, 3.4]) };
  const initial = createSimulation(config);
  const cruiseStart = 7.6 / 0.5;
  const brakingStart = cruiseStart + (100 - 57.76) / 7.6;
  const brakingEnd = brakingStart + (7.6 - 3.4) / 0.75;
  const arrival = brakingEnd + 10 / 3.4;
  expect(initial.speedPlan!.map((phase) => phase.endProgressMetres)).toEqual([57.76, 100, 130.8, 140.8]);

  function expectTrajectory(state: ReturnType<typeof createSimulation>) {
    const seconds = getElapsedTimeMs(state) / 1_000;
    const brakingTime = seconds - brakingStart;
    const { routeProgressMetres, groundSpeedMetresPerSecond, position, segmentId } = state.aircraft;
    if (seconds < cruiseStart) {
      close(routeProgressMetres, 0.25 * seconds ** 2);
      close(groundSpeedMetresPerSecond, 0.5 * seconds);
      expect(segmentId).toBe('1');
    } else if (seconds < brakingStart) {
      close(routeProgressMetres, 57.76 + 7.6 * (seconds - cruiseStart));
      close(groundSpeedMetresPerSecond, 7.6);
      expect(segmentId).toBe('1');
    } else if (seconds < brakingEnd) {
      close(routeProgressMetres, 100 + 7.6 * brakingTime - 0.375 * brakingTime ** 2);
      close(groundSpeedMetresPerSecond, 7.6 - 0.75 * brakingTime);
      expect(segmentId).toBe('2');
    } else if (seconds < arrival) {
      close(routeProgressMetres, 130.8 + 3.4 * (seconds - brakingEnd));
      expect(groundSpeedMetresPerSecond).toBe(3.4);
      expect(segmentId).toBe('3');
    } else {
      expect(routeProgressMetres).toBe(140.8);
      expect(groundSpeedMetresPerSecond).toBe(0);
      expect(segmentId).toBeNull();
    }
    close(position.x, routeProgressMetres);
  }

  let state = initial;
  for (let tick = 0; tick <= Math.ceil(arrival * 10); tick += 1) {
    expectTrajectory(state);
    state = advanceSimulation(state);
  }
  for (const join of [brakingStart, brakingEnd]) {
    for (const offset of [-0.001, 0.001]) {
      expectTrajectory(advanceSimulation(createSimulation({ ...config, timeStepMs: (join + offset) * 1_000 })));
    }
  }
});

test.each([5e-16, 1e-15])('conserves elapsed time and displacement across joins at acceleration %s', (rate) => {
  const config = {
    ...reference,
    segments: linearSegments([10, 20], [4.1, 4.1]),
    initialSpeedMetresPerSecond: 4,
    accelerationMetresPerSecondSquared: rate,
  };
  const initial = createSimulation(config);
  expect(initial.speedPlan).toHaveLength(2);
  for (const phase of initial.speedPlan!) {
    close(phase.durationMs, 2_500);
    expect(phase.rateMagnitude).toBeLessThanOrEqual(rate);
  }

  let state = initial;
  for (let tick = 1; tick <= 50; tick += 1) {
    const previous = state.aircraft;
    state = advanceSimulation(state);
    const { routeProgressMetres, groundSpeedMetresPerSecond, position, segmentId } = state.aircraft;
    expect(getElapsedTimeMs(state)).toBe(tick * 100);
    close(routeProgressMetres, 0.4 * tick);
    close(routeProgressMetres - previous.routeProgressMetres, 0.4);
    close(position.x, routeProgressMetres);
    expect(segmentId).toBe(tick < 25 ? '1' : tick < 50 ? '2' : null);
    if (segmentId) {
      expect(groundSpeedMetresPerSecond).toBeGreaterThanOrEqual(previous.groundSpeedMetresPerSecond);
      expect(groundSpeedMetresPerSecond).toBeLessThanOrEqual(4 + rate * (tick / 10) + 4 * Number.EPSILON);
    } else {
      expect(groundSpeedMetresPerSecond).toBe(0);
    }
  }
  expect(advanceSimulation(initial, 50)).toStrictEqual(state);
});

test('supports fractional configurable time steps and a triangular profile with custom rates', () => {
  const config = {
    ...reference,
    segments: linearSegments([10, 30], [10, 2]),
    accelerationMetresPerSecondSquared: 1,
    brakingDecelerationMetresPerSecondSquared: 2,
    timeStepMs: 62.5,
  };
  const start = createSimulation(config);
  const peakDistance = 22 / 3;
  close(start.speedPlan![0].endProgressMetres, peakDistance);
  close(start.speedPlan![0].endSpeed, Math.sqrt(2 * peakDistance));
  const next = advanceSimulation(start, 4).aircraft;
  close(next.routeProgressMetres, 0.03125);
  close(next.groundSpeedMetresPerSecond, 0.25);
});

test('replays every tick and gives exactly equal full snapshots across batch partitions through arrival', () => {
  const initial = createSimulation(reference);
  let first = initial;
  let replay = createSimulation(reference);
  const checkpoints = new Map<number, typeof initial>();
  const visited = new Set<string>();
  for (let tick = 1; tick <= 1_500; tick += 1) {
    first = advanceSimulation(first);
    replay = advanceSimulation(replay);
    expect(replay).toStrictEqual(first);
    const segment = sampleRoute(first.route, first.aircraft.routeProgressMetres).segment;
    if (segment) {
      visited.add(segment.id);
      expect(first.aircraft.groundSpeedMetresPerSecond).toBeLessThanOrEqual(segment.speedLimitMetresPerSecond);
    }
    if ([13, 331, 449, 950].includes(tick)) checkpoints.set(tick, first);
  }
  let batch = initial;
  for (const [tick, snapshot] of checkpoints) {
    batch = advanceSimulation(batch, tick - batch.tick);
    expect(batch).toStrictEqual(snapshot);
  }
  expect(visited.size).toBe(5);
  expect(advanceSimulation(batch, 1_500 - batch.tick)).toStrictEqual(first);
  expect(advanceSimulation(initial, 1_500)).toStrictEqual(first);
  expect(first.aircraft).toMatchObject({ position: { x: 800, y: 120 }, groundSpeedMetresPerSecond: 0, segmentId: null });
});

test('copies route input and freezes geometry, plan, cursor and earlier snapshots', () => {
  const startPoint = { x: 0, y: 0 };
  const firstSegment = straight('line', startPoint, { x: 100, y: 0 });
  const segments = [firstSegment];
  const initial = createSimulation({ ...reference, segments });
  const before = structuredClone(initial);
  const next = advanceSimulation(initial);
  startPoint.x = 50;
  segments.pop();
  expect(initial).toStrictEqual(before);
  expect(next.route).toBe(initial.route);
  for (const item of [
    initial, initial.config, initial.route, initial.route.segments, initial.route.segments[0],
    initial.route.segments[0].start, initial.speedPlan, initial.speedPlan![0], next.aircraft,
    next.aircraft.position, next.aircraft.phase,
  ]) {
    expect(Object.isFrozen(item)).toBe(true);
  }
});

test('selects the outgoing segment on an exact tick boundary and crosses another with residual time', () => {
  const config = {
    ...reference,
    segments: linearSegments([10, 20, 30], [4, 4, 4]),
    initialSpeedMetresPerSecond: 4,
  };
  const atJoin = advanceSimulation(createSimulation({ ...config, timeStepMs: 2_500 }));
  expect(atJoin.aircraft).toMatchObject({
    segmentId: '2', routeProgressMetres: 10, position: { x: 10, y: 0 }, groundSpeedMetresPerSecond: 4,
  });
  const across = advanceSimulation(createSimulation({ ...config, timeStepMs: 6_250 }));
  expect(across.aircraft).toMatchObject({
    segmentId: '3', routeProgressMetres: 25, position: { x: 25, y: 0 }, groundSpeedMetresPerSecond: 4,
  });
});
