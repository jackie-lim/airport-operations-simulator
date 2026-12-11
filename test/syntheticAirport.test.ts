// @vitest-environment node

import { expect, test } from 'vitest';
import { createPlaybackController } from '../src/playback/controller';
import { syntheticAirport } from '../src/scenarios/syntheticAirport';
import { advanceSimulation, createSimulation, getElapsedTimeMs } from '../src/simulation/engine';

test('follows the full synthetic route at 10 m/s and remains stationary after arrival', () => {
  let state = createSimulation(syntheticAirport.simulation);
  expect(state.config.initialSpeedMetresPerSecond).toBe(10);
  expect(state.config.targetSpeedMetresPerSecond).toBe(10);
  expect(state.config.timeStepMs).toBe(100);
  expect(state.aircraft.position).toEqual({ x: 480, y: 244 });

  // One metre per tick: 220 m up the taxiway, then 380 m left along the runway.
  const positionToleranceMetres = 1e-9;
  for (let tick = 0; tick <= 605; tick += 1) {
    const expectedX = 480 - Math.min(380, Math.max(0, tick - 220));
    const expectedY = 244 - Math.min(220, tick);
    const { x, y } = state.aircraft.position;

    expect(Math.abs(x - expectedX), `x at tick ${tick}`).toBeLessThanOrEqual(positionToleranceMetres);
    expect(Math.abs(y - expectedY), `y at tick ${tick}`).toBeLessThanOrEqual(positionToleranceMetres);
    expect(state.aircraft.routeProgressMetres).toBe(Math.min(600, tick));
    expect(state.aircraft.headingRadians).toBe(tick < 220 ? -Math.PI / 2 : Math.PI);
    expect(state.aircraft.groundSpeedMetresPerSecond).toBe(tick < 600 ? 10 : 0);
    expect(state.aircraft.nextWaypointIndex).toBe(tick < 220 ? 1 : tick < 600 ? 2 : null);
    expect(state.tick).toBe(tick);
    expect(getElapsedTimeMs(state)).toBe(tick * 100);

    if (tick === 220) {
      expect(state.aircraft.position).toEqual({ x: 480, y: 24 });
    }
    if (tick >= 600) {
      expect(state.aircraft.position).toEqual({ x: 100, y: 24 });
    }
    state = advanceSimulation(state);
  }
});

test('uses the configured step for headless movement and playback of the same scenario', () => {
  const defaultStep = advanceSimulation(createSimulation(syntheticAirport.simulation), 100);
  const config = { ...syntheticAirport.simulation, timeStepMs: 250 };
  const longerStep = advanceSimulation(createSimulation(config), 100);

  expect(getElapsedTimeMs(defaultStep)).toBe(10_000);
  expect(defaultStep.aircraft.position).toEqual({ x: 480, y: 144 });
  expect(getElapsedTimeMs(longerStep)).toBe(25_000);
  expect(longerStep.aircraft.position).toEqual({ x: 450, y: 24 });

  const playback = createPlaybackController(config, { processingNow: () => 0 });
  playback.dispatch('start', 0);
  playback.update(249);
  expect(playback.snapshot.tick).toBe(0);
  playback.update(25_000);
  expect(playback.snapshot).toStrictEqual(longerStep);
});
