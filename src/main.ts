import { createAnimationLoop } from './playback/animationLoop';
import { createPlaybackController, type PlaybackCommand } from './playback/controller';
import { aerodromePresentation } from './rendering/airportPresentation';
import { getRepresentativeAirportBounds, renderRepresentativeAirport } from './rendering/airportRenderer';
import { fitWorldToCanvas } from './rendering/coordinates';
import { representativeAirport } from './scenarios/representativeAirport';
import { representativeDeparture } from './scenarios/representativeDeparture';
import { getElapsedTimeMs } from './simulation/engine';
import type { AircraftOperationalState } from './simulation/types';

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

const playback = createPlaybackController(representativeDeparture);
const transform = context === null ? null : fitWorldToCanvas(
  getRepresentativeAirportBounds(representativeAirport), context.canvas.width, context.canvas.height, 32,
);
const statusLabels = { ready: 'Ready', running: 'Running', paused: 'Paused' };
const aircraftLabels: Record<AircraftOperationalState, string> = {
  'at-stand': 'At stand',
  'ready-to-taxi': 'Ready to taxi',
  taxiing: 'Taxiing',
  'holding-short': 'Holding short',
};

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
  const { snapshot, status, presentation, catchingUp, outstandingTicks } = playback;
  if (context !== null && transform !== null) {
    renderRepresentativeAirport(context, {
      airport: representativeAirport,
      route: snapshot.route,
      aircraft: presentation.aircraft,
      aircraftDimensions: representativeAirport.aircraftDimensions,
      aircraftLabel: snapshot.aircraft.id,
      transform,
      style: aerodromePresentation,
    });
  }
  setText(elapsedTime, `${(getElapsedTimeMs(snapshot) / 1_000).toFixed(1)} s`);
  setText(playbackStatus, catchingUp ? 'Catching up'
    : status === 'paused' && outstandingTicks > 0 ? 'Paused (ticks pending)' : statusLabels[status]);
  setText(start, status === 'paused' ? 'Resume' : 'Start');
  setControlAvailability(start, status !== 'running');
  setControlAvailability(pause, status === 'running');
  setControlAvailability(reset, status !== 'ready');
  const { operationalState } = snapshot.aircraft;
  if (operationalState !== undefined) {
    setText(aircraftStatus, aircraftLabels[operationalState]);
  }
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
