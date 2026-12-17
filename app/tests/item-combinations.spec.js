import { test, expect } from "@playwright/test";

const button = (page, name) => page.getByRole("button", { name, exact: true });
const carryParts = ["B.F. Sword", "Recurve Bow", "Tear Of The Goddess", "Sparring Gloves"];
const tankParts = ["Chain Vest", "Negatron Cloak"];

async function addParts(page, parts) {
  for (const name of parts) await button(page, "Add " + name).click();
}

async function expectXayahPlan(page, withTank = false) {
  const rows = page.locator(".ic-plan .ic-row");
  await expect(rows).toHaveCount(withTank ? 3 : 2);
  await expect(rows.filter({ hasText: "Spear of Shojin" })).toContainText("Xayah");
  await expect(rows.filter({ hasText: "Last Whisper" })).toContainText("Xayah");
  if (withTank) await expect(rows.filter({ hasText: "Gargoyle Stoneplate" })).toContainText("Wukong");
}

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  // Keep two ways to spend the same six components, even on a patch
  // where neither carry has enough boards to appear in the rankings.
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    function team(carry, tank, items) {
      const board = [
        { id: carry, carry: true, items },
        { id: tank, items: ["DA_GargoyleStoneplate"] },
      ];
      const item_uses = Object.fromEntries(board.flatMap(unit => unit.items.map(id =>
        [id, { n: 100, holders: [{ id: unit.id, n: 80, avg: 4.1 }] }])));
      return { n: 500, avg_placement: 4.1, top4_rate: .56, board, item_uses,
        lineup_ids: [carry, tank], profile: { carry, finish_level: 9 } };
    }
    stats.comps = {
      x: team("DA_Xayah19", "DA_Wukong19", ["DA_SpearOfShojin", "DA_LastWhisper"]),
      m: team("DA_MissFortune19", "DA_DrMundo19", ["DA_GiantSlayer", "DA_HandOfJustice"]),
    };
    stats.comp_names = { x: "Gu Feng Xayah", m: "Jazz Miss Fortune" };
    await route.fulfill({ json: stats });
  });
  await page.goto("/#/advisor");
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map(e => e.message)).toEqual([]);
});

test("Xayah gets two compatible crafts, with a single undo for the full carry and tank plan", async ({ page }) => {
  const compare = page.getByLabel("Compare For", { exact: true });
  const built = page.getByRole("group", { name: "Built Items" });
  const count = page.locator(".ip-header h2 span");
  await compare.selectOption({ label: "Gu Feng Xayah" });
  await addParts(page, carryParts.slice(0, 3));
  await expect(page.locator(".ic-plan")).toHaveCount(0);
  await addParts(page, carryParts.slice(3));
  await expectXayahPlan(page);

  // Infinity Edge consumes the Sword and Gloves needed by the two carry recipes.
  await page.locator('.ip-row[aria-label="Infinity Edge"]').click();
  await expect(page.locator(".ip-detail-name h3")).toHaveText("Infinity Edge");
  await expect(page.locator(".ip-outcome")).toContainText("Spear of Shojin");
  await expect(page.locator(".ip-outcome")).toContainText("Last Whisper");
  await button(page, "Back to Combinations").click();
  await expectXayahPlan(page);
  await addParts(page, tankParts);
  await expectXayahPlan(page, true);
  await button(page, "Craft 3 Items").click();
  await expect(page.locator(".ic-plan")).toContainText("Items Crafted");
  await expectXayahPlan(page, true);
  await expect(count).toHaveText("0");
  for (const item of ["Spear of Shojin", "Last Whisper", "Gargoyle Stoneplate"]) {
    await expect(built).toContainText(item + " × 1");
  }

  await page.reload();
  await expectXayahPlan(page, true);
  await expect(built).toContainText("Gargoyle Stoneplate × 1");
  await button(page, "Undo").click();
  await expect(compare.locator("option:checked")).toHaveText("Gu Feng Xayah");
  await expect(built).toHaveCount(0);
  await expect(count).toHaveText("6");
  for (const part of [...carryParts, ...tankParts]) {
    await expect(button(page, "Add " + part)).toHaveAttribute("data-held", "1");
  }
  await expectXayahPlan(page, true);
  await expect(button(page, "Craft 3 Items")).toBeEnabled();
});

test("on a narrow phone, comparing alternative plans leaves the inventory untouched", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await addParts(page, [...carryParts, ...tankParts]);
  const options = page.locator(".ic-options button");
  const rows = page.locator(".ic-plan .ic-row");
  await expect(options.first()).toHaveAttribute("aria-pressed", "true");
  await expect(options.nth(1)).toHaveAttribute("aria-pressed", "false");
  const original = await rows.locator(".ic-item, .ic-holder b").allTextContents();
  const card = page.locator(".recommended-build");
  await button(card, "Compare Alternatives").click();
  await card.locator(".rb-option").first().click();
  await expect(card.locator("h2")).toHaveText("Alternative Build");
  await expect(card.locator(".rb-pair")).toHaveCount(await rows.count());
  await expect(options.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(options.first()).toHaveAttribute("aria-pressed", "false");
  expect(await rows.locator(".ic-item, .ic-holder b").allTextContents()).not.toEqual(original);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const alternate = await rows.locator(".ic-item, .ic-holder b").allTextContents();
  await page.locator(".ic-craft").click();
  await expect(page.locator(".ic-plan h2")).toHaveText("Items Crafted");
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".ic-plan h2")).toHaveText("Items Crafted");
  expect(await rows.locator(".ic-item, .ic-holder b").allTextContents()).toEqual(alternate);
  await button(page, "Undo").click();
  await expect(card.locator("h2")).toHaveText("Alternative Build");
  await expect(options.nth(1)).toHaveAttribute("aria-pressed", "true");
  expect(await rows.locator(".ic-item, .ic-holder b").allTextContents()).toEqual(alternate);
  await options.first().click();
  await expect(options.first()).toHaveAttribute("aria-pressed", "true");
  expect(await rows.locator(".ic-item, .ic-holder b").allTextContents()).toEqual(original);
  await expect(page.locator(".ip-header h2 span")).toHaveText("6");
  await expect(page.getByRole("group", { name: "Built Items" })).toHaveCount(0);
});
