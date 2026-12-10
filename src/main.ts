import { createAnimationLoop } from './playback/animationLoop';
import { createPlaybackController } from './playback/controller';
import { renderAirport } from './rendering/airportRenderer';
import { syntheticAirport } from './scenarios/syntheticAirport';
import { getElapsedTimeMs } from './simulation/engine';

const canvas = document.querySelector<HTMLCanvasElement>('#airport');
const context = canvas?.getContext('2d') ?? null;
const renderStatus = document.querySelector('#render-status');
const elapsedTime = document.querySelector('#elapsed-time');
const playbackStatus = document.querySelector('#playback-status');
const aircraftStatus = document.querySelector('#aircraft-status');

if (context === null && renderStatus !== null) {
  renderStatus.textContent = 'Canvas 2D is unavailable in this browser.';
}

const playback = createPlaybackController(syntheticAirport.simulation);
const statusLabels = { ready: 'Ready', running: 'Running', paused: 'Paused' };

function setText(element: Element | null, text: string) {
  if (element !== null && element.textContent !== text) {
    element.textContent = text;
  }
}

function present() {
  const { snapshot, status } = playback;
  if (context !== null) {
    renderAirport(context, syntheticAirport, snapshot);
  }
  setText(elapsedTime, `${(getElapsedTimeMs(snapshot) / 1_000).toFixed(1)} s`);
  setText(playbackStatus, statusLabels[status]);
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

document.querySelector('#start')?.addEventListener('click', () => loop.dispatch('start'));
document.querySelector('#pause')?.addEventListener('click', () => loop.dispatch('pause'));
document.querySelector('#reset')?.addEventListener('click', () => loop.dispatch('reset'));
present();
