import { advanceSimulation, createSimulation } from '../simulation/engine';
import type { SimulationConfig } from '../simulation/types';

export type PlaybackCommand = 'start' | 'pause' | 'reset';
export type PlaybackStatus = 'ready' | 'running' | 'paused';

export function createPlaybackController(config: SimulationConfig) {
  const initial = createSimulation(config);
  let snapshot = initial;
  let status: PlaybackStatus = 'ready';
  let lastTimestampMs = 0;
  let runStartedAtMs = 0;
  let previousRunningMs = 0;

  function runningTimeAt(timestampMs: number) {
    return previousRunningMs + (timestampMs - runStartedAtMs);
  }

  function update(timestampMs: number) {
    if (!Number.isFinite(timestampMs) || timestampMs < lastTimestampMs) {
      throw new RangeError('Playback timestamps must be finite, non-negative and nondecreasing.');
    }

    if (status === 'running') {
      // Anchor to the start of this running interval so frame partitioning adds no rounding.
      const dueTick = Math.floor(runningTimeAt(timestampMs) / initial.config.timeStepMs);
      snapshot = advanceSimulation(snapshot, dueTick - snapshot.tick);
    }
    lastTimestampMs = timestampMs;
  }

  function dispatch(command: PlaybackCommand, timestampMs: number) {
    update(timestampMs);

    switch (command) {
      case 'start':
        if (status !== 'running') {
          runStartedAtMs = timestampMs;
          status = 'running';
        }
        break;
      case 'pause':
        if (status === 'running') {
          previousRunningMs = runningTimeAt(timestampMs);
          status = 'paused';
        }
        break;
      case 'reset':
        snapshot = initial;
        previousRunningMs = 0;
        status = 'ready';
        break;
    }
  }

  return {
    get snapshot() { return snapshot; },
    get status() { return status; },
    update,
    dispatch,
  };
}
