# Champion unlocks in Set 19

The ranked snapshot records the final team. It does not record earlier shops, the player's quest progress or the Collab assignment in their current lobby. HexCall keeps the sampled team and its statistics intact. The unlock text, temporary boards and levelling examples are planning aids.

## Build Advisor

Open **Your Board → Champion Unlocks** and set the current stage. The Advisor checks the full example lineup, including support slots, before ranking comps. Opening a quest on an Advisor result also lets you change its status.

- **Unlocked** means the champion can appear in your shop. Use **Owned** when you have a copy. Only Owned gives a board-fit bonus.
- **Still Achievable** keeps the build in the results and shows the requirements. You can enter rerolls completed before 2-4 for Seraphine or Collab Inspirations for Sona. At 20 Inspirations, Sona still requires level 10.
- **Missed Unlock** excludes affected builds from recommendations, item matches and pivots. At 2-4 or later, HexCall assumes Seraphine was missed unless you recorded four early rerolls, confirmed her unlock or own her. Confirming one Akali form rules out the other. Mark other missed quests yourself.

If a pinned build becomes unavailable, Ranked Mode keeps the pin and pauses its build advice. The original stats and guide stay accessible. The current tab remembers your inputs for this set. Use **Clear Board & Items** to start another game.

## Using the guide

Open a comp and look for **Champion Unlocks** in **Quick Start**. A lock marks a quest champion, even if they are a support. Earlier levels show the final team’s requirements with a **Later** label so a player can start time-sensitive quests early. A custom board shows its own requirements. On the Advisor, marking a unit as owned removes its pending requirement.

- **K/DA Sona.** Check the Collab trait in the current lobby. Use **Plan With My Collab Champions** to enter three different tagged champions you own. The preview keeps the trio together as you choose levels. Starting at level 7 it also fits Neeko, Sett, K’Sante and Malzahar for Alune. The level selector shows the examples that support the selected trio. The cost limits follow the guide’s conservative shop assumptions. Start during early player fights. At 20 Inspirations you can drop Collab, even if you are still saving for level 10. The reward at seven is separate. When both conditions are met, keep 7 gold for Sona. Field her, then choose K/DA via Producer to join Ahri and Leona. K/DA songs depend on their combined stars.
- **Smeech.** The temporary level 9 team activates nine non-unique traits using regular shop champions. Twelve gold is the sum of one copy of each, excluding refreshes, XP and Smeech. A lone Kayn activates Heartsteel.
- **Other quests.** Select the setup in the champion’s expanded instructions. Teal borders highlight the champions needed for the quest. The other slots are examples. Item, star and combat requirements still apply. Lulu, Tristana and Teemo use an earlier Kobuko unlock. Taliyah’s music note marks the Beach Pop instrument. Vladimir needs only one unit in the front two rows combined. Seraphine, Pyke and Rakan have timing, economy or streak requirements that a particular lineup cannot solve.
- **Copy Board Code** exports the displayed team. It carries no Collab tags, quest progress or Producer choice. **Restore Board** returns to the level and variant that were selected before the preview. Baron Nashor needs two team slots when editing a full board.

## Checking a new patch

The daily ranked refresh changes which team IDs are displayed. It cannot infer new quest rules. Compare the live quest panel and patch notes with the ID registry in `app/src/unlocks.js`. Check both Akali forms, stage deadlines, trait breakpoints and whether a requirement applies at combat start or end. Recheck any conflicting numbers against the live build. Keep other sets’ IDs separate.

The Set 19 registry uses nine Pentakill stars for Mordekaiser, matching live listings rather than the earlier reveal. For Rakan, [Mobalytics](https://mobalytics.gg/tft/guides/set-19-unlockable-champions) lists both streaks and [TFT Desk](https://tftdesk.com/en/unlocks/rakan/) lists either one. The guide shows both targets and asks the player to check the in-game quest after the first streak. Avoid planning intentional losses. Sona’s pre-10 progress is also supported by [player reports](https://www.reddit.com/r/TeamfightTactics/comments/1ylxiex/question_about_unlocking_sona/). The 40 lobby groups come from [OP.GG](https://op.gg/tft/collab) and [Mobalytics](https://mobalytics.gg/tft/guides/set-19-collab-combinations). Recheck these groups together with the individual champion conditions.

From `app/`, run `node --test tests/unlocks.test.js tests/unlock-setups.test.js tests/collab-groups.test.js tests/unlock-eligibility.test.js` to check eligibility, the IDs, all published guide levels and flex choices, Sona’s temporary team and the nine-trait board. Run `npm run test:ui -- tests/unlock-plan.spec.js tests/champion-unlocks.spec.js tests/advisor-unlocks.spec.js tests/advisor-eligibility.spec.js tests/ranked-eligibility.spec.js` to check the player interactions.

## References

- [Riot’s 19.1 patch notes](https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/teamfight-tactics-patch-19-1/) and [Prismatic Tour overview](https://teamfighttactics.leagueoflegends.com/en-us/news/media/tft-set-19-prismatic-tour-overview/) cover the shop, unlock system and Producer.
- [OP.GG Set 19](https://op.gg/tft/set/19), [TFTDesk unlock table](https://tftdesk.com/en/unlocks/) and [Mobalytics champion unlock guide](https://mobalytics.gg/tft/guides/set-19-unlockable-champions) cover champion requirements.
- [LoLCHESS Collab tables](https://lolchess.gg/rewards/set19/collab?hl=en) and [Hex and Roll’s Sona guide](https://www.hexandroll.com/en/guides/tft-sona-guide/) distinguish Inspiration, rewards and the quest.
- [SeeMeta’s Smeech calculator](https://seemeta.com/en/tft/set-19/unlocks/smeech) describes which traits qualify.
