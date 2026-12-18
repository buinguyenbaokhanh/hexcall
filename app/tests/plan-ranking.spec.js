import { expect, test } from "@playwright/test";

const button = (root, name) => root.getByRole("button", { name, exact: true });
const lateFilter = page => button(page.locator(".tier-group"), "Late Game");

// Keep the ordering independent of changes to the live patch or its comp list.
function comp(carry, units, avg, top4, late = false) {
  const lineup_ids = [carry, ...units];
  return {
    n: 400, avg_placement: avg, stderr: .1, top4_rate: top4,
    win_rate: late ? .3 : .13, play_rate: .04, lineup_ids,
    profile: { carry, finish_level: late ? 9 : 8 },
    board: lineup_ids.map(id => ({ id, name: id, carry: id === carry, play_rate: .95 })),
    levels: late ? [{ level: 9, pct: .95 }, { level: 8, pct: .05 }]
      : [{ level: 8, pct: .7 }, { level: 9, pct: .3 }],
  };
}

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    stats.sample_size = 10000;
    stats.comps = {
      late: comp("DA_19_Ahri", ["DA_Garen19", "DA_Galio19", "DA_Illaoi19", "DA_KSante19",
        "DA_Leona19", "DA_Lucian19", "DA_Smeech19", "DA_Yuumi19"], 2.85, .83, true),
      other: comp("DA_Kayle19", ["DA_Bard19", "DA_Galio19", "DA_Locke19", "DA_Mel19",
        "DA_Olaf19", "DA_Swain19", "DA_Yorick19"], 4.7, .45),
      plan: comp("DA_Vayne19", ["DA_Braum19", "DA_Draven19", "DA_Gnar19", "DA_Olaf19",
        "DA_Pyke19", "DA_Yorick19", "DA_Zac19"], 3.9, .61),
    };
    stats.comp_names = { late: "Jazz Ahri", other: "Swiftstriker Kayle", plan: "Trickshot Vayne" };
    await route.fulfill({ json: stats });
  });
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map(error => error.message)).toEqual([]);
});

test("Plan Rank separates late upgrades while raw stats stay sortable and inspectable", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/comps");
  const sort = page.getByLabel("Sort Comps", { exact: true });
  await expect(sort).toHaveValue("plan_rank");
  await expect(sort.locator("option:checked")).toHaveText("Plan Rank");
  const titles = page.locator(".comp-title button");
  await expect(titles).toHaveText(["Trickshot Vayne", "Swiftstriker Kayle", "Jazz Ahri"]);
  const cap = page.locator(".comp-entry").filter({ has: button(page, "Jazz Ahri") });
  await expect(cap.locator(".comp-tier")).toHaveText("Late");
  await sort.selectOption("avg_placement");
  await expect(titles.first()).toHaveText("Jazz Ahri");
  await expect(cap.locator(".comp-metric.avg_placement strong")).toHaveText("2.85");
  await expect(cap.locator(".comp-tier")).toHaveText("Late");
  await cap.locator(".comp-tier").click();
  const dialog = page.getByRole("dialog", { name: "Jazz Ahri" });
  await expect(dialog).toContainText("Late-game upgrade");
  await expect(dialog).toContainText("95.0% of boards finished at level 9 or higher");
  await page.keyboard.press("Escape");
  await expect(cap).toHaveAttribute("data-open", "false");
  await sort.selectOption("plan_rank");
  await expect(titles.first()).toHaveText("Trickshot Vayne");
});

test("late upgrades remain reachable in the phone tier view", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/#/comps");
  await lateFilter(page).click();
  await expect(page.locator(".comp-title button")).toHaveText(["Jazz Ahri"]);
  await button(page, "Tier View").click();
  await expect(page.locator(".tile-guide strong")).toHaveText(["Jazz Ahri"]);
  await expect(lateFilter(page)).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await button(page, "All Tiers").click();
  await expect(page.locator(".tier-tile")).toHaveCount(3);
});

test("Ranked Mode starts with the same plan as Team Comps", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/comps");
  await button(page.locator(".site-header"), "Ranked Mode").click();
  const target = page.getByRole("complementary", { name: "Ranked Mode" });
  await expect(button(target, "Pin Trickshot Vayne")).toBeVisible();
  await expect(page.locator(".rk-row").first()).toContainText("Trickshot Vayne");
});

test("the rank explanation keeps the shared core in view even when its weaker variant is filtered out", async ({ page }) => {
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    const ids = ["DA_Garen19", "DA_Galio19", "DA_Illaoi19", "DA_KSante19", "DA_Leona19", "DA_Lucian19"];
    stats.comps = {
      base: comp("DA_19_Ahri", ids, 5.7, .3),
      high: comp("DA_19_Ahri", [...ids, "DA_Yuumi19"], 3.3, .7),
    };
    stats.comp_names = { base: "Base Ahri", high: "Upgraded Ahri" };
    await route.fulfill({ json: stats });
  });
  await page.goto("/#/comps?q=Upgraded");
  const badge = page.locator(".comp-tier");
  await expect(badge).toHaveText("B");
  await badge.press("Enter");
  const note = page.locator(".plan-evidence");
  await expect(note).toContainText("Base Ahri");
  await expect(note).toContainText("4.50 across 800 boards");
  await expect(note).toContainText("50.0% Top 4");
  await expect(page.locator(".rank-outcomes b").first()).toHaveText("3.30");
});
