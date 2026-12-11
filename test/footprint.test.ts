import { expect, test } from 'vitest';
import { referenceHoldingApproach as reference } from '../src/scenarios/holdingApproach';
import { advanceSimulation, createSimulation } from '../src/simulation/engine';
import { getFootprintVertices } from '../src/simulation/footprint';
import { getFootprintClearance, getMinimumRouteClearance } from '../src/simulation/holding';
import type { Point, RouteSegment } from '../src/simulation/types';

const { aircraftDimensions, boundary } = reference.holding;

function expectVertices(headingRadians: number, expected: readonly Point[]) {
  const vertices = getFootprintVertices({ position: { x: 100, y: 200 }, headingRadians }, aircraftDimensions);
  expect(vertices).toHaveLength(4);
  for (const [index, vertex] of vertices.entries()) {
    expect(vertex.x).toBeCloseTo(expected[index].x, 10);
    expect(vertex.y).toBeCloseTo(expected[index].y, 10);
  }
}

test('rotates the physical rectangle around its geometric centre at cardinal headings', () => {
  expectVertices(0, [{ x: 119, y: 218 }, { x: 119, y: 182 }, { x: 81, y: 182 }, { x: 81, y: 218 }]);
  expectVertices(-Math.PI / 2, [
    { x: 118, y: 181 }, { x: 82, y: 181 }, { x: 82, y: 219 }, { x: 118, y: 219 },
  ]);
  expectVertices(Math.PI, [{ x: 81, y: 182 }, { x: 81, y: 218 }, { x: 119, y: 218 }, { x: 119, y: 182 }]);
  expectVertices(Math.PI / 2, [
    { x: 82, y: 219 }, { x: 118, y: 219 }, { x: 118, y: 181 }, { x: 82, y: 181 },
  ]);
});

test('computes the four oblique vertices with distinct length and wingspan', () => {
  const small = 1 / Math.sqrt(2);
  const large = 37 / Math.sqrt(2);
  expectVertices(Math.PI / 4, [
    { x: 100 + small, y: 200 + large }, { x: 100 + large, y: 200 + small },
    { x: 100 - small, y: 200 - large }, { x: 100 - large, y: 200 - small },
  ]);
});

test('retains an immutable copy of configurable dimensions, boundary and clearance', () => {
  const holding = {
    aircraftDimensions: { lengthMetres: 32, wingspanMetres: 28 },
    boundary: { yMetres: 96, approachSide: boundary.approachSide },
    minimumClearanceMetres: 5,
  };
  const state = createSimulation({ ...reference, holding });
  expect(state.config).toHaveProperty('holding', holding);
  holding.aircraftDimensions.lengthMetres = 8;
  holding.aircraftDimensions.wingspanMetres = 4;
  holding.boundary.yMetres = 90;
  holding.minimumClearanceMetres = 1;
  if (!('segments' in state.config) || !state.config.holding) throw new Error('Expected a holding config.');
  const stored = state.config.holding;
  expect(stored).toEqual({
    aircraftDimensions: { lengthMetres: 32, wingspanMetres: 28 }, boundary, minimumClearanceMetres: 5,
  });
  for (const value of [state.config, stored, stored.aircraftDimensions, stored.boundary]) {
    expect(Object.isFrozen(value)).toBe(true);
  }
  expect(getFootprintClearance({ position: { x: 800, y: 120 }, headingRadians: -Math.PI / 2 },
    stored.aircraftDimensions, stored.boundary)).toBe(8);
});

test.each([0, -1, Infinity, NaN, Number.MIN_VALUE])('rejects invalid length or wingspan %s', (invalid) => {
  for (const dimensions of [
    { ...aircraftDimensions, lengthMetres: invalid },
    { ...aircraftDimensions, wingspanMetres: invalid },
  ]) {
    expect(() => createSimulation({ ...reference, holding: { ...reference.holding, aircraftDimensions: dimensions } }))
      .toThrow(/length and wingspan/);
  }
});

test('rejects invalid boundary coordinates and clearance requirements', () => {
  expect(() => createSimulation({ ...reference, holding: {
    ...reference.holding, boundary: { ...boundary, yMetres: Infinity },
  } })).toThrow(/holding boundary/);
  for (const minimumClearanceMetres of [-1, Infinity, NaN]) {
    expect(() => createSimulation({ ...reference, holding: { ...reference.holding, minimumClearanceMetres } }))
      .toThrow(/finite non-negative clearance/);
  }
});

test('reports signed distance from the closest vertex on either approach side', () => {
  const pose = { position: { x: 800, y: 120 }, headingRadians: -Math.PI / 2 };
  expect(Math.min(...getFootprintVertices(pose, aircraftDimensions).map(({ y }) => y))).toBe(101);
  expect(getFootprintClearance(pose, aircraftDimensions, boundary)).toBe(5);
  expect(getFootprintClearance(pose, aircraftDimensions, { ...boundary, approachSide: 'decreasing-y' })).toBe(-43);
  expect(getFootprintClearance({ ...pose, position: { x: 800, y: 114 } }, aircraftDimensions, boundary)).toBe(-1);
});

test('rejects insufficient clearance even when the terminal centre is 21 m from the boundary', () => {
  const segments = [{ id: 'approach', kind: 'straight', start: { x: 800, y: 180 }, end: { x: 800, y: 117 },
    speedLimitMetresPerSecond: 8 }] as const;
  expect(() => createSimulation({ ...reference, segments })).toThrow(/footprint.*clearance/);
});

test.each([
  [Math.PI, Math.PI],
  [0, -Math.PI],
])('finds an interior rotating-corner violation between clear tick poses (start %s, sweep %s)', (start, sweep) => {
  const segments: readonly RouteSegment[] = [{
    id: 'turn', kind: 'arc', centre: { x: 800, y: 145 }, radiusMetres: 30,
    startAngleRadians: start, sweepRadians: sweep, speedLimitMetresPerSecond: 4,
  }];
  const config = { ...reference, segments, initialSpeedMetresPerSecond: 4, timeStepMs: 30_000 };
  const unconstrained = createSimulation({ ...config, holding: undefined });
  const arrived = advanceSimulation(unconstrained);
  for (const pose of [unconstrained.aircraft, arrived.aircraft]) {
    expect(getFootprintClearance(pose, aircraftDimensions, boundary)).toBeCloseTo(30, 10);
  }
  const minimum = 49 - Math.sqrt(48 ** 2 + 19 ** 2);
  expect(getMinimumRouteClearance(unconstrained.route, aircraftDimensions, boundary)).toBeCloseTo(minimum, 10);
  expect(() => createSimulation(config)).toThrow(/footprint.*clearance/);
});

test('finds arc extrema on the side of decreasing y on a sweep through a full revolution', () => {
  const state = createSimulation({
    ...reference, holding: undefined,
    segments: [{
      id: 'turn', kind: 'arc', centre: { x: 800, y: 30 }, radiusMetres: 30,
      startAngleRadians: 1, sweepRadians: -2 * Math.PI, speedLimitMetresPerSecond: 4,
    }],
  });
  const southExtent = 30 + Math.sqrt(48 ** 2 + 19 ** 2);
  expect(getMinimumRouteClearance(state.route, aircraftDimensions, { ...boundary, approachSide: 'decreasing-y' }))
    .toBeCloseTo(96 - southExtent, 10);
});
