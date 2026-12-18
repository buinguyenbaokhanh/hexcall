# HexCall ranked research

The research collector uses the existing Riot API key for personal analysis. Its database is independent of the website. It never updates `data/`, creates a release or deploys GitHub Pages. A public product requires [Riot production approval](https://developer.riotgames.com/docs/portal).

## What gets counted

The goal is 100,000 placed boards over the last 72 hours. Every game is counted once, regardless of how many ladder players return its match ID. A game contributes its actual number of recorded placements. The volume counter can span patches. Analysis should use one patch and set at a time.

| Match route | Platforms |
| --- | --- |
| Americas | North America, Brazil |
| Europe | EU West, EU Nordic & East |
| Asia | Korea, Japan |
| Southeast Asia | Singapore, Vietnam, Taiwan |

Each of four workers visits its platforms in turn. Within a platform, the collector interleaves Challenger, Grandmaster and Master with up to 1,000 candidates per tier. A saved ladder position rotates the next pass through the pool. If all three tiers are empty, the existing ladder fallback applies. Each player lookup asks for up to 20 recent matches. The players in a lobby can have different ranks. This is a high-ranked sample and cannot estimate popularity across all ranks.

All requests within a route share both the 20-per-second and 100-per-120-second limits, including retries. Lower reported limits take precedence. A 429 pauses that route for the server's requested interval. Run one collector at a time for the same key.

## Local use

Use a private checkout with Python 3.12. Make the Riot key available to the process through `RIOT_API_KEY`. Never add its value to a script or commit it.

```sh
python -m pip install -r pipeline/requirements.txt
python pipeline/research.py --minutes 60
```

Run again to resume. The default database is `tft-research.db` in the current directory. Use `--platforms kr jp1` for a subset. Each pass keeps a seven-day working window and reports distinct games, placed boards, skipped duplicates, request totals and throttles. A failed platform is labelled partial.

The research store keeps champion IDs, star tiers, rarity, equipped items, traits, level, placement, match time and set/version metadata. The collector discards Riot IDs, PUUIDs, raw match responses and original match IDs. A match fingerprint prevents duplicates. There are no player histories or individual rank filters. Ranked queue 1100 is the only source of retained boards.

To inspect the data privately, open the database locally with SQLite. For example, this shows the sample by server and set.

```sql
SELECT platform, tft_set, COUNT(*) AS games, SUM(boards) AS placed_boards
FROM matches JOIN research_seen USING(match_id)
WHERE game_datetime >= (unixepoch() - 72 * 3600) * 1000
GROUP BY platform, tft_set
ORDER BY placed_boards DESC;
```

For local comp analysis, run `python pipeline/publish.py --db tft-research.db` in a separate private checkout. The existing sample and patch thresholds apply. That command writes a local build under `pipeline/public/`. Keep it separate from the Pages staging process.

## Encrypted snapshots

```sh
python pipeline/research_archive.py seal --db tft-research.db --archive tft-research.hxenc
python pipeline/research_archive.py open --archive tft-research.hxenc --db tft-research-restored.db
```

The archive utility compresses and encrypts the committed database. Restore verifies authentication before unpacking and requires a fresh destination. Use a stable random secret in `RESEARCH_ARCHIVE_KEY` if available. Otherwise the utility derives the encryption key from `RIOT_API_KEY`. Changing either secret requires the original secret to read an old snapshot. Restore before rotating and seal again with the new secret.

## Scheduled collection

[Ranked research](https://github.com/buinguyenbaokhanh/hexcall/actions/workflows/research.yml) runs at 04:47 and 16:47 UTC. GitHub can delay scheduled jobs. Each scheduled pass allows up to 60 minutes of collection. A workflow change on main starts a four-minute check. **Run workflow** on main accepts 1–100 minutes. Check the job summary for new boards, the rolling sample, skipped matches and rate-limit responses. Counts and diagnostics are visible in the public workflow log.

The default branch uses the existing `RIOT_API_KEY` repository secret. The only research file saved to the Actions cache is an authenticated encrypted snapshot, separate from the site's match store. The raw API responses never enter it. There are no downloadable artifacts. A repository cache may be evicted. A cache miss starts a new sample, while a failed authentication stops the run without overwriting the archive.

After rotating credentials, if the old archive cannot be opened, start a fresh sample by changing the cache namespace in both restore and save steps. Keep the original credential available privately if you need the older sample. The collector and existing daily workflow share a concurrency group so they do not run together.
