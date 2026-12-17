# HexCall data pipeline

The daily collector samples ranked matches and publishes aggregate JSON. The [public site](https://buinguyenbaokhanh.github.io/hexcall/) reads the files directly. [Local setup](../START-HERE.md) also supports a Flask API and a temporary synthetic demo.

## From a match to a comp

1. [ingest.py](ingest.py) collects ladder seeds and match IDs. [riot_client.py](riot_client.py) handles routing and rate limits. SQLite retains raw records for deduplication and replay.
2. [publish.py](publish.py) selects ranked games from one set and patch. It filters by platform and, for restricted samples, by known ladder membership.
3. [aggregate.py](aggregate.py) identifies a board by its strongest active trait and likely carry. The carry score uses item weights with cost and star-level tie breakers. The signature allows different unit counts and flex slots to belong to the same comp.
4. [comp_detail.py](comp_detail.py) aggregates the units, item sets, traits and final levels associated with each comp. [static_data.py](static_data.py) resolves game names, metadata, icons and available team codes.
5. [trends.py](trends.py) groups results by match day. The publisher assembles a build under `public/builds/` and switches `public/current` when the build is ready. Only the staged aggregates go in the repository's [data directory](../data).

## Coverage and patch boundaries

The default set selection prefers the newest set with at least 200 ranked matches. Patch selection prefers the newest patch with at least 1,200 matches within that set. If no candidate clears a selection threshold, the selector tries the best-sampled candidate. Publication still requires at least 4,000 boards and five eligible comps per sample. Each ranked comp needs at least 200 boards.

When a match has no usable game version, the publisher consults [the patch calendar](providers.py). It excludes ambiguous rollout dates and checks the set number before assigning a patch. A stored calendar estimate can change when the calendar is updated. Missing patch coverage prevents a new mixed-patch ranking from replacing the previous publication. Trends may show later days with an unknown patch.

When the scheduled Challenger and Grandmaster pass finds 1–1,199 ranked games on a new patch and the previous patch has enough games, it can also check Master lobbies in the same regions. This pass starts after the rollout window. It uses the existing rate limits, checks up to 500 players per region and divides the remaining match shortfall plus a 15% allowance across regions. It stops by the two-hour mark to leave time for publication. Master boards count toward All Ranks. The restricted views still require confirmed Challenger or Grandmaster membership.

Inspect `last_match_at` for the newest match in a sample. The build timestamp records when the aggregates were created. The two can differ substantially when a new set launches, collection is interrupted or the calendar needs an update.

## Interpretation

Each player in a sampled match contributes a board subject to the selected filters. Final-board outcomes cannot establish whether an item, level or champion caused a higher finish. The current Riot feed has no per-player augment choices. The advisor uses [catalogue matching rules](../app/src/fit.jsx). Pair statistics in synthetic fixtures validate aggregation code and do not supply public recommendations.

The crawler keeps raw match data, ladder identifiers and credentials outside the public directory. Run [the tests](../START-HERE.md#run-checks) before changing the sample definitions. See [deployment](DEPLOYMENT.md) for publication and troubleshooting.
