import { expect, test } from "@playwright/test";

const base = {
  boards: 100, avg_placement: 3.35, carries: [{ id: "test_Ahri", name: "Ahri" }],
  units: [{
    id: "test_Ahri", name: "Ahri", n: 100, avg_placement: 3.35,
    stars: { 2: { pct: 1, avg: 3.35 } },
    // Some boards used two copies. Each count is divided by boards in the source.
    item_counts: [{ items: 2, pct: 0.3, avg: 4.1 }, { items: 3, pct: 0.9, avg: 3.1 }],
    builds: [{
      items: ["blue", "helm", "glove"], names: ["Blue Buff", "Adaptive Helm", "Jeweled Gauntlet"],
      n: 35, avg: 2.88,
    }],
  }],
  top_items: [
    { id: "blue", name: "Blue Buff", n: 80, avg: 3.1,
      holders: [{ id: "test_Ahri", name: "Ahri", n: 68, avg: 3.05 }] },
    { id: "helm", name: "Adaptive Helm", n: 60, avg: 3.2,
      holders: [{ id: "test_Ahri", name: "Ahri", n: 42, avg: 3.1 }] },
  ],
  traits: [
    { name: "test_kda", display: "K/DA", units: 6, pct: 0.91, levels: [
      { units: 6, n: 54, pct: 0.54, avg: 3.3 }, { units: 5, n: 37, pct: 0.37, avg: 3.64 },
    ] },
    { name: "test_pop", display: "Pop", units: 2, pct: 0.83, levels: [{ units: 2, n: 83, pct: 0.83, avg: 3.34 }] },
  ],
  level_curve: [{ level: 10, pct: 1, avg: 3.35 }],
  placements: [25, 18, 16, 13, 10, 8, 7, 3].map((n, i) => ({ place: i + 1, pct: n / 100, n })),
};

async function openDetail(page, section) {
  await page.route(/^https:\/\//, route => route.abort());
  await page.route("**/data/comps/*/*.json*", route => route.fulfill({ json: { base } }));
  await page.goto("/");
  await page.locator(".comp-title button").first().click();
  const detail = page.locator(".comp-detail");
  const button = name => detail.getByRole("button", { name, exact: true });
  await button(section).click();
  return { detail, button };
}

test("copy counts, item sets and holder details use their own samples", async ({ page }) => {
  const { detail, button } = await openDetail(page, "Units & Items");
  await button("Units").click();
  await button("Items Held").click();
  await expect(detail.locator(".ug-stars .ug-frequency")).toHaveText(["75.0%", "25.0%"]);
  await button("Item Sets (1)").click();
  await expect(detail.locator(".ug-sets")).toContainText("35");
  await expect(detail.locator(".ug-sets")).toContainText("2.88");
  await button("Inspect Blue Buff").click();
  await expect(detail.locator(".ug-set-recipe")).toContainText("Blue Buff");
  await button("Popular Items").click();
  await button("See Holders for Adaptive Helm").click();
  await button("View Adaptive Helm Details").click();
  await expect(detail.locator(".ci-title h3")).toHaveText("Adaptive Helm");
  await detail.getByLabel("Search Comp Items").fill("bb");
  await expect(detail.locator(".ci-title h3")).toHaveText("Blue Buff");
  await expect(detail.locator(".ci-answer")).toContainText("68 of 80");
  await expect(detail.locator(".ci-row.ci-other")).toContainText("15.0%");
  await button("Units").click();
  await button("Items").click();
  await expect(detail.locator(".ci-title h3")).toHaveText("Blue Buff");
});

test("trait activation differs from its modal count and top four includes wins", async ({ page }) => {
  const { detail, button } = await openDetail(page, "Traits & Stats");
  await button("Traits").click();
  await detail.getByLabel("Search Comp Traits").fill("kda");
  await expect(detail.locator(".ci-pick")).toHaveCount(1);
  await expect(detail.locator(".ci-title")).toContainText("91.0%");
  await expect(detail.locator(".ci-answer")).toContainText("54 of 100");
  await button("Stats").click();
  await expect(detail.locator(".ci-context")).toContainText("All 100 boards finished at level 10");
  await expect(detail.locator(".ci-facts dd")).toHaveText(["72.0%72 Boards", "25.0%25 Boards", "10.0%10 Boards"]);
  await expect(detail.locator(".ci-hist > div")).toHaveCount(8);
});
