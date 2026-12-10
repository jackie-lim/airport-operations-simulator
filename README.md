# Airport Operations Simulator

This project lays the groundwork for an interactive 2D airport operations simulator. Its planned scope includes aircraft movements, resource allocation, operational constraints, and AI-driven optimisation.

## Project Status

The current application is a single browser page that draws a static runway placeholder using Canvas 2D. The fixed time-step simulation loop, aircraft movement, resource allocation, operational rules, and optimisation are yet to be implemented.

## Technology Stack

- Strict TypeScript, Vite with vanilla TypeScript, and Vitest.
- HTML, CSS, and browser-native Canvas 2D.
- Node.js 24 LTS and npm for development and builds.
- Future simulation work will use a browser-side fixed time step. Python is reserved for scientific computing and machine learning when required.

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

Open the URL printed by Vite to see the simulator title and the static runway. Use a browser with Canvas 2D support.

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

Run `npm run check` before submitting changes. The temporary Vitest smoke test checks that the toolchain can execute a TypeScript test. Verify Canvas 2D rendering in a browser when changing the application entry point or canvas.

## Continuous Integration

The GitHub Actions workflow runs on pushes to `main` and pull requests targeting `main`. It uses actions pinned to full commit SHAs, reads the Node.js version from `.nvmrc`, verifies the bundled npm version against `package.json`, and runs `npm ci` followed by `npm run check`.

## Engineering Conventions

- Conventional Commits v1.0.0
- GitHub Flow and focused pull requests
- Automated verification and human review before merging
