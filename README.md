# Airport Operations Simulator

This project lays the groundwork for an interactive 2D airport operations simulator. Its planned scope includes aircraft movements, resource allocation, operational constraints, and AI-driven optimisation.

## Project Status

The browser displays a synthetic airport in Canvas 2D and plays back the movement of one aircraft along a predefined route. Browser playback and headless execution use the same fixed time-step engine.

## Technology Stack

- Strict TypeScript, Vite with vanilla TypeScript, and Vitest.
- HTML, CSS, and browser-native Canvas 2D.
- Node.js 24 LTS and npm for development and builds.
- The simulation uses a fixed time step and runs independently of browser APIs. Python is reserved for scientific computing and machine learning when required.

## Local Setup

Use Node.js 24.24.0, pinned in `.nvmrc`, and its bundled npm 11.21.3, declared in `package.json`. In WSL, use the Linux installations of Node.js and npm.

```sh
nvm install
nvm use
node --version
npm --version
npm ci
npm run dev
```

Open the URL printed by Vite. The simulator opens **Ready** at `0.0 s` with the aircraft at its stand. **Start / resume** runs the simulation at one simulated second per real second. **Pause** freezes the clock and aircraft after processing any ticks already due. **Reset** stops playback and returns the aircraft and clock to their initial values. At `60.0 s` the aircraft reaches its destination. Its status changes to **Arrived** and the clock continues until paused or reset.

Canvas 2D is required for the airport view. If the context is unavailable, the browser displays a message and the controls and readouts still work.

## Development Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server. |
| `npm run build` | Build the production site into `dist/`. |
| `npm run preview` | Serve the production build locally after building it. |
| `npm run typecheck` | Check strict TypeScript types without emitting JavaScript. |
| `npm test` | Run Vitest once. |
| `npm run test:watch` | Run Vitest in watch mode. |
| `npm run check` | Run type checking, tests, and the production build. |

Run `npm run check` before submitting changes. The simulation tests execute headlessly in Vitest's Node environment. Verify Canvas 2D rendering in a browser when changing the application entry point or canvas.

## Playback and Command Ordering

`src/playback/controller.ts` accepts timestamps in milliseconds and exposes the current engine snapshot and playback status. It has no browser dependencies. `src/playback/animationLoop.ts` manages one pending frame request through a scheduler supplied by `src/main.ts`. The browser uses `requestAnimationFrame` to schedule callbacks and samples the same monotonic `performance.now()` clock inside both frame callbacks and button handlers. A command's timestamp is when its handler runs. The browser redraws from the latest snapshot when the tick or playback status changes.

Playback uses the total time from completed running intervals plus the time since the current interval began. It divides that total by the configured step and rounds down to find the latest complete tick. The controller passes all ticks due to `advanceSimulation` in one batch. The integer engine tick is authoritative, and the elapsed readout is the tick multiplied by the 100 ms step. The view updates in 0.1-second increments, with no interpolation between ticks.

This task adopts the recommended playback and ordering policies. At each command boundary the controller first processes all complete ticks due while running, then applies the command. Commands with equal timestamps are applied synchronously in received order. For example, pause followed by start at the same timestamp leaves playback running. The reverse order leaves it paused. Repeated start keeps the current running interval, repeated pause keeps the saved running time, and repeated reset restores the same ready state. The controller preserves the fractional remainder on pause, excludes the paused interval on resume, and clears the remainder on reset. Pending frames are cancelled when playback stops, and callbacks from an earlier run are ignored even if playback has restarted.

Identical initial conditions and timestamped commands produce identical results at the same ticks. Measuring the current running interval from its start means different frame partitions do not accumulate separate rounding errors. Browser timestamp resolution and JavaScript floating-point arithmetic across running intervals can affect events very close to a tick boundary. Node tests verify specific fractional boundaries and pauses using controlled timestamps.

Browsers may throttle or suspend animation frames in background tabs. On the next frame or command, playback catches up in a batch using all running time reported by the monotonic clock. A delayed frame can therefore jump ahead visually, including past arrival. Backgrounding the tab does not automatically pause playback. Clock behaviour during device sleep can vary by browser and platform.

## Synthetic Airport and Rendering

The layout uses metres, with the origin at the runway's upper-left corner. Positive `x` points right and positive `y` points down. These dimensions and movement settings are illustrative implementation assumptions without aviation validation.

| Surface | Top-left (m) | Width × height (m) |
| --- | --- | --- |
| Runway | (0, 0) | 800 × 48 |
| Taxiway | (464, 24) | 32 × 200 |
| Aircraft stand | (440, 208) | 80 × 72 |

The taxiway overlaps the runway and stand. The route starts at the stand centre `(480, 244)`, follows the taxiway centreline to `(480, 24)`, then turns along the runway to `(100, 24)`. The aircraft travels at a constant 10 m/s with a 100 ms simulation time step and changes direction at the junction without a turn radius.

The scenario supplies the pavement geometry and the configuration passed to `createSimulation`. The renderer draws the route from the snapshot's waypoints and positions the aircraft using `snapshot.aircraft.position`. It orients the silhouette along the active route segment, or along the final segment once the aircraft has arrived. Drawing leaves the snapshot and simulation clock untouched.

The renderer fits the pavement bounds inside the canvas with at least 48 canvas pixels of padding at the configured canvas size. It takes the smaller ratio of available pixels to world extent across the two axes, giving one scale in pixels per metre. It centres the scaled bounds by applying separate horizontal and vertical offsets. Each screen coordinate is its world coordinate multiplied by the scale plus its axis offset. Both coordinate systems increase downwards on the vertical axis. The aircraft silhouette uses fixed canvas-pixel dimensions for visibility.

The Canvas tests use a stub to check drawing calls, including the projected positions of initial, moving and arrived snapshots. Visual appearance and the context-unavailable message can be checked in a real browser.

## Headless Simulation

Import the engine from TypeScript, for example in a Vitest Node test under `test/`:

```ts
import { advanceSimulation, createSimulation, getElapsedTimeMs } from '../src/simulation/engine';

const initial = createSimulation({
  waypoints: [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }],
  speedMetresPerSecond: 10,
  timeStepMs: 100,
});

const state = advanceSimulation(initial, 7);
getElapsedTimeMs(state); // 700
state.aircraft.position; // { x: 3, y: 4 }
state.aircraft.nextWaypointIndex; // null (arrived)
```

The integer tick is the authoritative clock. `advanceSimulation` advances one tick by default or a requested number of ticks synchronously. It returns a frozen snapshot and preserves previous states. Call `createSimulation` again with the same configuration to restart. Time continues advancing after arrival.

Positions use metres, and speed is constant in metres per second. The engine measures cumulative path distances at initialisation. Each advance computes movement from the final tick's elapsed time, scans forward through the waypoints reached, and interpolates along the active segment. Constant speed and the absence of per-tick events make this equivalent to advancing individual ticks. Revisit direct advancement if the model introduces variable speeds or events that depend on intermediate ticks.

The engine normally multiplies elapsed milliseconds by speed before dividing by 1,000. This avoids rounding the elapsed time to seconds before multiplication. If the unscaled product overflows, the engine scales the speed first and keeps movement distance nondecreasing across that switch. Waypoint crossing compares the computed distances directly, with zero added tolerance. On arrival the engine uses the exact final waypoint coordinates. The diagonal test fixture uses an absolute coordinate tolerance of `1e-9` metres.

Floating-point rounding can still shift the tick at which a mathematical crossing is detected. At extreme scales, a very small movement distance can round to zero, and short segments after a large cumulative distance can lose precision.

The time step defaults to 100 ms and accepts finite positive values, including fractional milliseconds. Speed must be finite and non-negative. A zero-speed aircraft stays at its starting position. Consecutive coincident waypoints are skipped. A single waypoint or a path made entirely of coincident waypoints starts at its destination. Empty paths, non-finite coordinates, and paths whose cumulative distances overflow or would erase a non-zero segment are rejected with a `RangeError`. Tick requests must be non-negative safe integers and keep the resulting tick safe and elapsed time finite.

Movement is synthetic and excludes acceleration, braking, and realistic turning.

## Continuous Integration

The GitHub Actions workflow runs on pushes to `main` and pull requests targeting `main`. It uses actions pinned to full commit SHAs, reads the Node.js version from `.nvmrc`, verifies the bundled npm version against `package.json`, and runs `npm ci` followed by `npm run check`.

## Engineering Conventions

- Conventional Commits v1.0.0
- GitHub Flow and focused pull requests
- Automated verification and human review before merging
