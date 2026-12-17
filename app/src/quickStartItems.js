// Item observations are per holder. A ranked list of options isn't a sampled triple.
export function quickStartItems(roster, ids, carry, itemMeta) {
  const copies = unit => unit.items.reduce((total, item) => total + item.copies, 0);
  const tank = roster
    .filter(u => u !== carry && !u.carry && ids.includes(u.id) && /tank/i.test(u.role) && u.items.length)
    .sort((a, b) => copies(b) - copies(a) || a.id.localeCompare(b.id))[0];

  // Count every ingredient, including double recipes, across the carry's
  // reported items. A frontline substitution shouldn't reorder this list.
  const parts = new Map();
  for (const item of carry?.items || []) {
    for (const part of itemMeta[item.id]?.recipe || []) {
      const slot = parts.get(part.id) || { ...part, uses: 0 };
      slot.uses += item.copies;
      parts.set(part.id, slot);
    }
  }
  return {
    holders: [carry, tank].filter(u => u?.items.length),
    components: [...parts.values()].sort((a, b) => b.uses - a.uses).slice(0, 4),
  };
}
