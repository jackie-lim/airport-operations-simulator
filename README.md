# Airport Operations Simulator

**[Open the live simulator](https://airport-operations-simulator.pages.dev)**

The live simulator runs the deployed **v0.1.0** release, an engineering preview of a synthetic airport. It demonstrates how a single aircraft follows a predefined route from its stand, along a taxiway, to a destination on the runway.

- View the runway, taxiway, stand, aircraft and route in a browser-based Canvas 2D display.
- Start, pause, resume and reset playback, with readouts for elapsed simulation time, playback state and aircraft status.
- Watch the aircraft stop at its destination while the simulation clock continues.
- Run the same deterministic engine in the browser or headlessly in Node.js. The fixed time step is configurable in the engine and scenario.

The airport geometry, constant 10 m/s speed and instantaneous turn are illustrative assumptions without aviation validation. The preview models one aircraft and omits acceleration, braking and realistic turning.

All sixteen v0.1 milestone acceptance criteria (AC01–AC16) are satisfied. The project owner completed C1 clean-checkout verification of tag `v0.1.0` on Lantern on 11 December 2026. The separate real-browser Canvas fallback (B3) and assistive-technology checks remain pending. [v0.1 acceptance record](docs/v0.1-acceptance.md)

The in-development v0.2A feature branch implements aircraft movement through Increment 4. Its engine adds progressive braking to a holding position, continuous footprint clearance checks and the At stand → Taxiing → Holding short lifecycle. The holding approach is an engineering scenario available through the simulation engine. The branch's browser app uses the original constant-speed scenario as a transitional regression reference. [v0.2A acceptance record](docs/v0.2A-acceptance.md)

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

The scenario supplies the pavement geometry and the configuration passed to `createSimulation`. The renderer draws the snapshot's route using Canvas line and arc commands and places and rotates the aircraft using its stored position and heading. Drawing leaves the snapshot and simulation clock untouched.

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

The frozen aircraft state carries a stable `id` across ticks and resets, its world position in metres, its heading, its current ground speed (`aircraft.groundSpeedMetresPerSecond`), its cumulative route progress in metres, and its next-waypoint cursor. Each movement transition uses the previous snapshot's speed and progress. The frozen configuration owns the route and supplies the initial speed at creation. Waypoint configurations also supply a fixed target speed for movement along the route.

Heading is a signed angle in radians from `Math.atan2`, measured clockwise from positive `x` in the world where positive `y` points down. It follows the first non-zero segment at the start and the outgoing non-zero segment at an exact intermediate waypoint. At arrival it follows the final non-zero segment. A route of zero total length starts at its destination with heading zero.

The transitional waypoint adapter preserves the original waypoint indices and allows its right-angle joins. Each waypoint tick integrates speed and adds displacement to cumulative route progress. A batch runs the same transitions in the same order as individual ticks. After arrival, or when a waypoint transition leaves the aircraft unchanged under its fixed configuration, the remaining ticks advance only the clock.

The transitional waypoint fixture clamps progress to the route length, takes the exact final waypoint, sets speed instantly to zero, and clears the cursor. A holding route requires explicit segments and uses the speed plan to reach its destination at zero speed.

### Kinematic Configuration and Integration

| Configuration field | Meaning | Experimental reference |
| --- | --- | --- |
| `initialSpeedMetresPerSecond` | Ground speed at tick zero on a route with distance remaining | 0 m/s for acceleration from rest |
| `targetSpeedMetresPerSecond` | Ground speed the engine approaches and then maintains while on the route | 8 m/s for straight taxi |
| `accelerationMetresPerSecondSquared` | Rate of increase below target speed | 0.5 m/s² |
| `brakingDecelerationMetresPerSecondSquared` | Positive magnitude of the rate of decrease above target speed | 0.75 m/s² |
| `timeStepMs` | Fixed tick duration, optional and defaults to 100 ms | 100 ms |

Initial and target speeds must be finite and non-negative. Both rate magnitudes and the tick duration must be finite and positive. Fractional milliseconds are accepted. The straight-route tests use 200 m to isolate acceleration and braking from endpoint handling. They also use 4 m/s as a fixed lower target in a braking experiment. The browser's transitional scenario sets both initial and target speed to 10 m/s.

The browser-independent calculation uses `vNew = vCurrent + a × dt` and `distance = (vCurrent + 0.5 × a × dt) × dt`, where `dt` is the phase duration in seconds. The signed acceleration `a` is positive below target and negative above target. If the aircraft reaches the target within a tick, the engine integrates the speed change up to that point and adds `targetSpeed × remainingSeconds`. When the target is zero, the remainder contributes no displacement. If the speed already equals the target, displacement is speed times tick duration.

### Segment Geometry and Speed Planning

Pass `segments` to `createSimulation` for a route with explicit speed restrictions. Each segment has a unique ID and a positive speed limit. Segmented configurations supply initial speed, acceleration, braking magnitude and tick duration. The segment limits supply the cruising speeds. The waypoint configuration supplies a single fixed target speed.

The TypeScript `RouteSegment` union uses `kind` to select the required geometry. A straight supplies start and end points. An arc supplies centre, radius, start angle and signed sweep. With positive y down, an arc samples `(cx + r cos θ, cy + r sin θ)`, with θ changing by the signed sweep across its length. A positive sweep turns clockwise. The signed heading follows the tangent, at θ plus a quarter turn for positive sweeps and θ minus a quarter turn for negative sweeps. Straight length is the Euclidean distance between its ends. Arc length is radius times absolute sweep, up to a full revolution.

Route measurement records cumulative lengths once. Sampling exact joins selects the outgoing segment. The final sample uses the destination and final tangent. The snapshot exposes the active `segmentId`, with `null` at arrival. Connected endpoints must agree within `1e-9` m and tangent directions within `1e-10` rad, comparing angles modulo a full turn. These validations accommodate geometric roundoff. Speed limits use direct bounds.

The planner walks backward to propagate later restrictions. For a segment of length `d`, a required exit speed `v` and braking magnitude `b`, the entry may be at most `sqrt(v² + 2bd)`, also bounded by the current segment limit. A forward pass uses the configured initial speed and acceleration to find where it meets the braking envelope or reaches the segment cap. That yields acceleration, cruise and braking phases, including triangular profiles on short segments. When the triangular peak rounds to a segment boundary, the planner checks a single phase directly between the segment's entry and exit speeds. Creation rejects initial speeds above the first limit or outside the downstream braking envelope, and rejects unrepresentable geometry or phases.

Phase duration is distance divided by mean endpoint speed. This stays accurate when the change in speed is close to floating-point resolution. The planner derives the phase rate from that duration and caps its magnitude at the configured rate. It verifies at creation that integrating the phase reaches the planned speed and distance within eight times machine epsilon, scaled by the larger endpoint speed and the phase distance respectively. This rejects a phase whose bounded rate and duration cannot reproduce its endpoint to floating-point precision.

Each tick consumes time across as many phase boundaries as it reaches. The phase cursor carries elapsed time forward from the previous snapshot. The same longitudinal calculation used by the waypoint adapter evaluates a partial phase from its immutable starting speed and position along the route. At phase boundaries the engine takes the validated speed and progress and uses the remaining time in the next phase. Geometry sampling then converts progress to position and tangent. Segment configurations without holding retain the immediate endpoint stop for the Increment 3 regression.

The five-segment engineering fixture uses 190 m, two 30 m radius quarter circles, a 340 m straight between the arcs and a 150 m final straight. With 8 m/s straight limits, 4 m/s arc limits, 0.5 m/s² acceleration and 0.75 m/s² braking, 0→8 m/s requires 64 m, 4→8 m/s requires 48 m and 8→4 m/s requires 32 m. The first and middle straights therefore leave 94 m and 260 m of cruising distance, respectively.

Pass `referenceHoldingApproach` from `src/scenarios/holdingApproach.ts` to `createSimulation` to run the same route with a 38 m × 36 m oriented footprint and a 5 m minimum clearance from the horizontal boundary at `y = 96 m`. On a segmented configuration, `holding` defines the dimensions, boundary, permitted side and minimum clearance and sets the final speed constraint to zero. The engine checks the continuous footprint sweep at creation and publishes the aircraft's `operationalState` on holding-route snapshots. The reference comes to rest at `(800, 120)` in about 128.562 s. At the default step, tick 1286 is the first Holding short snapshot. [v0.2A acceptance record](docs/v0.2A-acceptance.md)

### Numerical Behaviour

Full-tick calculations normally multiply by the duration in milliseconds before dividing by 1,000, and scale the rate first if the intermediate product overflows. Waypoint crossing compares computed progress directly. Kinematic reference checks use an absolute tolerance of `1e-9` m for distance and `1e-9` m/s for speed. The full-scenario and diagonal checks use `1e-9` m per coordinate. The synthetic regression still reaches the junction at exactly 22 s and the destination at exactly 60 s.

Repeated floating-point additions can land just short of an analytical boundary. For example, ten 0.1 m steps can leave progress just below a 1 m waypoint. At extreme scales, a speed increment or displacement can round away, and splitting tiny phases into seconds can underflow. Large cumulative progress can distort short segments. For example, a 3 m segment after a `1e16` m straight occupies 4 m of representable progress. Segmented plans require representable squared speeds, speed changes, phase distances and durations. The tests compare analytical speed and distance within `1e-9` in SI units. A partial phase whose progress rounds to its end stays on the preceding representable progress value until the phase duration is consumed. Batch partitioning preserves the sequence of arithmetic operations.

Consecutive coincident waypoints are skipped. Empty paths, non-finite coordinates, and paths whose cumulative distances overflow or would erase a non-zero segment are rejected with a `RangeError`. Tick requests must be non-negative safe integers and keep the resulting tick safe and elapsed time finite.

## Continuous Integration

The GitHub Actions workflow runs on pushes to `main` and pull requests targeting `main`. It uses actions pinned to full commit SHAs, reads the Node.js version from `.nvmrc`, verifies the bundled npm version against `package.json`, and runs `npm ci` followed by `npm run check`.

The live preview is hosted on Cloudflare Pages. [Deployment configuration and verification](docs/deployment.md)

## Engineering Conventions

See [AGENTS.md](AGENTS.md) for the branching, verification and approval policy.
