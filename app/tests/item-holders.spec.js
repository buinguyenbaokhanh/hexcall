import { expect, test } from "@playwright/test";

test("item holders count equipped copies and only show shares with a known denominator", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.route(/^https:\/\//, route => route.abort());
  const manifest = await (await page.request.get("/data/manifest.json")).json();
  const slice = manifest.default_slice || manifest.slices[0].id;
  let copies;
  await page.route(url => url.pathname === "/data/" + slice + ".json", async route => {
    const response = await route.fetch();
    const stats = await response.json();
    const item = Object.keys(stats.item_names).find(id => stats.item_names[id] === "Bramble Vest");
    stats.items[item] = { ...stats.items[item], n: 983, copies };
    for (const comp of Object.values(stats.comps)) delete comp.item_uses?.[item];
    stats.item_holders[item] = Object.keys(stats.champion_names).slice(0, 9).map((champion, i) => ({
      champion, n: i === 8 ? 122 : 25 + i, avg_placement: 3 + i / 10, share: 0.2,
    }));
    await route.fulfill({ response, json: stats });
  });

  const holders = page.locator(".db-holder");
  for (copies of [undefined, 1220]) {
    if (copies) await page.reload();
    else await page.goto("/#/items");
    await page.getByPlaceholder("Search Items").fill("Bramble Vest");
    await page.getByRole("button", { name: "Open Details for Bramble Vest" }).click();
    await expect(page.locator(".db-detail")).toContainText("983 sampled boards");
    await expect(page.locator(".db-detail")).toContainText("9 Holders across sampled boards");
    await expect(holders).toHaveCount(5);
    await expect(holders.first()).toContainText("122 Copies");
    if (copies) await expect(holders.first()).toContainText("10.0% of Copies");
    else await expect(holders.first()).not.toContainText("%");
    await page.getByRole("button", { name: "Show All 9 Holders" }).click();
    await expect(holders).toHaveCount(9);
    expect(await holders.evaluateAll(rows => rows.every(row => row.scrollWidth <= row.clientWidth))).toBe(true);
    await page.getByRole("button", { name: "Show Fewer Holders" }).click();
    await expect(holders).toHaveCount(5);
  }
});
