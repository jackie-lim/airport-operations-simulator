import { getFootprintOffsets, getFootprintVertices } from './footprint';
import { getSegmentHeading, type MeasuredRoute } from './route';
import type { AircraftDimensions, AircraftPose, HoldingBoundary, HoldingConfig } from './types';

function approachSign({ yMetres, approachSide }: HoldingBoundary): 1 | -1 {
  if (!Number.isFinite(yMetres) || (approachSide !== 'increasing-y' && approachSide !== 'decreasing-y')) {
    throw new RangeError('A holding boundary requires a finite y coordinate and a permitted approach side.');
  }
  return approachSide === 'increasing-y' ? 1 : -1;
}

export function getFootprintClearance(
  pose: AircraftPose, dimensions: AircraftDimensions, boundary: HoldingBoundary,
): number {
  const side = approachSign(boundary);
  return Math.min(...getFootprintVertices(pose, dimensions).map(({ y }) => side * (y - boundary.yMetres)));
}

export function getMinimumRouteClearance(
  route: MeasuredRoute, dimensions: AircraftDimensions, boundary: HoldingBoundary,
): number {
  const side = approachSign(boundary);
  const offsets = getFootprintOffsets(dimensions);
  let minimum = Infinity;
  for (const segment of route.segments) {
    // Straight vertices translate linearly, so their extremes occur at an endpoint.
    minimum = Math.min(minimum,
      getFootprintClearance({ position: segment.start, headingRadians: getSegmentHeading(segment, 0) }, dimensions, boundary),
      getFootprintClearance({ position: segment.end, headingRadians: getSegmentHeading(segment, 1) }, dimensions, boundary),
    );
    if (segment.kind === 'arc') {
      const { centre, radiusMetres, startAngleRadians, sweepRadians } = segment;
      const endAngle = startAngleRadians + sweepRadians;
      const lower = Math.min(startAngleRadians, endAngle);
      const upper = Math.max(startAngleRadians, endAngle);
      const direction = Math.sign(sweepRadians);
      const fullTurn = 2 * Math.PI;
      for (const { x, y } of offsets) {
        // A tangent-aligned corner has radial offset -direction * y
        // and tangential offset direction * x in the increasing-angle basis.
        const sinCoefficient = side * (radiusMetres - direction * y);
        const cosCoefficient = side * direction * x;
        const amplitude = Math.hypot(sinCoefficient, cosCoefficient);
        if (!Number.isFinite(amplitude)) {
          throw new RangeError('An arc footprint exceeds the numerical range of the holding geometry.');
        }
        const minimumAngle = Math.atan2(-sinCoefficient, -cosCoefficient);
        const firstMinimum = minimumAngle + Math.ceil((lower - minimumAngle) / fullTurn) * fullTurn;
        if (firstMinimum <= upper) {
          minimum = Math.min(minimum, side * (centre.y - boundary.yMetres) - amplitude);
        }
      }
    }
  }
  return minimum;
}

export function validateHoldingRoute(route: MeasuredRoute, input: HoldingConfig): HoldingConfig {
  if (!input?.aircraftDimensions || !input.boundary ||
      !Number.isFinite(input.minimumClearanceMetres) || input.minimumClearanceMetres < 0) {
    throw new RangeError('Holding requires aircraft dimensions, a boundary and finite non-negative clearance.');
  }
  const { lengthMetres, wingspanMetres } = input.aircraftDimensions;
  const { yMetres, approachSide } = input.boundary;
  const aircraftDimensions = Object.freeze({ lengthMetres, wingspanMetres });
  const boundary = Object.freeze({ yMetres, approachSide });
  const { minimumClearanceMetres } = input;
  const clearance = getMinimumRouteClearance(route, aircraftDimensions, boundary);
  if (!Number.isFinite(clearance) || clearance < minimumClearanceMetres) {
    throw new RangeError('The aircraft footprint cannot maintain the required holding boundary clearance.');
  }
  return Object.freeze({ aircraftDimensions, boundary, minimumClearanceMetres });
}
