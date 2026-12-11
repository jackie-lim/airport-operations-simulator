import { calculateKinematicStep } from './kinematics';
import { sampleRoute, type MeasuredRoute } from './route';
import { advanceSpeedPlan, type SpeedPhase } from './speedPlan';
import type { AircraftState, SimulationState } from './types';

function sampleAircraft(route: MeasuredRoute, progress: number, speed: number, phase?: AircraftState['phase']) {
  const { position, headingRadians, segment } = sampleRoute(route, progress);
  return Object.freeze({
    id: 'aircraft-1',
    position,
    headingRadians,
    groundSpeedMetresPerSecond: segment ? speed : 0,
    routeProgressMetres: progress,
    nextWaypointIndex: segment?.nextWaypointIndex ?? null,
    ...(phase && { phase, segmentId: segment?.id ?? null }),
  });
}

export function createAircraft(route: MeasuredRoute, initialSpeed: number, hasPlan: boolean): AircraftState {
  return sampleAircraft(route, 0, Math.max(0, initialSpeed),
    hasPlan ? Object.freeze({ index: 0, elapsedMs: 0 }) : undefined);
}

export function moveAircraft(
  aircraft: AircraftState,
  config: SimulationState['config'],
  route: MeasuredRoute,
  speedPlan: readonly SpeedPhase[] | null,
): AircraftState {
  if ('segments' in config && speedPlan && aircraft.phase) {
    const { progress, speed, phase } = advanceSpeedPlan(speedPlan, aircraft.phase, config);
    return sampleAircraft(route, progress, speed, phase);
  }
  if (!('targetSpeedMetresPerSecond' in config)) {
    throw new Error('A segmented route requires a speed plan and phase cursor.');
  }

  const { speedMetresPerSecond, distanceMetres } = calculateKinematicStep(
    aircraft.groundSpeedMetresPerSecond,
    config.targetSpeedMetresPerSecond,
    config.accelerationMetresPerSecondSquared,
    config.brakingDecelerationMetresPerSecondSquared,
    config.timeStepMs,
  );
  const progress = Math.min(aircraft.routeProgressMetres + distanceMetres, route.lengthMetres);
  if (progress === aircraft.routeProgressMetres) {
    return speedMetresPerSecond === aircraft.groundSpeedMetresPerSecond
      ? aircraft
      : Object.freeze({ ...aircraft, groundSpeedMetresPerSecond: speedMetresPerSecond });
  }
  return sampleAircraft(route, progress, speedMetresPerSecond);
}
