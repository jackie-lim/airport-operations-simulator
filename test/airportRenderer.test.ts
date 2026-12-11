// @vitest-environment node

import { expect, test, vi } from 'vitest';
import { createPlaybackController } from '../src/playback/controller';
import { renderAirport, renderHoldingApproach } from '../src/rendering/airportRenderer';
import { referenceHoldingApproach } from '../src/scenarios/holdingApproach';
import { syntheticAirport, type AirportSurface } from '../src/scenarios/syntheticAirport';
import { advanceSimulation, createSimulation } from '../src/simulation/engine';
import type { Point } from '../src/simulation/types';

function canvasContext() {
  return {
    canvas: { width: 960, height: 480 },
    save: vi.fn(), restore: vi.fn(), fillRect: vi.fn(), fill: vi.fn(),
    beginPath: vi.fn(), closePath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(),
    arc: vi.fn(), setLineDash: vi.fn(), stroke: vi.fn(), translate: vi.fn(), rotate: vi.fn(),
  };
}

function contains({ x, y, width, height }: AirportSurface, point: Point): boolean {
  return point.x >= x && point.x <= x + width && point.y >= y && point.y <= y + height;
}

test('routes the aircraft from the stand through overlapping pavement to the runway centreline', () => {
  const { runway, taxiway, stand, simulation } = syntheticAirport;
  const snapshot = createSimulation(simulation);
  const [start, junction, finish] = snapshot.config.waypoints;
  const standTaxiwayOverlap = { x: junction.x, y: stand.y };

  expect(snapshot.config.waypoints).toHaveLength(3);
  expect(snapshot.aircraft.position).toEqual({ x: stand.x + stand.width / 2, y: stand.y + stand.height / 2 });
  expect(start.x).toBe(junction.x);
  expect(junction.x).toBe(taxiway.x + taxiway.width / 2);
  expect(junction.y).toBe(runway.y + runway.height / 2);
  expect(finish.y).toBe(junction.y);
  // Consecutive points lie in the same rectangular surface across each join.
  expect(contains(stand, standTaxiwayOverlap)).toBe(true);
  expect(contains(taxiway, standTaxiwayOverlap)).toBe(true);
  expect(contains(taxiway, junction)).toBe(true);
  expect(contains(runway, junction)).toBe(true);
  expect(contains(runway, finish)).toBe(true);
});

test.each([
  { route: 'original route', repeatDestination: false },
  { route: 'route with a repeated destination', repeatDestination: true },
])('draws immutable snapshots on the $route', ({ repeatDestination }) => {
  const context = canvasContext();
  const { simulation } = syntheticAirport;
  const waypoints = simulation.waypoints;
  const initial = createSimulation(repeatDestination
    ? { ...simulation, waypoints: [...waypoints, waypoints[waypoints.length - 1]] }
    : simulation);
  const taxiing = advanceSimulation(initial, 100);
  const beforeJunction = advanceSimulation(initial, 219);
  const atJunction = advanceSimulation(initial, 220);
  const turning = advanceSimulation(initial, 230);
  const arrived = advanceSimulation(initial, 600);
  const frames = [initial, taxiing, beforeJunction, atJunction, turning, arrived, initial];
  const before = structuredClone(frames);

  for (const snapshot of frames) {
    renderAirport(context as unknown as CanvasRenderingContext2D, syntheticAirport, snapshot);
  }

  // Scale is 864 / 800 px/m. Centred airport bounds start at (48, 88.8).
  expect(context.fillRect).toHaveBeenCalledWith(48, expect.closeTo(88.8), 864, expect.closeTo(51.84));
  expect(context.fillRect).toHaveBeenCalledWith(
    expect.closeTo(549.12), expect.closeTo(114.72), expect.closeTo(34.56), 216,
  );
  expect(context.fillRect).toHaveBeenCalledWith(
    expect.closeTo(523.2), expect.closeTo(313.44), expect.closeTo(86.4), expect.closeTo(77.76),
  );
  const expectedPositions = [
    [566.4, 352.32], [566.4, 244.32], [566.4, 115.8], [566.4, 114.72],
    [555.6, 114.72], [156, 114.72], [566.4, 352.32],
  ];
  expect(context.translate).toHaveBeenCalledTimes(frames.length);
  for (const [index, [x, y]] of expectedPositions.entries()) {
    expect(context.translate).toHaveBeenNthCalledWith(index + 1, expect.closeTo(x), expect.closeTo(y));
  }
  // The heading changes to the runway segment on the exact junction tick.
  expect(context.rotate.mock.calls).toEqual([
    [-Math.PI / 2], [-Math.PI / 2], [-Math.PI / 2], [Math.PI], [Math.PI], [Math.PI], [-Math.PI / 2],
  ]);
  expect(context.moveTo).toHaveBeenCalledWith(expect.closeTo(566.4), expect.closeTo(352.32));
  expect(context.lineTo).toHaveBeenCalledWith(expect.closeTo(566.4), expect.closeTo(114.72));
  expect(context.lineTo).toHaveBeenCalledWith(expect.closeTo(156), expect.closeTo(114.72));
  expect(context.fill).toHaveBeenCalledTimes(frames.length);
  expect(context.save).toHaveBeenCalledTimes(frames.length);
  expect(context.restore).toHaveBeenCalledTimes(frames.length);
  expect(frames).toStrictEqual(before);
});

test('draws arcs in both directions and uses the aircraft’s sampled tangent', () => {
  const context = canvasContext();
  const limit = { speedLimitMetresPerSecond: 4 };
  const initial = createSimulation({
    initialSpeedMetresPerSecond: 4,
    accelerationMetresPerSecondSquared: 0.5,
    brakingDecelerationMetresPerSecondSquared: 0.75,
    timeStepMs: 1_000,
    segments: [
      { ...limit, id: 'cw', kind: 'arc', centre: { x: 430, y: 244 }, radiusMetres: 30,
        startAngleRadians: Math.PI, sweepRadians: Math.PI / 2 },
      { ...limit, id: 'straight', kind: 'straight', start: { x: 430, y: 214 }, end: { x: 470, y: 214 } },
      { ...limit, id: 'ccw', kind: 'arc', centre: { x: 470, y: 184 }, radiusMetres: 30,
        startAngleRadians: Math.PI / 2, sweepRadians: -Math.PI / 2 },
    ],
  });
  const snapshot = advanceSimulation(initial);
  renderAirport(context as unknown as CanvasRenderingContext2D, syntheticAirport, snapshot);
  expect(context.arc.mock.calls).toEqual([
    [expect.any(Number), expect.any(Number), expect.closeTo(32.4), Math.PI, 1.5 * Math.PI, false],
    [expect.any(Number), expect.any(Number), expect.closeTo(32.4), Math.PI / 2, 0, true],
  ]);
  expect(context.rotate).toHaveBeenCalledExactlyOnceWith(snapshot.aircraft.headingRadians);
});

test('draws the reference route and holding boundary with the intermediate pose supplied by playback', () => {
  const context = canvasContext();
  const playback = createPlaybackController(referenceHoldingApproach, {
    maxTicksPerFrame: 500, processingNow: () => 0,
  });
  playback.dispatch('start', 0);
  playback.update(40_025);
  const { snapshot, presentation } = playback;
  expect(snapshot.aircraft.segmentId).toBe('S2');
  expect(presentation.alpha).toBe(0.25);
  expect(presentation.aircraft.headingRadians).not.toBe(snapshot.aircraft.headingRadians);
  renderHoldingApproach(context as unknown as CanvasRenderingContext2D,
    snapshot.route, referenceHoldingApproach.holding.boundary, presentation.aircraft);

  // The 424 m vertical span projects to 384 px. The boundary starts at the upper padding.
  const scale = 384 / 424;
  const left = (960 - 400 * scale) / 2;
  expect(context.fillRect.mock.calls).toEqual([[0, 0, 960, 480]]);
  expect(context.moveTo).toHaveBeenNthCalledWith(1, expect.closeTo(left), 48);
  expect(context.lineTo).toHaveBeenNthCalledWith(1, expect.closeTo(left + 400 * scale), 48);
  expect(context.arc.mock.calls).toEqual([
    [expect.any(Number), expect.any(Number), expect.closeTo(30 * scale), Math.PI, 1.5 * Math.PI, false],
    [expect.any(Number), expect.any(Number), expect.closeTo(30 * scale), Math.PI / 2, 0, true],
  ]);
  const { x, y } = presentation.aircraft.position;
  expect(context.translate).toHaveBeenCalledExactlyOnceWith(
    expect.closeTo(left + (x - 400) * scale),
    expect.closeTo(48 + (y - 96) * scale),
  );
  expect(context.rotate).toHaveBeenCalledExactlyOnceWith(presentation.aircraft.headingRadians);
});
