import { calculateKinematicStep } from './kinematics';
import type { AircraftState, Point, SimulationState } from './types';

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

function getHeadingRadians(start: Point, end: Point): number {
  return Math.atan2(end.y - start.y, end.x - start.x);
}

export function createAircraft(
  waypoints: readonly Point[],
  waypointDistancesMetres: readonly number[],
  initialSpeedMetresPerSecond: number,
): AircraftState {
  const firstTargetIndex = waypointDistancesMetres.findIndex((distance) => distance > 0);
  const hasRouteToTravel = firstTargetIndex !== -1;
  return Object.freeze({
    id: 'aircraft-1',
    position: hasRouteToTravel ? waypoints[0] : waypoints[waypoints.length - 1],
    headingRadians: hasRouteToTravel
      ? getHeadingRadians(waypoints[firstTargetIndex - 1], waypoints[firstTargetIndex])
      : 0,
    groundSpeedMetresPerSecond: hasRouteToTravel ? Math.max(0, initialSpeedMetresPerSecond) : 0,
    routeProgressMetres: 0,
    nextWaypointIndex: hasRouteToTravel ? firstTargetIndex : null,
  });
}

// Advance one fixed tick on the validated, immutable waypoint route.
export function moveAircraft(
  aircraft: AircraftState,
  config: SimulationState['config'],
  waypointDistancesMetres: readonly number[],
): AircraftState {
  let nextWaypointIndex = aircraft.nextWaypointIndex;
  if (nextWaypointIndex === null) {
    return aircraft;
  }

  const { waypoints } = config;
  const { speedMetresPerSecond, distanceMetres } = calculateKinematicStep(
    aircraft.groundSpeedMetresPerSecond,
    config.targetSpeedMetresPerSecond,
    config.accelerationMetresPerSecondSquared,
    config.brakingDecelerationMetresPerSecondSquared,
    config.timeStepMs,
  );
  const finalIndex = waypoints.length - 1;
  const routeLengthMetres = waypointDistancesMetres[finalIndex];
  const routeProgressMetres = Math.min(aircraft.routeProgressMetres + distanceMetres, routeLengthMetres);
  if (routeProgressMetres === aircraft.routeProgressMetres) {
    return speedMetresPerSecond === aircraft.groundSpeedMetresPerSecond
      ? aircraft
      : Object.freeze({ ...aircraft, groundSpeedMetresPerSecond: speedMetresPerSecond });
  }

  if (routeProgressMetres === routeLengthMetres) {
    let lastSegmentEndIndex = finalIndex;
    while (waypointDistancesMetres[lastSegmentEndIndex - 1] === routeLengthMetres) {
      lastSegmentEndIndex -= 1;
    }

    return Object.freeze({
      ...aircraft,
      position: waypoints[finalIndex],
      headingRadians: getHeadingRadians(waypoints[lastSegmentEndIndex - 1], waypoints[lastSegmentEndIndex]),
      groundSpeedMetresPerSecond: 0,
      routeProgressMetres,
      nextWaypointIndex: null,
    });
  }

  // One tick can reach several waypoints, including coincident ones. At an
  // exact boundary the cursor selects the outgoing non-zero segment.
  while (routeProgressMetres >= waypointDistancesMetres[nextWaypointIndex]) {
    nextWaypointIndex += 1;
  }

  const start = waypoints[nextWaypointIndex - 1];
  const end = waypoints[nextWaypointIndex];
  const startProgress = waypointDistancesMetres[nextWaypointIndex - 1];
  const segmentLength = waypointDistancesMetres[nextWaypointIndex] - startProgress;
  const fraction = (routeProgressMetres - startProgress) / segmentLength;
  const position = routeProgressMetres === startProgress ? start : Object.freeze({
    x: start.x + (end.x - start.x) * fraction,
    y: start.y + (end.y - start.y) * fraction,
  });

  return Object.freeze({
    ...aircraft,
    position,
    headingRadians: getHeadingRadians(start, end),
    groundSpeedMetresPerSecond: speedMetresPerSecond,
    routeProgressMetres,
    nextWaypointIndex,
  });
}
