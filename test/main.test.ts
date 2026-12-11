// @vitest-environment node

import { afterEach, expect, test, vi } from 'vitest';
import { renderHoldingApproach } from '../src/rendering/airportRenderer';
import { referenceHoldingApproach } from '../src/scenarios/holdingApproach';
import { createSimulation } from '../src/simulation/engine';

vi.mock('../src/rendering/airportRenderer', () => ({ renderHoldingApproach: vi.fn() }));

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
  const canvas = { getContext: vi.fn(() => context) };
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
  return {
    canvas, figure, message, elapsed, playback, aircraft, start, pause, reset, callbacks, now,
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
  expect(app.aircraft.textContent).toBe('At stand');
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
  app.frame(130_500);
  expect(app.elapsed.textContent).toBe('11.0 s');
  expect(app.playback.textContent).toBe('Catching up');

  for (let frame = 0; frame < 12; frame += 1) app.frame(130_500);
  expect(app.elapsed.textContent).toBe('128.6 s');
  expect(app.playback.textContent).toBe('Running');
  expect(app.aircraft.textContent).toBe('Holding short');
  app.frame(131_500);
  expect(app.elapsed.textContent).toBe('129.6 s');
  expect(app.aircraft.textContent).toBe('Holding short');

  app.reset.click();
  expect(app.start.textContent).toBe('Start');
  expect(app.playback.textContent).toBe('Ready');
  expect(app.elapsed.textContent).toBe('0.0 s');
  expect(app.aircraft.textContent).toBe('At stand');
  expect(app.callbacks.size).toBe(0);
  expect(app.figure.hidden).toBe(true);
  expect(renderHoldingApproach).not.toHaveBeenCalled();
});

test('reveals the initially hidden airport figure and renders when Canvas 2D is available', async () => {
  const context = {};
  const app = await loadApp(context);

  expect(app.canvas.getContext).toHaveBeenCalledExactlyOnceWith('2d');
  expect(app.figure.hidden).toBe(false);
  expect(app.message.textContent).toBe('');
  const { route, aircraft } = createSimulation(referenceHoldingApproach);
  const { boundary } = referenceHoldingApproach.holding;
  const initialPose = { position: aircraft.position, headingRadians: aircraft.headingRadians };
  expect(renderHoldingApproach).toHaveBeenCalledExactlyOnceWith(context, route, boundary, initialPose);

  app.start.click();
  app.frame(100);
  expect(app.elapsed.textContent).toBe('0.1 s');
  expect(renderHoldingApproach).toHaveBeenLastCalledWith(context, route, boundary, initialPose);
  app.frame(150);
  expect(app.elapsed.textContent).toBe('0.1 s');
  expect(renderHoldingApproach).toHaveBeenLastCalledWith(context, route, boundary, {
    position: { x: 400, y: expect.closeTo(519.99875, 8) }, headingRadians: -Math.PI / 2,
  });
});
