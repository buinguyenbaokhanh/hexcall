import { expect, test } from "@playwright/test";

// Carry order, item samples and star results must stay independent of the live crawl.
const unit = (name, n, oneStar, twoStar, threeRate = 0) => ({
  id: `test_${name}`, name, n, play_rate: n / 100, avg_placement: 3.25, builds: [],
  stars: {
    1: { pct: 0.25, avg: oneStar }, 2: { pct: 0.75 - threeRate, avg: twoStar },
    ...(threeRate && { 3: { pct: threeRate, avg: 2.20 } }),
  },
});
const base = {
  boards: 100, avg_placement: 3.25, carries: [{ id: "test_Sona", name: "Sona", share: 1 }],
  units: [
    unit("Leona", 90, 4.45, 2.95, 0.10),
    // Duplicate copies could make the old item-count metric exceed 100%.
    { ...unit("Sona", 100, 4.75, 2.75), item_counts: [{ items: 3, pct: 1.03, avg: 3.25 }] },
    unit("Ahri", 40, 4.80, 3.00, 0.25),
  ],
  top_items: [
    { id: "blue", name: "Blue Buff", n: 80, holders: [
      { id: "test_Sona", n: 65, avg: 3.12, share: 0.8125 },
      { id: "test_Karma", name: "Karma", n: 10, avg: 4.38, share: 0.125 },
    ] },
    { id: "helm", name: "Adaptive Helm", n: 60, holders: [
      { id: "test_Sona", n: 15, avg: 3.17, share: 0.25 },
      { id: "test_Leona", n: 45, avg: 3.42, share: 0.75 },
    ] },
  ],
};

async function openUnits(page) {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.route("**/data/comps/*/*.json*", (route) => route.fulfill({ json: { base } }));
  await page.goto("/");
  await page.locator(".comp-title button").first().click();
  await page.locator(".comp-detail").getByRole("button", { name: "Units & Items", exact: true }).click();
  const guide = page.locator(".units-guide");
  await expect(guide).toBeVisible();
  return {
    guide, detail: guide.locator(".ug-detail:visible"),
    row: (name) => guide.locator(`.ug-row[data-unit-id="test_${name}"]`),
  };
}

test("the carry opens by ID and each champion shows its own star results and items", async ({ page }) => {
  const { guide, detail, row } = await openUnits(page);
  await expect(detail.locator("h4")).toHaveText("Sona");
  await expect(row("Sona")).toContainText("Carry");
  await expect(row("Leona")).toContainText(/90(?:\.0)?%/);
  await expect(guide).not.toContainText(/10[03](?:\.0)?%/);
  await expect(detail.locator(".ug-stars")).toContainText("2.75");
  await expect(detail.locator(".ug-stars")).toContainText("4.75");
  await expect(detail.locator(".ug-items")).toContainText("Blue Buff");
  await row("Leona").locator(".ug-select").press("Enter");
  await expect(detail.locator("h4")).toHaveText("Leona");
  await expect(detail.locator(".ug-stars")).toContainText("2.95");
  await expect(detail.locator(".ug-items")).toContainText("Adaptive Helm");
  await expect(detail).not.toContainText("Blue Buff");
});

test("an item filter puts the most frequent reported holder first", async ({ page }) => {
  const { guide } = await openUnits(page);
  await guide.getByLabel("Find an Item Holder").selectOption("helm");
  await expect(guide.locator(".ug-row")).toHaveCount(2);
  await expect(guide.locator(".ug-row").first()).toHaveAttribute("data-unit-id", "test_Leona");
});

test("3-Star Targets ranks by three-star rate and excludes missing tiers", async ({ page }) => {
  const { guide, detail, row } = await openUnits(page);
  await guide.getByRole("button", { name: "3-Star Targets" }).click();
  await expect(guide.locator(".ug-name strong")).toHaveText(["Ahri", "Leona"]);
  await expect(row("Ahri")).toContainText(/25(?:\.0)?%/);
  await expect(detail.locator("h4")).toHaveText("Ahri");
  await expect(detail.locator(".ug-stars")).toContainText("2.20");
  await guide.getByRole("button", { name: "All Units" }).click();
  await expect(detail.locator("h4")).toHaveText("Sona");
});

test("a holder outside the roster has item results without invented champion stats", async ({ page }) => {
  const { detail, row } = await openUnits(page);
  await expect(row("Karma")).toHaveCount(0);
  await detail.getByRole("button", { name: "See Holders for Blue Buff" }).click();
  await row("Karma").locator(".ug-select").click();
  await expect(row("Karma")).toContainText("12.5%");
  await expect(row("Karma")).toContainText("4.38");
  await expect(detail.locator("h4")).toHaveText("Karma");
  await expect(detail.locator(".ug-items")).toContainText("Blue Buff");
  await expect(detail.locator(".ug-stars, .ug-average")).toHaveCount(0);
});

test.describe("narrow phones", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 700 } });
  test("selecting a unit with no qualifying items still allows portrait inspection", async ({ page }) => {
    const { guide, detail, row } = await openUnits(page);
    await row("Ahri").locator(".ug-select").tap();
    await expect(detail.locator("h4")).toHaveText("Ahri");
    await expect(detail.locator(".ug-no-items")).toBeVisible();
    expect(await guide.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await row("Ahri").locator(".champion-trigger").first().tap();
    await expect(page.locator(".champion-dialog h3")).toHaveText("Ahri");
  });
});

test.describe("touch item inspection", () => {
  test.use({ hasTouch: true, viewport: { width: 820, height: 970 } });
  test("inspecting a roster item keeps the selected champion and the holder filter unchanged", async ({ page }) => {
    await page.route("**/data/item-meta.json*", route => route.fulfill({ json: {
      helm: { name: "Adaptive Helm", recipe: [{ id: "tear", name: "Tear" }, { id: "cloak", name: "Cloak" }] },
    } }));
    const { detail, row } = await openUnits(page);
    await row("Leona").getByRole("button", { name: "Adaptive Helm", exact: true }).tap();
    await expect(page.getByRole("tooltip").locator(".recipe-part > span:last-child")).toHaveText(["Tear", "Cloak"]);
    await expect(detail.locator("h4")).toHaveText("Sona");
    await expect(row("Ahri")).toBeVisible();
    await page.touchscreen.tap(2, 2);
    // The item-holder control already shows recipes inline and has its own action.
    await detail.getByRole("button", { name: "See Holders for Adaptive Helm" }).locator(".item-hover").first().tap();
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await expect(row("Ahri")).toHaveCount(0);
  });
});
