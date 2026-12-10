import type { AircraftState, Point } from './types';

export function measureWaypointDistances(waypoints: readonly Point[]): readonly number[] {
  const distances = [0];

  for (let index = 1; index < waypoints.length; index += 1) {
    const start = waypoints[index - 1];
    const end = waypoints[index];
    const segmentLength = Math.hypot(end.x - start.x, end.y - start.y);
    const distance = distances[index - 1] + segmentLength;

    if (!Number.isFinite(distance) || (segmentLength > 0 && distance === distances[index - 1])) {
      throw new RangeError('Waypoint distances must be representable along the path.');
    }

    distances.push(distance);
  }

  return Object.freeze(distances);
}

/**
 * Moves forward to an absolute cumulative distance from the path start.
 * Waypoint distances must correspond to this path, and the aircraft cursor
 * must match prior progress on it. The requested distance must not go backward.
 * createSimulation supplies validated, immutable waypoints. Returned positions
 * may reuse those waypoint references.
 */
export function moveAircraft(
  aircraft: AircraftState,
  waypoints: readonly Point[],
  waypointDistancesMetres: readonly number[],
  distanceMetres: number,
): AircraftState {
  let nextWaypointIndex = aircraft.nextWaypointIndex;
  if (nextWaypointIndex === null) {
    return aircraft;
  }

  // One advance can reach several waypoints, including coincident ones.
  while (
    nextWaypointIndex < waypoints.length &&
    distanceMetres >= waypointDistancesMetres[nextWaypointIndex]
  ) {
    nextWaypointIndex += 1;
  }

  if (nextWaypointIndex === waypoints.length) {
    return Object.freeze({ position: waypoints[nextWaypointIndex - 1], nextWaypointIndex: null });
  }

  const start = waypoints[nextWaypointIndex - 1];
  const end = waypoints[nextWaypointIndex];
  const startDistance = waypointDistancesMetres[nextWaypointIndex - 1];
  if (distanceMetres === startDistance) {
    return Object.freeze({ position: start, nextWaypointIndex });
  }

  const segmentLength = waypointDistancesMetres[nextWaypointIndex] - startDistance;
  const fraction = (distanceMetres - startDistance) / segmentLength;
  const position = Object.freeze({
    x: start.x + (end.x - start.x) * fraction,
    y: start.y + (end.y - start.y) * fraction,
  });

  return Object.freeze({ position, nextWaypointIndex });
}
