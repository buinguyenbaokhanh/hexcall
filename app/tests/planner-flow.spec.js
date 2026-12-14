import { expect, test } from "@playwright/test";

const button = (page, name) => page.getByRole("button", { name, exact: true });
const search = page => page.getByRole("searchbox", { name: "Search Recipes" });

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map(e => e.message)).toEqual([]);
});

test("planner carries the selected item into a matching guide and back", async ({ page }) => {
  const manifest = await (await page.request.get("/data/manifest.json")).json();
  const slice = manifest.default_slice || manifest.slices[0].id;
  const sample = page.waitForResponse(response => new URL(response.url()).pathname === "/data/" + slice + ".json");
  await page.goto("/#/planner");
  const stats = await (await sample).json();
  const item = Object.keys(stats.item_names).find(id => stats.item_names[id] === "Blue Buff" && stats.items[id]);
  const uses = Object.entries(stats.comps).map(([sig, comp]) => ({
    name: stats.comp_names[sig], item: comp.item_uses?.[item],
  })).filter(comp => comp.item?.holders?.length);
  // Prefer the reported Alune case, while keeping the test usable after a set rotation.
  const holder = uses.flatMap(c => c.item.holders).find(h => stats.champion_names[h.id] === "Alune")
    || uses[0].item.holders[0];
  const matches = uses.map(c => ({ ...c, holder: c.item.holders.find(h => h.id === holder.id) }))
    .filter(c => c.holder).sort((a, b) => b.holder.n - a.holder.n || a.holder.avg - b.holder.avg);
  const top = matches[0];

  await search(page).fill("bb");
  await expect(page.locator(".ip-row")).toHaveCount(1);
  await button(page, "Add Both Components").click();
  await page.getByText("Item Stats & Holders", { exact: true }).click();
  await page.getByLabel("Filter by Item Holder").selectOption(holder.id);
  const first = page.locator(".ip-comp").first();
  await expect(first).toContainText(top.name);
  await expect(first).toContainText(stats.champion_names[holder.id]);
  await expect(first).toContainText(top.holder.n.toLocaleString("en-US") + " of " + top.item.n.toLocaleString("en-US"));
  await expect(first).toContainText((100 * top.holder.n / top.item.n).toFixed(1) + "%");
  await expect(first).toContainText(top.holder.avg.toFixed(2));
  await page.getByLabel("Sort Compatible Comps").selectOption("share");
  const highest = Math.max(...matches.map(c => c.holder.n / c.item.n));
  await expect(first).toContainText((100 * highest).toFixed(1) + "%");
  await first.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".ci-profile")).toContainText("Blue Buff");
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("Filter by Item Holder")).toHaveValue(holder.id);
  await expect(button(page, "Use Components")).toBeVisible();
  await page.getByLabel("Sort Compatible Comps").selectOption("placement");
  await expect(first).toContainText(Math.min(...matches.map(c => c.holder.avg)).toFixed(2));
});

test("planner on a phone keeps crafted pairs, supports undo and restores the selected recipe", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#/planner");
  const tray = page.getByRole("group", { name: "Built Items" });
  const detail = page.getByRole("region", { name: "Blue Buff Details" });
  const inventory = page.getByRole("heading", { name: /Your Components/ });
  await search(page).fill("Blue Buff");
  await expect(detail).toBeVisible();
  for (let count = 1; count <= 2; count++) {
    await button(page, "Add Both Components").click();
    await expect(inventory).toContainText("2");
    await button(page, "Use Components").click();
    await expect(inventory).toContainText("0");
    await expect(tray).toContainText("Blue Buff × " + count);
    await expect(detail).toBeVisible();
  }
  await page.reload();
  await expect(tray).toContainText("Blue Buff × 2");
  await expect(search(page)).toHaveValue("Blue Buff");
  await expect(detail).toBeVisible();
  await button(page, "Remove Built Blue Buff").click();
  await expect(tray).toContainText("Blue Buff × 1");
  await button(page, "Undo").click();
  await expect(tray).toContainText("Blue Buff × 2");
  await button(page, "Clear").click();
  await expect(tray).toHaveCount(0);
  await button(page, "Undo").click();
  await button(page, "View Built Blue Buff").click();
  await expect(detail).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("planner never infers comp matches from a global holder", async ({ page }) => {
  const manifest = await (await page.request.get("/data/manifest.json")).json();
  const slice = manifest.default_slice || manifest.slices[0].id;
  await page.route("**/data/" + slice + ".json*", async route => {
    const stats = await (await route.fetch()).json();
    for (const comp of Object.values(stats.comps)) delete comp.item_uses;
    await route.fulfill({ json: stats });
  });
  await page.goto("/#/planner");
  await search(page).fill("Blue Buff");
  await expect(page.getByText("Holders Across All Boards")).toBeVisible();
  await expect(page.locator(".ip-comp")).toHaveCount(0);
});
