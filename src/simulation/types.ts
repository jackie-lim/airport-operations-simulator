import type { MeasuredRoute } from './route';
import type { SpeedPhase, SpeedPhaseCursor } from './speedPlan';

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface AircraftPose {
  readonly position: Point;
  // Signed angle in radians, clockwise from positive x in the y-down world.
  readonly headingRadians: number;
}

export interface AircraftDimensions {
  readonly lengthMetres: number;
  readonly wingspanMetres: number;
}

export interface HoldingBoundary {
  readonly yMetres: number;
  readonly approachSide: 'increasing-y' | 'decreasing-y';
}

export interface HoldingConfig {
  readonly aircraftDimensions: AircraftDimensions;
  readonly boundary: HoldingBoundary;
  readonly minimumClearanceMetres: number;
}

interface Segment {
  readonly id: string;
  readonly speedLimitMetresPerSecond: number;
}

export type RouteSegment = Segment & (
  | { readonly kind: 'straight'; readonly start: Point; readonly end: Point }
  | {
    readonly kind: 'arc';
    readonly centre: Point;
    readonly radiusMetres: number;
    readonly startAngleRadians: number;
    readonly sweepRadians: number;
  }
);

interface MovementConfig {
  readonly initialSpeedMetresPerSecond: number;
  readonly accelerationMetresPerSecondSquared: number;
  readonly brakingDecelerationMetresPerSecondSquared: number;
  readonly timeStepMs?: number;
}

export interface WaypointSimulationConfig extends MovementConfig {
  readonly waypoints: readonly Point[];
  readonly targetSpeedMetresPerSecond: number;
}

export interface SegmentSimulationConfig extends MovementConfig {
  readonly segments: readonly RouteSegment[];
  readonly holding?: HoldingConfig;
  readonly initialOperationalState?: 'ready-to-taxi';
}

export type SimulationConfig = WaypointSimulationConfig | SegmentSimulationConfig;

export type AircraftOperationalState = 'at-stand' | 'ready-to-taxi' | 'taxiing' | 'holding-short';

export interface AircraftState extends AircraftPose {
  readonly id: string;
  readonly groundSpeedMetresPerSecond: number;
  readonly routeProgressMetres: number;
  // One-based active segment on a typed route, original waypoint index on a legacy route.
  // Null means the aircraft has arrived.
  readonly nextWaypointIndex: number | null;
  readonly segmentId?: string | null;
  readonly phase?: SpeedPhaseCursor;
  readonly operationalState?: AircraftOperationalState;
}

export interface SimulationState<Config extends SimulationConfig = SimulationConfig> {
  readonly tick: number;
  readonly config: Config & { readonly timeStepMs: number };
  readonly route: MeasuredRoute;
  readonly speedPlan: readonly SpeedPhase[] | null;
  readonly aircraft: AircraftState;
}

export interface WaypointSimulationState extends SimulationState<WaypointSimulationConfig> {
  readonly waypointDistancesMetres: readonly number[];
}
