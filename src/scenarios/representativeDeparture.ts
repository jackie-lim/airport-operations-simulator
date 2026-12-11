import type { SegmentSimulationConfig } from '../simulation/types';
import { representativeAirport } from './representativeAirport';

const { departure, aircraftDimensions } = representativeAirport;

// The engine derives the approved starting pose from the first segment.
export const representativeDeparture = {
  ...departure.movement,
  segments: departure.segments,
  holding: {
    aircraftDimensions,
    boundary: departure.holdingBoundary,
    minimumClearanceMetres: departure.minimumClearanceMetres,
  },
  initialOperationalState: 'ready-to-taxi',
} as const satisfies SegmentSimulationConfig;
