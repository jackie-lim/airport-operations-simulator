// @vitest-environment node

import { expect, test, vi } from 'vitest';
import { createAnimationLoop } from '../src/playback/animationLoop';
import { createPlaybackController, type PlaybackCommand } from '../src/playback/controller';
import { syntheticAirport } from '../src/scenarios/syntheticAirport';

function setupLoop() {
  const playback = createPlaybackController(syntheticAirport.simulation);
  const callbacks = new Map<number, () => void>();
  let timestampMs = 0;
  let nextId = 0;
  const present = vi.fn(() => ({ tick: playback.snapshot.tick, status: playback.status }));
  const requestFrame = vi.fn((callback: () => void) => {
    const id = nextId++;
    callbacks.set(id, callback);
    return id;
  });
  const cancelFrame = vi.fn((id: number) => { callbacks.delete(id); });
  const loop = createAnimationLoop(playback, { now: () => timestampMs, requestFrame, cancelFrame }, present);

  return {
    callbacks, playback, present, requestFrame, cancelFrame,
    dispatch(command: PlaybackCommand, at: number) {
      timestampMs = at;
      loop.dispatch(command);
    },
    frame(id: number, at: number) {
      timestampMs = at;
      const callback = callbacks.get(id);
      if (callback === undefined) {
        throw new Error(`No pending frame with ID ${id}.`);
      }
      callbacks.delete(id);
      callback();
    },
  };
}

test('keeps one pending frame and presents only when ticks or playback status change', () => {
  const loop = setupLoop();
  expect(loop.callbacks.size).toBe(0);
  loop.dispatch('start', 50);
  loop.dispatch('start', 55);
  expect(loop.requestFrame).toHaveBeenCalledTimes(1);
  expect(loop.present).toHaveBeenCalledTimes(1);

  loop.frame(0, 65);
  expect(loop.playback.snapshot.tick).toBe(0);
  expect(loop.present).toHaveBeenCalledTimes(1);
  expect([...loop.callbacks.keys()]).toEqual([1]);

  loop.frame(1, 370);
  expect(loop.playback.snapshot.tick).toBe(3);
  expect(loop.present).toHaveLastReturnedWith({ tick: 3, status: 'running' });
  loop.dispatch('start', 451);
  expect(loop.present).toHaveLastReturnedWith({ tick: 4, status: 'running' });
  expect([...loop.callbacks.keys()]).toEqual([2]);

  loop.dispatch('pause', 550);
  expect(loop.present).toHaveLastReturnedWith({ tick: 5, status: 'paused' });
  expect(loop.cancelFrame).toHaveBeenCalledExactlyOnceWith(2);
  loop.dispatch('pause', 800);
  expect(loop.callbacks.size).toBe(0);
  expect(loop.requestFrame).toHaveBeenCalledTimes(3);
});

test.each(['pause', 'reset'] as const)('stale callbacks after %s stay inert even after start', (command) => {
  const loop = setupLoop();
  loop.dispatch('start', 0);
  const staleFrame = loop.callbacks.get(0)!;
  loop.dispatch(command, 150);
  const stopped = loop.playback.snapshot;
  expect(stopped.tick).toBe(command === 'pause' ? 1 : 0);
  expect(loop.cancelFrame).toHaveBeenCalledExactlyOnceWith(0);

  staleFrame();
  expect(loop.playback.snapshot).toBe(stopped);
  expect(loop.callbacks.size).toBe(0);
  expect(loop.present).toHaveBeenCalledTimes(2);

  loop.dispatch('start', 1_000);
  loop.frame(1, 1_200);
  const running = loop.playback.snapshot;
  expect(running.tick).toBe(command === 'pause' ? 3 : 2);
  staleFrame();
  expect(loop.playback.snapshot).toBe(running);
  expect([...loop.callbacks.keys()]).toEqual([2]);
  expect(loop.present).toHaveBeenCalledTimes(4);

  loop.frame(2, 1_300);
  expect(loop.playback.snapshot.tick).toBe(running.tick + 1);
  expect([...loop.callbacks.keys()]).toEqual([3]);
});
