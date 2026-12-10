import { createAnimationLoop } from './playback/animationLoop';
import { createPlaybackController, type PlaybackCommand } from './playback/controller';
import { renderAirport } from './rendering/airportRenderer';
import { syntheticAirport } from './scenarios/syntheticAirport';
import { getElapsedTimeMs } from './simulation/engine';

const canvas = document.querySelector<HTMLCanvasElement>('#airport');
const context = canvas?.getContext('2d') ?? null;
const airportView = document.querySelector<HTMLElement>('#airport-view');
const renderStatus = document.querySelector('#render-status');
const elapsedTime = document.querySelector('#elapsed-time');
const playbackStatus = document.querySelector('#playback-status');
const aircraftStatus = document.querySelector('#aircraft-status');
const start = document.querySelector<HTMLButtonElement>('#start');
const pause = document.querySelector<HTMLButtonElement>('#pause');
const reset = document.querySelector<HTMLButtonElement>('#reset');

if (airportView !== null) {
  airportView.hidden = context === null;
}
if (context === null && renderStatus !== null) {
  renderStatus.textContent = 'The airport view requires Canvas 2D. Playback controls and readouts are still available.';
}

const playback = createPlaybackController(syntheticAirport.simulation);
const statusLabels = { ready: 'Ready', running: 'Running', paused: 'Paused' };

function setText(element: Element | null, text: string) {
  if (element !== null && element.textContent !== text) {
    element.textContent = text;
  }
}

function setControlAvailability(button: HTMLButtonElement | null, available: boolean) {
  const disabled = String(!available);
  if (button !== null && button.getAttribute('aria-disabled') !== disabled) {
    button.setAttribute('aria-disabled', disabled);
  }
}

function present() {
  const { snapshot, status } = playback;
  if (context !== null) {
    renderAirport(context, syntheticAirport, snapshot);
  }
  setText(elapsedTime, `${(getElapsedTimeMs(snapshot) / 1_000).toFixed(1)} s`);
  setText(playbackStatus, statusLabels[status]);
  setText(start, status === 'paused' ? 'Resume' : 'Start');
  setControlAvailability(start, status !== 'running');
  setControlAvailability(pause, status === 'running');
  setControlAvailability(reset, status !== 'ready');
  const routeStatus = snapshot.aircraft.nextWaypointIndex === null
    ? 'Arrived'
    : snapshot.tick === 0 ? 'At stand' : 'En route';
  setText(aircraftStatus, routeStatus);
}

const loop = createAnimationLoop(playback, {
  now: () => performance.now(),
  requestFrame: (callback) => window.requestAnimationFrame(callback),
  cancelFrame: (id) => window.cancelAnimationFrame(id),
}, present);

function bindControl(button: HTMLButtonElement | null, command: PlaybackCommand) {
  button?.addEventListener('click', () => {
    // Keep the focused button in the tab order when its availability changes.
    if (button.getAttribute('aria-disabled') !== 'true') {
      loop.dispatch(command);
    }
  });
}

bindControl(start, 'start');
bindControl(pause, 'pause');
bindControl(reset, 'reset');
present();
