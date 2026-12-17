// Temporary quest teams. Levels are examples for finding the required
// champions, independent of the actual level condition in unlocks.js.
import { BARON, SMEECH, jazzSetup, unlockFor } from "./unlocks.js";

export const TALIYAH = "DA_Taliyah19";
export const VLADIMIR = "DA_Vladimir19";
export const INSTRUMENT_HEX = 10;
const setups = new Map();
function example(id, level, names, instruction) {
  setups.set(id, { level, core: names.split(" ").map(name =>
    name === "Ahri" ? "DA_19_Ahri" : "DA_" + name + "19"), instruction });
}
example("DA_Kobuko19", 4, "Ziggs", "Upgrade Ziggs to 2★, equip an item and field him before buying Kobuko.");
example("DA_Ashe19", 4, "Taric", "Put both items on Taric. You can use Zoe instead.");
example("DA_Samira19", 4, "Katarina", "Equip both items on Katarina before switching to Samira.");
example("DA_Evelynn19", 4, "Lillia Neeko Gragas", "Keep these three K/DA champions together for the unlock.");
example("DA_Tibbers19", 5, "Annie", "Make a 2★ Annie, give her an item and field her for combat.");
for (const id of ["DA_Lulu19", "DA_Tristana19", "DA_Teemo19"]) {
  example(id, 5, "Ziggs Kobuko", "First give 2★ Ziggs an item to unlock Kobuko. Buy him, then field both for Hyperpop.");
}
example("DA_Alistar19", 7, "Neeko", "Equip a loose Chain Vest on Neeko at level 7 or later.");
example("DA_Alune19", 7, "Sett KSante Malzahar Neeko", "Field all four highlighted Heartsteel or Prodigy champions together. You can replace them once Alune unlocks.");
example("DA_Jinx19", 7, "Yunara", "Equip one Yunara with all three items. You can also use Lucian.");
example("DA_Kayle19", 7, "Gnar Olaf Karthus Viego", "Start a fight with these four Pentakill champions.");
example("DA_Thresh19", 4, "Katarina Nasus", "Start stacking Captivated time early. Keep Classical active across player fights.");
example("DA_Vayne19", 7, "Olaf Varus Camille", "Use 2★ Olaf, 2★ Varus and 1★ Camille for five stars.");
example("DA_Yasuo19", 7, "Kennen Kayn Qiyana", "Upgrade all three highlighted units to 2★ for six stars.");
example("DA_Zac19", 7, "Taric Zoe Renekton Gragas Olaf", "Field all five highlighted champions. Taric counts only once even though he has both traits.");
example("DA_AkaliKDA19", 8, "Neeko Lillia Gragas Kaisa Ahri Leona", "Upgrade these six different K/DA champions to 2★. Check that True Damage Akali is still locked.");
example("DA_Akali_TrueDamage19", 6, "Kennen Qiyana Ekko", "Keep True Damage active to earn Bling. Check that K/DA Akali is still locked.");
example("DA_Aphelios19", 8, "Yone", "Buy three copies of Yone and field him at 2★.");
example("DA_Gwen19", 4, "Elise Yunara Annie", "Field all three Ionic Spark members early to start collecting cheers.");
for (const id of ["DA_Janna19", "DA_LeeSin19", "DA_Wukong19"]) {
  example(id, 7, "Xayah", "Buy Xayah first. Keep her on your board until the quest is complete.");
}
example("DA_Mordekaiser19", 8, "Gnar Olaf Karthus Viego Yorick", "Use 2★ Gnar, Olaf, Karthus and Viego plus 1★ Yorick. No Kayle needed.");
example(TALIYAH, 8, "Taric Renekton Syndra Graves DrMundo", "Place the Beach Pop instrument on the music note. Keep the five highlighted champions next to it for one fight. Any other 5-cost can replace Dr. Mundo.");
example(VLADIMIR, 8, "Gragas", "Keep only Gragas in the first two rows for this fight. Any single tank works. Restore your frontline afterwards.");
example(BARON, 6, "Malzahar", "Equip Malzahar early and collect all five shop instruments. Reserve two slots before fielding Baron.");
setups.set(SMEECH, { level: 9, core: jazzSetup, instruction: "Nine active non-unique traits. Kayn activates Heartsteel on his own." });

const reserves = ["Taric", "Neeko", "Lillia", "Gragas", "Sett", "Ziggs", "Annie", "Kayn", "Varus"]
  .map(name => "DA_" + name + "19");

export function unlockSetup(id, base, catalogue) {
  const prep = setups.get(id);
  if (!prep || !prep.core.every(key => catalogue[key])) return null;
  const ids = [...prep.core];
  const cap = prep.level < 6 ? 2 : prep.level < 7 ? 3 : 4;
  // Keep compatible members of the selected team before using cheap bench units.
  for (const key of [...base, ...reserves]) {
    if (ids.length >= prep.level) break;
    if (catalogue[key]?.cost <= cap && !ids.includes(key) && !unlockFor(key)) ids.push(key);
  }
  return ids.length === prep.level ? { ...prep, ids } : null;
}

export function setupInfo(id) {
  return setups.get(id);
}

// Only these two quests require a formation different from normal combat.
// The odd-numbered rows (counting from one) are half a hex to the left.
export function questSlots(id, units, mirrored) {
  if (id !== TALIYAH && id !== VLADIMIR) return null;
  const slots = Array(28).fill(null);
  const cells = id === VLADIMIR ? [3, 16, 17, 18, 22, 23, 24, 25]
    : [3, 9, 17, 18, 4, 1, 6, 24];
  units.forEach((unit, i) => {
    // Positioning reflects the columns on render. Compensate for the
    // half-hex offset so a mirrored board still surrounds the instrument.
    const pos = cells[i];
    slots[mirrored && id === TALIYAH && Math.floor(pos / 7) % 2 === 0 ? pos - 1 : pos] = unit;
  });
  return slots;
}
