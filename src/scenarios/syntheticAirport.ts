import type { SimulationConfig } from '../simulation/types';

export interface AirportSurface {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface AirportScenario {
  readonly runway: AirportSurface;
  readonly taxiway: AirportSurface;
  readonly stand: AirportSurface;
  readonly simulation: SimulationConfig;
}

// Illustrative dimensions in metres. Positive x points right and positive y down.
const runway = { x: 0, y: 0, width: 800, height: 48 };
const taxiway = { x: 464, y: 24, width: 32, height: 200 };
const stand = { x: 440, y: 208, width: 80, height: 72 };

export const syntheticAirport = {
  runway,
  taxiway,
  stand,
  simulation: {
    waypoints: [
      { x: stand.x + stand.width / 2, y: stand.y + stand.height / 2 },
      { x: taxiway.x + taxiway.width / 2, y: runway.y + runway.height / 2 },
      { x: runway.x + 100, y: runway.y + runway.height / 2 },
    ],
    initialSpeedMetresPerSecond: 10,
    targetSpeedMetresPerSecond: 10,
    accelerationMetresPerSecondSquared: 0.5,
    brakingDecelerationMetresPerSecondSquared: 0.75,
    timeStepMs: 100,
  },
} as const satisfies AirportScenario;
