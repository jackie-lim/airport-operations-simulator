import { validateHoldingRoute } from './holding';
import { createAircraft, moveAircraft } from './movement';
import { adaptWaypoints, measureRoute } from './route';
import { planSpeeds } from './speedPlan';
import type { SimulationConfig, SimulationState, WaypointSimulationConfig, WaypointSimulationState } from './types';

const DEFAULT_TIME_STEP_MS = 100;

export function createSimulation(config: WaypointSimulationConfig): WaypointSimulationState;
export function createSimulation(config: SimulationConfig): SimulationState;
export function createSimulation(input: SimulationConfig): SimulationState {
  const {
    initialSpeedMetresPerSecond,
    accelerationMetresPerSecondSquared,
    brakingDecelerationMetresPerSecondSquared,
    timeStepMs = DEFAULT_TIME_STEP_MS,
  } = input;
  if (!Number.isFinite(timeStepMs) || timeStepMs <= 0) {
    throw new RangeError('Time step must be a finite positive number of milliseconds.');
  }

  if (!Number.isFinite(initialSpeedMetresPerSecond) || initialSpeedMetresPerSecond < 0) {
    throw new RangeError('Initial speed must be a finite non-negative number of metres per second.');
  }

  if (!Number.isFinite(accelerationMetresPerSecondSquared) || accelerationMetresPerSecondSquared <= 0) {
    throw new RangeError('Acceleration must be a finite positive number of metres per second squared.');
  }

  if (!Number.isFinite(brakingDecelerationMetresPerSecondSquared) || brakingDecelerationMetresPerSecondSquared <= 0) {
    throw new RangeError('Braking deceleration must be a finite positive number of metres per second squared.');
  }

  const movement = {
    initialSpeedMetresPerSecond,
    accelerationMetresPerSecondSquared,
    brakingDecelerationMetresPerSecondSquared,
    timeStepMs,
  };
  if ('segments' in input) {
    const { initialOperationalState } = input;
    if (initialOperationalState !== undefined &&
        (initialOperationalState !== 'ready-to-taxi' || initialSpeedMetresPerSecond !== 0 || input.holding === undefined)) {
      throw new RangeError('The initial operational state must be ready-to-taxi on a stationary holding route.');
    }
    const route = measureRoute(input.segments);
    const holding = input.holding === undefined ? undefined : validateHoldingRoute(route, input.holding);
    const config = Object.freeze({
      ...movement, segments: route.segments, ...(holding && { holding }),
      ...(initialOperationalState && { initialOperationalState }),
    });
    const speedPlan = planSpeeds(route, config);
    const operationalState = holding
      ? initialOperationalState ?? (initialSpeedMetresPerSecond > 0 ? 'taxiing' : 'at-stand')
      : undefined;
    return Object.freeze({
      tick: 0, config, route, speedPlan,
      aircraft: createAircraft(route, initialSpeedMetresPerSecond, true, operationalState),
    });
  }

  if ('initialOperationalState' in input && input.initialOperationalState !== undefined) {
    throw new RangeError('An initial operational state requires a segmented holding route.');
  }
  if ('holding' in input) {
    throw new RangeError('A holding route requires straight or arc segments and a speed plan.');
  }
  const { targetSpeedMetresPerSecond } = input;
  if (!Number.isFinite(targetSpeedMetresPerSecond) || targetSpeedMetresPerSecond < 0) {
    throw new RangeError('Target speed must be a finite non-negative number of metres per second.');
  }
  const { route, waypoints, waypointDistancesMetres } = adaptWaypoints(input.waypoints);
  const config = Object.freeze({ ...movement, waypoints, targetSpeedMetresPerSecond });
  return Object.freeze({
    tick: 0, config, route, speedPlan: null, waypointDistancesMetres,
    aircraft: createAircraft(route, initialSpeedMetresPerSecond, false),
  });
}

export function getElapsedTimeMs(state: SimulationState): number {
  return state.tick * state.config.timeStepMs;
}

export function advanceSimulation(state: WaypointSimulationState, tickCount?: number): WaypointSimulationState;
export function advanceSimulation(state: SimulationState, tickCount?: number): SimulationState;
export function advanceSimulation(state: SimulationState, tickCount = 1): SimulationState {
  if (!Number.isSafeInteger(tickCount) || tickCount < 0) {
    throw new RangeError('Tick count must be a non-negative safe integer.');
  }

  const finalTick = state.tick + tickCount;
  const { config, route, speedPlan } = state;
  const { timeStepMs } = config;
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
      ('targetSpeedMetresPerSecond' in config && config.targetSpeedMetresPerSecond === 0 &&
        aircraft.groundSpeedMetresPerSecond === 0)) {
      break;
    }
    const next = moveAircraft(aircraft, config, route, speedPlan, (tick + 1) * timeStepMs);
    // An unchanged state repeats under the same fixed inputs.
    if (next === aircraft) {
      break;
    }
    aircraft = next;
  }

  return Object.freeze({ ...state, tick: finalTick, aircraft });
}
