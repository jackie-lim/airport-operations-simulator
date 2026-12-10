import { createAircraft, measureWaypointDistances, moveAircraft } from './movement';
import type { SimulationConfig, SimulationState } from './types';

const DEFAULT_TIME_STEP_MS = 100;

export function createSimulation({
  waypoints,
  speedMetresPerSecond,
  timeStepMs = DEFAULT_TIME_STEP_MS,
}: SimulationConfig): SimulationState {
  if (!Number.isFinite(timeStepMs) || timeStepMs <= 0) {
    throw new RangeError('Time step must be a finite positive number of milliseconds.');
  }

  if (!Number.isFinite(speedMetresPerSecond) || speedMetresPerSecond < 0) {
    throw new RangeError('Speed must be a finite non-negative number of metres per second.');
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
  const aircraft = createAircraft(path, waypointDistancesMetres, speedMetresPerSecond);

  return Object.freeze({
    tick: 0,
    config: Object.freeze({ waypoints: path, speedMetresPerSecond, timeStepMs }),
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
  const { timeStepMs, waypoints } = state.config;
  const elapsedMs = finalTick * timeStepMs;
  if (!Number.isSafeInteger(finalTick) || !Number.isFinite(elapsedMs)) {
    throw new RangeError('Requested simulation time is out of range.');
  }

  if (tickCount === 0) {
    return state;
  }

  let aircraft = state.aircraft;
  // For now, zero speed permanently freezes aircraft state. Revisit this shortcut
  // when a tick can change a stationary aircraft or trigger another event.
  for (let tick = state.tick; tick < finalTick && aircraft.groundSpeedMetresPerSecond > 0; tick += 1) {
    aircraft = moveAircraft(aircraft, waypoints, state.waypointDistancesMetres, timeStepMs);
  }

  return Object.freeze({ ...state, tick: finalTick, aircraft });
}
