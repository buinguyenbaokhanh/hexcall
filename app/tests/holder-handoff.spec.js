import { expect, test } from "@playwright/test";

test("a Bramble Vest pairing below the guide display cutoff opens the exact item and holder", async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  const manifest = await (await page.request.get("/data/manifest.json")).json();
  const slice = manifest.default_slice || manifest.slices[0].id;
  const stats = await (await page.request.get("/data/" + slice + ".json")).json();
  const item = Object.keys(stats.item_names).find(id => stats.item_names[id] === "Bramble Vest" && stats.items[id]);
  const comp = Object.values(stats.comps).find(c => c.lineup_ids?.length && c.item_uses);
  const id = comp.lineup_ids[0];
  const holder = stats.champion_names[id];
  for (const c of Object.values(stats.comps)) delete c.item_uses?.[item];
  comp.item_uses[item] = { n: 29, avg: 4.11, holders: [{ id, n: 17, avg: 3.82 }] };
  await page.route("**/data/" + slice + ".json*", route => route.fulfill({ json: stats }));
  await page.route("**/data/comps/*/*.json*", async route => {
    const doc = await (await route.fetch()).json();
    doc.base.top_items = doc.base.top_items.filter(i => i.id !== item);
    await route.fulfill({ json: doc });
  });
  await page.goto("/#/advisor");
  await page.getByRole("button", { name: "Add Chain Vest", exact: true }).click({ clickCount: 2 });
  await page.locator(".advisor-board[data-featured] .ad-equipped").first().click();
  const guide = page.getByRole("dialog");
  await expect(guide.locator(".ci-title h3")).toHaveText("Bramble Vest");
  await expect(guide.locator(".ci-answer")).toContainText(holder + " held 17 of 29");
  await expect(guide.locator(".ci-row[aria-current=true]")).toContainText("3.82");
  await expect(guide.locator(".ci-other")).toContainText("12");
  expect((await page.pageErrors()).map(e => e.message)).toEqual([]);
});

test("the guide distinguishes the selected holder from the most frequent holder for that item", async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  const manifest = await (await page.request.get("/data/manifest.json")).json();
  const slice = manifest.default_slice || manifest.slices[0].id;
  const sample = page.waitForResponse(response => new URL(response.url()).pathname === "/data/" + slice + ".json");
  await page.goto("/#/planner");
  const stats = await (await sample).json();
  const item = Object.keys(stats.item_names).find(id => stats.item_names[id] === "Blue Buff" && stats.items[id]);
  // Find a secondary holder in their most played comp, even after the snapshot rotates.
  const matches = Object.entries(stats.comps).flatMap(([sig, comp]) => {
    const use = comp.item_uses?.[item];
    return (use?.holders || []).map(holder => ({ sig, comp, use, holder }));
  }).sort((a, b) => b.holder.n - a.holder.n || a.holder.avg - b.holder.avg);
  const { sig, comp, use, holder } = matches.find((entry, i) =>
    matches.findIndex(m => m.holder.id === entry.holder.id) === i &&
    entry.use.holders.some(other => other.n > entry.holder.n));
  const top = [...use.holders].sort((a, b) => b.n - a.n)[0];
  const name = stats.champion_names[holder.id];
  const counts = holder.n.toLocaleString("en-US") + " of " + use.n.toLocaleString("en-US");

  await page.getByRole("searchbox", { name: "Search Recipes" }).fill("Blue Buff");
  await page.getByRole("button", { name: "Add Both Components", exact: true }).click();
  await page.getByText("Item Stats & Holders", { exact: true }).click();
  const filter = page.getByLabel("Filter by Item Holder");
  await filter.selectOption(holder.id);
  const first = page.locator(".ip-comp").first();
  await expect(first).toContainText(stats.comp_names[sig]);
  await expect(first).toContainText(counts);
  await first.click();

  const guide = page.getByRole("dialog");
  const highlighted = guide.locator(".ci-row[aria-current=true]");
  await expect(guide.locator(".ci-title h3")).toHaveText("Blue Buff");
  await expect(guide.locator(".ci-answer")).toContainText(name + " held " + counts);
  await expect(guide.locator(".ci-overall")).toContainText(stats.champion_names[top.id]);
  await expect(highlighted).toContainText(name);
  await expect(highlighted).toContainText(holder.avg.toFixed(2));
  await page.goBack();
  await expect(filter).toHaveValue(holder.id);
  await page.goForward();
  await expect(highlighted).toContainText(name);

  // Another item on the same champion must not inherit the highlight.
  await page.setViewportSize({ width: 360, height: 800 });
  const picker = guide.locator(".ci-picker select");
  const other = Object.keys(comp.item_uses).find(id => id !== item && comp.item_uses[id].holders.some(h => h.id === holder.id));
  await picker.selectOption(other);
  await expect(highlighted).toHaveCount(0);
  await expect(guide.locator(".ci-overall")).toHaveCount(0);
  await picker.selectOption(item);
  await expect(highlighted).toContainText(name);
  expect(await guide.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect((await page.pageErrors()).map(e => e.message)).toEqual([]);
});
