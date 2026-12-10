# Deployment

The project owner reports that the v0.1.0 preview was successfully deployed using the Cloudflare Pages settings below. [Live simulator](https://airport-operations-simulator.pages.dev)

## Production settings

| Setting | Value |
| --- | --- |
| Provider | Cloudflare Pages |
| Project | `airport-operations-simulator` |
| Public URL | [airport-operations-simulator.pages.dev](https://airport-operations-simulator.pages.dev) |
| Production branch | `main` |
| Framework preset | None |
| Root directory | Repository root |
| Build output directory | `dist` |
| Build command | `node --version && npm --version && npm ci && npm run check` |
| Build environment variable | `NODE_VERSION=24.24.0` |
| Build environment variable | `SKIP_DEPENDENCY_INSTALL=true` |
| Automatic production deployments | Enabled |
| Automatic preview branch deployments | Disabled |

`NODE_VERSION` matches the repository's [Node.js version pin](../.nvmrc). `SKIP_DEPENDENCY_INSTALL` leaves dependency installation to the explicit `npm ci` in the build command. The [package scripts](../package.json) show that `npm run check` runs strict type checking, Vitest and the Vite production build, which writes `dist/`.

The Cloudflare dashboard settings and successful production deployment are owner-reported. The Node.js pin and build scripts were checked against the repository. Independent verification of the dashboard, deployment logs, deployed commit and browser behaviour at the production URL remains pending.

## Browser bundle and third-party notices

The [Vite configuration](../vite.config.ts) disables the modulepreload polyfill because the app ships a single JavaScript entry bundle with static imports and no lazy-loaded chunks. Reconsider this setting if dynamic imports, code splitting or browser support requirements change.

The [historical third-party notices](../public/third-party-notices.txt) cover the helper distributed in the v0.1.0 browser bundle. Vite copies the notice to `/third-party-notices.txt` for publication with the next deployment. Copies of the older bundle that remain available for distribution need to carry the applicable notices.

## How changes reach production

1. Open a pull request targeting `main` and verify that GitHub Actions CI passes before merging.
2. When the merge updates `main`, the Cloudflare Git integration automatically starts a production build for that commit. GitHub Actions runs the repository's CI checks. Cloudflare Pages runs its own build and publishes `dist/` after the build succeeds.
3. In Cloudflare, confirm the successful production deployment references the intended `main` commit, then check the public URL. Automatic Cloudflare preview branch deployments are disabled.

[Cloudflare Pages Git integration](https://developers.cloudflare.com/pages/configuration/git-integration/) · [Repository CI workflow](../.github/workflows/ci.yml)

## Inspect deployment failures

1. In the Cloudflare dashboard, open **Workers & Pages**, select the project and go to **Deployments**. Find the relevant production commit and open **View details → Build log**.
2. Check the printed Node.js and npm versions against the [local setup](../README.md#local-setup). Read the first failing step in order. `npm ci` installs the locked dependencies, then `npm run check` runs type checking, tests and the build. For a build or publishing error, confirm that the configured root is the repository root and that the build produces `dist/` with `index.html`.
3. If there is no deployment entry for the expected commit, check the Git connection, the production branch and whether automatic production deployments are enabled under **Settings → Build**.

[Cloudflare Pages build logs and troubleshooting](https://developers.cloudflare.com/pages/configuration/debugging-pages/)

## Verify the deployed application

1. Confirm the successful production deployment's commit in Cloudflare. Open the public URL and confirm the airport view and dashed route appear with **Ready**, **At stand** and `0.0 s`.
2. Start playback, then pause and confirm the time and aircraft position hold. Resume in a foreground tab. The aircraft should reach the runway junction at `22.0 s` and show **Arrived** at `60.0 s`. Its position should hold while the clock advances.
3. Reset and confirm the initial state returns. Check the browser console for application errors.

For desktop and narrow layout checks, keyboard playback and the Canvas fallback procedure, see the [v0.1 acceptance record](v0.1-acceptance.md#manual-verification-procedures).
