import type { MeasuredRoute } from './route';
import type { SpeedPhase } from './speedPlan';

export interface Point {
  readonly x: number;
  readonly y: number;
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
}

export type SimulationConfig = WaypointSimulationConfig | SegmentSimulationConfig;

export interface AircraftState {
  readonly id: string;
  readonly position: Point;
  // Signed angle in radians, clockwise from positive x in the y-down world.
  readonly headingRadians: number;
  readonly groundSpeedMetresPerSecond: number;
  readonly routeProgressMetres: number;
  // One-based active segment on a typed route, original waypoint index on a legacy route.
  // Null means the aircraft has arrived.
  readonly nextWaypointIndex: number | null;
  readonly segmentId?: string | null;
  readonly phase?: Readonly<{ index: number; elapsedMs: number }>;
}

export interface SimulationState<Config extends SimulationConfig = SimulationConfig> {
  readonly tick: number;
  readonly config: Required<Config>;
  readonly route: MeasuredRoute;
  readonly speedPlan: readonly SpeedPhase[] | null;
  readonly aircraft: AircraftState;
}

export interface WaypointSimulationState extends SimulationState<WaypointSimulationConfig> {
  readonly waypointDistancesMetres: readonly number[];
}
