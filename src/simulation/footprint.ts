import type { AircraftDimensions, AircraftPose, Point } from './types';

// Local x runs along the fuselage and local y runs across it.
export function getFootprintOffsets({ lengthMetres, wingspanMetres }: AircraftDimensions): readonly Point[] {
  if (!Number.isFinite(lengthMetres) || !Number.isFinite(wingspanMetres) ||
      lengthMetres / 2 <= 0 || wingspanMetres / 2 <= 0) {
    throw new RangeError('Aircraft length and wingspan must have finite positive half-extents.');
  }
  const halfLength = lengthMetres / 2;
  const halfSpan = wingspanMetres / 2;
  return [
    { x: halfLength, y: halfSpan },
    { x: halfLength, y: -halfSpan },
    { x: -halfLength, y: -halfSpan },
    { x: -halfLength, y: halfSpan },
  ];
}

export function getFootprintVertices(
  { position, headingRadians }: AircraftPose, dimensions: AircraftDimensions,
): readonly Point[] {
  const cos = Math.cos(headingRadians);
  const sin = Math.sin(headingRadians);
  return getFootprintOffsets(dimensions).map(({ x, y }) => {
    const vertex = {
      x: position.x + (x * cos - y * sin),
      y: position.y + (x * sin + y * cos),
    };
    if (!Number.isFinite(vertex.x) || !Number.isFinite(vertex.y)) {
      throw new RangeError('Footprint vertices must have finite coordinates.');
    }
    return vertex;
  });
}
