import { expect, test } from "@playwright/test";

test("champion inspection distinguishes equipped items from an observed ranked set", async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  const manifest = await (await page.request.get("/data/manifest.json")).json();
  const slice = manifest.default_slice || manifest.slices[0].id;
  await page.route("**/data/" + slice + ".json*", async (route) => {
    const stats = await (await route.fetch()).json();
    stats.unit_items = {};
    stats.item_names.fixture_comp = "Comp Item";
    for (const comp of Object.values(stats.comps)) {
      comp.item_uses = {};
      const board = comp.board || [];
      const lineup = comp.lineup_ids?.length ? comp.lineup_ids : board.map(u => u.id);
      const holder = board.find(u => lineup.includes(u.id));
      for (const unit of board) unit.items = unit === holder ? ["fixture_comp"] : [];
      for (const id of lineup) {
        stats.unit_items[id] = [
          { items: ["DA_ThiefsGloves", "x", "y"], n: 100 },
          { items: ["a", "b", "c"], names: ["First", "Second", "Third"], n: 42, avg_placement: 3.26 },
        ];
      }
    }
    await route.fulfill({ json: stats });
  });
  await page.goto("/");
  // The displayed lineup promotes the carry and can omit units from the raw board.
  const row = page.locator(".comp-entry").filter({ has: page.locator(".comp-gear") }).first();
  const holder = await row.locator(".comp-gear").getAttribute("data-holder");
  const equipped = `[data-champion-id="${holder}"]`;
  const build = page.locator(".champion-dialog .peek-build");
  await row.locator(`.comp-face:not(${equipped})`).first().click();
  await expect(build).toContainText("Ranked Build");
  await expect(build).toContainText("42 Uses");
  await expect(build.locator(".peek-item-name")).toHaveText(["First", "Second", "Third"]);
  await page.keyboard.press("Escape");
  await row.locator(`.comp-face${equipped}`).click();
  await expect(build).toContainText("Items in This Comp");
  await expect(build.locator(".peek-item-name")).toHaveText(["Comp Item"]);
});
