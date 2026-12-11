import { advanceSimulation, createSimulation } from '../simulation/engine';
import { sampleRoute } from '../simulation/route';
import type { AircraftPose, SimulationConfig, SimulationState } from '../simulation/types';

export type PlaybackCommand = 'start' | 'pause' | 'reset';
export type PlaybackStatus = 'ready' | 'running' | 'paused';

interface PlaybackOptions {
  readonly maxTicksPerFrame?: number;
  readonly processingBudgetMs?: number;
  readonly processingNow?: () => number;
}

interface PlaybackPresentation {
  readonly aircraft: AircraftPose;
  readonly routeProgressMetres: number;
  readonly alpha: number;
}

function interpolate(
  previous: SimulationState, current: SimulationState, alpha: number,
): PlaybackPresentation {
  const from = previous.aircraft.routeProgressMetres;
  const to = current.aircraft.routeProgressMetres;
  const routeProgressMetres = alpha === 1 ? to : Math.min(to, from + alpha * (to - from));
  const { position, headingRadians } = routeProgressMetres === to ? current.aircraft
    : routeProgressMetres === from ? previous.aircraft
    : sampleRoute(current.route, routeProgressMetres);
  return { aircraft: { position, headingRadians }, routeProgressMetres, alpha };
}

export function createPlaybackController(config: SimulationConfig, {
  maxTicksPerFrame = 100,
  processingBudgetMs = 4,
  processingNow = () => performance.now(),
}: PlaybackOptions = {}) {
  if (!Number.isSafeInteger(maxTicksPerFrame) || maxTicksPerFrame < 1) {
    throw new RangeError('Maximum ticks per frame must be a positive safe integer.');
  }
  if (!Number.isFinite(processingBudgetMs) || processingBudgetMs < 0) {
    throw new RangeError('Processing budget must be finite and non-negative.');
  }

  const initial = createSimulation(config);
  const initialPresentation = interpolate(initial, initial, 0);
  const { timeStepMs } = initial.config;
  let snapshot = initial;
  let previousSnapshot = initial;
  let presentation = initialPresentation;
  let status: PlaybackStatus = 'ready';
  let lastTimestampMs = 0;
  let runStartedAtMs = 0;
  let previousRunningMs = 0;
  let activeRunningMs = 0;
  let targetTick = 0;

  function outstandingTicks() {
    return targetTick - snapshot.tick;
  }

  function recordTime(timestampMs: number, reset = false) {
    if (!Number.isFinite(timestampMs) || timestampMs < lastTimestampMs) {
      throw new RangeError('Playback timestamps must be finite, non-negative and nondecreasing.');
    }

    if (status === 'running' && !reset) {
      // Anchor to the start of this running interval so frame partitioning adds no rounding.
      const runningMs = previousRunningMs + (timestampMs - runStartedAtMs);
      const dueTick = Math.floor(runningMs / timeStepMs);
      if (!Number.isSafeInteger(dueTick) || !Number.isFinite(dueTick * timeStepMs)) {
        throw new RangeError('Requested simulation time is out of range.');
      }
      activeRunningMs = runningMs;
      targetTick = dueTick;
    }
    lastTimestampMs = timestampMs;
  }

  function update(timestampMs: number) {
    recordTime(timestampMs);
    if (status !== 'running') {
      return;
    }

    const dueThisFrame = Math.min(outstandingTicks(), maxTicksPerFrame);
    if (dueThisFrame > 0) {
      const startedAt = processingNow();
      for (let tick = 0; tick < dueThisFrame; tick += 1) {
        // Always complete the first tick. A synchronous tick cannot be preempted.
        if (tick > 0 && processingNow() - startedAt >= processingBudgetMs) {
          break;
        }
        const next = advanceSimulation(snapshot);
        previousSnapshot = snapshot;
        snapshot = next;
      }
    }

    // Present active time minus one tick, clamped to the adjacent snapshot interval.
    // While behind, that time is at or beyond the latest completed tick.
    const alpha = snapshot.tick === 0 ? 0
      : outstandingTicks() > 0 || snapshot.aircraft.nextWaypointIndex === null ? 1
      : Math.max(0, Math.min(1, activeRunningMs / timeStepMs - snapshot.tick));
    presentation = interpolate(previousSnapshot, snapshot, alpha);
  }

  function dispatch(command: PlaybackCommand, timestampMs: number) {
    recordTime(timestampMs, command === 'reset');

    switch (command) {
      case 'start':
        if (status !== 'running') {
          runStartedAtMs = timestampMs;
          status = 'running';
        }
        break;
      case 'pause':
        if (status === 'running') {
          previousRunningMs = activeRunningMs;
          status = 'paused';
        }
        break;
      case 'reset':
        snapshot = initial;
        previousSnapshot = initial;
        presentation = initialPresentation;
        previousRunningMs = 0;
        activeRunningMs = 0;
        targetTick = 0;
        status = 'ready';
        break;
    }
  }

  return {
    get snapshot() { return snapshot; },
    get status() { return status; },
    get presentation() { return presentation; },
    get activeRunningMs() { return activeRunningMs; },
    get targetTick() { return targetTick; },
    get outstandingTicks() { return outstandingTicks(); },
    get catchingUp() { return status === 'running' && outstandingTicks() > 0; },
    update,
    dispatch,
  };
}
