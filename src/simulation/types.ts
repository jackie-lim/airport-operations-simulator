export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface SimulationConfig {
  readonly waypoints: readonly Point[];
  readonly speedMetresPerSecond: number;
  readonly timeStepMs?: number;
}

export interface AircraftState {
  readonly position: Point;
  // Null means the aircraft has arrived.
  readonly nextWaypointIndex: number | null;
}

export interface SimulationState {
  readonly tick: number;
  readonly config: Required<SimulationConfig>;
  readonly waypointDistancesMetres: readonly number[];
  readonly aircraft: AircraftState;
}
