import { getFootprintClearance } from './holding';
import { calculateKinematicStep } from './kinematics';
import { sampleRoute, type MeasuredRoute } from './route';
import { advanceSpeedPlan, type SpeedPhase } from './speedPlan';
import type { AircraftOperationalState, AircraftState, SimulationState } from './types';

function sampleAircraft(
  route: MeasuredRoute, progress: number, speed: number,
  phase?: AircraftState['phase'], operationalState?: AircraftOperationalState,
) {
  const { position, headingRadians, segment } = sampleRoute(route, progress);
  return Object.freeze({
    id: 'aircraft-1',
    position,
    headingRadians,
    groundSpeedMetresPerSecond: segment || operationalState === 'holding-short' ? speed : 0,
    routeProgressMetres: progress,
    nextWaypointIndex: segment?.nextWaypointIndex ?? null,
    ...(phase && { phase, segmentId: segment?.id ?? null }),
    ...(operationalState && { operationalState }),
  });
}

export function createAircraft(
  route: MeasuredRoute, initialSpeed: number, hasPlan: boolean, hasHolding = false,
): AircraftState {
  return sampleAircraft(route, 0, Math.max(0, initialSpeed),
    hasPlan ? Object.freeze({ index: 0, elapsedMs: 0 }) : undefined,
    hasHolding ? (initialSpeed > 0 ? 'taxiing' : 'at-stand') : undefined);
}

export function moveAircraft(
  aircraft: AircraftState,
  config: SimulationState['config'],
  route: MeasuredRoute,
  speedPlan: readonly SpeedPhase[] | null,
  movementElapsedMs: number,
): AircraftState {
  if ('segments' in config && speedPlan && aircraft.phase) {
    const { progress, speed, phase } = advanceSpeedPlan(speedPlan, aircraft.phase, movementElapsedMs);
    const holding = config.holding;
    if (!holding) {
      return sampleAircraft(route, progress, speed, phase);
    }

    // Resolve movement before arrival even when both occur within the same tick.
    const operationalState = progress > aircraft.routeProgressMetres || speed > 0
      ? 'taxiing' : aircraft.operationalState;
    if (phase.index < speedPlan.length) {
      return sampleAircraft(route, progress, speed, phase, operationalState);
    }

    const terminal = sampleAircraft(route, progress, speed, phase, 'holding-short');
    const clearance = getFootprintClearance(terminal, holding.aircraftDimensions, holding.boundary);
    if (operationalState !== 'taxiing' || progress !== route.lengthMetres || speed !== 0 ||
        clearance < holding.minimumClearanceMetres) {
      throw new Error('A completed holding approach must end at rest with valid footprint clearance.');
    }
    return terminal;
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
