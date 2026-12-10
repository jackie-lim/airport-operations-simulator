import { createAircraft, measureWaypointDistances, moveAircraft } from './movement';
import type { SimulationConfig, SimulationState } from './types';

const DEFAULT_TIME_STEP_MS = 100;

export function createSimulation({
  waypoints,
  initialSpeedMetresPerSecond,
  targetSpeedMetresPerSecond,
  accelerationMetresPerSecondSquared,
  brakingDecelerationMetresPerSecondSquared,
  timeStepMs = DEFAULT_TIME_STEP_MS,
}: SimulationConfig): SimulationState {
  if (!Number.isFinite(timeStepMs) || timeStepMs <= 0) {
    throw new RangeError('Time step must be a finite positive number of milliseconds.');
  }

  if (!Number.isFinite(initialSpeedMetresPerSecond) || initialSpeedMetresPerSecond < 0) {
    throw new RangeError('Initial speed must be a finite non-negative number of metres per second.');
  }

  if (!Number.isFinite(targetSpeedMetresPerSecond) || targetSpeedMetresPerSecond < 0) {
    throw new RangeError('Target speed must be a finite non-negative number of metres per second.');
  }

  if (!Number.isFinite(accelerationMetresPerSecondSquared) || accelerationMetresPerSecondSquared <= 0) {
    throw new RangeError('Acceleration must be a finite positive number of metres per second squared.');
  }

  if (!Number.isFinite(brakingDecelerationMetresPerSecondSquared) || brakingDecelerationMetresPerSecondSquared <= 0) {
    throw new RangeError('Braking deceleration must be a finite positive number of metres per second squared.');
  }

  if (!Array.isArray(waypoints) || waypoints.length === 0) {
    throw new RangeError('Path must contain at least one waypoint.');
  }

  const path = Object.freeze(Array.from(waypoints, (point) => {
    const x = point?.x;
    const y = point?.y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new RangeError('Waypoints must have finite coordinates.');
    }

    return Object.freeze({ x, y });
  }));
  const waypointDistancesMetres = measureWaypointDistances(path);
  const aircraft = createAircraft(path, waypointDistancesMetres, initialSpeedMetresPerSecond);

  return Object.freeze({
    tick: 0,
    config: Object.freeze({
      waypoints: path,
      initialSpeedMetresPerSecond,
      targetSpeedMetresPerSecond,
      accelerationMetresPerSecondSquared,
      brakingDecelerationMetresPerSecondSquared,
      timeStepMs,
    }),
    waypointDistancesMetres,
    aircraft,
  });
}

export function getElapsedTimeMs(state: SimulationState): number {
  return state.tick * state.config.timeStepMs;
}

export function advanceSimulation(state: SimulationState, tickCount = 1): SimulationState {
  if (!Number.isSafeInteger(tickCount) || tickCount < 0) {
    throw new RangeError('Tick count must be a non-negative safe integer.');
  }

  const finalTick = state.tick + tickCount;
  const { timeStepMs, targetSpeedMetresPerSecond } = state.config;
  const elapsedMs = finalTick * timeStepMs;
  if (!Number.isSafeInteger(finalTick) || !Number.isFinite(elapsedMs)) {
    throw new RangeError('Requested simulation time is out of range.');
  }

  if (tickCount === 0) {
    return state;
  }

  let aircraft = state.aircraft;
  for (let tick = state.tick; tick < finalTick; tick += 1) {
    // Arrival or a stationary aircraft with a zero target leaves only clock ticks.
    if (aircraft.nextWaypointIndex === null ||
      (aircraft.groundSpeedMetresPerSecond === 0 && targetSpeedMetresPerSecond === 0)) {
      break;
    }
    aircraft = moveAircraft(aircraft, state.config, state.waypointDistancesMetres);
  }

  return Object.freeze({ ...state, tick: finalTick, aircraft });
}
