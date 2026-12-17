// Count the champions in this lineup. The comp-wide trait distribution also
// includes other boards, emblems and bonuses, so it cannot supply these counts.
export function sharedTraits(ids, championMeta, mainTrait, includeHeartsteel = false) {
  const members = new Map();
  for (const id of new Set(ids)) {
    const unit = championMeta[id];
    for (const trait of new Set(unit?.traits)) {
      if (!trait) continue;
      if (!members.has(trait)) members.set(trait, []);
      members.get(trait).push(unit.name || id);
    }
  }
  return [...members].filter(([name, names]) => names.length > 1 || (includeHeartsteel && name === "Heartsteel"))
    .map(([name, names]) => ({ name, names, main: name === mainTrait }))
    .sort((a, b) => Number(b.main) - Number(a.main) || b.names.length - a.names.length
      || a.name.localeCompare(b.name, "en"));
}
