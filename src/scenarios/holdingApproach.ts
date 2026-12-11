import type { SegmentSimulationConfig } from '../simulation/types';

// Shared engineering route for the Increment 3 and holding-approach regressions.
export const referenceTaxiRoute = {
  segments: [
    { id: 'S1', kind: 'straight', start: { x: 400, y: 520 }, end: { x: 400, y: 330 }, speedLimitMetresPerSecond: 8 },
    {
      id: 'S2', kind: 'arc', centre: { x: 430, y: 330 }, radiusMetres: 30,
      startAngleRadians: Math.PI, sweepRadians: Math.PI / 2, speedLimitMetresPerSecond: 4,
    },
    { id: 'S3', kind: 'straight', start: { x: 430, y: 300 }, end: { x: 770, y: 300 }, speedLimitMetresPerSecond: 8 },
    {
      id: 'S4', kind: 'arc', centre: { x: 770, y: 270 }, radiusMetres: 30,
      startAngleRadians: Math.PI / 2, sweepRadians: -Math.PI / 2, speedLimitMetresPerSecond: 4,
    },
    { id: 'S5', kind: 'straight', start: { x: 800, y: 270 }, end: { x: 800, y: 120 }, speedLimitMetresPerSecond: 8 },
  ],
  initialSpeedMetresPerSecond: 0,
  accelerationMetresPerSecondSquared: 0.5,
  brakingDecelerationMetresPerSecondSquared: 0.75,
  timeStepMs: 100,
} as const satisfies SegmentSimulationConfig;

export const referenceHoldingApproach = {
  ...referenceTaxiRoute,
  holding: {
    aircraftDimensions: { lengthMetres: 38, wingspanMetres: 36 },
    boundary: { yMetres: 96, approachSide: 'increasing-y' },
    minimumClearanceMetres: 5,
  },
} as const satisfies SegmentSimulationConfig;
