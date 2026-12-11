import { expect, test } from 'vitest';

import { representativeAirport as airport } from '../src/scenarios/representativeAirport';
import { measureRoute, sampleRoute } from '../src/simulation/route';

test('preserves the B-R3 infrastructure and its route references', () => {
  const { runway, parallelTaxiway, runwayAccesses, passengerConnections, commercialStands, remoteStands } = airport;
  expect(runway.id).toBe('RWY09/27');
  expect([runway.min.x, runway.max.x, runway.min.y, runway.max.y]).toEqual([0, 2600, -22.5, 22.5]);
  expect(parallelTaxiway).toEqual({ id: 'A', start: { x: 45, y: 260 }, end: { x: 2555, y: 260 } });
  expect(airport.nominalTaxiwayWidthMetres).toBe(18);
  expect(runwayAccesses.map(({ id, holding }) => [id, holding.id, holding.position.x, holding.position.y])).toEqual([
    ['E1', 'H1', 45, 100], ['E2', 'H2', 600, 100], ['E3', 'H3', 1300, 100],
    ['E4', 'H4', 2000, 100], ['E5', 'H5', 2555, 100],
  ]);
  expect(passengerConnections.map(({ id, start }) => [id, start.x])).toEqual([['P1', 1020], ['P2', 1450]]);
  expect(commercialStands.map(({ id }) => id)).toEqual(['S01', 'S02', 'S03', 'S04', 'S05', 'S06']);
  expect(remoteStands.map(({ id }) => id)).toEqual(['R01', 'R02']);
  expect([
    airport.passengerApron.id, airport.passengerTaxilane.id, airport.terminal.id,
    airport.remoteApron.id, airport.remoteAccess.id, airport.remoteTaxilane.id,
  ]).toEqual(['AP1', 'L1', 'T1', 'AP2', 'RP1', 'L2']);
  expect(airport.departure.infrastructureIds).toEqual([
    airport.passengerTaxilane.id, passengerConnections[1].id, parallelTaxiway.id,
    runwayAccesses[4].id, runwayAccesses[4].holding.id,
  ]);
});

test('preserves every ordered B-R3 pavement coordinate and closes all six rings', async () => {
  expect(airport.pavementRings.map(ring => ring.length)).toEqual([220, 80, 115, 116, 121, 112]);
  for (const ring of airport.pavementRings) {
    expect(ring.at(-1)).toEqual(ring[0]);
  }
  const coordinates = new TextEncoder().encode(JSON.stringify(airport.pavementRings));
  const digest = await crypto.subtle.digest('SHA-256', coordinates);
  // SHA-256 of JSON.stringify(coordinates) parsed directly from the verified GeoJSON.
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  expect(hex).toBe('dd5f171a9f37559cd1494441ded322bf924a3b36e5356166e8b9241d3ec8cc83');
});

test('measures the seven supplied segments and reproduces the terminal clearance reference', () => {
  const { departure, aircraftDimensions } = airport;
  const route = measureRoute(departure.segments);
  const joins = [[1420, 400], [1450, 370], [1450, 290], [1480, 260], [2525, 260], [2555, 230], [2555, 124]];
  expect(route.segments.map(({ id, kind, speedLimitMetresPerSecond }) => [id, kind, speedLimitMetresPerSecond])).toEqual([
    ['S1', 'straight', 8], ['S2', 'arc', 4], ['S3', 'straight', 8], ['S4', 'arc', 4],
    ['S5', 'straight', 8], ['S6', 'arc', 4], ['S7', 'straight', 8],
  ]);
  route.segments.forEach(({ end }, index) => {
    expect(end.x).toBeCloseTo(joins[index][0], 9);
    expect(end.y).toBeCloseTo(joins[index][1], 9);
  });
  expect(route.lengthMetres).toBeCloseTo(1592.3716694115408, 9);
  const initial = sampleRoute(route, 0);
  expect(initial.position).toEqual({ x: 1200, y: 400 });
  expect(initial.position).toEqual(departure.initialPose.position);
  expect(initial.headingRadians).toBe(departure.initialPose.headingRadians);
  expect(initial.headingRadians).toBe(0);

  const terminal = sampleRoute(route, route.lengthMetres);
  expect(terminal.position).toEqual({ x: 2555, y: 124 });
  expect(terminal.headingRadians).toBe(-Math.PI / 2);
  expect(aircraftDimensions).toEqual({ lengthMetres: 37.57, wingspanMetres: 35.8 });
  expect(departure.movement).toEqual({
    initialSpeedMetresPerSecond: 0,
    accelerationMetresPerSecondSquared: 0.5,
    brakingDecelerationMetresPerSecondSquared: 0.75,
    timeStepMs: 100,
  });
  expect(departure.holdingBoundary).toEqual({ yMetres: 100, approachSide: 'increasing-y' });
  expect(departure.minimumClearanceMetres).toBe(5);
  const terminalClearance = terminal.position.y - aircraftDimensions.lengthMetres / 2 - departure.holdingBoundary.yMetres;
  expect(terminalClearance).toBeCloseTo(5.215, 9);
  expect(terminalClearance).toBeGreaterThanOrEqual(departure.minimumClearanceMetres);
});
