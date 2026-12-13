# HexCall

**Explore ranked Teamfight Tactics boards, compare two comps and plan a build from the items you have.**

[Open HexCall](https://buinguyenbaokhanh.github.io/hexcall/) · [Item Planner](https://buinguyenbaokhanh.github.io/hexcall/#/planner) · [Build Advisor](https://buinguyenbaokhanh.github.io/hexcall/#/advisor) · [Mobile card view](docs/hexcall-mobile.png) · [Run locally](START-HERE.md)

[![HexCall Team Comps showing ranked lineups, carry items, playstyles, placements and sample sizes](docs/hexcall-desktop.png)](https://buinguyenbaokhanh.github.io/hexcall/)

## Find a board to play

1. Search **Team Comps** by champion, trait or comp name. Filter by tier, style and sample size. The header shows which set, patch and match dates the rankings cover.
2. Use the list to compare lineups, [Tier View](docs/hexcall-tiers.png) to scan carries by rank or the card grid for champion names and items. Your browser remembers the layout. Select **Compare** and pick two lineups to see their units and results side by side. Bookmark a comp to revisit it or hide it with the crossed-out eye. **Show Hidden** lets you restore hidden comps.
3. Open a lineup for its units, items, level distribution and matchups. The [positioning board](docs/hexcall-positioning.png) suggests starting hexes for a ranked lineup. Select a champion to see its class, range and placement advice. **Mirror Board** switches sides while keeping that champion selected. When ranges are unavailable, the guide shows the lineup without suggested positions. Use **Copy Board Code** for the champions in the positioning example.
4. Use **Item Planner** to find recipes and holders. **Build Advisor** explains which champions, traits and playstyles fit your chosen augments.
5. Record a placement in **Match Review** and compare your results by comp. Journal entries, saved comps and hidden comps stay in this browser, grouped by set.

The ranking row shows frequent champions, which can differ from a single sampled game. **Copy Team Code** (overlapping squares) copies those champions for the TFT Team Planner. Codes include champions only. **Copy Comp Link** (chain) opens the guide in the same ranked sample. It shows the latest available data for that sample.

Green indicates stronger results, yellow is near an even eight-player lobby (4.50 average placement, 12.5% wins, 50% top four) and red indicates weaker results. **Play Rate** uses a separate scale from pale yellow to orange as popularity increases. Sorting and filtering preserve these colours.

In [Units](docs/hexcall-units.png), select a champion to compare star levels and see the items they held most often. **Find an Item Holder** shows who used a particular item in this comp. **3-Star Targets** appears when at least one champion has enough three-star results. **Matchups** compares opponents in shared lobbies, with up to six of the toughest reported pairings first.

Hover over any lineup portrait to see the champion’s **class, origin, role and stats**. Hover over an item icon or its name in the card to see [both crafting components](docs/hexcall-recipe.png). Click or tap the portrait to keep the card open, then select an item for its recipe. With a keyboard, tab to a lineup, move with **←** and **→**, press **Enter** to open and **Esc** to close. Search **Champions** by name, class, origin or role.

Use **Ctrl/⌘ + K** to search across pages and game data. Collapse the desktop sidebar for more room. On mobile, tap **More** to reach the full directory. **Meta Trends** lets you inspect daily values and sample sizes.

## What the numbers mean

| Measure | Interpretation |
| --- | --- |
| Average placement | Mean finishing position from 1st to 8th. Lower is better. |
| Top 4 and win rate | Share of boards placing fourth or higher and share taking first. |
| Play rate | Share of sampled boards running that comp. |
| On Board | Share of the comp’s boards containing that champion. Each board counts once. |
| Star share | Share of that champion’s copies at each star level. Rare levels may be omitted. |
| Item copies | Each equipped copy counts separately. Popular items are individual choices. Recorded item sets show combinations seen together. |
| Popular components | The most-used recipe parts across the comp’s published top items, weighted by copies. |
| Boards | Number of player finishes in the group. Multiple boards can come from a single match. |
| Tier | Relative rank by average placement in the selected sample, before search filters. Equal placements share a tier. |

HexCall groups boards by the strongest active trait and an estimated carry. It infers style from final levels and three-star units. The game data does not give the timing of level-ups. Small samples and boards that survive long enough to reach expensive units can skew the results.

The scheduled crawl starts from selected ranked ladders in North America, Europe West and Singapore. **All Ranks** includes the other players in those lobbies. **All Regions** combines the regions in the sample. The results describe those matches and may differ from a player's own rank or region.

Build Advisor matches catalogue descriptions to board profiles, then uses average placement to break ties. The published match records lack augment choices, so HexCall cannot estimate augment win rates or their effect on placement. Suggested positioning is a starting layout.

The [Set 19 reference](pipeline/reference/set19.json) fills gaps in the champion catalogue when all roster IDs match. One-star stats and attack ranges from this file appear only on the matching patch. Ranked results on each portrait use all sampled boards with that champion. The champion card distinguishes item sets from the selected comp from examples drawn from the wider ranked sample.

Rankings use one set and patch at a time. The latest match date can precede the build date. Trends has its own date range. [Read how the pipeline handles set changes and sample thresholds](pipeline/README.md).

## Run the published snapshot

Use Node.js 20 or newer. The repository includes the published JSON, so no API key or Python environment is needed for this mode.

```sh
git clone https://github.com/buinguyenbaokhanh/hexcall.git
cd hexcall/app
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173/). For a self-contained build, run `npm run build:static` and serve `app/dist/` with `npm run preview`. Game icons load from external asset hosts.

## Development

| Path | Responsibility |
| --- | --- |
| [app](app) | React, Vite, Tailwind CSS, component styles and Playwright tests |
| [pipeline](pipeline) | Python ingestion, SQLite match store, aggregation, publication and optional Flask API |
| [data](data) | Published aggregates and reference catalogues used by GitHub Pages |
| [.github/workflows](.github/workflows) | Pull request checks, scheduled collection and Pages deployment |

See [local setup](START-HERE.md) for a temporary synthetic demo, Riot API integration and test commands. See [GitHub Pages setup](SETUP-GITHUB.md) for daily collection and deployment.

## Credits

Match data comes from the Riot Games API. Artwork and game metadata come from Riot Games, [Data Dragon](https://developer.riotgames.com/docs/lol#data-dragon) and [CommunityDragon](https://www.communitydragon.org/). The set banners feature Enchanted Wilds and [Prismatic Tour](https://teamfighttactics.leagueoflegends.com/en-us/news/media/tft-set-19-prismatic-tour-overview/). The interface uses Inter, Manrope and Lucide icons.

HexCall isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
