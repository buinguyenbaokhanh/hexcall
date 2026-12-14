# Run HexCall locally

Choose the mode that matches what you want to test. Start from the repository root.

## Preview the public site

Install Node.js 20 or newer. These commands also work in PowerShell.

```sh
cd app
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173). Vite serves the committed files in `data/`. The public Match Review page stores manual entries in this browser. The saved comps and match journal are per set and per origin, so a local preview has different storage from GitHub Pages.

For a production preview, use `npm run build:static` followed by `npm run preview` from `app/`. If hosting below a subpath, follow the [Pages build instructions](SETUP-GITHUB.md).

## Try the API with synthetic matches

The full stack uses Python 3.12, Node.js and Bash on Linux, macOS or WSL.

```sh
./setup.sh
./run-demo.sh
```

The demo generates a temporary Set 17 publication, launches the Flask API and starts the web app. Stop it with Ctrl+C. This leaves any local match database and published build in place. The demo data is synthetic. It is useful for testing the app and carries no information about the current meta.

## Collect and publish a local ranked sample

1. Run `./setup.sh` once. Copy `.env.example` to `.env` and set `RIOT_API_KEY` using your [Riot developer account](https://developer.riotgames.com/). Keep credentials on the server.
2. Run `./run-crawl.sh` for NA, or pass a platform such as `./run-crawl.sh sg2`. The publisher selects the set from the match store. An optional second argument pins a set for reproducing historical results.
3. Once publication succeeds, run `./run-dev.sh`. Vite proxies requests under `/api` to Flask on port 8787.

If a crawl yields too few matches, publication keeps the previous build. Repeat collection after more games have been played or preview the committed snapshot. See [pipeline operations](pipeline/DEPLOYMENT.md).

The API can look up a player's own recent games with a valid Riot key. Optional chat needs `.venv/bin/python -m pip install -r pipeline/requirements-chat.txt` and a configured provider. For Ollama, set `HEXCALL_LLM=ollama` and `HEXCALL_OLLAMA_MODEL` to an installed model that supports tools. For Claude, set `ANTHROPIC_API_KEY` and `HEXCALL_CLAUDE_MODEL` for your account. Sending a question shares its context with the configured provider.

In API mode, **AI Brief** sends the current topic and up to 16 short build facts to `POST /api/explain`. It uses the same provider settings and rate limit as chat. An Ollama summary only needs JSON output and the main Python dependencies. The provider returns fact IDs, and the browser displays the original facts. The instant explanation stays available if the provider is offline, times out or returns invalid IDs. Keep all provider credentials on the server.

## Run checks

From `app/`, after `npm ci`, stop any existing server on port 5173 and run the following.

```sh
npm test
npx playwright install chromium
npm run test:ui
npm run build:static
```

The browser suite starts its own server and blocks external artwork requests. It tests navigation, data recovery, saved comps, comparisons, build guides, clipboard fallback, the advisor, recipes, the journal and phone layouts.

From the repository root, after `./setup.sh`, run the pipeline checks without a key.

```sh
cd pipeline
../.venv/bin/python -m unittest discover -v
../.venv/bin/python test_pipeline.py
```
