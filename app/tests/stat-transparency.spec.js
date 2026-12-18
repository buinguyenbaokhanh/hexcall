import { expect, test } from "@playwright/test";

const coverage = page => page.locator(".coverage-button");
const dialog = page => page.getByRole("dialog", { name: "Ranking Coverage" });
const button = (page, name) => page.getByRole("button", { name, exact: true });

function comp(carry, n, total, stderr) {
  const id = "DA_" + carry + "19";
  return {
    n, stderr, avg_placement: 4, win_rate: .1, top4_rate: .6, play_rate: +(n / total).toFixed(4),
    board: [{ id, name: carry, carry: true }], lineup_ids: [id], profile: { carry: id, finish_level: 8 },
  };
}

test.beforeEach(async ({ page }) => {
  await page.route(/^https:/, route => route.abort());
  const base = await (await page.request.get("/data/global-all.json")).json();
  const global = {
    ...base, patch: "19.2", patch_label: "19.2", tft_set: 19,
    slice_id: "global-all", slice_label: "All regions, all ranks", sample_size: 5240,
    min_comp_boards: 200, min_emerging_boards: 50, below_emerging: undefined,
    comp_names: { jax: "Bodyguard Jax", vayne: "Trickshot Vayne", jinx: "Jazz Jinx" },
    comps: { jax: comp("Jax", 240, 5240, null), vayne: comp("Vayne", 300, 5240, .1), jinx: comp("Jinx", 500, 5240, .08) },
    emerging_comps: { first: { n: 67, partial: true }, second: { n: 81 } },
  };
  const region = {
    ...global, slice_id: "sg2-all", slice_label: "SG, all ranks", sample_size: 4000,
    min_comp_boards: 250, min_emerging_boards: 80,
    comps: { vayne: comp("Vayne", 300, 4000, .12), jinx: comp("Jinx", 500, 4000, .09) },
    emerging_comps: { first: { n: 193 } }, below_emerging: { boards: 3007, comps: 61 },
  };
  const slices = [global, region].map(({ slice_id, slice_label, sample_size }) =>
    ({ id: slice_id, label: slice_label, sample_size }));
  await page.route("**/data/manifest.json*", route => route.fulfill({ json: {
    slices, default_slice: global.slice_id, patch: global.patch, tft_set: global.tft_set,
  } }));
  for (const json of [global, region]) {
    await page.route("**/data/" + json.slice_id + ".json*", route => route.fulfill({ json }));
  }
  await page.goto("/#/comps");
});

test("coverage counts all ranked boards even after filtering and opening Saved", async ({ page }) => {
  // Summing the published play rates would give 19.85%, rounding up to 19.9%.
  await expect(coverage(page)).toContainText("19.8% Coverage");
  await page.getByLabel("Filter Current Comps").fill("Jinx");
  await expect(page.locator(".comp-entry")).toHaveCount(1);
  await expect(coverage(page)).toContainText("19.8% Coverage");
  await button(page, "Save Jazz Jinx").click();
  await button(page, "Saved 1").click();
  await expect(page).toHaveURL(/#\/saved/);
  await expect(coverage(page)).toContainText("19.8% Coverage");
});

test("phone coverage distinguishes excluded boards from partial emerging counts", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await coverage(page).click();
  const panel = dialog(page);
  await expect(panel).toContainText("1,040 of 5,240");
  await expect(panel).toContainText("4,200");
  await expect(panel).toContainText(/at least 148/i);
  await expect(panel).not.toContainText("4,052");
  for (const label of ["Limited", "Moderate", "High"]) await expect(panel).toContainText(label);
  expect(await panel.locator(".dialog-body").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(coverage(page)).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("regional coverage uses the selected sample's counts and cutoffs", async ({ page }) => {
  await expect(coverage(page)).toContainText("19.8% Coverage");
  await page.getByLabel("Ranked Match Sample", { exact: true }).selectOption("sg2-all");
  await expect(coverage(page)).toContainText("20.0% Coverage");
  await coverage(page).click();
  const panel = dialog(page);
  for (const value of ["SG, All Ranks", "800 of 4,000", "3,200", "250", /\b80\b/, "193", "3,007"]) {
    await expect(panel).toContainText(value);
  }
  await expect(panel).not.toContainText(/at least 193/i);
});

test("confidence follows board count and a missing standard error never implies certainty", async ({ page }) => {
  const badge = name => page.locator(".comp-summary").filter({ hasText: name }).locator(".sample-confidence");
  await expect(badge("Bodyguard Jax")).toContainText("Limited");
  await expect(badge("Trickshot Vayne")).toContainText("Moderate");
  await expect(badge("Jazz Jinx")).toContainText("High");
  await badge("Trickshot Vayne").press("Enter");
  const evidence = page.locator(".rank-evidence");
  await expect(evidence).toContainText("Moderate");
  await expect(evidence).toContainText("95%");
  await expect(evidence).toContainText("3.80–4.20");
  await page.keyboard.press("Escape");
  await badge("Bodyguard Jax").click();
  await expect(evidence).toContainText("Limited");
  await expect(evidence).not.toContainText(/4\.00–4\.00|3\.80–4\.20|NaN/);
  await expect(page.locator('.comp-entry[data-open="true"]')).toHaveCount(0);
});
