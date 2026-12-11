import type { Point, RouteSegment } from './types';

const POSITION_TOLERANCE_METRES = 1e-9;
const HEADING_TOLERANCE_RADIANS = 1e-10;
const FULL_TURN = 2 * Math.PI;

export type MeasuredSegment = RouteSegment & {
  readonly start: Point;
  readonly end: Point;
  readonly lengthMetres: number;
  readonly startProgressMetres: number;
  readonly endProgressMetres: number;
  readonly nextWaypointIndex: number;
};

export interface MeasuredRoute {
  readonly segments: readonly MeasuredSegment[];
  readonly lengthMetres: number;
  readonly origin: Point;
  readonly destination: Point;
}

function copyPoint(point: Point): Point {
  const x = point?.x;
  const y = point?.y;
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new RangeError('Waypoints and segment coordinates must have finite coordinates.');
  }
  return Object.freeze({ x, y });
}

function signedAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function onCircle(centre: Point, radius: number, angle: number): Point {
  return Object.freeze({
    x: centre.x + radius * Math.cos(angle),
    y: centre.y + radius * Math.sin(angle),
  });
}

function measureSegment(
  segment: RouteSegment, startProgressMetres: number, nextWaypointIndex: number,
): MeasuredSegment {
  let geometry = segment;
  let start: Point;
  let end: Point;
  let lengthMetres: number;
  if (segment.kind === 'straight') {
    ({ start, end } = segment);
    lengthMetres = Math.hypot(end.x - start.x, end.y - start.y);
  } else {
    const { centre, radiusMetres, sweepRadians } = segment;
    const startAngleRadians = signedAngle(segment.startAngleRadians);
    const endAngle = startAngleRadians + sweepRadians;
    const sweep = Math.abs(sweepRadians);
    if (!Number.isFinite(segment.startAngleRadians) || !Number.isFinite(sweepRadians) ||
        !Number.isFinite(radiusMetres) || radiusMetres <= 0 ||
        !(sweep > 0 && sweep <= FULL_TURN) || endAngle === startAngleRadians ||
        !Number.isFinite(Math.abs(centre.x) + radiusMetres) ||
        !Number.isFinite(Math.abs(centre.y) + radiusMetres) ||
        Math.abs(centre.x) + radiusMetres === Math.abs(centre.x) ||
        Math.abs(centre.y) + radiusMetres === Math.abs(centre.y)) {
      throw new RangeError('Arc parameters must describe a representable circle and signed sweep.');
    }
    geometry = { ...segment, startAngleRadians };
    start = onCircle(centre, radiusMetres, startAngleRadians);
    end = sweep === FULL_TURN ? start : onCircle(centre, radiusMetres, endAngle);
    if (sweep <= Math.PI && start.x === end.x && start.y === end.y) {
      throw new RangeError('Arc endpoints must be distinguishable at this coordinate scale.');
    }
    lengthMetres = radiusMetres * sweep;
  }
  const endProgressMetres = startProgressMetres + lengthMetres;
  if (!Number.isFinite(endProgressMetres) || endProgressMetres <= startProgressMetres) {
    throw new RangeError('Waypoint distances and segment lengths must be positive and representable along the path.');
  }

  return Object.freeze({
    ...geometry, start, end, lengthMetres, startProgressMetres, endProgressMetres, nextWaypointIndex,
  });
}

export function measureRoute(input: readonly RouteSegment[]): MeasuredRoute {
  if (!Array.isArray(input) || input.length === 0) {
    throw new RangeError('A route must contain at least one segment.');
  }
  const segments: MeasuredSegment[] = [];
  const ids = new Set<string>();
  let lengthMetres = 0;
  for (const segment of input) {
    const id = segment?.id;
    const speedLimitMetresPerSecond = segment?.speedLimitMetresPerSecond;
    if (typeof id !== 'string' || !id.trim() || ids.has(id) ||
        !Number.isFinite(speedLimitMetresPerSecond) || speedLimitMetresPerSecond <= 0) {
      throw new RangeError('Each segment needs a unique nonempty identifier and a finite positive speed limit.');
    }
    ids.add(id);
    let geometry: RouteSegment;
    switch (segment.kind) {
      case 'straight':
        geometry = {
          id, kind: 'straight', speedLimitMetresPerSecond,
          start: copyPoint(segment.start), end: copyPoint(segment.end),
        };
        break;
      case 'arc':
        geometry = {
          id, kind: 'arc', speedLimitMetresPerSecond, centre: copyPoint(segment.centre),
          radiusMetres: segment.radiusMetres, startAngleRadians: segment.startAngleRadians,
          sweepRadians: segment.sweepRadians,
        };
        break;
      default:
        throw new RangeError('Unsupported route segment geometry.');
    }
    const measured = measureSegment(geometry, lengthMetres, segments.length + 1);
    const previous = segments.at(-1);
    if (previous) {
      if (Math.hypot(previous.end.x - measured.start.x, previous.end.y - measured.start.y) >
          POSITION_TOLERANCE_METRES) {
        throw new RangeError('Route segments must have connected endpoints.');
      }
      const turn = getSegmentHeading(previous, 1) - getSegmentHeading(measured, 0);
      if (Math.abs(signedAngle(turn)) > HEADING_TOLERANCE_RADIANS) {
        throw new RangeError('Route segments must have continuous tangents.');
      }
    }
    segments.push(measured);
    lengthMetres = measured.endProgressMetres;
  }
  return Object.freeze({
    segments: Object.freeze(segments), lengthMetres,
    origin: segments[0].start, destination: segments[segments.length - 1].end,
  });
}

// The transitional waypoint fixture keeps its original indices and may turn at a corner.
export function adaptWaypoints(input: readonly Point[]) {
  if (!Array.isArray(input) || input.length === 0) {
    throw new RangeError('Path must contain at least one waypoint.');
  }
  const waypoints = Object.freeze(Array.from(input, copyPoint));
  const segments: MeasuredSegment[] = [];
  const distances = [0];
  let lengthMetres = 0;
  for (let index = 1; index < waypoints.length; index += 1) {
    const start = waypoints[index - 1];
    const end = waypoints[index];
    if (start.x !== end.x || start.y !== end.y) {
      const segment = measureSegment({
        id: `waypoint-${index}`, kind: 'straight', start, end, speedLimitMetresPerSecond: Infinity,
      }, lengthMetres, index);
      segments.push(segment);
      lengthMetres = segment.endProgressMetres;
    }
    distances.push(lengthMetres);
  }
  const route: MeasuredRoute = Object.freeze({
    segments: Object.freeze(segments), lengthMetres, origin: waypoints[0], destination: waypoints[waypoints.length - 1],
  });
  return { route, waypoints, waypointDistancesMetres: Object.freeze(distances) };
}

export function getSegmentHeading(segment: MeasuredSegment, fraction: number): number {
  return segment.kind === 'straight'
    ? Math.atan2(segment.end.y - segment.start.y, segment.end.x - segment.start.x)
    : signedAngle(segment.startAngleRadians + segment.sweepRadians * fraction +
      Math.sign(segment.sweepRadians) * Math.PI / 2);
}

export function sampleRoute(route: MeasuredRoute, progressMetres: number) {
  if (!Number.isFinite(progressMetres) || progressMetres < 0 || progressMetres > route.lengthMetres) {
    throw new RangeError('Route progress must be within the measured route.');
  }
  const segment = route.segments.find(({ endProgressMetres }) => progressMetres < endProgressMetres);
  if (!segment) {
    const last = route.segments.at(-1);
    return { position: route.destination, headingRadians: last ? getSegmentHeading(last, 1) : 0, segment: null };
  }
  const fraction = (progressMetres - segment.startProgressMetres) /
    (segment.endProgressMetres - segment.startProgressMetres);
  const position = fraction === 0
    ? (progressMetres === 0 ? route.origin : segment.start)
    : segment.kind === 'straight'
    ? Object.freeze({
      x: segment.start.x + (segment.end.x - segment.start.x) * fraction,
      y: segment.start.y + (segment.end.y - segment.start.y) * fraction,
    })
    : onCircle(segment.centre, segment.radiusMetres, segment.startAngleRadians + segment.sweepRadians * fraction);
  return { position, headingRadians: getSegmentHeading(segment, fraction), segment };
}
