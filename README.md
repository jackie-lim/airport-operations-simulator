# Airport Operations Simulator

**[Open the live simulator](https://airport-operations-simulator.pages.dev)**

The live simulator runs the deployed **v0.1.0** release, an engineering preview of a synthetic airport. It demonstrates how a single aircraft follows a predefined route from its stand, along a taxiway, to a destination on the runway.

- View the runway, taxiway, stand, aircraft and route in a browser-based Canvas 2D display.
- Start, pause, resume and reset playback, with readouts for elapsed simulation time, playback state and aircraft status.
- Watch the aircraft stop at its destination while the simulation clock continues.
- Run the same deterministic engine in the browser or headlessly in Node.js. The fixed time step is configurable in the engine and scenario.

The airport geometry, constant 10 m/s speed and instantaneous turn are illustrative assumptions without aviation validation. The preview models one aircraft and omits acceleration, braking and realistic turning.

All sixteen v0.1 milestone acceptance criteria (AC01–AC16) are satisfied. The project owner completed C1 clean-checkout verification of tag `v0.1.0` on Lantern on 11 December 2026. The separate real-browser Canvas fallback (B3) and assistive-technology checks remain pending. [v0.1 acceptance record](docs/v0.1-acceptance.md)

The in-development v0.2A feature branch includes the Increment 6 Stage 3 Aerodrome map. Its local browser view shows a single aircraft taxiing across the representative B-R3 airport to holding point H5. The engine models progressive braking and continuous holding clearance. The original constant-speed and reference holding approaches remain regression fixtures. [v0.2A acceptance record](docs/v0.2A-acceptance.md)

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

Open the URL printed by Vite. The simulator opens **Ready** at `0.0 s` with the aircraft **Ready to taxi** on L1. The blue line shows the active route through P2, A and E5 to H5.

| Control | Effect |
| --- | --- |
| **Start** / **Resume** | Accumulate active playback time and process due ticks in animation frames, including any ticks retained from before the pause. |
| **Pause** | Freeze the completed-tick clock and displayed aircraft pose. Preserve due ticks and fractional active time. |
| **Reset** | Stop playback, return the aircraft to its starting position on L1, reset the clock and clear pending ticks. |

Use Tab or Shift+Tab to move between controls, and Enter or Space to activate one. Controls unavailable in the current state stay in the tab order and ignore activation. At simulation time `240.1 s` the readout changes to **Holding short** and the aircraft remains stationary at H5. The clock continues until paused or reset. **Catching up** indicates outstanding ticks during playback. Pausing with ticks pending shows **Paused (ticks pending)**.

If the browser cannot create a Canvas 2D context, the page displays a fallback message in place of the airport view. Playback controls and readouts remain available.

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

The simulation engine advances immutable snapshots at a fixed time step. The playback controller uses a monotonic timestamp to account for active playback time from the start of each running interval. The target tick is active time divided by the fixed step and rounded down. Outstanding ticks are the target minus the number of completed ticks. The elapsed simulation time and aircraft operational state come from the completed authoritative snapshot.

The animation loop keeps one pending frame while running, cancels it when playback stops and ignores obsolete callbacks. Each frame processes up to 100 ticks and checks a soft 4 ms processing budget between ticks. It always completes the first due tick. Both limits are configurable experimental defaults. Remaining ticks and the fractional time carry forward. Headless callers continue to use the unrestricted batch API.

The controller keeps the final two adjacent snapshots and interpolates route progress. The controller samples the route geometry for position and heading. The browser redraws on every running frame, including frames without a new tick. Normal presentation tracks active playback time with a delay of up to one tick. A frame with outstanding ticks shows the latest completed pose, and arrival shows the exact terminal pose. Catch-up can add visible lag and skip intermediate display poses.

Commands apply synchronously in received order, including when timestamps are equal. Pause records active time up to the command and freezes the last displayed pose and completed snapshot. Resume excludes paused time and schedules a frame to process retained ticks. Reset clears timing and interpolation history and restores the initial snapshot and pose. Repeated commands preserve these semantics.

Background tabs can throttle or suspend animation frames while active playback time continues to accumulate according to the clock. Clock behaviour during device sleep varies by browser and platform. The soft processing budget applies to the synchronous tick loop and cannot interrupt an individual tick. [Timing and verification evidence](docs/v0.2A-acceptance.md#increment-5-playback-timing-and-presentation)

## Representative Airport Rendering

The shared Canvas renderer consumes the B-R3 airport model, the measured route and the controller's interpolated pose. It fits the complete airport using a single scale in pixels per metre and centres the result in the canvas. Pavement holes, the three route arcs and the aircraft's 37.57 m × 35.80 m filled silhouette use the same projection. The aircraft label and route stroke use canvas-pixel sizes for legibility. Aerodrome colours, type and strokes are defined separately from the airport and simulation. [Stage 3 verification](docs/v0.2A-acceptance.md#increment-6--stage-3-shared-world-scaled-map-rendering)

## Original Synthetic Airport Regression

The layout uses metres, with the origin at the runway's upper-left corner. Positive `x` points right and positive `y` points down. These dimensions and movement settings are illustrative implementation assumptions without aviation validation.

| Surface | Top-left (m) | Width × height (m) |
| --- | --- | --- |
| Runway | (0, 0) | 800 × 48 |
| Taxiway | (464, 24) | 32 × 200 |
| Aircraft stand | (440, 208) | 80 × 72 |

The taxiway overlaps the runway and stand. The route starts at the stand centre `(480, 244)`, follows the taxiway centreline to `(480, 24)`, then turns along the runway to `(100, 24)`. The aircraft travels at a constant 10 m/s with a 100 ms simulation time step and changes direction at the junction without a turn radius.

The original scenario supplies the pavement geometry and the configuration passed to `createSimulation`. The Canvas regression tests cover its route, pavement and aircraft orientation at the junction. The retained Increment 5 renderer draws the measured reference approach, both arcs and a holding boundary line. These legacy renderers use the uniform coordinate transform with a fixed-size aircraft glyph.

The Canvas tests use a stub to check drawing calls, including the projected positions of initial, moving and arrived snapshots. Use the browser procedures for the checkout under review. [v0.2A Stage 3 browser checklist](docs/v0.2A-acceptance.md#stage-3-manual-browser-checklist), [v0.1 browser procedures](docs/v0.1-acceptance.md#b1-airport-view-and-layout)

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

Initial and target speeds must be finite and non-negative. Both rate magnitudes and the tick duration must be finite and positive. Fractional milliseconds are accepted. The straight-route tests use 200 m to isolate acceleration and braking from endpoint handling. They also use 4 m/s as a fixed lower target in a braking experiment. The original v0.1 scenario sets both initial and target speed to 10 m/s.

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
