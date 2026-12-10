export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface SimulationConfig {
  readonly waypoints: readonly Point[];
  readonly initialSpeedMetresPerSecond: number;
  readonly targetSpeedMetresPerSecond: number;
  readonly accelerationMetresPerSecondSquared: number;
  readonly brakingDecelerationMetresPerSecondSquared: number;
  readonly timeStepMs?: number;
}

export interface AircraftState {
  readonly id: string;
  readonly position: Point;
  // Signed angle in radians, clockwise from positive x in the y-down world.
  readonly headingRadians: number;
  readonly groundSpeedMetresPerSecond: number;
  readonly routeProgressMetres: number;
  // Null means the aircraft has arrived.
  readonly nextWaypointIndex: number | null;
}

export interface SimulationState {
  readonly tick: number;
  // These waypoints are the assigned route for the single aircraft.
  readonly config: Required<SimulationConfig>;
  readonly waypointDistancesMetres: readonly number[];
  readonly aircraft: AircraftState;
}
