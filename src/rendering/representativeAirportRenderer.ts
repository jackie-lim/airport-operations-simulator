import type { representativeAirport } from '../scenarios/representativeAirport';
import type { MeasuredRoute } from '../simulation/route';
import type { AircraftDimensions, AircraftPose, Point } from '../simulation/types';
import { aerodromeDetails, type PresentationStyle } from './airportPresentation';
import { worldToScreen, type ScreenTransform } from './coordinates';
import { traceMeasuredRoute } from './measuredRoutePath';

type RepresentativeAirport = typeof representativeAirport;

export interface RepresentativeScene {
  readonly airport: RepresentativeAirport;
  readonly route: MeasuredRoute;
  readonly aircraft: AircraftPose;
  readonly aircraftDimensions: AircraftDimensions;
  readonly aircraftLabel: string;
  readonly transform: ScreenTransform;
  readonly style: PresentationStyle;
}

export function getRepresentativeAirportBounds(airport: RepresentativeAirport) {
  const { runway, passengerApron, remoteApron, terminal, pavementRings } = airport;
  let minX: number = runway.min.x;
  let minY: number = runway.min.y;
  let maxX: number = runway.max.x;
  let maxY: number = runway.max.y;
  function include(x: number, y: number) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }

  for (const surface of [passengerApron, remoteApron, terminal]) {
    include(surface.min.x, surface.min.y);
    include(surface.max.x, surface.max.y);
  }
  for (const [x, y] of pavementRings[0]) include(x, y);
  return { min: { x: minX, y: minY }, max: { x: maxX, y: maxY } };
}

// Fractions of the full length and wingspan, with the nose along local +x.
const aircraftOutline = [
  [0.5, 0], [0.43, -0.045], [0.29, -0.056], [0.12, -0.056],
  [-0.2, -0.5], [-0.31, -0.5], [-0.16, -0.053], [-0.34, -0.044],
  [-0.43, -0.21], [-0.49, -0.21], [-0.455, -0.045], [-0.5, -0.025],
  [-0.5, 0.025], [-0.455, 0.045], [-0.49, 0.21], [-0.43, 0.21],
  [-0.34, 0.044], [-0.16, 0.053], [-0.31, 0.5], [-0.2, 0.5],
  [0.12, 0.056], [0.29, 0.056], [0.43, 0.045],
] as const;

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function renderRepresentativeAirport(context: CanvasRenderingContext2D, scene: RepresentativeScene): void {
  const { airport, route, aircraft, aircraftDimensions, aircraftLabel, transform, style } = scene;
  const {
    runway, parallelTaxiway, runwayAccesses, passengerApron, passengerConnections, passengerTaxilane,
    terminal, commercialStands, remoteApron, remoteAccess, remoteTaxilane, remoteStands,
  } = airport;
  const { scale } = transform;
  const { details = aerodromeDetails } = style;
  const screen = (point: Point) => worldToScreen(point, transform);

  function fillSurface({ min, max }: { min: Point; max: Point }, colour: string) {
    const { x, y } = screen(min);
    context.fillStyle = colour;
    context.fillRect(x, y, (max.x - min.x) * scale, (max.y - min.y) * scale);
  }

  function addLine(from: Point, to: Point) {
    const start = screen(from);
    const end = screen(to);
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
  }

  function stroke(colour: string, widthPixels: number, dashPixels: number[] = []) {
    context.strokeStyle = colour;
    context.lineWidth = widthPixels;
    context.setLineDash(dashPixels);
    context.stroke();
  }

  function label(text: string, point: Point, dx = 0, dy = 0) {
    const { x, y } = screen(point);
    context.fillText(text, x + dx, y + dy);
  }

  context.save();
  try {
    context.resetTransform();
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
    context.lineCap = 'butt';
    context.lineJoin = 'round';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = style.terrain;
    context.fillRect(0, 0, context.canvas.width, context.canvas.height);

    context.beginPath();
    for (const ring of airport.pavementRings) {
      const [firstX, firstY] = ring[0];
      const first = screen({ x: firstX, y: firstY });
      context.moveTo(first.x, first.y);
      for (let i = 1; i < ring.length; i += 1) {
        const [x, y] = ring[i];
        const point = screen({ x, y });
        context.lineTo(point.x, point.y);
      }
      context.closePath();
    }
    context.fillStyle = style.pavement;
    context.fill('evenodd');
    fillSurface(runway, style.runway);
    fillSurface(passengerApron, style.apron);
    fillSurface(remoteApron, style.apron);
    fillSurface(terminal, style.terminal);

    const roofInsetMetres = 5;
    fillSurface({
      min: { x: terminal.min.x + roofInsetMetres, y: terminal.min.y + roofInsetMetres },
      max: { x: terminal.max.x - roofInsetMetres, y: terminal.max.y - roofInsetMetres },
    }, details.terminalRoof);

    const runwayCentre = midpoint(runway.min, runway.max);
    const runwayWidth = runway.max.y - runway.min.y;
    context.beginPath();
    addLine({ x: runway.min.x + 105, y: runwayCentre.y }, { x: runway.max.x - 105, y: runwayCentre.y });
    stroke(style.runwayMarking, details.runwayLineWidthMetres * scale,
      details.runwayDashMetres.map((length) => length * scale));

    const designators = runway.id.slice(3).split('/');
    context.fillStyle = style.runwayMarking;
    context.font = details.designatorFont;
    const thresholds = [{ x: runway.min.x, direction: 1 }, { x: runway.max.x, direction: -1 }];
    for (const [index, { x, direction }] of thresholds.entries()) {
      const near = x + direction * 8;
      const far = x + direction * 32;
      for (const lateral of [-0.34, -0.17, 0.17, 0.34]) {
        const y = runwayCentre.y + lateral * runwayWidth;
        fillSurface({ min: { x: Math.min(near, far), y: y - 1.5 }, max: { x: Math.max(near, far), y: y + 1.5 } },
          style.runwayMarking);
      }
      label(designators[index], { x: x + direction * 67, y: runwayCentre.y });
    }

    const apronGroups = [
      { apron: passengerApron, connections: passengerConnections, stands: commercialStands, taxilane: passengerTaxilane },
      { apron: remoteApron, connections: [remoteAccess], stands: remoteStands, taxilane: remoteTaxilane },
    ];
    context.beginPath();
    addLine(parallelTaxiway.start, parallelTaxiway.end);
    for (const { start, end } of runwayAccesses) addLine({ x: start.x, y: runway.max.y }, end);
    for (const { apron, connections } of apronGroups) {
      for (const { start, end } of connections) addLine(start, { x: end.x, y: apron.min.y });
    }
    stroke(style.taxiwayMarking, details.taxiwayLineWidthMetres * scale);

    context.beginPath();
    for (const { apron, connections, stands, taxilane } of apronGroups) {
      for (const { end } of connections) addLine({ x: end.x, y: apron.min.y }, end);
      addLine(taxilane.start, taxilane.end);
      for (const { position } of stands) {
        addLine({ x: position.x, y: taxilane.start.y }, position);
        addLine({ x: position.x - 6, y: position.y }, { x: position.x + 6, y: position.y });
      }
    }
    stroke(style.apronMarking ?? style.taxiwayMarking, details.taxiwayLineWidthMetres * scale);

    const holdHalfWidth = airport.nominalTaxiwayWidthMetres / 2 - 0.5;
    const approachSign = airport.departure.holdingBoundary.approachSide === 'increasing-y' ? 1 : -1;
    for (const side of [approachSign, -approachSign]) {
      context.beginPath();
      for (const { holding: { position } } of runwayAccesses) {
        for (const offset of [1.25, 3.75]) {
          const y = position.y + side * offset;
          addLine({ x: position.x - holdHalfWidth, y }, { x: position.x + holdHalfWidth, y });
        }
      }
      const dash = side === approachSign ? [] : details.holdingDashMetres.map((length) => length * scale);
      stroke(style.taxiwayMarking, details.holdingLineWidthMetres * scale, dash);
    }

    traceMeasuredRoute(context, transform, route);
    stroke(details.routeHalo, details.routeHaloWidthPixels);
    stroke(style.route, details.routeWidthPixels);

    context.fillStyle = style.infrastructureLabel;
    context.font = details.infrastructureFont;
    label(runway.id, { x: runwayCentre.x, y: runway.min.y }, 0, -11);
    // Place A on the uninterrupted stretch between E2 and P1.
    const taxiwayLabelAnchor = midpoint(runwayAccesses[1].end, passengerConnections[0].start);
    label(parallelTaxiway.id, taxiwayLabelAnchor, 0, -9);
    for (const access of runwayAccesses) {
      label(access.holding.id, access.holding.position, 15);
      label(access.id, midpoint(access.holding.position, access.end), 15);
    }
    for (const connection of [...passengerConnections, remoteAccess]) {
      label(connection.id, midpoint(connection.start, connection.end), 16);
    }
    for (const lane of [passengerTaxilane, remoteTaxilane]) {
      label(lane.id, midpoint(lane.start, lane.end), 0, 10);
    }
    for (const apron of [passengerApron, remoteApron]) label(apron.id, apron.min, 18, 10);
    label(`Terminal ${terminal.id}`, midpoint(terminal.min, terminal.max));
    for (const { stands } of apronGroups) {
      for (const { id, position } of stands) label(id, position, 0, 9);
    }

    const position = screen(aircraft.position);
    const length = aircraftDimensions.lengthMetres * scale;
    const span = aircraftDimensions.wingspanMetres * scale;
    context.translate(position.x, position.y);
    context.rotate(aircraft.headingRadians);
    context.beginPath();
    const [noseX, noseY] = aircraftOutline[0];
    context.moveTo(noseX * length, noseY * span);
    for (const [x, y] of aircraftOutline.slice(1)) context.lineTo(x * length, y * span);
    context.closePath();
    context.fillStyle = style.aircraft;
    context.fill();
    stroke(details.aircraftOutline, details.aircraftOutlineWidthPixels);

    context.resetTransform();
    context.font = details.aircraftFont;
    context.textAlign = 'right';
    context.fillStyle = style.aircraftLabel;
    context.strokeStyle = details.aircraftLabelHalo;
    context.lineWidth = 2.5;
    // Keep the label clear of the access and holding IDs to the right of the taxiway.
    const labelX = position.x - 8;
    const labelY = position.y - Math.hypot(length, span) / 2 - 8;
    context.strokeText(aircraftLabel, labelX, labelY);
    context.fillText(aircraftLabel, labelX, labelY);
  } finally {
    context.restore();
  }
}
