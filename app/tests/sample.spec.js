import { expect, test } from "@playwright/test";

test("sample metadata distinguishes the latest match from publication and fits a phone", async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  const now = Date.parse("2026-12-14T12:00:00Z");
  await page.clock.setFixedTime(now);
  let age = 5;
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    // Old hosted snapshots predate per-platform board counts.
    if (stats.population) delete stats.population.boards_by_platform;
    stats.generated_at = now / 1000;
    stats.last_match_at = age ? now / 1000 - age * 3600 : null;
    await route.fulfill({ json: stats });
  });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  const meta = page.locator(".dataset-line");
  const warning = meta.getByRole("status").getByText("Older Data", { exact: true });
  await expect(meta).toContainText("NA · EUW · SG");
  await expect(meta.locator("time")).toHaveText("Latest Match 5h ago");
  await expect(meta.locator("time")).toHaveAttribute("datetime", "2026-12-14T07:00:00.000Z");
  await expect(meta.locator(".historical")).toHaveCount(0);
  await expect(warning).toHaveCount(0);
  expect(await meta.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);

  const refresh = async () => {
    await page.getByRole("button", { name: "More", exact: true }).click();
    const menu = page.getByRole("dialog", { name: "Browse HexCall" });
    await menu.getByRole("button", { name: "Refresh Data" }).click();
    await expect(menu).toHaveCount(0);
  };
  age = 36;
  await refresh();
  await expect(meta.locator(".historical")).toHaveText("Latest Match 36h ago");
  await expect(meta.locator(".historical")).toHaveAttribute("title", /2026.*Older sample/);
  await expect(warning).toBeInViewport();
  await page.locator(".site-header").getByRole("button", { name: "Ranked Mode" }).click();
  await expect(page.locator(".rk-strip")).toBeVisible();
  await expect(warning).toBeInViewport();
  expect(await meta.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  age = null;
  await refresh();
  await expect(meta.locator("time")).toHaveText("Published just now");
  await expect(meta.locator(".historical")).toHaveCount(0);
  await expect(warning).toHaveCount(0);
});

test("coverage names follow the actual regional sample and fit a phone", async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  const stats = await (await page.request.get("/data/global-all.json")).json();
  const servers = { kr: 24000, na1: 20000, euw1: 18000, vn2: 12000, sg2: 10000,
    tw2: 6000, jp1: 5000, br1: 3000, eun1: 2000 };
  await page.route("**/data/manifest.json*", async route => {
    const manifest = await (await route.fetch()).json();
    manifest.slices = [{ id: "global-all", label: "All regions, all ranks" },
      { id: "sg2-all", label: "SG, all ranks" }];
    await route.fulfill({ json: manifest });
  });
  for (const [id, counts] of [["global-all", servers], ["sg2-all", { sg2: 10000 }]]) {
    await page.route("**/data/" + id + ".json*", route => route.fulfill({ json: {
      ...stats, slice_id: id, sample_size: Object.values(counts).reduce((n, x) => n + x, 0),
      population: { boards_by_platform: counts, tiers: { MASTER: 124 } },
    } }));
  }
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  const meta = page.locator(".dataset-line");
  await expect(meta).toContainText("100,000 Boards");
  await expect(meta.getByText("9 Regions")).toHaveAttribute("title", /Korea.*Vietnam.*Singapore.*Taiwan.*Japan.*Brazil.*EU Nordic/);
  expect(await meta.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.getByLabel("Ranked Match Sample", { exact: true }).selectOption("sg2-all");
  await expect(meta.getByText("SG", { exact: true })).toHaveAttribute("title", "Singapore (SG2)");
  await expect(meta).toContainText("10,000 Boards");
});

test("a shared guide discloses the ranked patch and age even when it covers the page header", async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  const now = Date.parse("2026-12-17T12:00:00Z");
  await page.clock.setFixedTime(now);
  const stats = await (await page.request.get("/data/global-all.json")).json();
  stats.last_match_at = now / 1000 - 3 * 86400;
  stats.generated_at = now / 1000;
  stats.patch_label = "Example";
  await page.route("**/data/global-all.json*", route => route.fulfill({ json: stats }));
  const sig = Object.keys(stats.comps)[0];
  const url = "/#/comps?comp=" + encodeURIComponent(sig) + "&slice=global-all";
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(url);
  const dialog = page.getByRole("dialog");
  const notice = dialog.locator(".sample-age");
  await expect(notice).toBeInViewport();
  await expect(notice).toContainText(/Older Data.*Patch Example.*Latest Match 3d ago/);
  expect(await notice.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  stats.last_match_at = now / 1000;
  await page.reload();
  await expect(dialog.locator(".comp-detail")).toBeVisible();
  await expect(notice).toHaveCount(0);
});
