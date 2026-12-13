import { expect, test } from "@playwright/test";

test("champion inspection distinguishes equipped items from an observed ranked set", async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.route("**/data/global-all.json*", async (route) => {
    const stats = await (await route.fetch()).json();
    stats.unit_items = {};
    stats.item_names.fixture_comp = "Comp Item";
    for (const comp of Object.values(stats.comps)) {
      comp.item_uses = {};
      for (const [index, unit] of (comp.board || []).entries()) {
        unit.items = index === 1 ? ["fixture_comp"] : [];
        stats.unit_items[unit.id] = [
          { items: ["DA_ThiefsGloves", "x", "y"], n: 100 },
          { items: ["a", "b", "c"], names: ["First", "Second", "Third"], n: 42, avg_placement: 3.26 },
        ];
      }
    }
    await route.fulfill({ json: stats });
  });
  await page.goto("/");
  const portraits = page.locator(".comp-entry").first().locator(".comp-face");
  const build = page.locator(".champion-dialog .peek-build");
  await portraits.first().click();
  await expect(build).toContainText("Ranked Build");
  await expect(build).toContainText("42 Uses");
  await expect(build.locator(".peek-item-name")).toHaveText(["First", "Second", "Third"]);
  await page.keyboard.press("Escape");
  await portraits.nth(1).click();
  await expect(build).toContainText("Items in This Comp");
  await expect(build.locator(".peek-item-name")).toHaveText(["Comp Item"]);
});
