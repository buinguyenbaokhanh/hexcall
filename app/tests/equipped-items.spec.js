import { expect, test } from "@playwright/test";

// Keep a full lineup and a predictable item order across daily snapshots.
async function openRow(page, equipment = {}) {
  await page.route(/^https:\/\//, route => route.abort());
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    const sig = "DA_KDA19 :: DA_Sona19";
    const carry = { id: "DA_Sona19", name: "Sona", carry: true,
      items: ["DA_AdaptiveHelm", "DA_BlueBuff", "DA_JeweledGauntlet"] };
    const board = [carry, ...["Leona", "KSante", "DrMundo", "Garen", "Viego", "Malzahar", "Alune", "Yone", "Lillia"]
      .map(name => ({ id: "DA_" + name + "19", name, items: equipment[name] }))];
    stats.comps = { [sig]: { board, n: 302, avg_placement: 2.3, top4_rate: .84, win_rate: .60, play_rate: .0023 } };
    stats.comp_names = { [sig]: "K/DA Sona" };
    await route.fulfill({ json: stats });
  });
  await page.clock.install();
  await page.goto("/");
  return page.locator(".comp-entry").first();
}

test.describe("equipped items on touch screens", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test("tapping Adaptive Helm only opens its recipe and keeps the comp closed", async ({ page }) => {
    const row = await openRow(page);
    const gear = row.locator(".comp-gear .item-hover");
    const tip = page.getByRole("tooltip");
    const cards = page.locator(".champion-preview, .champion-dialog, .hc-dialog");
    await gear.first().tap();
    // Allow the touch-generated click and delayed champion preview to complete.
    await page.clock.runFor(400);
    await expect(cards).toHaveCount(0);
    await expect(tip).toHaveCount(1);
    await expect(tip.locator(".pair-title")).toContainText("Adaptive Helm");
    await expect(tip.locator(".recipe-part")).toHaveText([/Tear/, /Negatron Cloak/]);
    await expect(tip.locator(".item-recipe")).toBeInViewport({ ratio: 1 });
    const panel = await tip.boundingBox();
    const neighbor = await gear.nth(1).boundingBox();
    expect(panel.y + panel.height <= neighbor.y || panel.y >= neighbor.y + neighbor.height).toBe(true);
    await tip.locator(".item-recipe").tap();
    await expect(tip).toBeVisible();
    await expect(row).toHaveAttribute("data-open", "false");
    await gear.nth(1).tap();
    await expect(tip.locator(".recipe-part")).toHaveText([/Tear/, /Tear/]);
    await expect(cards).toHaveCount(0);
    await page.touchscreen.tap(2, 2);
    await expect(tip).toHaveCount(0);
    await row.getByRole("button", { name: "Inspect Sona" }).tap();
    await expect(page.getByRole("dialog", { name: "Sona Stats" })).toBeVisible();
    await page.getByRole("button", { name: "Close Champion Stats" }).tap();
    await gear.first().tap();
    await expect(tip.locator(".recipe-part")).toHaveText([/Tear/, /Negatron Cloak/]);
    await expect(cards).toHaveCount(0);
    await gear.first().tap();
    await expect(tip).toHaveCount(0);
    await expect(row).toHaveAttribute("data-open", "false");
  });

  test("expanding extra holders keeps Sona and the tank first without opening Quick Start", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 690 });
    const row = await openRow(page, {
      Malzahar: ["DA_BlueBuff"], Alune: ["DA_JeweledGauntlet"],
      Yone: ["DA_AdaptiveHelm", "DA_BlueBuff", "DA_JeweledGauntlet"],
      Lillia: ["DA_GargoyleStoneplate", "DA_WarmogsArmor", "DA_SpiritVisage"],
    });
    const toggle = row.locator(".gear-toggle");
    const names = row.locator(".gear-owner");
    await expect(names).toHaveText(["Sona", "Lillia"]);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.tap();
    await expect(names).toHaveText(["Sona", "Lillia", "Malzahar", "Alune", "Yone"]);
    // The fifth holder must start a new row, clear of the toggle column.
    const fifth = await row.locator(".comp-gear").nth(4).boundingBox();
    const fourth = await row.locator(".comp-gear").nth(3).boundingBox();
    expect(fifth.y).toBeGreaterThan(fourth.y + fourth.height);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await row.getByRole("group", { name: "Malzahar Items" }).getByRole("button", { name: /Blue Buff/ }).tap();
    await expect(page.getByRole("tooltip").locator(".recipe-part")).toHaveText([/Tear/, /Tear/]);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.touchscreen.tap(2, 2);
    await toggle.tap();
    await expect(names).toHaveText(["Sona", "Lillia"]);
    await expect(row).toHaveAttribute("data-open", "false");
  });

  test("item targets on a narrow phone stay separate in both list and card views", async ({ page }) => {
    const row = await openRow(page);
    const gear = row.locator(".comp-gear .item-hover");
    for (const card of [false, true]) {
      if (card) await page.getByRole("button", { name: "Card View with Champion Names" }).tap();
      await expect(gear).toHaveCount(3);
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 690 });
        const faces = await row.locator(".comp-face").evaluateAll(buttons => buttons.map(button => ({
          target: button.getBoundingClientRect(), art: button.querySelector(".comp-frame").getBoundingClientRect(),
        })));
        expect(faces).toHaveLength(10);
        for (const { target, art } of faces) {
          expect(target.height).toBeGreaterThanOrEqual(40);
          expect(art.width).toBeGreaterThanOrEqual(card ? 45 : 30);
        }
        const boxes = await gear.evaluateAll(els => els.map(el => ({
          target: el.getBoundingClientRect(), icon: el.firstElementChild.getBoundingClientRect(),
        })));
        for (const [i, { target, icon }] of boxes.entries()) {
          expect(target.top).toBeGreaterThan(Math.max(...faces.map(face => face.target.bottom)));
          expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(36);
          expect(Math.min(icon.width, icon.height)).toBeGreaterThanOrEqual(32);
          if (i) expect(target.left).toBeGreaterThan(boxes[i - 1].target.right);
        }
      }
      await gear.last().tap();
      await expect(page.getByRole("tooltip").locator(".pair-title")).toContainText("Jeweled Gauntlet");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page.touchscreen.tap(2, 2);
    }
  });
});

test("keyboard navigation transfers focus between Sona and her equipment", async ({ page }) => {
  const row = await openRow(page);
  const portrait = row.locator(".comp-face").first();
  const gear = row.locator(".comp-gear .item-hover");
  const tip = page.getByRole("tooltip");
  await portrait.focus();
  await expect(tip.getByRole("heading")).toHaveText("Sona");
  await page.keyboard.press("Tab");
  await expect(gear.first()).toBeFocused();
  await expect(gear.first()).toHaveAccessibleName(/Adaptive Helm/);
  await expect(tip.locator(".recipe-part")).toHaveText([/Tear/, /Negatron Cloak/]);
  await expect(page.locator(".champion-preview")).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(gear.nth(1)).toBeFocused();
  await expect(tip.locator(".recipe-part")).toHaveText([/Tear/, /Tear/]);
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  await expect(gear.nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(tip.locator(".recipe-part")).toHaveText([/Tear/, /Tear/]);
  await page.keyboard.press("ArrowUp");
  await expect(portrait).toBeFocused();
  await expect(tip.getByRole("heading")).toHaveText("Sona");
  await expect(tip.locator(".item-recipe")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
