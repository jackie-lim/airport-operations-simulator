// @vitest-environment node

import { afterEach, expect, test, vi } from 'vitest';
import { createPlaybackController } from '../src/playback/controller';
import type { AircraftPose } from '../src/simulation/types';
import { renderer } from './representativeRenderingContract';

vi.mock('../src/playback/controller', { spy: true });
vi.mock('../src/rendering/airportRenderer', async (importOriginal) => {
  const original = await importOriginal<typeof renderer>();
  return {
    ...original,
    renderHoldingApproach: vi.fn(original.renderHoldingApproach).mockImplementation(() => {}),
    renderRepresentativeAirport: vi.fn(original.renderRepresentativeAirport).mockImplementation(() => {}),
  };
});

function createButton() {
  const button = new EventTarget();
  const attributes = new Map<string, string>();
  return Object.assign(button, {
    textContent: '',
    getAttribute: (name: string) => attributes.get(name) ?? null,
    setAttribute: (name: string, value: string) => { attributes.set(name, value); },
    click: () => button.dispatchEvent(new Event('click')),
  });
}

async function loadApp(context: object | null) {
  const canvas = { width: 960, height: 320, getContext: vi.fn(() => context) };
  if (context !== null) Object.assign(context, { canvas });
  const figure = { hidden: true };
  const message = { textContent: '' };
  const elapsed = { textContent: '' };
  const playback = { textContent: '' };
  const aircraft = { textContent: '' };
  const start = createButton();
  const pause = createButton();
  const reset = createButton();
  const elements = {
    '#airport': canvas, '#airport-view': figure, '#render-status': message,
    '#elapsed-time': elapsed, '#playback-status': playback, '#aircraft-status': aircraft,
    '#start': start, '#pause': pause, '#reset': reset,
  };
  vi.stubGlobal('document', { querySelector: (selector: keyof typeof elements) => elements[selector] ?? null });

  const callbacks = new Map<number, () => void>();
  let nextId = 0;
  vi.stubGlobal('window', {
    requestAnimationFrame(callback: () => void) {
      const id = nextId++;
      callbacks.set(id, callback);
      return id;
    },
    cancelAnimationFrame: (id: number) => callbacks.delete(id),
  });
  const now = vi.spyOn(performance, 'now').mockReturnValue(0);

  vi.resetModules();
  await import('../src/main');
  const { representativeAirport } = await import('../src/scenarios/representativeAirport');
  const created = vi.mocked(createPlaybackController).mock.results[0];
  if (created?.type !== 'return') throw new Error('The app must create a playback controller.');
  return {
    canvas, figure, message, elapsed, playback, aircraft, start, pause, reset, callbacks, now,
    controller: created.value,
    representativeAirport,
    frame(timestamp: number) {
      const [id, callback] = callbacks.entries().next().value!;
      callbacks.delete(id);
      now.mockReturnValue(timestamp);
      callback();
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

test('keeps the airport figure hidden on Canvas failure while playback and readouts still work', async () => {
  const app = await loadApp(null);

  expect(app.canvas.getContext).toHaveBeenCalledExactlyOnceWith('2d');
  expect(app.figure.hidden).toBe(true);
  expect(app.message.textContent).toMatch(/airport view requires Canvas 2D/i);
  expect(app.playback.textContent).toBe('Ready');
  expect(app.elapsed.textContent).toBe('0.0 s');
  expect.soft(app.aircraft.textContent).toBe('Ready to taxi');
  expect(app.start.getAttribute('aria-disabled')).toBe('false');
  expect(app.pause.getAttribute('aria-disabled')).toBe('true');
  expect(app.reset.getAttribute('aria-disabled')).toBe('true');

  app.start.click();
  expect(app.playback.textContent).toBe('Running');
  expect(app.start.getAttribute('aria-disabled')).toBe('true');
  expect(app.pause.getAttribute('aria-disabled')).toBe('false');
  expect(app.reset.getAttribute('aria-disabled')).toBe('false');
  app.frame(1_000);
  expect(app.elapsed.textContent).toBe('1.0 s');
  expect(app.aircraft.textContent).toBe('Taxiing');

  app.now.mockReturnValue(1_100);
  app.start.click(); // aria-disabled activation must have no effect, even with a tick due.
  expect(app.elapsed.textContent).toBe('1.0 s');
  app.pause.click();
  expect(app.elapsed.textContent).toBe('1.0 s');
  expect(app.playback.textContent).toBe('Paused (ticks pending)');
  expect(app.start.textContent).toBe('Resume');
  expect(app.callbacks.size).toBe(0);

  app.now.mockReturnValue(3_000);
  app.start.click();
  expect(app.playback.textContent).toBe('Catching up');
  // The 1.1 s before Pause is retained. The 1.9 s wall-clock pause is excluded.
  app.frame(241_900);
  expect(app.elapsed.textContent).toBe('11.0 s');
  expect(app.playback.textContent).toBe('Catching up');

  for (let frame = 0; frame < 23; frame += 1) app.frame(241_900);
  expect(app.elapsed.textContent).toBe('240.0 s');
  expect(app.playback.textContent).toBe('Running');
  expect.soft(app.aircraft.textContent).toBe('Taxiing');
  app.frame(242_000);
  expect(app.elapsed.textContent).toBe('240.1 s');
  expect(app.controller.snapshot.tick).toBe(2401);
  expect(app.aircraft.textContent).toBe('Holding short');
  const terminal = app.controller.snapshot.aircraft;
  expect.soft(terminal.position).toEqual({ x: 2555, y: 124 });
  expect(terminal.headingRadians).toBe(-Math.PI / 2);
  expect(terminal.groundSpeedMetresPerSecond).toBe(0);
  app.frame(243_000);
  expect(app.elapsed.textContent).toBe('241.1 s');
  expect(app.aircraft.textContent).toBe('Holding short');
  expect(app.controller.snapshot.aircraft).toEqual(terminal);

  app.reset.click();
  expect(app.start.textContent).toBe('Start');
  expect(app.playback.textContent).toBe('Ready');
  expect(app.elapsed.textContent).toBe('0.0 s');
  expect.soft(app.aircraft.textContent).toBe('Ready to taxi');
  expect(app.callbacks.size).toBe(0);
  expect(app.figure.hidden).toBe(true);
  expect(renderer.renderHoldingApproach).not.toHaveBeenCalled();
  expect(renderer.renderRepresentativeAirport).not.toHaveBeenCalled();
});

function expectRenderedPose(context: object, app: Awaited<ReturnType<typeof loadApp>>,
  pose: AircraftPose, initial = false) {
  const { controller, representativeAirport } = app;
  expect(renderer.renderHoldingApproach).not.toHaveBeenCalled();
  const calls = vi.mocked(renderer.renderRepresentativeAirport).mock.calls;
  if (initial) expect(calls).toHaveLength(1);
  const [target, scene] = calls.at(-1) ?? [];
  expect(target).toBe(context);
  expect(scene?.airport).toBe(representativeAirport);
  expect(scene?.route).toBe(controller.snapshot.route);
  expect(scene?.aircraftDimensions).toEqual({ lengthMetres: 37.57, wingspanMetres: 35.80 });
  expect(scene?.aircraftLabel).toBe(controller.snapshot.aircraft.id);
  expect.soft(scene?.aircraft).toEqual(pose);
  if (initial && scene) {
    const { scale, offset } = scene.transform;
    // Complete fit, centred with positive padding. No fixed padding value is mandated.
    expect(scale).toBeGreaterThan(0);
    expect(offset.x).toBeGreaterThan(0);
    expect(offset.y - 22.5 * scale).toBeGreaterThan(0);
    expect(offset.x + 1300 * scale).toBeCloseTo(app.canvas.width / 2);
    expect(offset.y + 271.25 * scale).toBeCloseTo(app.canvas.height / 2);
  }
}

test('reveals the available airport view at the representative taxi-ready pose', async () => {
  const context = {};
  const app = await loadApp(context);

  expect(app.canvas.getContext).toHaveBeenCalledExactlyOnceWith('2d');
  expect(app.figure.hidden).toBe(false);
  expect(app.message.textContent).toBe('');
  expect(app.playback.textContent).toBe('Ready');
  expect(app.elapsed.textContent).toBe('0.0 s');
  expect.soft(app.aircraft.textContent).toBe('Ready to taxi');
  expect(app.controller.snapshot.aircraft.groundSpeedMetresPerSecond).toBe(0);
  expectRenderedPose(context, app, { position: { x: 1200, y: 400 }, headingRadians: 0 }, true);
});

test('renders fractional-tick movement on L1 while reporting the authoritative tick', async () => {
  const context = {};
  const app = await loadApp(context);
  app.start.click();
  app.frame(100);
  expect(app.elapsed.textContent).toBe('0.1 s');
  expect(app.aircraft.textContent).toBe('Taxiing');
  expectRenderedPose(context, app, { position: { x: 1200, y: 400 }, headingRadians: 0 });
  const snapshot = app.controller.snapshot;
  app.frame(150);
  expect(app.elapsed.textContent).toBe('0.1 s');
  expect(app.controller.snapshot).toBe(snapshot);
  expect(app.controller.snapshot.tick).toBe(1);
  expect(app.controller.snapshot.aircraft.groundSpeedMetresPerSecond).toBe(0.05);
  expectRenderedPose(context, app, {
    position: { x: expect.closeTo(1200.00125, 8), y: 400 }, headingRadians: 0,
  });
});

test('presents the curved S2 tangent between ticks while the readouts stay authoritative', async () => {
  const context = {};
  const app = await loadApp(context);
  app.start.click();
  // Four 100-tick frames drain the backlog with a fixed clock, preserving alpha = 0.25.
  for (let frame = 0; frame < 4; frame += 1) app.frame(40_025);
  expect(app.elapsed.textContent).toBe('40.0 s');
  expect(app.playback.textContent).toBe('Running');
  expect(app.aircraft.textContent).toBe('Taxiing');

  // S1 takes 16 s accelerating, then cruises for 220 - 64 - 32 = 124 m,
  // then brakes from 8 to 4 m/s.
  const s2StartSeconds = 16 + 124 / 8 + 4 / 0.75;
  const headingAt = (seconds: number) => -4 * (seconds - s2StartSeconds) / 30;
  const heading = headingAt(39.925);
  expect.soft(app.controller.snapshot.aircraft.headingRadians).toBeCloseTo(headingAt(40), 9);
  expectRenderedPose(context, app, {
    position: {
      x: expect.closeTo(1420 - 30 * Math.sin(heading), 8),
      y: expect.closeTo(370 + 30 * Math.cos(heading), 8),
    },
    headingRadians: expect.closeTo(heading, 9),
  });
});
