import { expect, test } from "@playwright/test";

const button = (root, name) => root.getByRole("button", { name, exact: true });

// Use real metadata, but control which units left, which held the item and
// which direction the server published for each shared-lobby comparison.
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  const read = async name => (await page.request.get("/data/" + name + ".json")).json();
  const [manifest, champs, items] = await Promise.all(["manifest", "champion-meta", "item-meta"].map(read));
  const slice = manifest.default_slice || manifest.slices[0].id;
  const [a, b, c, d] = Object.keys(champs);
  const [shared, unrelated] = Object.keys(items).filter(id => items[id].recipe?.length);
  const use = (id, n) => ({ n, avg: 4, holders: [{ id, n, share: 1, avg: 4 }] });
  await page.route(`**/data/${slice}.json*`, async route => {
    const stats = await (await route.fetch()).json();
    const [x, y, z] = Object.keys(stats.comps);
    stats.comps = {
      [x]: { ...stats.comps[x], avg_placement: 3, lineup_ids: [a, b, c],
        item_uses: { [shared]: use(c, 20), [unrelated]: use(a, 30) } },
      [y]: { ...stats.comps[y], avg_placement: 4, lineup_ids: [a, b, d],
        item_uses: { [shared]: use(d, 18), [unrelated]: use(d, 40) } },
      [z]: { ...stats.comps[z], avg_placement: 5, lineup_ids: [a, b, c, d], item_uses: {} },
    };
    stats.comp_names = { [x]: "First", [y]: "Second", [z]: "Third" };
    stats.comp_versus = {
      [x]: [{ comp: y, games: 80, win_rate: .65 }],
      [y]: [{ comp: x, games: 80, win_rate: .35 }],
      [z]: [{ comp: x, games: 50, win_rate: .72 }],
    };
    await route.fulfill({ json: stats });
  });
  await page.goto("/#/comps");
});

test("pivots use the sampled lineup and both holder records, with each matchup counted once", async ({ page }) => {
  const row = page.locator(".comp-entry").first();
  await row.locator(".view-comp").click();
  await row.getByRole("button", { name: /Matchup|Pivot/ }).click();
  await expect(button(row, "Pivot to Third")).toHaveAttribute("aria-pressed", "true");
  await expect(row.locator(".pv-item")).toHaveCount(0);
  await button(row, "Pivot to Second").click();
  await expect(row.locator(".pv-item")).toHaveCount(1);
  await expect(row.locator(".pv-item")).toContainText(/\(20\).*\(18\)/);
  await expect(row.locator(".pv-match")).toHaveCount(2);
  await button(row, "Usually Ahead").click();
  await expect(row.locator(".pv-match")).toContainText(/Second.*65.0%.*80 comparisons/);
  await button(row, "Usually Behind").click();
  await expect(row.locator(".pv-match")).toContainText(/Third.*28.0%.*50 comparisons/);
  await button(row, "Open Guide").click();
  await expect(page.getByRole("dialog", { name: "Second" })).toBeVisible();
});

test("reversing the comparison also reverses the champion swap and item holders", async ({ page }) => {
  await button(page, "Compare").click();
  const choices = page.getByRole("button", { name: /^Select .+ for comparison$/ });
  await choices.nth(0).click();
  await choices.nth(1).click();
  await button(page, "Compare (2/2)").click();
  const plan = page.getByRole("region", { name: "Lineup Changes" });
  const roster = kind => plan.locator(`[data-action="${kind}"] .pv-champs > div > span`);
  await expect(roster("Keep")).toHaveCount(2);
  const dropped = await roster("Drop").innerText();
  const added = await roster("Add").innerText();
  await button(plan, "Reverse Pivot").click();
  await expect(roster("Add")).toHaveText(dropped);
  await expect(roster("Drop")).toHaveText(added);
  await expect(plan.locator(".pv-item")).toHaveCount(2);
  await expect(plan.locator(".pv-item").filter({ hasText: "(18)" })).toContainText(/\(18\).*\(20\)/);
});
