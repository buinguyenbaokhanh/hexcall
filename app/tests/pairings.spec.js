import { expect, test } from "@playwright/test";
import { lineupUnits } from "../src/compRanking.js";

const tear = { id: "tear", name: "Tear of the Goddess" };
const items = { tear, blue: { name: "Blue Buff", recipe: [tear, tear] }, staff: { name: "Archangel’s Staff" } };
const traits = { mages: { name: "Arcanist" }, Arcanist: { name: "Arcanist" }, guard: { name: "Bodyguard" } };
const refs = { traits: ["mages"] };
const augments = {
  crest: { name: "Arcanist Crest", description: "Gain a Blue Buff.", refs },
  spell: { name: "Spell Power", description: "Arcanists gain power.", refs },
};
const row = { n: 200, win_rate: .1, avg_placement: 4.5, top4_rate: .5, play_rate: .05 };
const groups = {
  items: [{ id: "staff", n: 144, win_rate: .125 }],
  traits: [{ id: "guard", n: 90, win_rate: 0 }],
};

async function sample(page, recorded = false) {
  await page.route(/^https:\/\//, route => route.abort());
  for (const [file, json] of Object.entries({ item: items, trait: traits, augment: augments })) {
    await page.route("**/data/" + file + "-meta.json*", route => route.fulfill({ json }));
  }
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    stats.items = { blue: row, staff: row };
    stats.traits = { mages: [{ ...row, units: 2 }] };
    stats.augments = recorded ? { crest: row, spell: row } : {};
    stats.pairings = {
      items: { blue: groups }, traits: { mages: groups },
      augments: recorded ? { crest: { ...groups, augments: [{ id: "spell", n: 50, win_rate: .16 }] } } : {},
    };
    await route.fulfill({ json: stats });
  });
}

test("item recipes, measured pairs and effect suggestions keep their own labels", async ({ page }) => {
  await sample(page);
  await page.goto("/#/items");
  const item = page.locator(".db-identity").filter({ hasText: "Blue Buff" });
  await item.hover();
  const popup = page.getByRole("tooltip");
  await expect(popup.locator(".recipe-part")).toHaveCount(2);
  await expect(popup.locator(".pair-win")).toContainText("10.0%");
  await expect(popup.locator(".pair-ranked .pair-row")).toHaveText(["Archangel’s Staff14412.5%", "Bodyguard900.0%"]);
  await expect(popup.locator(".pair-ideas")).toContainText("Arcanist Crest");
  await expect(popup.locator(".pair-ideas")).not.toContainText("%");
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await page.goto("/#/traits");
  await page.getByRole("button", { name: "By Level" }).click();
  await page.locator(".row-toggle").first().focus();
  await page.keyboard.press("Tab");
  await expect(page.locator(".db-identity")).toBeFocused();
  await expect(popup.locator(".pair-ranked")).toContainText("Archangel’s Staff");
  await expect(popup.locator(".pair-ideas")).not.toContainText("Spell Power");
  await page.keyboard.press("Tab");
  await expect(page.locator(".pair-toggle")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(popup.locator(".pair-ideas")).toContainText("Spell Power");
});

test("augment details use actual partners only when picks exist", async ({ page }) => {
  await sample(page, true);
  await page.goto("/#/augments");
  await page.getByText("Arcanist Crest", { exact: true }).hover();
  const popup = page.getByRole("tooltip");
  await expect(popup.locator(".pair-ranked .pair-group")).toHaveCount(3);
  await expect(popup.locator(".pair-ranked")).toContainText("Spell Power5016.0%");
  await expect(popup.locator(".pair-ideas")).toHaveCount(0);
});

test.describe("touch pairings", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 568 } });
  test("a tap opens readable pairs and suggestions with no fabricated augment rates", async ({ page }) => {
    await sample(page);
    for (const path of ["augments", "traits", "items"]) {
      await page.goto("/#/" + path);
      if (path === "augments") {
        await page.getByText("Arcanist Crest", { exact: true }).tap();
        const ideas = page.locator("details[open] .pair-ideas");
        await expect(ideas).toContainText("Spell Power");
        await expect(ideas).toContainText("Blue Buff");
        await expect(ideas).toContainText("Arcanist");
        await expect(ideas).not.toContainText("%");
      } else {
        await page.locator(".db-identity").filter({ hasText: path === "traits" ? "Arcanist" : "Blue Buff" }).tap();
        await expect(page.locator(".db-detail .pair-ranked")).toContainText("12.5%");
      }
      await expect(page.locator(".hc-tooltip")).toHaveCount(0);
      expect(await page.locator(".pair-block").first().evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
  });
});

test("pairing summaries expand with a pointer or keyboard without opening the surrounding row", async ({ page }) => {
  await sample(page);
  await page.goto("/#/items");
  const item = page.locator(".db-identity").filter({ hasText: "Blue Buff" });
  const tooltip = page.getByRole("tooltip");
  const toggle = page.locator(".hc-tooltip button");
  await item.hover();
  await expect(tooltip.locator(".pair-note")).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(tooltip.locator(".pair-ranked .pair-note")).toContainText("final boards");
  await expect(page.locator(".db-detail")).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await item.focus();
  await page.keyboard.press("Tab");
  await expect(toggle).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(tooltip).toHaveCount(0);
  await expect(item).toBeFocused();
});

test.describe("touch disclosure", () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 720 } });
  test("a recipe keeps both parts while expanding extra pairing rows", async ({ page }) => {
    await page.route(/^https:\/\//, route => route.abort());
    await page.route("**/data/item-meta.json*", route => route.fulfill({ json: items }));
    const manifest = await (await page.request.get("/data/manifest.json")).json();
    const slice = manifest.default_slice || manifest.slices[0].id;
    await page.route("**/data/" + slice + ".json*", async route => {
      const stats = await (await route.fetch()).json();
      for (const comp of Object.values(stats.comps)) {
        comp.item_uses = {};
        // Only the first two item holders are visible until expanded.
        comp.board = lineupUnits(comp).map((u, i) => ({ ...u, items: i === 0 ? ["blue"] : [] }));
      }
      stats.pairings = { items: { blue: { ...groups,
        traits: [...groups.traits, { id: "mages", n: 48, win_rate: .25 }] } } };
      stats.trait_names = { mages: "Arcanist", guard: "Bodyguard" };
      await route.fulfill({ json: stats });
    });
    await page.goto("/");
    const row = page.locator(".comp-entry").first();
    await row.locator(".comp-gear").getByRole("button", { name: "Blue Buff", exact: true }).first().tap();
    const tooltip = page.getByRole("tooltip");
    const toggle = page.locator(".hc-tooltip button");
    await expect(tooltip.locator(".recipe-part")).toHaveCount(2);
    await expect(tooltip.locator(".pair-ranked .pair-row")).toHaveCount(2);
    await toggle.tap();
    await expect(tooltip.locator(".pair-ranked .pair-row")).toHaveCount(3);
    await expect(tooltip).toContainText("Arcanist4825.0%");
    await expect(tooltip.locator(".recipe-part")).toHaveCount(2);
    await expect(row).toHaveAttribute("data-open", "false");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await toggle.tap();
    await expect(tooltip.locator(".pair-ranked .pair-row")).toHaveCount(2);
  });
});
