// @vitest-environment node

import { expect, test } from 'vitest';
import { fitWorldToCanvas, worldToScreen } from '../src/rendering/coordinates';

const bounds = { min: { x: -10, y: 20 }, max: { x: 30, y: 40 } };

test('fits width with a uniform scale and centres vertically', () => {
  const transform = fitWorldToCanvas(bounds, 100, 100, 10);

  expect(transform).toEqual({ scale: 2, offset: { x: 30, y: -10 } });
  expect(worldToScreen(bounds.min, transform)).toEqual({ x: 10, y: 30 });
  expect(worldToScreen(bounds.max, transform)).toEqual({ x: 90, y: 70 });
});

test('fits height with the same scale for both axes and centres horizontally', () => {
  const transform = fitWorldToCanvas(bounds, 160, 60, 10);

  expect(transform).toEqual({ scale: 2, offset: { x: 60, y: -30 } });
  expect(worldToScreen({ x: 0, y: 25 }, transform)).toEqual({ x: 60, y: 20 });
  expect(worldToScreen({ x: 5, y: 30 }, transform)).toEqual({ x: 70, y: 30 });
});
