# HexCall

**Explore ranked Teamfight Tactics boards, compare two comps and plan a build from the items you have.**

[Open HexCall](https://buinguyenbaokhanh.github.io/hexcall/) · [Build Advisor](https://buinguyenbaokhanh.github.io/hexcall/#/advisor) · [Mobile view](docs/hexcall-mobile.png) · [Run locally](START-HERE.md)

[![HexCall Team Comps showing ranked lineups, carry items, playstyles, placements and sample sizes](docs/hexcall-desktop.png)](https://buinguyenbaokhanh.github.io/hexcall/)

## Find a board to play

1. In **Team Comps**, use **Filter Current Comps** to narrow the list by champion, trait, comp or item. Try **KDA** or **BB** for Blue Buff. Exact item searches open the holders for that item. Press **Esc** in the field to clear the text and keep your tier, style and sample filters. Switch on **Ranked Mode** to pin a comp while you play.
2. Scan [Tier View](docs/hexcall-tiers.png) or compare two lineups. **Compare** highlights which champions to keep, add and drop, and which items can move to another holder. Bookmark a comp to revisit it. **Show Hidden** restores hidden comps.
3. Open **Quick Start** to see item priorities, the suggested carry path and levelling checkpoints. Hover, tap or focus an item for its recipe. Choose a level to see one board and its shared traits. On a phone, **Board** jumps to positioning. **Flex Swaps** previews one replacement at a time, and **Custom** lets you choose your own. Inspect a trait to highlight its champions. Counts use the selected lineup before emblems and bonuses. **Mirror Board** switches sides.
4. Start with your components in **Build Advisor**. Add four or more to compare combinations. Choose **Compare For** to focus on one lineup. Craft a set in one click or use **Undo** to get your components back. Select **Plan Items** in a comp or **Plan This Item** in item details to work from a specific build. Add stage, HP, gold, champions and contested units to refine the suggestions.
5. Log a comp and placement in **Match Review** for one next-game tip. **Match Details** lets you add carry items, star level, final level, gold left and challenges such as a contested carry. When there’s a supported backup comp, check where each item can go. Select **Practice This** to track three optional check-ins. Skipped answers don’t count.

Select an older game in **History** to revisit its advice. Personal patterns use up to ten games ending with that entry. Ranked examples use the selected sample. The journal, practice goals, saved comps and hidden comps stay in your browser, grouped by set.

**Copy Team Code** on a ranking row and **Copy Board Code** on its ranked example use the same lineup. Selecting another board updates its code. Codes export champions only. **Copy Comp Link** opens the same comp and sample with the latest available data. Links do not save custom swaps.

Green indicates stronger results, yellow is near an even eight-player lobby (4.50 average placement, 12.5% wins, 50% top four) and red indicates weaker results. **Play Rate** uses a separate scale from pale yellow to orange as popularity increases. Sorting and filtering preserve these colours.

In [Units & Items](docs/hexcall-units.png), compare stars, full item sets and the holders of each item. **Traits & Stats** explains final levels, placement, trait counts and how often other players shared your carry. **Augments & Tips** suggests effects and upgrade targets. **Matchups & Pivots** shows how often the comp finished ahead in shared lobbies. The sample has no round-by-round combat results, VODs or augment picks.

Tap a portrait for **class, origin, role and stats**. Tap an item under the lineup to see [both crafting components](docs/hexcall-recipe.png). Pick another item to switch recipes, or tap the same item again to close. Each group names its holder. The first two groups prioritise the carry and a tank when they have items. Select **+** beside the items to reveal other holders. On desktop, hover to preview and click a portrait to pin its card.

With a keyboard, use **Tab** to move from portraits to items, **←** and **→** to browse, and **↑** to return to the item's holder. **Enter** opens the focused control and **Esc** closes the preview. Search **Champions** by name, class, origin or role.

Use **Search HexCall** or **Ctrl/⌘ + K** from any page to find game data and open a comp guide without losing your place. Type **BB** to see Blue Buff stats or jump straight to its recipe. Closing search preserves the filters on your page.

**Play** groups Team Comps, Build Advisor and Saved Comps. **Database** contains Champions, Items, Traits and Augments. **Insights** contains Meta Trends and Match Review. On mobile, open **More** for Saved Comps, Traits, Augments, Meta Trends, Match Review, Ranked Mode and Refresh Data. Switching pages keeps your place in the rankings. Tap the current navigation link to return to the top.

## Use Ranked Mode between rounds

Select **Ranked Mode** in the header or under **More** on mobile. The sidebar collapses, secondary filters move under **Filters** and animations stop. Turning it off restores your usual layout.

1. **Pin your target.** The preview follows the first filtered result. Select the pin on any comp to keep it in view as you scroll, filter or visit another page. Bookmarks remain separate. If a different sample lacks that comp, switch back or unpin it.
2. **Track your drops.** Add components as you get them. A teal outline marks an item you can build from your loose parts. A check marks a finished item in your inventory. Each option is evaluated separately. Open **Build Advisor** to choose combinations that use each part once.
3. **Check positioning.** The board shows suggested starting hexes for the displayed lineup. Use **Mirror** to swap sides or tap any portrait for its champion details. On phones in portrait orientation, the first holder’s items, **Components** and **Board** stay above the bottom tabs. Tap an item for its recipe and most common pairings, then expand the list for more options.

The target and inventory survive a refresh in the same browser tab when session storage is available. They are grouped by TFT set. Clear your items and unpin your target when you start a new game. HexCall never reads a live match.

## What the numbers mean

| Measure | Interpretation |
| --- | --- |
| Average placement | Mean finishing position from 1st to 8th. Lower is better. |
| Top 4 and win rate | Share of boards placing fourth or higher and share taking first. |
| Play rate | Share of sampled boards running that comp. |
| On Board | Share of the comp’s boards containing that champion. Each board counts once. |
| Star share | Share of that champion’s copies at each star level. Rare levels may be omitted. |
| Item copies | Each equipped copy counts separately. Popular items are individual choices. Recorded item sets show combinations seen together. |
| Carousel priority | Recipe components in the carry’s published items, weighted by the number of equipped copies. |
| Boards | Number of player finishes in the group. Multiple boards can come from a single match. |
| Tier | Relative rank by average placement in the selected sample, before search filters. Equal placements share a tier. |

HexCall groups boards by the strongest active trait and an estimated carry. It infers style from final levels and three-star units. The game data does not give the timing of level-ups. Small samples and boards that survive long enough to reach expensive units can skew the results.

Select a comp’s category or the note under its results to see how many boards won or made Top 4. **Late-Game Sample** flags comps where at least 90% of boards finished at level 9 or higher, or at least 30% finished at level 10. **Small Sample** flags fewer than 300 boards. Finishing levels describe observed outcomes. Players who tried to build the comp and ended on a different one fall outside its win rate. Level shares use all matching boards, including those whose level had too few observations to publish.

**Displayed Lineup** counts champions on the selected board before bonuses. **This Comp** includes every matching lineup. A trait’s active rate combines reported counts, while the percentage next to its most common count covers that count alone. Champion, item and trait previews label results across all comps in the selected ranked sample.

The scheduled crawl starts from selected ranked ladders in North America, Europe West and Singapore. **All Ranks** includes the other players in those lobbies. **All Regions** combines the regions in the sample. The results describe those matches and may differ from a player's own rank or region.

Hover an item, trait or augment to check pairings. On a phone, expand its catalogue row. **Frequently Paired** lists up to three partners per category by shared board count in the selected sample, with at least 25 boards per pair. Each final board counts once, across all active trait levels and all item holders. The win rate is the percentage of those shared boards that finished first. **Suggested Augments** and **Suggested Pairings** use effect descriptions, recipes and matching lineups when augment picks are missing. They have no measured win rate.

### Understanding a build

**Item Priorities** ranks individual items by equipped copies on the carry and a tank from the selected lineup. If several tanks have item data, the tank with the most reported copies is shown. Players may have equipped the three options in different games. **Carousel Priority** counts ingredients across all reported items on the carry, including both ingredients in double recipes. Level timings and unit changes are suggestions. **Final Level Shares** shows where ranked boards actually finished.

Add two compatible components in **Build Advisor**. When there’s a reported holder, **Recommended Build** shows who to equip, what you’ll have left and which comp to play. The average placement, Top 4 rate and board count describe that comp across the selected sample. Select the item and holder to see the recipe, or **View Build** for the full guide. **Compare Alternatives** lets you preview other recipes and check other lineups without using your components.

**Why This Pick** explains the displayed lineup using the selected ranked sample. It can compare the next comp, identify which champion held an item or show the other items from a recorded build. **Risks** flags contested champions, unassigned items and level or economy constraints. **Pivot** shows an example transfer and which craft you could wait on while deciding. A reported holder means a champion used the item in the sample. It does not establish a win rate for the suggested combination.

The instant answers work without AI. **AI Brief** asks a model to select and order up to three facts from the current build. HexCall renders the original facts and drops invalid or stale answers. On GitHub Pages the button requires an already available on-device browser model. The app never initiates a model download. See [local setup](START-HERE.md) for optional server summaries and chat.

### Item flexibility and pivots

In **Build Advisor**, choose **Most Flexible** to sort recipes by the number of comps with a reported holder in the sampled lineup. A comp counts once for each item, and a champion counts once across all comps. **Compare For** keeps supported recipes for the chosen lineup first.

**View Pivots** starts from the suggested holders and checks each copy against the other rosters. A full pivot fits every proposed and built item. A champion you keep also keeps their items, even when the destination has no record of that pairing. **Fewest Changes** sorts by additions plus drops. **New Carry** filters out the current carry. For uncrafted combinations, the planner also checks how many full pivots remain if you wait on one recipe. A higher count means more options, without promising a better finish.

In a comp guide, **Matchups & Pivots → Reuse Items** checks the recorded carry build. It skips generated builds and shows any gaps in the holder data. Only the available sample is considered. Each destination must have a different roster, even if two comps use different names. The transfer search has a per-comp work limit for large inventories.

The item planner ranks sets by how many finished items can stay equipped, then how many new crafts fit the same lineup. It checks component counts, item slots and reported holders. Recorded builds, holder frequency, board context and augments help break ties. It compares up to three distinct sets and limits the search per lineup to keep large inventories responsive. These are suggestions based on individual item records. The full combination may come from several different matches.

Build Advisor matches catalogue descriptions to board profiles, then uses average placement to break ties. The published match records lack augment choices, so HexCall cannot estimate augment win rates or their effect on placement. Quick Start marks the observed roster as **Ranked Example**. Early boards, swaps, hexes and stage timings are suggestions. Select a level to view lineups. The chart link shows the most common finishing level and opens **Final Levels** for the full breakdown.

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
