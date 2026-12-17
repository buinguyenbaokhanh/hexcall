// The roster counts boards. Item holders count equipped copies, including
// duplicates. Star shares use copies of a champion, with rare tiers omitted.
export function unitGuide(view, championMeta = {}, itemMeta = {}) {
  const carry = view.carries?.[0]?.id;
  const catalog = new Map();
  function find(entry) {
    if (!catalog.has(entry.id)) {
      const meta = championMeta[entry.id] || {};
      catalog.set(entry.id, {
        ...entry, name: meta.name || entry.name || entry.id, icon: meta.icon || entry.icon,
        cost: meta.cost, role: meta.role, traits: meta.traits,
        carry: entry.id === carry, rate: view.boards && entry.n != null ? entry.n / view.boards : entry.play_rate,
        tiers: Object.entries(entry.stars || {}).sort((a, b) => b[1].pct - a[1].pct),
        items: [],
      });
    }
    return catalog.get(entry.id);
  }

  const roster = (view.units || []).map(find)
    .sort((a, b) => Number(b.carry) - Number(a.carry) || b.rate - a.rate);
  const triples = roster.filter((u) => u.stars?.[3]?.pct > 0)
    .sort((a, b) => b.stars[3].pct - a.stars[3].pct);
  const items = [];
  for (const item of view.top_items || []) {
    const meta = itemMeta[item.id];
    const info = {
      id: item.id, name: meta?.name || item.name || item.id,
      icon: meta?.icon || item.icon, meta, total: item.n,
    };
    // Some holders are outside the published roster. Keep their item results
    // without substituting their holder stats for overall champion stats.
    const holders = (item.holders || []).filter((h) => h.n > 0).map((holder) => {
      const unit = find({ id: holder.id, name: holder.name, icon: holder.icon });
      unit.items.push({ ...info, copies: holder.n });
      return { unit, copies: holder.n, avg: holder.avg };
    }).sort((a, b) => b.copies - a.copies);
    if (holders.length) items.push({ ...info, holders });
  }
  for (const unit of catalog.values()) unit.items.sort((a, b) => b.copies - a.copies);
  // Item counts can be published for a holder whose champion stats were
  // suppressed. Quick Start can still use those counts on a matching board.
  const itemRoster = [...catalog.values()];
  return { roster, itemRoster, triples, items: items.sort((a, b) => a.name.localeCompare(b.name)) };
}
