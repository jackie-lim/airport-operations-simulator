import type { MeasuredRoute } from '../simulation/route';
import { worldToScreen, type ScreenTransform } from './coordinates';

export function traceMeasuredRoute(
  context: CanvasRenderingContext2D,
  transform: ScreenTransform,
  route: MeasuredRoute,
): void {
  const start = worldToScreen(route.segments[0].start, transform);
  context.beginPath();
  context.moveTo(start.x, start.y);
  for (const segment of route.segments) {
    if (segment.kind === 'arc') {
      const centre = worldToScreen(segment.centre, transform);
      context.arc(centre.x, centre.y, segment.radiusMetres * transform.scale,
        segment.startAngleRadians, segment.startAngleRadians + segment.sweepRadians, segment.sweepRadians < 0);
    } else {
      const end = worldToScreen(segment.end, transform);
      context.lineTo(end.x, end.y);
    }
  }
}
