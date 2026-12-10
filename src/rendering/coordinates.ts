import type { Point } from '../simulation/types';

interface WorldBounds {
  readonly min: Point;
  readonly max: Point;
}

export interface ScreenTransform {
  readonly scale: number;
  readonly offset: Point;
}

// Bounds have positive extents, and the viewport has room for padding on all sides.
export function fitWorldToCanvas(
  { min, max }: WorldBounds,
  width: number,
  height: number,
  padding: number,
): ScreenTransform {
  const worldWidth = max.x - min.x;
  const worldHeight = max.y - min.y;
  const scale = Math.min((width - 2 * padding) / worldWidth, (height - 2 * padding) / worldHeight);

  return {
    scale,
    offset: {
      x: (width - worldWidth * scale) / 2 - min.x * scale,
      y: (height - worldHeight * scale) / 2 - min.y * scale,
    },
  };
}

export function worldToScreen(point: Point, { scale, offset }: ScreenTransform): Point {
  return { x: point.x * scale + offset.x, y: point.y * scale + offset.y };
}
