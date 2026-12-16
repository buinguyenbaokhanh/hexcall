import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const roster = JSON.parse(readFileSync(new URL("../../data/champion-meta.json", import.meta.url)));
const kdaNames = new Set(Object.values(roster).filter(u => u.traits?.includes("K/DA")).map(u => u.name));
const button = (root, name) => root.getByRole("button", { name, exact: true });
const badge = (root, name) => root.locator("button.lineup-trait").filter({
  has: root.page().locator(".trait-label", { hasText: name }),
});

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  // The comp-wide value includes bonuses. The seven champions here share
  // five K/DA, three Bodyguard, two Juggernaut and two Prodigy.
  const sig = "DA_KDA19 :: DA_Evelynn19";
  const ids = ["DA_Evelynn19", "DA_Gragas19", "DA_Lillia19", "DA_Ekko19",
    "DA_Neeko19", "DA_Jax19", "DA_Leona19"];
  const board = ids.map(id => ({ id, carry: id === ids[0] }));
  const traits = [{ name: "DA_KDA19", display: "K/DA", units: 15 }];
  await page.route("**/data/global-all.json*", async route => {
    const data = await (await route.fetch()).json();
    data.comps = { [sig]: { board, traits, lineup_ids: ids, lineup_level: 7,
      n: 200, avg_placement: 4, play_rate: .02, win_rate: .1, top4_rate: .55 } };
    data.comp_names = { [sig]: "K/DA Evelynn" };
    data.comp_slugs = { [sig]: "trait-example" };
    data.pairings = { traits: { DA_KDA19: {
      traits: [{ id: "DA_Bodyguard19", n: 100, win_rate: .12 }],
    } } };
    await route.fulfill({ json: data });
  });
  await page.route("**/data/comps/*/trait-example.json*", route => route.fulfill({ json: {
    base: { traits, units: board, boards: 200, avg_placement: 4, carries: [board[0]], lineup: { level: 7, units: ids } },
  } }));
  await page.goto("/");
});

test("the overview counts champions and previews contributors alongside measured pairs", async ({ page }) => {
  const summary = page.locator(".comp-summary");
  const kda = badge(summary, "K/DA");
  await expect(kda.locator(".trait-count")).toHaveText("5");
  await kda.hover();
  const tip = page.getByRole("tooltip");
  await expect(tip).toContainText("Evelynn");
  await expect(tip).toContainText("Gragas");
  await expect(tip.locator(".pair-ranked")).toContainText("Bodyguard");
  await expect(summary.locator('[data-contributor="true"]')).toHaveCount(5);
  await page.keyboard.press("Escape");
  await expect(summary.locator("[data-contributor]")).toHaveCount(0);
  await kda.focus();
  await page.keyboard.press("ArrowRight");
  await expect(badge(summary, "Bodyguard")).toBeFocused();
  await expect(summary.locator('[data-contributor="true"]')).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  await summary.locator(".comp-title button").click();
  await expect(summary.locator(".trait-label")).toHaveCount(4);
  await expect(badge(summary, "Bodyguard").locator(".trait-count")).toHaveText("3");
  await expect(badge(summary, "Juggernaut").locator(".trait-count")).toHaveText("2");
  await expect(badge(summary, "Prodigy").locator(".trait-count")).toHaveText("2");
});

test("tier and card views share traits with the full guide", async ({ page }) => {
  await button(page, "Tier View").click();
  const tile = page.locator(".tier-tile");
  await expect(tile.locator(".lineup-trait")).toHaveCount(2);
  await button(tile, "Show 2 More Traits").click();
  await expect(tile.locator(".lineup-trait")).toHaveCount(4);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await button(tile, "Show Fewer Traits").click();
  await button(page, "Card View with Champion Names").click();
  await expect(page.locator(".comp-summary .trait-label")).toHaveCount(4);
  await page.locator(".comp-title button").click();
  const overview = page.getByRole("group", { name: "Ranked Lineup Traits", exact: true });
  await expect(badge(overview, "K/DA").locator(".trait-count")).toHaveText("5");
});

test("trait labels fit their lineups and the toggle stays beside the last trait", async ({ page }) => {
  const summary = page.locator(".comp-summary");
  await summary.locator(".comp-title button").click();
  const groups = page.locator('.comp-summary .lineup-traits, .qs-option[data-active="true"] .lineup-traits');
  await expect(groups).toHaveCount(2);
  for (const width of [320, 390, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const group of await groups.all()) {
      const fits = await group.evaluate(el => {
        const bounds = el.getBoundingClientRect();
        return [...el.querySelectorAll(".lineup-trait")].every(button => {
          const box = button.getBoundingClientRect();
          const label = button.querySelector(".trait-label");
          return box.height >= 28 && box.left >= bounds.left - 1 && box.right <= bounds.right + 1
            && label.clientWidth > 0 && label.scrollWidth <= label.clientWidth + 1;
        });
      });
      expect(fits, `Trait labels at ${width}px`).toBe(true);
    }
  }
  await summary.locator(".comp-title button").click();
  await button(page, "Tier View").click();
  const tile = page.locator(".tier-tile");
  for (const name of ["Show 2 More Traits", "Show Fewer Traits"]) {
    const toggle = button(tile, name);
    const last = await tile.locator(".lineup-trait").last().boundingBox();
    const control = await toggle.boundingBox();
    expect(last.width).toBeGreaterThan(20);
    expect(last.x + last.width).toBeLessThanOrEqual(control.x);
    expect(Math.abs(last.y + last.height / 2 - control.y - control.height / 2)).toBeLessThan(1);
    await toggle.click();
  }
});

test("Quick Start traits follow the displayed level and custom swaps independently of the overview", async ({ page }) => {
  await page.locator(".comp-title button").click();
  const active = page.locator('.qs-option[data-active="true"]');
  await expect(badge(active, "K/DA").locator(".trait-count")).toHaveText("5");
  await button(page, "Plan Level 4").click();
  await expect(page.locator(".qs-option .lineup-traits")).toHaveCount(3);
  for (const opener of await page.locator(".qs-option").all()) {
    const kda = (await opener.locator(".qs-name").allTextContents()).filter(name => kdaNames.has(name));
    await expect(badge(opener, "K/DA").locator(".trait-count")).toHaveText(String(kda.length));
  }
  await button(page, "Plan Level 7").click();
  const alternative = page.locator(".qs-option").filter({ has: button(page, "Alternative 1") });
  await badge(alternative, "K/DA").click();
  await expect(button(page, "Ranked Example")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await button(page, "Custom Board").click();
  await page.getByLabel("Champion to Replace").selectOption("DA_Leona19");
  await button(page, "Swap in Alistar").click();
  const editor = page.locator(".qs-build > .lineup-traits");
  await expect(badge(editor, "K/DA").locator(".trait-count")).toHaveText("4");
  await expect(badge(editor, "Bodyguard").locator(".trait-count")).toHaveText("2");
  await button(page, "Done Editing").click();
  await expect(badge(active, "K/DA").locator(".trait-count")).toHaveText("4");
  await expect(badge(page.locator(".comp-summary"), "K/DA").locator(".trait-count")).toHaveText("5");
});

test.describe("touch", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 740 } });
  test("tapping a trait keeps the comp closed and the row fits", async ({ page }) => {
    const row = page.locator(".comp-entry");
    await badge(row, "K/DA").tap();
    await expect(page.getByRole("tooltip")).toContainText("Evelynn");
    await expect(row).toHaveAttribute("data-open", "false");
    expect(await row.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  });
});
