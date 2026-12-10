import type { AirportScenario, AirportSurface } from '../scenarios/syntheticAirport';
import type { Point, SimulationState } from '../simulation/types';
import { fitWorldToCanvas, worldToScreen } from './coordinates';

export function renderAirport(
  context: CanvasRenderingContext2D,
  { runway, taxiway, stand }: AirportScenario,
  snapshot: SimulationState,
): void {
  const { width, height } = context.canvas;
  const surfaces = [runway, taxiway, stand];
  const transform = fitWorldToCanvas({
    min: {
      x: Math.min(...surfaces.map(({ x }) => x)),
      y: Math.min(...surfaces.map(({ y }) => y)),
    },
    max: {
      x: Math.max(...surfaces.map((surface) => surface.x + surface.width)),
      y: Math.max(...surfaces.map((surface) => surface.y + surface.height)),
    },
  }, width, height, 48);

  function fillSurface(surface: AirportSurface, colour: string) {
    const { x, y } = worldToScreen(surface, transform);
    context.fillStyle = colour;
    context.fillRect(x, y, surface.width * transform.scale, surface.height * transform.scale);
  }

  function strokePath(points: readonly Point[], colour: string, width: number, dash: number[] = []) {
    const start = worldToScreen(points[0], transform);
    context.beginPath();
    context.moveTo(start.x, start.y);
    for (const point of points.slice(1)) {
      const { x, y } = worldToScreen(point, transform);
      context.lineTo(x, y);
    }
    context.strokeStyle = colour;
    context.lineWidth = width;
    context.setLineDash(dash);
    context.stroke();
  }

  context.save();
  context.fillStyle = '#15352f';
  context.fillRect(0, 0, width, height);
  fillSurface(taxiway, '#4a555e');
  fillSurface(stand, '#4a555e');
  fillSurface(runway, '#303a46');

  const runwayCentre = runway.y + runway.height / 2;
  const runwayEnd = runway.x + runway.width;
  strokePath([
    { x: runway.x + 34, y: runwayCentre },
    { x: runwayEnd - 34, y: runwayCentre },
  ], '#f4f7f6', 2, [16, 12]);
  for (const x of [runway.x + 10, runwayEnd - 26]) {
    for (const offset of [-15, -9, 6, 12]) {
      fillSurface({ x, y: runwayCentre + offset, width: 16, height: 3 }, '#f4f7f6');
    }
  }

  const taxiwayCentre = taxiway.x + taxiway.width / 2;
  const standCentre = stand.y + stand.height / 2;
  strokePath([
    { x: taxiwayCentre, y: runway.y + runway.height },
    { x: taxiwayCentre, y: standCentre + 12 },
  ], '#f2c55c', 2);
  strokePath([
    { x: taxiwayCentre - 12, y: standCentre + 12 },
    { x: taxiwayCentre + 12, y: standCentre + 12 },
  ], '#f2c55c', 2);

  const { aircraft, config: { waypoints } } = snapshot;
  strokePath(waypoints, '#14252c', 6, [6, 6]);
  strokePath(waypoints, '#75e4fa', 3, [6, 6]);

  const position = worldToScreen(aircraft.position, transform);
  const endIndex = aircraft.nextWaypointIndex ?? waypoints.length - 1;
  const start = waypoints[Math.max(0, endIndex - 1)];
  const end = waypoints[endIndex];
  // The silhouette points along +x before rotation. At arrival use the final segment.
  context.translate(position.x, position.y);
  context.rotate(Math.atan2(end.y - start.y, end.x - start.x));
  context.setLineDash([]);
  context.beginPath();
  context.moveTo(18, 0);
  context.lineTo(12, 4);
  context.lineTo(2, 4);
  context.lineTo(-6, 17);
  context.lineTo(-11, 17);
  context.lineTo(-6, 4);
  context.lineTo(-13, 3);
  context.lineTo(-18, 8);
  context.lineTo(-18, -8);
  context.lineTo(-13, -3);
  context.lineTo(-6, -4);
  context.lineTo(-11, -17);
  context.lineTo(-6, -17);
  context.lineTo(2, -4);
  context.lineTo(12, -4);
  context.closePath();
  context.fillStyle = '#f4f7f6';
  context.strokeStyle = '#152822';
  context.lineWidth = 2;
  context.stroke();
  context.fill();
  context.restore();
}
