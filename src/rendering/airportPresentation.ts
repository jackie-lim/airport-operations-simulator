interface PresentationDetails {
  readonly terminalRoof: string;
  readonly routeHalo: string;
  readonly aircraftOutline: string;
  readonly aircraftLabelHalo: string;
  readonly runwayLineWidthMetres: number;
  readonly runwayDashMetres: readonly number[];
  readonly taxiwayLineWidthMetres: number;
  readonly holdingLineWidthMetres: number;
  readonly holdingDashMetres: readonly number[];
  readonly routeWidthPixels: number;
  readonly routeHaloWidthPixels: number;
  readonly aircraftOutlineWidthPixels: number;
  readonly infrastructureFont: string;
  readonly designatorFont: string;
  readonly aircraftFont: string;
}

export interface PresentationStyle {
  readonly terrain: string;
  readonly pavement: string;
  readonly runway: string;
  readonly apron: string;
  readonly terminal: string;
  readonly runwayMarking: string;
  readonly taxiwayMarking: string;
  readonly apronMarking?: string;
  readonly route: string;
  readonly aircraft: string;
  readonly aircraftLabel: string;
  readonly infrastructureLabel: string;
  readonly details?: PresentationDetails;
}

// The Aerodrome references and tokens are provisional presentation guidance.
export const aerodromeDetails: PresentationDetails = {
  terminalRoof: '#a5a9ab',
  routeHalo: '#f1f4f4',
  aircraftOutline: '#323b40',
  aircraftLabelHalo: '#f0f1e7',
  runwayLineWidthMetres: 2,
  runwayDashMetres: [30, 20],
  taxiwayLineWidthMetres: 2,
  holdingLineWidthMetres: 1.5,
  holdingDashMetres: [2.6, 2.5],
  routeWidthPixels: 2,
  routeHaloWidthPixels: 3.5,
  aircraftOutlineWidthPixels: 0.8,
  infrastructureFont: '500 11px system-ui, sans-serif',
  designatorFont: '600 10px system-ui, sans-serif',
  aircraftFont: '600 12px system-ui, sans-serif',
};

export const aerodromePresentation: PresentationStyle = {
  terrain: '#8b9b76',
  pavement: '#65696b',
  runway: '#484c50',
  apron: '#c6c3b7',
  terminal: '#666b70',
  runwayMarking: '#f5f3e9',
  taxiwayMarking: '#f2d168',
  apronMarking: '#856319',
  route: '#1760a6',
  aircraft: '#f9faf9',
  aircraftLabel: '#172431',
  infrastructureLabel: '#20291f',
  details: aerodromeDetails,
};
