import { expect, test } from 'vitest';

import { representativeAirport as airport } from '../src/scenarios/representativeAirport';
import { getFootprintVertices } from '../src/simulation/footprint';
import { measureRoute, sampleRoute } from '../src/simulation/route';
import type { AircraftPose, Point, RouteSegment } from '../src/simulation/types';

const maximumSpacingMetres = 0.25;
const positionToleranceMetres = 1e-6;
const angleToleranceRadians = 1e-9;
const route = measureRoute(airport.departure.segments);
const { aircraftDimensions } = airport;
const [exterior, ...holes] = airport.pavementRings;

function referenceSegment(segment: RouteSegment) {
  if (segment.kind === 'straight') {
    const { start, end } = segment;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    return {
      length,
      poseAt: (fraction: number): AircraftPose => ({
        position: { x: start.x + dx * fraction, y: start.y + dy * fraction },
        headingRadians: Math.atan2(dy, dx),
      }),
    };
  }
  const { centre, radiusMetres, startAngleRadians, sweepRadians } = segment;
  const direction = Math.sign(sweepRadians);
  return {
    length: radiusMetres * Math.abs(sweepRadians),
    poseAt: (fraction: number): AircraftPose => {
      const angle = startAngleRadians + fraction * sweepRadians;
      const x = Math.cos(angle);
      const y = Math.sin(angle);
      return {
        position: { x: centre.x + radiusMetres * x, y: centre.y + radiusMetres * y },
        headingRadians: Math.atan2(direction * x, -direction * y),
      };
    },
  };
}

const referenceSegments = airport.departure.segments.map(referenceSegment);

function* routeSamples() {
  let startProgress = 0;
  for (const [index, { length, poseAt }] of referenceSegments.entries()) {
    const intervals = Math.ceil(length / maximumSpacingMetres);
    // Include both ends for every segment, so each join has one sample per tangent.
    for (let step = 0; step <= intervals; step += 1) {
      const fraction = step / intervals;
      yield { index, progress: startProgress + length * fraction, pose: poseAt(fraction) };
    }
    startProgress += length;
  }
}

function insideRing({ x, y }: Point, ring: typeof exterior): boolean {
  let inside = false;
  for (let i = 1; i < ring.length; i += 1) {
    const [x0, y0] = ring[i - 1];
    const [x1, y1] = ring[i];
    if ((y0 > y) !== (y1 > y) && x < x0 + (y - y0) * (x1 - x0) / (y1 - y0)) {
      inside = !inside;
    }
  }
  return inside;
}

function onPavement(point: Point) {
  return insideRing(point, exterior) && !holes.some(ring => insideRing(point, ring));
}

function poseErrors(actual: AircraftPose, expected: AircraftPose) {
  const turn = actual.headingRadians - expected.headingRadians;
  return {
    position: Math.hypot(actual.position.x - expected.position.x, actual.position.y - expected.position.y),
    heading: Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))),
  };
}

test('matches all seven segments and joins continuously in position and tangent', () => {
  expect(route.segments.map(({ id }) => id)).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7']);
  const lengths = [220, 15 * Math.PI, 80, 15 * Math.PI, 1045, 15 * Math.PI, 106];
  for (const [index, { length, poseAt }] of referenceSegments.entries()) {
    const measured = route.segments[index];
    expect(length).toBeCloseTo(lengths[index], 9);
    expect(measured.lengthMetres).toBeCloseTo(lengths[index], 9);
    const next = referenceSegments[index + 1];
    if (next) {
      const errors = poseErrors(poseAt(1), next.poseAt(0));
      expect(errors.position, `position after ${measured.id}`).toBeLessThanOrEqual(positionToleranceMetres);
      expect(errors.heading, `tangent after ${measured.id}`).toBeLessThanOrEqual(angleToleranceRadians);
    }
  }
});

test('samples the B-R3 centreline at no more than 0.25 m and excludes all five pavement holes', () => {
  // Stage 1 checks the digested GeoJSON coordinates. These known grass points
  // exercise each exclusion even though the active route avoids all the holes.
  expect(holes).toHaveLength(5);
  for (const point of [
    { x: 1200, y: 320 }, { x: 2200, y: 100 }, { x: 1600, y: 100 }, { x: 300, y: 100 }, { x: 900, y: 100 },
  ]) {
    expect(insideRing(point, exterior)).toBe(true);
    expect(onPavement(point)).toBe(false);
  }
  expect(onPavement({ x: 1200, y: -30 })).toBe(false);
  let previousProgress = 0;
  let maxSpacing = 0;
  for (const { index, progress, pose } of routeSamples()) {
    const segment = route.segments[index];
    maxSpacing = Math.max(maxSpacing, progress - previousProgress);
    previousProgress = progress;
    // Clamp any cumulative length roundoff at the terminal point.
    const measuredProgress = Math.min(progress, route.lengthMetres);
    const actual = sampleRoute(route, measuredProgress);
    const errors = poseErrors(actual, pose);
    const location = `${segment.id} at ${progress.toFixed(3)} m along route`;
    expect(errors.position, location).toBeLessThanOrEqual(positionToleranceMetres);
    expect(errors.heading, location).toBeLessThanOrEqual(angleToleranceRadians);
    expect(onPavement(pose.position), location).toBe(true);
    expect(onPavement(actual.position), location).toBe(true);
  }
  expect(previousProgress).toBeCloseTo(1592.3716694115408, 9);
  expect(maxSpacing).toBeLessThanOrEqual(maximumSpacingMetres + 1e-12);
});

function rectangle(min: Point, max: Point): readonly Point[] {
  return [min, { x: max.x, y: min.y }, max, { x: min.x, y: max.y }];
}

function centredRectangle({ x, y }: Point, halfWidth: number, halfHeight: number) {
  return rectangle({ x: x - halfWidth, y: y - halfHeight }, { x: x + halfWidth, y: y + halfHeight });
}

function isSeparatedOnEdge(start: Point, end: Point, a: readonly Point[], b: readonly Point[]) {
  const normalX = start.y - end.y;
  const normalY = end.x - start.x;
  const project = (p: Point) => p.x * normalX + p.y * normalY;
  const first = a.map(project);
  const second = b.map(project);
  return Math.max(...first) < Math.min(...second) || Math.max(...second) < Math.min(...first);
}

function pointToEdgeDistance(point: Point, start: Point, end: Point) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const projection = ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx ** 2 + dy ** 2);
  const fraction = Math.max(0, Math.min(1, projection));
  return Math.hypot(point.x - (start.x + fraction * dx), point.y - (start.y + fraction * dy));
}

function rectangleGap(a: readonly Point[], b: readonly Point[]) {
  // The first two edges of each rectangle give its two independent normals.
  const separated = [a, b].some(vertices =>
    isSeparatedOnEdge(vertices[0], vertices[1], a, b) || isSeparatedOnEdge(vertices[1], vertices[2], a, b));
  if (!separated) return 0;

  // For disjoint rectangles the closest pair includes a vertex of either rectangle.
  let gap = Infinity;
  for (const [vertices, edges] of [[a, b], [b, a]]) {
    for (const vertex of vertices) {
      for (const [index, start] of edges.entries()) {
        gap = Math.min(gap, pointToEdgeDistance(vertex, start, edges[(index + 1) % edges.length]));
      }
    }
  }
  return gap;
}

test('checks sampled rectangular footprint clearance from T1 and all eight hypothetical stand obstacles', () => {
  const halfLength = aircraftDimensions.lengthMetres / 2;
  const halfSpan = aircraftDimensions.wingspanMetres / 2;
  const { terminal, commercialStands, remoteStands } = airport;
  const terminalVertices = rectangle(terminal.min, terminal.max);
  // Specification §4.1 gives south-facing commercial stands. Assume a
  // centred rectangle of the reference aircraft dimensions as in §7.
  const commercial = commercialStands.map(({ id, position, headingRadians }) => {
    expect(headingRadians, id).toBe(Math.PI / 2);
    return { id, vertices: centredRectangle(position, halfSpan, halfLength) };
  });
  // The historical checks give no remote heading. Each square encloses the
  // same centred aircraft rectangle at every heading by its half-diagonal.
  const halfDiagonal = Math.hypot(halfLength, halfSpan);
  const remote = remoteStands.map(({ id, position }) => ({
    id, vertices: centredRectangle(position, halfDiagonal, halfDiagonal),
  }));
  let terminalGap = Infinity;
  let parkedGap = Infinity;
  let remoteEnvelopeGap = Infinity;
  for (const { pose, progress } of routeSamples()) {
    const active = getFootprintVertices(pose, aircraftDimensions);
    terminalGap = Math.min(terminalGap, rectangleGap(active, terminalVertices));
    for (const { id, vertices } of commercial) {
      const gap = rectangleGap(active, vertices);
      if (gap <= 0) throw new Error(`Sample at ${progress} m intersects the hypothetical footprint at ${id}.`);
      parkedGap = Math.min(parkedGap, gap);
    }
    for (const { id, vertices } of remote) {
      const gap = rectangleGap(active, vertices);
      if (gap <= 0) throw new Error(`Sample at ${progress} m intersects the heading envelope at ${id}.`);
      remoteEnvelopeGap = Math.min(remoteEnvelopeGap, gap);
    }
  }
  // These are sampled design results. Positive sampled gaps establish
  // separation at the sampled poses. Continuous swept clearance is unverified.
  expect(terminalGap).toBeCloseTo(85.02186637577194, 5);
  expect(parkedGap).toBeCloseTo(28.315, 6);
  expect(remoteEnvelopeGap).toBeGreaterThan(0);
});
