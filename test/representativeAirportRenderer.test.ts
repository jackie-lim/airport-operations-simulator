// @vitest-environment node

import { describe, expect, test } from 'vitest';
import { fitWorldToCanvas, worldToScreen } from '../src/rendering/coordinates';
import { representativeAirport } from '../src/scenarios/representativeAirport';
import { representativeDeparture } from '../src/scenarios/representativeDeparture';
import { createSimulation } from '../src/simulation/engine';
import { measureRoute } from '../src/simulation/route';
import type { Point } from '../src/simulation/types';
import { recordCanvas } from './recordCanvas';
import { renderer, type PresentationStyle, type RepresentativeScene } from './representativeRenderingContract';

const airportBounds = { min: { x: 0, y: -22.5 }, max: { x: 2600, y: 565 } };
const runwayMin = { x: 0, y: -22.5 };
const terminalMax = { x: 1400, y: 565 };
const initialPose = { position: { x: 1200, y: 400 }, headingRadians: 0 };

test.each([
  { width: 750, height: 600, scale: 0.25, offset: { x: 50, y: 232.1875 },
    runway: { x: 50, y: 226.5625 }, terminal: { x: 400, y: 373.4375 }, airportHeight: 146.875 },
  { width: 3000, height: 335, scale: 0.4, offset: { x: 980, y: 59 },
    runway: { x: 980, y: 50 }, terminal: { x: 1540, y: 285 }, airportHeight: 235 },
])('fits the complete B-R3 extent with uniform scale on a $width × $height viewport',
  ({ width, height, scale, offset, runway, terminal, airportHeight }) => {
    const bounds = renderer.getRepresentativeAirportBounds(representativeAirport);
    expect(bounds).toEqual(airportBounds);
    const transform = fitWorldToCanvas(bounds, width, height, 50);
    expect(transform.scale).toBeCloseTo(scale, 12);
    expect(worldToScreen({ x: 0, y: 0 }, transform)).toEqual({
      x: expect.closeTo(offset.x, 10), y: expect.closeTo(offset.y, 10),
    });
    expect(worldToScreen(runwayMin, transform)).toEqual(runway);
    expect(worldToScreen(terminalMax, transform)).toEqual(terminal);
    const min = worldToScreen(airportBounds.min, transform);
    const max = worldToScreen(airportBounds.max, transform);
    expect(min.x).toBeGreaterThanOrEqual(50);
    expect(min.y).toBeGreaterThanOrEqual(50);
    expect(max.x).toBeLessThanOrEqual(width - 50);
    expect(max.y).toBeLessThanOrEqual(height - 50);
    expect(max.x - min.x).toBeCloseTo(2600 * scale, 10);
    expect(max.y - min.y).toBeCloseTo(airportHeight, 10);
    expect(worldToScreen({ x: 1300, y: 271.25 }, transform)).toEqual({ x: width / 2, y: height / 2 });
  });

test('identifies the checksum-verified B-R3 rings and departure without the specification directory', async () => {
  const { pavementRings, departure } = representativeAirport;
  expect(pavementRings.map((ring) => ring.length)).toEqual([220, 80, 115, 116, 121, 112]);
  // SHA-256 of the supplied GeoJSON coordinates, each ordinate rendered to
  // four decimal places, with commas, semicolons and newlines separating
  // ordinates, points and rings respectively. The closure pairs are included.
  const coordinates = pavementRings.map((ring) =>
    ring.map(([x, y]) => [x.toFixed(4), y.toFixed(4)].join(',')).join(';')).join('\n');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(coordinates));
  expect(Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join(''))
    .toBe('bed5db6d8b32cc35058c63f6a1033f6df2365358ec508fe6d0dd16168ff8749d');
  expect(departure.infrastructureIds).toEqual(['L1', 'P2', 'A', 'E5', 'H5']);
  expect(departure.holdingBoundary).toEqual({ yMetres: 100, approachSide: 'increasing-y' });
});

test('records transformed Canvas paths independently of restored drawing state', () => {
  const { context, strokes, drawingState } = recordCanvas();
  const initial = drawingState();
  context.save();
  context.translate(32, 20);
  context.scale(2, 2);
  context.beginPath();
  context.moveTo(0, 3);
  context.lineTo(4, 3);
  context.arc(4, 0, 3, Math.PI / 2, 0, true);
  context.setLineDash([2, 1]);
  context.stroke();
  context.restore();
  expect(drawingState()).toEqual(initial);
  expect(strokes[0]).toMatchObject({
    dash: [2, 1],
    path: [
      { kind: 'move', point: { x: 32, y: 26 } },
      { kind: 'line', point: { x: 40, y: 26 } },
      { kind: 'arc', centre: { x: 40, y: 20 }, radius: 6, start: Math.PI / 2, end: 0, anticlockwise: true },
    ],
  });
});

// Distinct test colours identify painted features independently of the provisional palette.
const style = Object.freeze({
  terrain: '#111111', pavement: '#222222', runway: '#333333', apron: '#444444', terminal: '#555555',
  runwayMarking: '#666666', taxiwayMarking: '#777777', route: '#888888', aircraft: '#999999',
  aircraftLabel: '#aaaaaa', infrastructureLabel: '#bbbbbb',
} satisfies PresentationStyle);

const snapshot = createSimulation(representativeDeparture);
const defaultScene: RepresentativeScene = {
  airport: representativeAirport,
  route: snapshot.route,
  aircraft: initialPose,
  aircraftDimensions: representativeAirport.aircraftDimensions,
  aircraftLabel: snapshot.aircraft.id,
  transform: { scale: 0.5, offset: { x: 80, y: 64 } },
  style,
};

function paint(overrides: Partial<RepresentativeScene> = {}, canvas = recordCanvas()) {
  const scene = Object.freeze({ ...defaultScene, ...overrides });
  renderer.renderRepresentativeAirport(canvas.context, scene);
  return canvas;
}

function project({ x, y }: Point, { scale, offset } = defaultScene.transform): Point {
  return { x: x * scale + offset.x, y: y * scale + offset.y };
}

type CanvasRecording = ReturnType<typeof recordCanvas>;
type Path = CanvasRecording['fills'][number]['path'];

function polygonRings(path: Path) {
  const rings: Point[][] = [];
  let current: Point[] | undefined;
  for (const command of path) {
    if (command.kind === 'move') {
      current = [command.point];
      rings.push(current);
    } else if (command.kind === 'line') {
      if (current === undefined) throw new Error('Expected an ordered polygon subpath.');
      current.push(command.point);
    } else if (command.kind === 'close') current = undefined;
    else if (command.kind === 'arc') throw new Error('Expected straight polygon edges.');
    // Canvas fill implicitly closes each subpath.
  }
  return rings;
}

function bounds(points: readonly Point[]) {
  return {
    min: { x: Math.min(...points.map(({ x }) => x)), y: Math.min(...points.map(({ y }) => y)) },
    max: { x: Math.max(...points.map(({ x }) => x)), y: Math.max(...points.map(({ y }) => y)) },
  };
}

function signedArea(ring: readonly Point[]) {
  return ring.reduce((twiceArea, { x, y }, index) => {
    const next = ring[(index + 1) % ring.length];
    return twiceArea + x * next.y - y * next.x;
  }, 0) / 2;
}

function lineSegments(strokes: CanvasRecording['strokes']) {
  return strokes.flatMap(({ path, dash }) => path.flatMap((command, index) => {
    const previous = path[index - 1];
    return command.kind === 'line' && (previous?.kind === 'line' || previous?.kind === 'move')
      ? [{ from: previous.point, to: command.point, dashed: dash.some((length) => length > 0) }] : [];
  }));
}

function passesThrough(from: Point, to: Point, point: Point) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared;
  return t >= -1e-8 && t <= 1 + 1e-8
    && Math.hypot(from.x + t * dx - point.x, from.y + t * dy - point.y) < 1e-6;
}

const runwayAccessX = [45, 600, 1300, 2000, 2555];
const commercialStandX = [1060, 1120, 1180, 1240, 1300, 1360];
const remoteStandX = [1890, 1950];

describe('shared Stage 3 drawing contract', () => {
  test('fills the six complete ordered pavement rings with their holes intact', () => {
    const { fills } = paint();
    const pavement = fills.filter(({ colour }) => colour === style.pavement);
    expect(pavement).toHaveLength(1);
    const rings = polygonRings(pavement[0].path);
    expect(rings).toHaveLength(6);
    for (const [i, supplied] of representativeAirport.pavementRings.entries()) {
      const expected = supplied.map(([x, y]) => project({ x, y }));
      // The final supplied pair repeats the start. A closed Canvas subpath can
      // encode that pair without an extra lineTo.
      if (rings[i].length === expected.length - 1) {
        expect(expected.at(-1)).toEqual(expected[0]);
        expected.pop();
      }
      expect(rings[i]).toEqual(expected.map(({ x, y }) => ({
        x: expect.closeTo(x, 9), y: expect.closeTo(y, 9),
      })));
    }
    if (pavement[0].rule !== 'evenodd') {
      expect(pavement[0].rule).toBe('nonzero');
      const exteriorSign = Math.sign(signedArea(rings[0]));
      for (const hole of rings.slice(1)) expect(Math.sign(signedArea(hole))).toBe(-exteriorSign);
    }
  });

  test('paints runway, aprons and terminal at their approved extents, leaving holes unpaved', () => {
    const { fills } = paint();
    const rectangles = [
      { colour: style.runway, min: runwayMin, max: { x: 2600, y: 22.5 } },
      { colour: style.apron, min: { x: 980, y: 360 }, max: { x: 1500, y: 505 } },
      { colour: style.apron, min: { x: 1790, y: 340 }, max: { x: 2000, y: 485 } },
      { colour: style.terminal, min: { x: 1025, y: 505 }, max: terminalMax },
    ];
    for (const colour of [style.runway, style.apron, style.terminal]) {
      const painted = fills.filter((fill) => fill.colour === colour).flatMap((fill) => polygonRings(fill.path));
      const approved = rectangles.filter((rectangle) => rectangle.colour === colour);
      const allowedBounds = approved.map(({ min, max }) => ({ min: project(min), max: project(max) }));
      for (const points of painted) {
        const { min, max } = bounds(points);
        expect(allowedBounds.some((allowed) => min.x >= allowed.min.x && min.y >= allowed.min.y
          && max.x <= allowed.max.x && max.y <= allowed.max.y)).toBe(true);
      }
      for (const target of allowedBounds) {
        const ring = painted.find((points) => {
          const actual = bounds(points);
          return actual.min.x === target.min.x && actual.min.y === target.min.y
            && actual.max.x === target.max.x && actual.max.y === target.max.y;
        });
        expect(ring, `Missing material fill at ${target.min.x}, ${target.min.y}`).toBeDefined();
        // Full rectangular area with the approved bounds. No material polygon
        // may extend into any island, including the hole above AP1 at y < 360.
        expect(Math.abs(signedArea(ring ?? [])))
          .toBeCloseTo((target.max.x - target.min.x) * (target.max.y - target.min.y), 8);
      }
    }
  });

  test('draws the four straights and three signed arcs in the exact active route order', () => {
    const { strokes } = paint();
    const overlay = strokes.filter(({ colour }) => colour === style.route);
    const path = overlay[0]?.path;
    expect(path?.map(({ kind }) => kind)).toEqual(['move', 'line', 'arc', 'line', 'arc', 'line', 'arc', 'line']);
    expect(overlay.every((stroke) => JSON.stringify(stroke.path) === JSON.stringify(path))).toBe(true);
    const curve = (x: number, y: number, start: number, end: number, anticlockwise: boolean) => ({
      kind: 'arc', centre: project({ x, y }), radius: 15,
      start: expect.closeTo(start, 9), end: expect.closeTo(end, 9), anticlockwise,
    });
    expect(path).toEqual([
      { kind: 'move', point: project({ x: 1200, y: 400 }) },
      { kind: 'line', point: project({ x: 1420, y: 400 }) },
      curve(1420, 370, Math.PI / 2, 0, true),
      { kind: 'line', point: project({ x: 1450, y: 290 }) },
      curve(1480, 290, Math.PI, 3 * Math.PI / 2, false),
      { kind: 'line', point: project({ x: 2525, y: 260 }) },
      curve(2525, 230, Math.PI / 2, 0, true),
      { kind: 'line', point: project({ x: 2555, y: 124 }) },
    ]);
  });

  test('marks the runway centre, both thresholds and all taxiway and taxilane centrelines', () => {
    const { strokes, fills, labels } = paint();
    const runwayLines = lineSegments(strokes.filter(({ colour }) => colour === style.runwayMarking));
    expect(runwayLines.some(({ from, to }) => from.y === project({ x: 0, y: 0 }).y && to.y === from.y
      && Math.abs(to.x - from.x) >= 10)).toBe(true);
    const thresholdPoints = [
      ...runwayLines.flatMap(({ from, to }) => [from, to]),
      ...fills.filter(({ colour }) => colour === style.runwayMarking).flatMap(({ path }) => polygonRings(path).flat()),
    ];
    for (const [designator, minX, maxX] of [['09', 0, 100], ['27', 2500, 2600]] as const) {
      const min = project({ x: minX, y: -22.5 });
      const max = project({ x: maxX, y: 22.5 });
      expect(thresholdPoints.some(({ x, y }) => x > min.x && x < max.x && y > min.y && y < max.y
        && y !== project({ x: 0, y: 0 }).y)).toBe(true);
      expect(labels.some(({ text, point }) => text === designator && point.x >= min.x && point.x <= max.x
        && point.y >= min.y && point.y <= max.y)).toBe(true);
    }

    const taxiLines = lineSegments(strokes.filter(({ colour }) => colour === style.taxiwayMarking));
    const probes = [
      [300, 260], [1600, 260], ...runwayAccessX.map((x) => [x, 150]),
      [1020, 320], [1450, 320], [1150, 400], [1830, 320], [1930, 380],
    ];
    for (const [x, y] of probes) {
      expect(taxiLines.some(({ from, to }) => passesThrough(from, to, project({ x, y }))),
        `Missing centreline at ${x}, ${y}`).toBe(true);
    }
  });

  test('places the solid and dashed sides at each of the five y = 100 holding positions', () => {
    const lines = lineSegments(paint().strokes.filter(({ colour }) => colour === style.taxiwayMarking));
    for (const x of runwayAccessX) {
      const hold = project({ x, y: 100 });
      const stripes = lines.filter(({ from, to }) => from.y === to.y
        && Math.abs(hold.y - from.y) <= 4.5
        && Math.abs(hold.x - from.x) <= 4.5 && Math.abs(hold.x - to.x) <= 4.5);
      const approach = stripes.filter(({ from }) => from.y > hold.y);
      const runway = stripes.filter(({ from }) => from.y < hold.y);
      expect(approach.some(({ from, to, dashed }) => !dashed
        && passesThrough(from, to, { x: hold.x, y: from.y })), `Solid approach stripe at x=${x}`).toBe(true);
      expect(approach.every(({ dashed }) => !dashed)).toBe(true);
      // A dash pattern may be expressed in Canvas state or by separate marks with gaps.
      const explicitGaps = runway.some(({ from, to }, i) => runway.some((other, j) =>
        i !== j && other.from.y === from.y
        && Math.max(from.x, to.x) < Math.min(other.from.x, other.to.x)));
      expect(runway.some(({ dashed }) => dashed) || explicitGaps, `Dashed runway stripe at x=${x}`).toBe(true);
      expect(runway.some(({ from, to, dashed }) => !dashed
        && Math.min(from.x, to.x) < hold.x - 3 && Math.max(from.x, to.x) > hold.x + 3)).toBe(false);
    }
    expect(representativeDeparture.holding.boundary.yMetres).toBe(100);
  });

  test('draws all eight stand lead-ins, stop bars and infrastructure identifiers', () => {
    const { strokes, labels } = paint();
    const lines = lineSegments(strokes.filter(({ colour }) => colour === style.taxiwayMarking));
    const stands = [
      ...commercialStandX.map((x, index) => ({ id: `S0${index + 1}`, x, y: 465, laneY: 400 })),
      ...remoteStandX.map((x, index) => ({ id: `R0${index + 1}`, x, y: 445, laneY: 380 })),
    ];
    for (const { id, x, y, laneY } of stands) {
      const leadIn = project({ x, y: (y + laneY) / 2 });
      const stop = project({ x, y });
      expect(lines.some(({ from, to }) => from.x === to.x && passesThrough(from, to, leadIn)),
        `Lead-in for ${id}`).toBe(true);
      expect(lines.some(({ from, to }) => from.y === to.y && Math.abs(from.y - stop.y) <= 10
        && Math.min(from.x, to.x) < stop.x && Math.max(from.x, to.x) > stop.x
        && Math.abs(from.x - to.x) < 20), `Stop bar for ${id}`).toBe(true);
      expect(labels.some(({ text, point }) => text.includes(id) && Math.abs(point.x - stop.x) < 15
        && Math.abs(point.y - stop.y) < 20), `Label for ${id}`).toBe(true);
    }
    const labelledFeatures = [
      { id: 'A', x: 1300, y: 260, dx: 1255 }, { id: 'AP1', x: 1240, y: 432.5, dx: 260 },
      { id: 'AP2', x: 1895, y: 412.5, dx: 105 }, { id: 'P1', x: 1020, y: 330, dx: 35 },
      { id: 'P2', x: 1450, y: 330, dx: 35 }, { id: 'L1', x: 1235, y: 400, dx: 215 },
      { id: 'L2', x: 1895, y: 380, dx: 65 }, { id: 'T1', x: 1212.5, y: 535, dx: 187.5 },
      { id: 'RP1', x: 1830, y: 320, dx: 35 },
      ...runwayAccessX.flatMap((x, i) => [
        { id: `E${i + 1}`, x, y: 130, dx: 35 }, { id: `H${i + 1}`, x, y: 100, dx: 35 },
      ]),
    ];
    for (const { id, x, y, dx } of labelledFeatures) {
      const anchor = project({ x, y });
      expect(labels.some(({ text, point }) => text.split(/[^A-Za-z0-9]+/).includes(id)
        && Math.abs(point.x - anchor.x) <= dx * 0.5 + 8 && Math.abs(point.y - anchor.y) <= 40),
      `Infrastructure label for ${id}`).toBe(true);
    }
  });

  test('places the taxiway A label clear of connector centrelines at the initial fit', () => {
    const { parallelTaxiway, runwayAccesses, passengerConnections, remoteAccess,
      nominalTaxiwayWidthMetres } = representativeAirport;
    const transform = fitWorldToCanvas(airportBounds, 960, 320, 32);
    const { labels } = paint({ transform });
    const anchor = labels.find(({ text }) => text === parallelTaxiway.id)?.point;
    if (!anchor) throw new Error('Missing taxiway A label');

    const start = project(parallelTaxiway.start, transform);
    const end = project(parallelTaxiway.end, transform);
    expect(anchor.x).toBeGreaterThan(start.x);
    expect(anchor.x).toBeLessThan(end.x);
    expect(Math.abs(anchor.y - start.y)).toBeLessThanOrEqual(40);

    const junctions = [
      ...runwayAccesses.map(({ id, end }) => ({ id, point: end })),
      ...[...passengerConnections, remoteAccess].map(({ id, start }) => ({ id, point: start })),
    ];
    for (const { id, point } of junctions) {
      const junction = project(point, transform);
      expect(Math.abs(anchor.x - junction.x), `Taxiway A label clearance from ${id}`)
        .toBeGreaterThan(nominalTaxiwayWidthMetres * transform.scale / 2);
    }
  });

  test.each([
    { scale: 0.25, length: 9.3925, wingspan: 8.95, pose: initialPose },
    { scale: 0.5, length: 18.785, wingspan: 17.90, pose: initialPose },
    { scale: 1, length: 37.57, wingspan: 35.80,
      pose: { position: { x: 2555, y: 124 }, headingRadians: -Math.PI / 2 } },
    { scale: 2, length: 75.14, wingspan: 71.60,
      pose: { position: { x: 1420 + 15 * Math.SQRT2, y: 370 + 15 * Math.SQRT2 }, headingRadians: -Math.PI / 4 } },
  ])('fills one centred world-sized aircraft at $scale px/m and heading $pose.headingRadians',
    ({ scale, length, wingspan, pose }) => {
      const transform = { scale, offset: { x: 27, y: 63 } };
      const { fills, labels } = paint({ aircraft: pose, transform });
      const bodies = fills.filter(({ colour }) => colour === style.aircraft).flatMap(({ path }) => polygonRings(path));
      expect(bodies).toHaveLength(1);
      const { x, y } = project(pose.position, transform);
      const c = Math.cos(pose.headingRadians);
      const s = Math.sin(pose.headingRadians);
      // Resolve the filled outline along the actual longitudinal and lateral
      // axes. Raw axis-aligned pixel extents would be wrong on the curve.
      const local = bodies[0].map((p) => ({ x: (p.x - x) * c + (p.y - y) * s, y: -(p.x - x) * s + (p.y - y) * c }));
      const { min, max } = bounds(local);
      expect(min.x).toBeCloseTo(-length / 2, 8);
      expect(max.x).toBeCloseTo(length / 2, 8);
      expect(min.y).toBeCloseTo(-wingspan / 2, 8);
      expect(max.y).toBeCloseTo(wingspan / 2, 8);
      expect((max.x - min.x) / (max.y - min.y)).toBeCloseTo(37.57 / 35.80, 10);
      expect(local.some((p) => Math.abs(p.x - length / 2) < 1e-8 && Math.abs(p.y) < 1e-8)).toBe(true);
      // Bounds alone cannot distinguish north from south. Compare the oriented
      // vertices with the same outline facing east at this scale.
      if (pose.headingRadians !== 0) {
        const east = paint({ aircraft: { position: pose.position, headingRadians: 0 }, transform });
        const eastFill = east.fills.find(({ colour }) => colour === style.aircraft);
        const eastOutline = polygonRings(eastFill?.path ?? []).flat();
        expect(local).toHaveLength(eastOutline.length);
        for (const point of local) {
          expect(eastOutline.some((p) =>
            Math.hypot(p.x - x - point.x, p.y - y - point.y) < 1e-8)).toBe(true);
        }
      }
      const id = labels.filter(({ text }) => text === defaultScene.aircraftLabel);
      expect(id).toHaveLength(1);
      expect(id[0].angle).toBeCloseTo(0, 9);
      expect(Math.hypot(id[0].point.x - x, id[0].point.y - y)).toBeLessThan(length + 50);
    });

  test('uses the supplied pavement, measured route and dimensions through the same transform', () => {
    // Translate only the supplied rings in this probe. Production geometry stays unchanged.
    const airport = {
      ...representativeAirport,
      pavementRings: representativeAirport.pavementRings.map((ring) =>
        ring.map(([x, y]) => [x + 12, y + 8] as const)),
    };
    const route = measureRoute([{
      id: 'probe', kind: 'straight', start: { x: 1200, y: 400 }, end: { x: 1240, y: 400 },
      speedLimitMetresPerSecond: 8,
    }]);
    const { fills, strokes } = paint({ airport, route, aircraftDimensions: { lengthMetres: 42, wingspanMetres: 30 } });
    const pavement = fills.find(({ colour }) => colour === style.pavement);
    expect(pavement?.path[0]).toEqual({ kind: 'move', point: { x: 104, y: 79.25 } });
    expect(strokes.find(({ colour }) => colour === style.route)?.path).toEqual([
      { kind: 'move', point: { x: 680, y: 264 } }, { kind: 'line', point: { x: 700, y: 264 } },
    ]);
    const body = fills.find(({ colour }) => colour === style.aircraft);
    expect(bounds(polygonRings(body?.path ?? []).flat())).toEqual({
      min: { x: 669.5, y: 256.5 }, max: { x: 690.5, y: 271.5 },
    });
  });

  test('keeps the aircraft identification text at a screen-space size', () => {
    const sizeAt = (scale: number) => {
      const { labels } = paint({ transform: { scale, offset: { x: 27, y: 63 } } });
      const label = labels.find(({ text }) => text === defaultScene.aircraftLabel);
      expect(label).toBeDefined();
      return Number(label?.font.match(/(\d+(?:\.\d+)?)px/)?.[1]) * (label?.scale ?? 0);
    };
    const small = sizeAt(0.25);
    expect(small).toBeGreaterThan(0);
    expect(sizeAt(1)).toBeCloseTo(small, 8);
  });

  test('reuses the same geometry across palette changes and preserves inputs and drawing state', () => {
    const canvas = recordCanvas();
    canvas.context.fillStyle = '#ffbb11';
    canvas.context.strokeStyle = '#113355';
    canvas.context.setLineDash([1, 7]);
    canvas.context.lineWidth = 11;
    canvas.context.lineCap = 'square';
    canvas.context.lineJoin = 'bevel';
    canvas.context.font = '15px serif';
    canvas.context.textAlign = 'right';
    canvas.context.textBaseline = 'alphabetic';
    canvas.context.globalAlpha = 0.9;
    canvas.context.globalCompositeOperation = 'multiply';
    canvas.context.setTransform(2, 0, 0, 2, 12, 34);
    const incomingState = canvas.drawingState();
    const before = structuredClone({ scene: defaultScene, snapshot });
    paint({}, canvas);
    const clean = paint();
    expect(canvas.fills).toEqual(clean.fills);
    expect(canvas.strokes).toEqual(clean.strokes);
    expect(canvas.labels).toEqual(clean.labels);
    expect(canvas.drawingState()).toEqual(incomingState);
    const changed = paint({
      style: { ...style, pavement: '#001122', route: '#002233', aircraft: '#003344' },
    }, canvas);
    expect(canvas.drawingState()).toEqual(incomingState);
    expect({ scene: defaultScene, snapshot }).toEqual(before);
    for (const [oldColour, newColour, marks] of [
      [style.pavement, '#001122', changed.fills],
      [style.route, '#002233', changed.strokes],
      [style.aircraft, '#003344', changed.fills],
    ] as const) {
      const first = marks.filter(({ colour }) => colour === oldColour);
      const second = marks.filter(({ colour }) => colour === newColour);
      expect(first.length).toBeGreaterThan(0);
      expect(second).toEqual(first.map((mark) => ({ ...mark, colour: newColour })));
    }
  });
});
