import { renderAirport } from './rendering/airportRenderer';
import { syntheticAirport } from './scenarios/syntheticAirport';
import { createSimulation } from './simulation/engine';

const canvas = document.querySelector('#airport');
const status = document.querySelector('#render-status');
const context = canvas instanceof HTMLCanvasElement ? canvas.getContext('2d') : null;

if (context === null) {
  if (status !== null) {
    status.textContent = 'Canvas 2D is unavailable in this browser.';
  }
} else {
  const initial = createSimulation(syntheticAirport.simulation);
  renderAirport(context, syntheticAirport, initial);
}
