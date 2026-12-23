import { collabOptions } from "./collabGroups.js";

// Set 19 Prismatic Tour. Keys must match the game ID (including both Akalis).
// See docs/unlocks.md for patch checks. Ranked final boards have no quest history.
export const SERAPHINE = "DA_Seraphine19_Indie";
export const SONA = "DA_Sona19";
export const BARON = "DA_BaronNashor19";
export const SMEECH = "DA_Smeech19";
export const SONA_GOAL = "20 Collab Inspirations";
const byId = new Map();
function rule(id, name, level, goal, hint, priority = 0, conditions = {}) {
  const requirement = level ? `Lv. ${level} · ${goal}` : goal;
  byId.set(id, { id, name, level, requirement, hint, priority, ...conditions });
}

rule("DA_Kobuko19", "Kobuko", 0, "Field a 2★ Ziggs with an item.",
  "Keep three Ziggs copies to make 2★. Field Kobuko alongside him to activate Hyperpop.", 2);
rule("DA_Ashe19", "Ashe", 0, "Give one Beach Pop champion 2 items.",
  "Field Taric or Zoe with both items. Splitting them between the two won’t count.", 0,
  { equipTrait: "Beach Pop" });
rule("DA_Lulu19", "Lulu", 0, "Get 10 casts from Hyperpop champions with Hyperpop active.",
  "Start with a 2★ Ziggs holding an item to unlock Kobuko. Field both for Hyperpop.", 1);
rule("DA_Samira19", "Samira", 0, "Give one Classical, Renegade or Trickshot champion 2 items.",
  "Katarina and Gnar are cheap options. Put both items on the same champion.");
rule(SERAPHINE, "Seraphine", 0, "Reroll 4 times before the Stage 2 carousel.",
  "Do this early. If you missed the deadline, keep a substitute for this slot.", 5);
rule("DA_Tristana19", "Tristana", 0, "Get 5 kills while Hyperpop is active.",
  "Equip a 2★ Ziggs to unlock Kobuko, then field both to start counting kills.", 1);
rule("DA_Evelynn19", "Evelynn", 0, "Field 3 different K/DA or Renegade champions.",
  "Try Lillia, Neeko and Gragas together before swapping in Evelynn.");
rule("DA_Tibbers19", "Tibbers", 0, "Field a 2★ Annie with an item.",
  "Hold Annie copies early. Once she’s 2★, equip her before combat.");

rule("DA_Alistar19", "Alistar", 7, "Equip a Chain Vest on a Caster or Marksman.",
  "Save a loose Vest for a temporary holder such as Neeko or Ziggs.");
rule("DA_Alune19", "Alune", 7, "Field 4 different Heartsteel or Prodigy champions.",
  "Try Sett, K’Sante, Malzahar and Neeko together for a fight. You can swap out the temporary units afterwards.");
rule("DA_Jinx19", "Jinx", 7, "Give one Ionic Spark or Hitmaker champion 3 items.",
  "Use a temporary holder such as Yunara or Lucian. Equip all three on that unit.");
rule("DA_Kayle19", "Kayle", 7, "Field 4 different Pentakill or Swiftstriker champions.",
  "Field Gnar, Olaf, Karthus and Viego together. Check the unlock before replacing them.");
rule("DA_Thresh19", "Thresh", 0, "Accumulate 275 seconds of Classical’s Captivated effect on enemies.",
  "Start Classical early with Katarina and Nasus. Keep it active across fights.", 2);
rule("DA_Vayne19", "Vayne", 7, "Field 5 total stars across distinct Rock or Trickshot champions.",
  "For example, field 2★ Olaf, 2★ Varus and 1★ Camille.");
rule("DA_Wukong19", "Wukong", 0, "Deal 25,000 team damage while fielding Xayah.",
  "Buy Xayah first and keep her on the board while the damage adds up.", 1);
rule("DA_Yasuo19", "Yasuo", 7, "Field 6 total stars across distinct True Damage or Slayer champions.",
  "Try 2★ Kennen, 2★ Kayn and 2★ Qiyana. Check the in-game quest before selling any of them.");
rule("DA_Zac19", "Zac", 7, "Field 5 different Beach Pop or Juggernaut champions.",
  "Try Taric, Zoe, Renekton, Gragas and Olaf together. Taric only counts once.");

rule("DA_AkaliKDA19", "K/DA Akali", 0, "Field 12 stars across different K/DA champions before unlocking True Damage Akali.",
  "Keep early K/DA pairs. Six different 2★ K/DA units give 12 stars. Only one Akali form can unlock.", 1);
rule("DA_Akali_TrueDamage19", "True Damage Akali", 0, "Earn 320 True Damage Bling before unlocking K/DA Akali.",
  "Activate True Damage with Kennen, Qiyana and Ekko. Only one Akali form can unlock.", 2);
rule("DA_Aphelios19", "Aphelios", 0, "Field a 2★ Yone or a 2★ Alune.",
  "Yone is available normally. Alune needs her own unlock first.");
rule("DA_Gwen19", "Gwen", 0, "Get 250 cheers from Ionic Spark fans.",
  "Activate Ionic Spark early with Elise, Yunara and Annie. Keep the band active until the counter fills.", 2);
rule("DA_Janna19", "Janna", 0, "Earn 25 gold in interest while fielding Xayah.",
  "Keep Xayah on the board and bank gold. At 5 interest per round this takes five rounds.", 1);
rule("DA_LeeSin19", "Lee Sin", 0, "Deal 40 damage to enemy players while fielding Xayah.",
  "Keep Xayah in for wins. Damage to enemy champions doesn’t count.", 1);
rule("DA_Mordekaiser19", "Mordekaiser", 0, "Field 9 stars across different Pentakill champions.",
  "Try 2★ Gnar, Olaf, Karthus and Viego plus 1★ Yorick. This route doesn’t require Kayle’s quest.");
rule("DA_Pyke19", "Pyke", 7, "Finish a combat with at least 85 gold.",
  "Bank gold before rolling. Wait for the combat to finish before spending.", 0, { bank: 85 });
rule("DA_Taliyah19", "Taliyah", 0, "Start combat with a champion of each cost from 1 to 5 on Beach Pop hexes.",
  "Activate 3 Beach Pop for an instrument. Stand Taric, Renekton, Syndra, Graves and any 5-cost next to it for one fight.");
rule("DA_Teemo19", "Teemo", 0, "Collect 900 Hyperpop Hype.",
  "Unlock Kobuko with an item on 2★ Ziggs. Field both early and upgrade Hyperpop units for more Hype.", 2);
rule("DA_Vladimir19", "Vladimir", 8, "Start combat with exactly 1 champion in the front two rows combined.",
  "Leave your tank up front for one fight. Move everyone else to the back two rows, then restore your formation.");

rule(BARON, "Baron Nashor", 0, "Collect all 5 ensemble members and deal 60,000 damage with your strongest Malzahar.",
  "Field and equip Malzahar early, buy his five different shop instruments and leave two team slots for Baron.", 3);
rule("DA_Rakan19", "Rakan", 8, "Track 4 straight wins and 3 straight losses.",
  "After either streak, check Rakan’s in-game quest to see whether the other is still required. Keep your strongest board in play. Don’t lose rounds on purpose.", 1);
rule(SMEECH, "Smeech", 9, "Activate at least 9 non-unique traits together.",
  "Use temporary multi-trait units to hit nine active traits before adding Smeech. Check the in-game trait panel for active bonuses.");
rule(SONA, "Sona", 10, "Earn " + SONA_GOAL + " in player combat.",
  "Field 3 different Collab champions early. At 20/20 you can replace them. Reach level 10 and reserve 7 gold for Sona.", 4);

export const unlockRules = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
export const unlockFor = id => byId.get(id) || null;

// A lineup can contain a quest champion even when the carry is a regular shop unit.
export function boardUnlocks(ids = [], carryId) {
  return [...new Set(ids)].map(unlockFor).filter(Boolean).sort((a, b) =>
    Number(b.id === carryId) - Number(a.id === carryId) ||
    b.priority - a.priority || a.level - b.level || a.name.localeCompare(b.name, "en"));
}

// 9 active traits at 9 using ordinary shop units. No emblems, chosen band
// or randomly assigned Collab tags required. See unlocks.test.js for the counts.
export const jazzSetup = ["Kayn", "Neeko", "Olaf", "Varus", "Yunara", "Ziggs", "Annie", "Camille", "Lux"]
  .map(name => "DA_" + name + "19");

// Only temporary boards use these picks. A ranked board cannot tell us
// which champions have the Collab tag in the player's current lobby.
export function collabCandidate(id, level, catalogue) {
  const cost = catalogue[id]?.cost;
  return cost > 0 && cost <= (level < 6 ? 2 : level < 7 ? 3 : level < 8 ? 4 : 5)
    && (unlockFor(id)?.level || 0) <= level;
}

export function collabSetup(trio, level, base, catalogue, needsAlune = true) {
  if (trio.length !== 3 || !Number.isInteger(level) || level < 4 || level > 10 ||
      !trio.every(id => collabCandidate(id, level, catalogue)) ||
      !collabOptions(trio.slice(0, 2)).has(trio[2])) return null;
  const ids = [...trio];
  const add = id => {
    if (ids.length < level && collabCandidate(id, level, catalogue) && !ids.includes(id) && !unlockFor(id)) ids.push(id);
  };
  // One temporary fight for Alune. These four can be bought without quests.
  if (needsAlune && level >= 7) ["DA_KSante19", "DA_Malzahar19", "DA_Neeko19", "DA_Sett19"].forEach(add);
  if (level >= 7) add("DA_19_Ahri");
  else add("DA_Neeko19");
  base.forEach(add);
  ["DA_Lillia19", "DA_Gragas19", "DA_Kayn19", "DA_Lux19", "DA_Jax19", "DA_Sett19",
    "DA_Neeko19", "DA_Taric19", "DA_Varus19", "DA_Kennen19"].forEach(add);
  return ids.length === level ? ids : null;
}
