import { expect, test } from "@playwright/test";

const sig = "DA_KDA19 :: DA_Sona19";
const link = (key, slice = "sg2-apex") => "/#/comps?" + new URLSearchParams({ comp: key, slice });
const sample = page => page.getByLabel("Ranked Match Sample", { exact: true });

test.beforeEach(async ({ page }) => {
  await page.route(/^https:/, r => r.abort());
});
test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map(e => e.message)).toEqual([]);
});

async function fixture(page) {
  const data = await (await page.request.get("/data/global-all.json")).json();
  const known = Object.keys(data.comps).find(key => key !== sig);
  const slice = { id: "global-all", label: "All regions, all ranks", sample_size: 9744, guide_keys: [known] };
  const manifest = { slices: [slice], default_slice: slice.id, patch: "19.2", tft_set: 19, previous_patch: "19.1" };
  const stats = {
    ...data, slice_id: slice.id, patch: "19.2", patch_label: "19.2", tft_set: 19,
    comps: { [known]: data.comps[known] }, emerging_comps: { [sig]: { n: 186 } },
    comp_names: { [known]: data.comp_names[known] }, min_comp_boards: 200,
  };
  const archive = { patch: "19.1", tft_set: 19, guides: {
    [sig]: { name: "K/DA Sona", n: 302, sample: slice.label, level: 10,
      carry: "DA_Sona19", units: [{ name: "Sona", id: "DA_Sona19", items: [] }] },
  } };
  await page.route("**/data/manifest.json*", route => route.fulfill({ json: manifest }));
  await page.route("**/data/global-all.json*", route => route.fulfill({ json: stats }));
  await page.route("**/data/previous-guides.json*", route => route.fulfill({ json: archive }));
  return { stats, manifest, known };
}

test("an old regional link opens the current global guide and copies its actual sample", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { known } = await fixture(page);
  await page.setViewportSize({ width: 320, height: 750 });
  await page.goto(link(known));
  const guide = page.getByRole("dialog");
  await expect(guide.locator(".pc-fallback")).toContainText("All Regions, All Ranks · Patch 19.2");
  await expect(guide.locator(".comp-detail")).toBeVisible();
  await expect(sample(page)).toHaveValue("global-all");
  await guide.getByRole("button", { name: "Copy Comp Link" }).click();
  await expect.poll(async () => (await page.evaluate(() => navigator.clipboard.readText())).includes("slice=global-all")).toBeTruthy();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/#\/comps$/);
});

test("a missing guide in an existing sample redirects once to a verified matching sample", async ({ page }) => {
  const { known, stats, manifest } = await fixture(page);
  manifest.slices.push({ id: "sg2-all", label: "SG, all ranks", guide_keys: [] });
  let requests = 0;
  await page.route("**/data/sg2-all.json*", route => {
    requests++;
    return route.fulfill({ json: { ...stats, slice_id: "sg2-all", comps: {} } });
  });
  await page.goto(link(known, "sg2-all"));
  await expect(page.locator(".pc-fallback")).toContainText("SG, All Ranks");
  await expect(page.locator(".comp-detail")).toBeVisible();
  expect(requests).toBe(1);
});

test("early boards can be saved and promoted without mixing historical and ranked data", async ({ page }) => {
  const { stats, known } = await fixture(page);
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/");
  await expect(page.locator(".pc-flag")).toHaveText("Early Patch");
  await expect(page.locator(".comp-entry")).toHaveCount(1);
  await page.getByRole("button", { name: /Emerging/ }).click();
  await expect(page.locator(".pc-entry")).toContainText("186 / 200");
  await page.getByRole("button", { name: "Save K/DA Sona" }).click();
  await page.keyboard.press("Escape");
  await page.goto("/#/saved");
  await expect(page.locator(".pc-waiting")).toContainText("K/DA Sona");
  await expect(page.locator(".comp-entry")).toHaveCount(0);
  await page.getByRole("button", { name: "Historical Guide for K/DA Sona" }).click();
  await expect(page.locator(".pc-board")).toContainText("Historical Guide · Patch 19.1");
  await expect(page.locator(".pc-board")).toContainText("302 boards");
  await expect(page.locator(".pc-board")).toContainText("Collab");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  stats.comps[sig] = { ...stats.comps[known], n: 201 };
  stats.comp_names[sig] = "K/DA Sona";
  await page.reload();
  await expect(page.locator(".comp-title button")).toHaveText(["K/DA Sona"]);
  await expect(page.locator(".pc-waiting")).toHaveCount(0);
});

test("a saved comp in a thin region links directly to its verified current guide", async ({ page }) => {
  const { stats, manifest, known } = await fixture(page);
  await page.addInitScript(key => localStorage.setItem("hexcall:saved:19", JSON.stringify([key])), known);
  manifest.slices.push({ id: "sg2-all", label: "SG, all ranks", guide_keys: [] });
  await page.route("**/data/sg2-all.json*", route =>
    route.fulfill({ json: { ...stats, slice_id: "sg2-all", comps: {} } }));
  await page.goto("/#/saved");
  await sample(page).selectOption("sg2-all");
  await page.locator(".pc-waiting").getByRole("link", { name: "All Regions, All Ranks" }).click();
  await expect(page.locator(".comp-detail")).toBeVisible();
  await expect(sample(page)).toHaveValue("global-all");
});

test("an unranked link and the archive search show historical lineups without a tier", async ({ page }) => {
  await fixture(page);
  await page.goto(link(sig));
  await expect(page.getByRole("dialog", { name: "Historical Guide" })).toContainText("302 boards");
  await expect(page.locator(".comp-detail")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /19.1 Guides/ }).click();
  await page.getByRole("searchbox").fill("Sona");
  await expect(page.locator(".pc-entry")).toHaveCount(1);
  await page.getByRole("button", { name: /Historical Guide for/ }).click();
  await expect(page.locator(".pc-board")).toContainText("Level 10");
});

test("main search and a zero-result comp filter both lead to a labelled reference", async ({page}) => {
  const { stats } = await fixture(page);
  stats.emerging_comps = {};
  await page.goto("/");
  await page.getByLabel("Filter Current Comps").fill("K/DA Sona");
  await page.getByRole("link", { name: /K\/DA Sona · Historical/ }).click();
  await expect(page.locator(".pc-board-title")).toContainText("19.1");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await page.getByRole("searchbox").fill("K/DA Sona");
  await page.getByRole("option", { name: /K\/DA Sona.*19.1 Guide/ }).click();
  await expect(page.locator(".pc-board-title")).toContainText("19.1");
});

test("a refresh explains when a regional sample drops out of the manifest", async ({page}) => {
  const { stats, manifest } = await fixture(page);
  manifest.slices.push({ id: "sg2-all", label: "SG, all ranks" });
  await page.route("**/data/sg2-all.json*", route =>
    route.fulfill({ json: { ...stats, slice_id: "sg2-all" } }));
  await page.goto("/");
  await sample(page).selectOption("sg2-all");
  await expect(sample(page)).toHaveValue("sg2-all");
  manifest.slices.pop();
  await page.getByRole("button", { name: "Refresh Data" }).click();
  await expect(sample(page)).toHaveValue("global-all");
  await expect(page.locator(".pc-fallback")).toContainText("Showing All Regions, All Ranks");
});
