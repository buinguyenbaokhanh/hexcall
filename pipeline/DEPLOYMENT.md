# Publishing and serving HexCall

## GitHub Pages

The [Pages workflow](../.github/workflows/deploy.yml) builds the React client with `VITE_STATIC_MODE=true` and `VITE_BASE=/<repository>/`. It copies the committed `data/` beside the built assets and deploys the result. Follow the [setup guide](../SETUP-GITHUB.md) to configure the repository.

The [daily workflow](../.github/workflows/crawl.yml) checks the newest global ranked match at 02:23 UTC and again at 10:23 UTC for recovery. If the site is current it skips collection. If only Pages is behind it retries deployment. Otherwise it restores the cached database, collects matches and stages a successful publication. It commits only aggregate files and dispatches the Pages workflow. The site stays on the previous publication when the new sample cannot support a ranking. Check the latest match date as well as the workflow result.

## Serve the optional API

For local development, [install dependencies and publish a sample](../START-HERE.md). Run `./run-dev.sh` from the root. To run the services separately, start the following commands from `pipeline/` with the server credentials already in the environment.

```sh
../.venv/bin/python scheduler.py --platforms na1 euw1 sg2 --once
../.venv/bin/python server.py
```

The scheduler also supports continuous operation with `--interval-hours` in place of `--once`. Run one collector per match store. A publication writes a new build directory before switching the `public/current` symlink. The browser checks for another build every 15 minutes and keeps a working sample during a failed refresh.

Run `npm run dev:api` from `app/` for the Vite proxy. For a production API deployment, build the web app with `npm run build` and route `/api` to the server. If the API is on a separate origin, configure `VITE_API_BASE` at build time and review the server's allowed origins. Values in the client bundle are public.

On a Linux host, a typical local upstream for a reverse proxy is `../.venv/bin/gunicorn -w 2 -b 127.0.0.1:8787 server:app` from `pipeline/`. Set server-side limits before exposing paid chat or live lookups. The built-in cache and throttle are in memory per process. Avoid logging Riot IDs in request URLs.

## Operational checks

| Symptom | What to inspect |
| --- | --- |
| No API build | Check `GET /api/health`, the `public/current` link and the last scheduler log. Health measures build age. |
| Rankings look old | Compare the sample's `last_match_at` with `generated_at`, then check the set, release calendar and patch counts. |
| A regional sample disappears | Check the participant and comp counts against the [publication thresholds](README.md#coverage-and-patch-boundaries). |
| The site opens but data fails | Check the project base path and `data/manifest.json`. A project site normally has a repository prefix. |
| A team guide fails | Confirm that `data/comps/<sample>/<slug>.json` was staged with the corresponding rankings. |
| Collection fails | Check the Riot credential and platform routing. Retry after rate limits have cleared. Do not commit the database or raw match payloads. |

A local publication can also be staged with `scripts/stage-data.sh` from the repository root. Review the diff before committing. Keep the synthetic demo separate from the public data.
