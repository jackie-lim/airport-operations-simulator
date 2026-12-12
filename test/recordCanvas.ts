import type { Point } from '../src/simulation/types';

type PathCommand =
  | { kind: 'move' | 'line'; point: Point }
  | { kind: 'close' }
  | { kind: 'arc'; centre: Point; radius: number; start: number; end: number; anticlockwise: boolean };

interface State {
  matrix: readonly [number, number, number, number, number, number];
  fillStyle: string;
  strokeStyle: string;
  dash: readonly number[];
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  globalAlpha: number;
  globalCompositeOperation: string;
}

const identity = [1, 0, 0, 1, 0, 0] as const;

// Records the subset of Canvas 2D used by the drawing contract, in screen pixels.
// This is a command recorder, with no browser rasterisation or text metrics.
export function recordCanvas() {
  const fills: { colour: string; path: readonly PathCommand[]; rule: CanvasFillRule }[] = [];
  const strokes: { colour: string; path: readonly PathCommand[]; dash: readonly number[] }[] = [];
  const labels: { text: string; colour: string; point: Point; angle: number; font: string; scale: number }[] = [];
  const state: State = {
    matrix: identity, fillStyle: '#000000', strokeStyle: '#000000', dash: [],
    lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', font: '10px sans-serif',
    textAlign: 'start', textBaseline: 'alphabetic', globalAlpha: 1, globalCompositeOperation: 'source-over',
  };
  const stack: State[] = [];
  let path: PathCommand[] = [];

  function point(x: number, y: number): Point {
    const [a, b, c, d, e, f] = state.matrix;
    return { x: a * x + c * y + e, y: b * x + d * y + f };
  }

  function transform(a: number, b: number, c: number, d: number, e: number, f: number) {
    const [A, B, C, D, E, F] = state.matrix;
    state.matrix = [
      A * a + C * b, B * a + D * b, A * c + C * d, B * c + D * d,
      A * e + C * f + E, B * e + D * f + F,
    ];
  }

  function rectangle(x: number, y: number, w: number, h: number): PathCommand[] {
    return [
      { kind: 'move', point: point(x, y) },
      { kind: 'line', point: point(x + w, y) },
      { kind: 'line', point: point(x + w, y + h) },
      { kind: 'line', point: point(x, y + h) },
      { kind: 'close' },
    ];
  }

  const canvas = {
    canvas: { width: 1500, height: 700 },
    get fillStyle() { return state.fillStyle; },
    set fillStyle(value: string) { state.fillStyle = value; },
    get strokeStyle() { return state.strokeStyle; },
    set strokeStyle(value: string) { state.strokeStyle = value; },
    get lineWidth() { return state.lineWidth; },
    set lineWidth(value: number) { state.lineWidth = value; },
    get lineCap() { return state.lineCap; },
    set lineCap(value: CanvasLineCap) { state.lineCap = value; },
    get lineJoin() { return state.lineJoin; },
    set lineJoin(value: CanvasLineJoin) { state.lineJoin = value; },
    get font() { return state.font; },
    set font(value: string) { state.font = value; },
    get textAlign() { return state.textAlign; },
    set textAlign(value: CanvasTextAlign) { state.textAlign = value; },
    get textBaseline() { return state.textBaseline; },
    set textBaseline(value: CanvasTextBaseline) { state.textBaseline = value; },
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(value: number) { state.globalAlpha = value; },
    get globalCompositeOperation() { return state.globalCompositeOperation; },
    set globalCompositeOperation(value: string) { state.globalCompositeOperation = value; },
    transform,
    setTransform(a: number, b: number, c: number, d: number, e: number, f: number) {
      state.matrix = [a, b, c, d, e, f];
    },
    resetTransform() { state.matrix = identity; },
    translate(x: number, y: number) { transform(1, 0, 0, 1, x, y); },
    scale(x: number, y: number) { transform(x, 0, 0, y, 0, 0); },
    rotate(angle: number) {
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      transform(c, s, -s, c, 0, 0);
    },
    save() { stack.push({ ...state }); },
    restore() { Object.assign(state, stack.pop()); },
    beginPath() { path = []; },
    closePath() { path.push({ kind: 'close' }); },
    moveTo(x: number, y: number) { path.push({ kind: 'move', point: point(x, y) }); },
    lineTo(x: number, y: number) { path.push({ kind: 'line', point: point(x, y) }); },
    arc(x: number, y: number, radius: number, start: number, end: number, anticlockwise = false) {
      const [a, b, c, d] = state.matrix;
      const scale = Math.hypot(a, b);
      if (Math.abs(Math.hypot(c, d) - scale) > 1e-9 || Math.abs(a * c + b * d) > 1e-9
        || a * d - b * c <= 0) throw new Error('Expected uniform Canvas arc scaling.');
      const angle = Math.atan2(b, a);
      path.push({ kind: 'arc', centre: point(x, y), radius: radius * scale,
        start: start + angle, end: end + angle, anticlockwise });
    },
    rect(x: number, y: number, w: number, h: number) { path.push(...rectangle(x, y, w, h)); },
    fill(rule: CanvasFillRule = 'nonzero') {
      fills.push({ colour: state.fillStyle, path: [...path], rule });
    },
    fillRect(x: number, y: number, w: number, h: number) {
      fills.push({ colour: state.fillStyle, path: rectangle(x, y, w, h), rule: 'nonzero' });
    },
    strokeRect(x: number, y: number, w: number, h: number) {
      strokes.push({ colour: state.strokeStyle, path: rectangle(x, y, w, h), dash: state.dash });
    },
    stroke() { strokes.push({ colour: state.strokeStyle, path: [...path], dash: state.dash }); },
    setLineDash(dash: number[]) { state.dash = [...dash]; },
    getLineDash() { return [...state.dash]; },
    fillText(text: string, x: number, y: number) {
      const [a, b] = state.matrix;
      labels.push({ text, point: point(x, y), colour: state.fillStyle,
        angle: Math.atan2(b, a), font: state.font, scale: Math.hypot(a, b) });
    },
    strokeText() {}, // The optional text outline is outside the geometry oracle.
    clearRect() {},
  };

  return {
    // Bridge the intentionally partial Canvas double to the real renderer API.
    context: canvas as unknown as CanvasRenderingContext2D,
    fills, strokes, labels,
    drawingState: () => ({ ...state, saveDepth: stack.length }),
  };
}
