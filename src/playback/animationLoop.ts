import type { createPlaybackController, PlaybackCommand } from './controller';

interface FrameScheduler {
  now(): number;
  requestFrame(callback: () => void): number;
  cancelFrame(id: number): void;
}

export function createAnimationLoop(
  playback: ReturnType<typeof createPlaybackController>,
  scheduler: FrameScheduler,
  present: () => void,
) {
  let pendingFrame: { id: number } | null = null;

  function scheduleFrame() {
    if (pendingFrame !== null || playback.status !== 'running') {
      return;
    }

    const frame = {
      id: scheduler.requestFrame(() => {
        // An old callback must leave a newer request alone, even after playback resumes.
        if (pendingFrame !== frame) {
          return;
        }

        pendingFrame = null;
        const previousSnapshot = playback.snapshot;
        playback.update(scheduler.now());
        if (playback.snapshot !== previousSnapshot) {
          present();
        }
        scheduleFrame();
      }),
    };
    pendingFrame = frame;
  }

  function dispatch(command: PlaybackCommand) {
    const previousSnapshot = playback.snapshot;
    const previousStatus = playback.status;
    playback.dispatch(command, scheduler.now());

    if (playback.status !== 'running' && pendingFrame !== null) {
      const { id } = pendingFrame;
      pendingFrame = null;
      scheduler.cancelFrame(id);
    }

    if (playback.snapshot !== previousSnapshot || playback.status !== previousStatus) {
      present();
    }
    scheduleFrame();
  }

  return { dispatch };
}
