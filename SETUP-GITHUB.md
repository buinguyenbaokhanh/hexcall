# Deploy HexCall to GitHub Pages

The site serves the React client and the aggregate files tracked in `data/`. GitHub Pages needs no credentials. Personal match lookup and chat require a separate API server.

## Deploy the checked-in snapshot

1. Open your repository’s **Settings → Pages** and select **GitHub Actions** as the source.
2. On **Actions → deploy-site**, choose **Run workflow** on `main`. The [deployment workflow](.github/workflows/deploy.yml) also runs when relevant files change on `main`.
3. Open the deployment URL from the completed run. Check that the sample selector, comp details and Trends page load. The date shown in the app reflects the games in the sample.

To verify a project-site build locally, replace `hexcall` with your repository name.

```bash
cd app
npm ci
VITE_BASE=/hexcall/ npm run build:static
VITE_BASE=/hexcall/ npm run preview
```

Open [the local preview](http://localhost:4173/hexcall/).

## Enable daily match collection

1. Obtain an appropriate [Riot developer key](https://developer.riotgames.com/) for your deployment.
2. Create the repository secret `RIOT_API_KEY` under **Settings → Secrets and variables → Actions**. Keep it out of the client bundle, including all `VITE_` variables.
3. Ensure your repository allows the [crawl workflow](.github/workflows/crawl.yml) to update `data/` on the default branch and dispatch the deploy workflow. Check branch protection and Actions permissions if a push fails.
4. Run **Actions → crawl-and-publish** on the default branch. It also runs daily. Review the logs and the resulting data commit. When no sample passes the publication thresholds, the existing site stays available.

The crawler caches its SQLite store between runs. The publisher chooses the set from ranked matches. Changing `CACHE_GENERATION` starts a clean cache when needed.

## Keep patch labels accurate

Check [Riot’s TFT schedule](https://support.riotgames.com/en-us/tft/events/patch-schedule-teamfight-tactics/) and update `PATCH_CALENDAR` in [providers.py](pipeline/providers.py) when Riot confirms dates. Verify the rollout window when a release moves. The publisher excludes ambiguous dates from patch rankings. Trend charts can include later match days.

If the latest ranked match stays old despite successful builds, inspect the set, patch, unassigned matches and sample counts in the crawl logs. A new build timestamp alone does not establish fresh rankings.

## Before pushing local changes

Use `git status --short` and `git diff --cached` to check staged files. Keep local environment files, SQLite stores, raw match records and credentials private. Revoke any exposed key promptly.
