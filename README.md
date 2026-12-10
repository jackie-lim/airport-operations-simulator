# Airport Operations Simulator

**[Open the live simulator](https://airport-operations-simulator.pages.dev)**

The public **v0.1.0** release is an engineering preview of a synthetic airport. It demonstrates how a single aircraft follows a predefined route from its stand, along a taxiway, to a destination on the runway.

- View the runway, taxiway, stand, aircraft and route in a browser-based Canvas 2D display.
- Start, pause, resume and reset playback, with readouts for elapsed simulation time, playback state and aircraft status.
- Watch the aircraft stop at its destination while the simulation clock continues.
- Run the same deterministic engine in the browser or headlessly in Node.js. The fixed time step is configurable in the engine and scenario.

The airport geometry, constant 10 m/s speed and instantaneous turn are illustrative assumptions without aviation validation. The preview models one aircraft and omits acceleration, braking and realistic turning.

The historical v0.1 acceptance record lists AC01–AC15 as satisfied and records that AC16 clean-checkout verification was deferred until development environment setup on Lantern. [v0.1 acceptance record](docs/v0.1-acceptance.md)

The current v0.2A Increment 1 engine advances aircraft state sequentially while retaining the constant-speed scenario as a regression reference. Acceleration and progressive braking, connected straight and circular-arc route geometry, operational states, route-aware rendering interpolation, and the operational interface redesign remain outstanding for v0.2A acceptance.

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
npm run check
npm run dev
```

Open the URL printed by Vite. The simulator opens **Ready** at `0.0 s` with the aircraft **At stand**. The dashed cyan line shows the route via the taxiway to the runway.

| Control | Effect |
| --- | --- |
| **Start** / **Resume** | Run at one simulated second per second of active playback. The label changes to **Resume** after pausing. |
| **Pause** | Freeze the clock and aircraft after processing ticks already due. |
| **Reset** | Stop playback, return the aircraft to its stand and reset the clock to zero. |

Use Tab or Shift+Tab to move between controls, and Enter or Space to activate one. Controls unavailable in the current state stay in the tab order and ignore activation. At `60.0 s` the aircraft reaches its destination and its status changes to **Arrived**. The clock continues until paused or reset.

If the browser cannot create a Canvas 2D context, the page displays a fallback message in place of the airport view and route legend. Playback controls and readouts remain available.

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

Choose local checks according to the change’s regression risk and run `npm run check` for substantive application changes. The tests run in Vitest’s Node environment and include sequential movement, exact snapshot equality across batch partitions, the shipped scenario, command ordering, frame scheduling, Canvas drawing calls and the missing-context fallback. The v0.1 acceptance matrix records the evidence for that release and gives the browser and clean-checkout verification procedures. [v0.1 acceptance record](docs/v0.1-acceptance.md)

## Architecture and Command Ordering

The simulation engine (`src/simulation/engine.ts`) advances immutable snapshots from the configuration supplied by `src/scenarios/syntheticAirport.ts`. The playback controller and animation loop translate active playback time into engine ticks. The browser entry point (`src/main.ts`) binds controls, supplies the clock and frame scheduler, and passes snapshots to the Canvas renderer (`src/rendering/airportRenderer.ts`).

`src/playback/controller.ts` accepts timestamps in milliseconds and exposes the current engine snapshot and playback status. It has no browser dependencies. `src/playback/animationLoop.ts` manages one pending frame request through a scheduler supplied by `src/main.ts`. The browser uses `requestAnimationFrame` to schedule callbacks and samples the same monotonic `performance.now()` clock inside both frame callbacks and button handlers. A command's timestamp is when its handler runs. The browser redraws from the latest snapshot when the tick or playback status changes.

Playback uses the total time from completed running intervals plus the time since the current interval began. It divides that total by the configured step and rounds down to find the latest complete tick. The controller passes all ticks due to `advanceSimulation` in one batch. The integer engine tick is authoritative, and the elapsed readout is the tick multiplied by the 100 ms step. The view updates in 0.1-second increments, with no interpolation between ticks.

At each command boundary the controller first processes all complete ticks due while running, then applies the command. Commands with equal timestamps are applied synchronously in received order. Pause followed by start at the same timestamp leaves playback running. The reverse order leaves it paused. Repeated start keeps the current running interval, repeated pause keeps the saved running time, and repeated reset restores the same ready state. The controller preserves the fractional remainder on pause, excludes the paused interval on resume, and clears the remainder on reset. Pending frames are cancelled when playback stops, and callbacks from an earlier run are ignored even if playback has restarted.

Identical initial conditions and timestamped commands produce identical results at the same ticks. Measuring the current running interval from its start means different frame partitions do not accumulate separate rounding errors. Browser timestamp resolution and JavaScript floating-point arithmetic across running intervals can affect events very close to a tick boundary. Node tests verify specific fractional boundaries and pauses using controlled timestamps.

Browsers may throttle or suspend animation frames in background tabs. On the next frame or command, playback catches up in a batch using all running time reported by the monotonic clock. A delayed frame can therefore jump ahead visually, including past arrival. Backgrounding the tab does not automatically pause playback. Clock behaviour during device sleep can vary by browser and platform.

Catch-up runs synchronously and its cost grows with the number of active movement ticks due. The synthetic route has at most 600 moving ticks at the configured step. Longer routes or smaller steps can make a delayed frame or command expensive. Any future per-frame work limit would need to retain outstanding ticks and preserve the order of ticks and commands.

## Synthetic Airport and Rendering

The layout uses metres, with the origin at the runway's upper-left corner. Positive `x` points right and positive `y` points down. These dimensions and movement settings are illustrative implementation assumptions without aviation validation.

| Surface | Top-left (m) | Width × height (m) |
| --- | --- | --- |
| Runway | (0, 0) | 800 × 48 |
| Taxiway | (464, 24) | 32 × 200 |
| Aircraft stand | (440, 208) | 80 × 72 |

The taxiway overlaps the runway and stand. The route starts at the stand centre `(480, 244)`, follows the taxiway centreline to `(480, 24)`, then turns along the runway to `(100, 24)`. The aircraft travels at a constant 10 m/s with a 100 ms simulation time step and changes direction at the junction without a turn radius.

The scenario supplies the pavement geometry and the configuration passed to `createSimulation`. The renderer draws the route from the snapshot's waypoints and places and rotates the aircraft using its stored position and heading. Drawing leaves the snapshot and simulation clock untouched.

The renderer fits the pavement bounds inside the canvas with at least 48 canvas pixels of padding at the configured canvas size. It takes the smaller ratio of available pixels to world extent across the two axes, giving one scale in pixels per metre. It centres the scaled bounds by applying separate horizontal and vertical offsets. Each screen coordinate is its world coordinate multiplied by the scale plus its axis offset. Both coordinate systems increase downwards on the vertical axis. The aircraft silhouette uses fixed canvas-pixel dimensions for visibility.

The Canvas tests use a stub to check drawing calls, including the projected positions of initial, moving and arrived snapshots. Use the browser procedures in the acceptance record to verify visual appearance, keyboard interaction and the fallback in the accessibility tree.

## Headless Simulation

Import the engine from TypeScript, for example in a Vitest Node test under `test/`:

```ts
import { advanceSimulation, createSimulation, getElapsedTimeMs } from '../src/simulation/engine';
import { syntheticAirport } from '../src/scenarios/syntheticAirport';

const initial = createSimulation(syntheticAirport.simulation);
const atJunction = advanceSimulation(initial, 220);
const arrived = advanceSimulation(atJunction, 380);
getElapsedTimeMs(atJunction); // 22000
atJunction.aircraft.position; // { x: 480, y: 24 }
atJunction.aircraft.headingRadians; // Math.PI (west)
getElapsedTimeMs(arrived); // 60000
arrived.aircraft.position; // { x: 100, y: 24 }
arrived.aircraft.groundSpeedMetresPerSecond; // 0
arrived.aircraft.routeProgressMetres; // 600
arrived.aircraft.nextWaypointIndex; // null (arrived)
```

The integer tick is the authoritative clock. `advanceSimulation` advances one tick by default or a requested number of ticks synchronously. It returns a frozen snapshot and preserves previous states. A request for zero ticks returns the same snapshot. Call `createSimulation` again with the same configuration to restart.

The frozen aircraft state carries a stable `id` across ticks and resets, its world position in metres, its heading, its current ground speed in metres per second, its cumulative route progress in metres, and its next-waypoint cursor. The frozen configuration owns the aircraft's assigned route and sets its starting speed. The aircraft state supplies the speed and progress for the next movement transition. A zero-speed aircraft stays at the start of a non-degenerate route, and arriving sets the speed to zero and clears the cursor.

Heading is a signed angle in radians from `Math.atan2`, measured clockwise from positive `x` in the world where positive `y` points down. It follows the first non-zero segment at the start and the outgoing non-zero segment at an exact intermediate waypoint. At arrival it follows the final non-zero segment. A route of zero total length starts at its destination with heading zero.

The engine measures cumulative waypoint distances at initialisation. Each moving tick adds one fixed-step displacement to the preceding aircraft state's progress, scans through any reached waypoints, and determines position from progress along the selected straight segment. A batch runs the same transition in the same order as individual ticks. Once the aircraft has arrived, or if it starts at zero speed, only the clock advances. This shortcut remains equivalent to individual ticks while a zero-speed aircraft is permanently stationary and there are no intermediate events. Future acceleration from rest or events at specific ticks would require revisiting the shortcut.

Each tick normally multiplies the step in milliseconds by speed before dividing by 1,000. If the intermediate product overflows, the engine scales the speed first. Crossing comparisons use the computed progress directly. Arrival clamps progress to the route length and uses the exact final waypoint. The full-scenario and diagonal analytical tests retain their `1e-9` metre per-coordinate tolerance, and the synthetic route reaches the junction and destination exactly at 22 s and 60 s.

Repeated floating-point addition can round differently from the v0.1 elapsed-time calculation. For example, ten 0.1 m steps can leave progress just below a 1 m waypoint until the next tick. A displacement can also round to zero or be too small to change large cumulative progress, and short segments at large cumulative distances can lose precision. Batch partitioning preserves the same sequence of additions.

Configure `timeStepMs` through the engine or scenario configuration. It defaults to 100 ms and accepts finite positive values, including fractional milliseconds. The browser uses the configured scenario step. Speed must be finite and non-negative. Consecutive coincident waypoints are skipped. Empty paths, non-finite coordinates, and paths whose cumulative distances overflow or would erase a non-zero segment are rejected with a `RangeError`. Tick requests must be non-negative safe integers and keep the resulting tick safe and elapsed time finite.

## Continuous Integration

The GitHub Actions workflow runs on pushes to `main` and pull requests targeting `main`. It uses actions pinned to full commit SHAs, reads the Node.js version from `.nvmrc`, verifies the bundled npm version against `package.json`, and runs `npm ci` followed by `npm run check`.

The live preview is hosted on Cloudflare Pages. [Deployment configuration and verification](docs/deployment.md)

## Engineering Conventions

See [AGENTS.md](AGENTS.md) for the branching, verification and approval policy.
