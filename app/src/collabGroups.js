// Prismatic Tour, patches 19.1 and 19.2. The lobby assigns exactly one
// roster. Sona always has Collab but cannot help unlock herself.
// Checked against https://mobalytics.gg/tft/guides/set-19-collab-combinations
// and https://op.gg/tft/collab on 2026-12-17. Recheck when the set changes.
export const collabGroups = [
  ["DA_Elise19", "DA_Gnar19", "DA_Ezreal19", "DA_Gragas19", "DA_Qiyana19", "DA_Jinx19"],
  ["DA_Elise19", "DA_Gragas19", "DA_RenataGlasc19", "DA_Draven19", "DA_Graves19"],
  ["DA_Elise19", "DA_Karthus19", "DA_Qiyana19", "DA_KSante19", "DA_19_Ahri"],
  ["DA_Elise19", "DA_Kayn19", "DA_Karthus19", "DA_Malzahar19", "DA_Jhin19"],
  ["DA_Elise19", "DA_Zoe19", "DA_Nasus19", "DA_Braum19", "DA_Yone19"],
  ["DA_Gnar19", "DA_Camille19", "DA_Nasus19", "DA_Shyvana19", "DA_Yuumi19"],
  ["DA_Gnar19", "DA_Gragas19", "DA_Renekton19", "DA_KSante19", "DA_Mel19"],
  ["DA_Gnar19", "DA_Kennen19", "DA_Ezreal19", "DA_RenataGlasc19", "DA_Evelynn19", "DA_Locke19"],
  ["DA_Gnar19", "DA_Kennen19", "DA_Gragas19", "DA_Amumu19", "DA_Aurora19"],
  ["DA_Gnar19", "DA_Taric19", "DA_Illaoi19", "DA_Malzahar19", "DA_19_Ahri"],
  ["DA_Gnar19", "DA_Yunara19", "DA_Gragas19", "DA_Qiyana19", "DA_Syndra19", "DA_Vladimir19"],
  ["DA_Katarina19", "DA_Lillia19", "DA_Karthus19", "DA_Syndra19", "DA_Jinx19", "DA_Nunu19"],
  ["DA_Katarina19", "DA_Lux19", "DA_Renekton19", "DA_Evelynn19", "DA_KSante19", "DA_Rell19"],
  ["DA_Katarina19", "DA_Taric19", "DA_Karthus19", "DA_Galio19", "DA_Xayah19"],
  ["DA_Katarina19", "DA_Varus19", "DA_Illaoi19", "DA_Senna19", "DA_Tibbers19", "DA_TwistedFate19"],
  ["DA_Katarina19", "DA_Yunara19", "DA_Renekton19", "DA_Draven19", "DA_19_Ahri"],
  ["DA_Katarina19", "DA_Zoe19", "DA_Gragas19", "DA_Malzahar19", "DA_Garen19"],
  ["DA_Kayn19", "DA_RenataGlasc19", "DA_Renekton19", "DA_Braum19", "DA_Evelynn19", "DA_DrMundo19"],
  ["DA_Kayn19", "DA_Taric19", "DA_RenataGlasc19", "DA_Bard19", "DA_Shyvana19"],
  ["DA_Kayn19", "DA_Varus19", "DA_Illaoi19", "DA_Karthus19", "DA_Tibbers19", "DA_Graves19"],
  ["DA_Kayn19", "DA_Yunara19", "DA_Nasus19", "DA_Evelynn19", "DA_Senna19", "DA_Nunu19"],
  ["DA_Kennen19", "DA_Karthus19", "DA_Renekton19", "DA_Draven19", "DA_Yone19"],
  ["DA_Kennen19", "DA_Sett19", "DA_Karthus19", "DA_Bard19", "DA_Evelynn19", "DA_TwistedFate19"],
  ["DA_Kennen19", "DA_Zoe19", "DA_Lux19", "DA_Evelynn19", "DA_Galio19", "DA_DrMundo19"],
  ["DA_Lillia19", "DA_Camille19", "DA_Karthus19", "DA_Braum19", "DA_Aurora19"],
  ["DA_Lillia19", "DA_Ezreal19", "DA_Renekton19", "DA_Malzahar19", "DA_Jinx19", "DA_Zeri19"],
  ["DA_Lillia19", "DA_Illaoi19", "DA_RenataGlasc19", "DA_Briar19", "DA_Mel19"],
  ["DA_Lillia19", "DA_Lux19", "DA_Qiyana19", "DA_Bard19", "DA_Yorick19"],
  ["DA_Lillia19", "DA_Sett19", "DA_RenataGlasc19", "DA_Draven19", "DA_Jinx19", "DA_Vi19"],
  ["DA_Lillia19", "DA_Yunara19", "DA_Ezreal19", "DA_Galio19", "DA_Garen19"],
  ["DA_Sett19", "DA_Gragas19", "DA_Karthus19", "DA_Briar19", "DA_Yuumi19"],
  ["DA_Sett19", "DA_Varus19", "DA_Nasus19", "DA_Malzahar19", "DA_Aurora19"],
  ["DA_Sett19", "DA_Yunara19", "DA_Qiyana19", "DA_Braum19", "DA_Xayah19"],
  ["DA_Sett19", "DA_Zoe19", "DA_RenataGlasc19", "DA_Senna19", "DA_Tibbers19", "DA_Rell19"],
  ["DA_Taric19", "DA_Camille19", "DA_Ezreal19", "DA_Senna19", "DA_Tibbers19", "DA_DrMundo19"],
  ["DA_Taric19", "DA_Varus19", "DA_Qiyana19", "DA_Briar19", "DA_Vayne19", "DA_MissFortune19"],
  ["DA_Varus19", "DA_Lux19", "DA_Renekton19", "DA_Braum19", "DA_Garen19"],
  ["DA_Varus19", "DA_Zoe19", "DA_Nasus19", "DA_Bard19", "DA_Draven19"],
  ["DA_Yunara19", "DA_Zoe19", "DA_Illaoi19", "DA_KSante19", "DA_Jhin19"],
  ["DA_Zoe19", "DA_Camille19", "DA_Illaoi19", "DA_Bard19", "DA_Xayah19"],
];

// Return possible additions, not a prediction of which roster is in play.
// Pass only filled slots, excluding the slot currently being edited.
export function collabOptions(selectedIds = []) {
  const options = new Set();
  if (!Array.isArray(selectedIds)) return options;
  const selected = new Set(selectedIds);
  if (selected.size !== selectedIds.length || selected.has(undefined)) return options;
  for (const group of collabGroups) {
    if (!selectedIds.every(id => group.includes(id))) continue;
    for (const id of group) if (!selected.has(id)) options.add(id);
  }
  return options;
}

// A few trios appear in two groups. Only count champions shared by
// all compatible groups until the player can identify the exact one.
export function confirmedCollab(ids) {
  const trio = ids.slice(0, 3);
  const groups = collabGroups.filter(group => trio.every(id => group.includes(id)));
  return {
    members: groups.length ? ids.filter(id => groups.every(group => group.includes(id))) : [],
    ambiguous: groups.length > 1,
  };
}
