import { expect, test } from "@playwright/test";
import { lineupUnits } from "../src/compRanking.js";

// Keep the item art and both build sources independent of the active patch.
const icon = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"/>';
const vest = { id: "vest", name: "Chain Vest", icon };
const cloak = { id: "cloak", name: "Negatron Cloak", icon };
const items = {
  stone: { name: "Gargoyle Stoneplate", recipe: [vest, cloak], icon },
  armor: { name: "Bramble Vest", recipe: [vest, vest], icon },
  claw: { name: "Dragon's Claw", recipe: [cloak, cloak], icon },
};
const portraits = (page) => page.locator(".comp-entry").first().locator(".comp-face");
const recipe = (page) => page.locator(".item-recipe:visible");

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.route("**/data/item-meta.json*", (route) => route.fulfill({ json: items }));
  const manifest = await (await page.request.get("/data/manifest.json")).json();
  const slice = manifest.default_slice || manifest.slices[0].id;
  await page.route("**/data/" + slice + ".json*", async (route) => {
    const stats = await (await route.fetch()).json();
    stats.unit_items = {};
    for (const comp of Object.values(stats.comps)) {
      comp.item_uses = {};
      // Assign the fixture to the second visible portrait after the carry
      // moves to the front and units outside the example lineup are removed.
      comp.board = lineupUnits(comp);
      for (const [index, unit] of comp.board.entries()) {
        unit.items = index === 1 ? ["armor", "stone"] : [];
        stats.unit_items[unit.id] = [{ items: ["stone", "armor", "claw"], n: 31 }];
      }
    }
    await route.fulfill({ json: stats });
  });
  await page.goto("/");
});

test("hovering a ranked item icon or name shows each ingredient without pinning", async ({ page }) => {
  await portraits(page).first().hover();
  const preview = page.locator(".champion-preview");
  await expect(preview).toContainText("Ranked Build");
  const choices = preview.locator(".peek-items li");
  await choices.first().locator("img").first().hover();
  await expect(recipe(page)).toContainText(/Chain Vest.*Negatron Cloak/s);
  await choices.nth(1).locator(".peek-item-name").hover();
  await expect(recipe(page)).toContainText(/Chain Vest.*Chain Vest/s);
  await expect(recipe(page)).not.toContainText("Negatron Cloak");
  await expect(preview).toBeVisible();
  await expect(page.locator(".champion-dialog")).toHaveCount(0);
  await page.mouse.move(2, 2);
  await expect(preview).toHaveCount(0);
  await expect(recipe(page)).toHaveCount(0);
});

test("equipped items have recipes in the preview and pinned champion card", async ({ page }) => {
  const portrait = portraits(page).nth(1);
  await portrait.hover();
  const preview = page.locator(".champion-preview");
  await expect(preview).toContainText("Items in This Comp");
  await preview.locator(".peek-item-name").first().hover();
  await expect(recipe(page)).toContainText(/Chain Vest.*Chain Vest/s);
  await portrait.click();
  const buttons = page.locator(".champion-dialog .peek-items button");
  await buttons.nth(1).hover();
  await expect(recipe(page)).toContainText(/Chain Vest.*Negatron Cloak/s);
  await page.mouse.move(2, 2);
  await page.locator(".champion-dialog .icon-btn").first().focus();
  await page.keyboard.press("Tab");
  await expect(buttons.first()).toBeFocused();
  await expect(recipe(page)).toContainText(/Chain Vest.*Chain Vest/s);
});

test.describe("touch screens", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });
  test("tap an item to read its recipe on a narrow phone", async ({ page }) => {
    await portraits(page).first().tap();
    const buttons = page.locator(".champion-dialog .peek-items button");
    await buttons.first().tap();
    await expect(recipe(page)).toContainText(/Chain Vest.*Negatron Cloak/s);
    await buttons.last().tap();
    await expect(recipe(page)).toContainText(/Negatron Cloak.*Negatron Cloak/s);
    await expect(recipe(page)).toBeInViewport();
    const bounds = await recipe(page).boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
  });
});

test("a small lineup item can be inspected directly without opening the champion", async ({ page }) => {
  const holder = portraits(page).nth(1);
  const equipment = page.locator(".comp-entry").first().locator(".comp-gear .item-hover");
  await equipment.first().hover();
  await expect(recipe(page)).toContainText(/Chain Vest.*Chain Vest/s);
  await expect(page.locator(".champion-preview")).toHaveCount(0);
  await equipment.nth(1).hover();
  await expect(recipe(page)).toContainText(/Chain Vest.*Negatron Cloak/s);
  await holder.hover();
  await expect(page.locator(".champion-preview")).toBeVisible();
  await expect(recipe(page)).toHaveCount(0);
});

test("moving diagonally across portraits to the build keeps the original champion", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const face = portraits(page).nth(3);
  await face.hover();
  const preview = page.locator(".champion-preview");
  const name = await face.locator(".unit-name").textContent();
  await expect(preview.locator("h3")).toHaveText(name);
  const target = await preview.locator(".peek-item-name").last().boundingBox();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 20 });
  await expect(preview.locator("h3")).toHaveText(name);
  await expect(recipe(page)).toContainText(/Negatron Cloak.*Negatron Cloak/s);
});
