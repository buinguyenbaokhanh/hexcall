import { test, expect } from "@playwright/test";

const button = (root, name) => root.getByRole("button", { name, exact: true });
const ids = ["DA_19_Ahri", "DA_Alune19", "DA_DrMundo19", "DA_Garen19", "DA_KSante19", "DA_Leona19",
  "DA_Malzahar19", "DA_Sona19", "DA_Viego19", "DA_Yone19"];
const sig = "DA_KDA19 :: DA_Sona19";
const levels = [{ level: 10, pct: 1, avg: 2.30 }];
const traits = [{ name: "DA_KDA19", display: "K/DA", units: 6, pct: .983,
  levels: [27,57,65,105,22,21].map((n,i) => ({ units: i+3, n, pct: n / 302, avg: 2.3 })) }];

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    stats.sample_size = 129016;
    stats.comps = { [sig]: { n: 302, levels, traits, avg_placement: 2.301, play_rate: .0023,
      top4_rate: .8377, win_rate: .596, main_trait: { id: "DA_KDA19", name: "K/DA" },
      lineup_ids: ids, lineup_level: 10, board: ids.map(id => ({ id, carry: id === "DA_Sona19" })) } };
    stats.comp_names = { [sig]: "K/DA Sona" };
    stats.comp_slugs = { [sig]: "evidence" };
    await route.fulfill({ json: stats });
  });
  await page.route("**/data/comps/*/evidence.json*", route => route.fulfill({ json: { base: {
    boards: 302, avg_placement: 2.301, carries: [{id: "DA_Sona19", name: "Sona"}],
    traits, units: ids.map(id => ({ id })), lineup: { level: 10, units: ids }, level_curve: levels,
    placements: [180,35,26,12,9,19,8,13].map((n, i) => ({n, place:i+1, pct:n/302})),
  } } }));
  await page.goto("/");
});

test.describe("phone evidence", () => {
  test.use({ hasTouch: true, viewport: {width: 320, height: 740} });
  test("a player can check the late sample without expanding or losing the comp", async ({ page }) => {
    const row = page.locator(".comp-entry");
    await expect(row.locator(".comp-category")).toHaveText("High Ceiling");
    const hint = row.locator(".comp-sample");
    await expect(hint).toHaveText("All 302 finished at Lv. 10");
    await hint.tap();
    const guide = page.getByRole("dialog");
    await expect(guide).toContainText("Late-Game Sample");
    await expect(guide).toContainText("This Comp · 302 Final Boards");
    await expect(guide).toContainText("All Ranked Boards · 129,016");
    await expect(guide.locator(".rank-outcomes small")).toHaveText(["Lower is better", "180 of 302", "253 of 302"]);
    await expect(guide.locator(".rank-outcomes b")).toHaveText(["2.30", "59.6%", "83.8%"]);
    expect(await guide.locator(".dialog-body").evaluate(n => n.scrollWidth <= n.clientWidth)).toBe(true);
    await button(guide, "Close").tap();
    await expect(row).toHaveAttribute("data-open", "false");
    await button(page, "Tier View").tap();
    await expect(page.locator(".tile-sample")).toHaveText("Lv. 10 Only");
    await button(page, "Card View with Champion Names").tap();
    await expect(hint).toHaveText("All 302 finished at Lv. 10");
    await button(row, "K/DA Sona").tap();
    await expect(guide.locator(".build-scope")).toContainText("All 302 finished at Lv. 10");
    await guide.locator(".guide-evidence summary").tap();
    await expect(guide.locator(".guide-evidence .trait-hover")).toContainText("34.8%");
  });
});

test("the displayed lineup can change without changing the ranked denominator", async ({ page }) => {
  const row = page.locator(".comp-entry");
  await row.locator(".lineup-trait[data-main=true]").hover();
  await expect(page.locator(".lineup-members")).toContainText("Ahri · Leona");
  await expect(page.locator(".lineup-common")).toContainText("105 of 302 final boards (34.8%)");
  await page.keyboard.press("Escape");
  await button(row, "K/DA Sona").click();
  await button(row, "Traits & Stats").click();
  const scope = row.locator(".ci-trait-scope");
  await expect(scope).toContainText("2 K/DA champions");
  await expect(scope).toContainText("105 of 302 boards (34.8%)");
  await button(row, "Quick Start").click();
  await button(row, "Custom Board").click();
  await row.getByLabel("Champion to Replace").selectOption("DA_19_Ahri");
  await button(row, "Swap in Alistar").click();
  await button(row, "Traits & Stats").click();
  await expect(scope).toContainText("1 K/DA champion");
  await expect(scope).not.toContainText("Ahri");
  await expect(scope).toContainText("105 of 302 boards (34.8%)");
  await button(row, "Stats").click();
  await expect(row.locator(".ci-facts dd")).toHaveText(["83.8%253 Boards", "59.6%180 Boards", "7.0%21 Boards"]);
});
