import { expect, test } from "@playwright/test";

test("sample metadata distinguishes the latest match from publication and fits a phone", async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  const now = Date.parse("2026-12-14T12:00:00Z");
  await page.clock.setFixedTime(now);
  let age = 5;
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    stats.generated_at = now / 1000;
    stats.last_match_at = age ? now / 1000 - age * 3600 : null;
    await route.fulfill({ json: stats });
  });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  const meta = page.locator(".dataset-line");
  await expect(meta).toContainText("NA · EUW · SG");
  await expect(meta.locator("time")).toHaveText("Latest Match 5h ago");
  await expect(meta.locator("time")).toHaveAttribute("datetime", "2026-12-14T07:00:00.000Z");
  await expect(meta.locator(".historical")).toHaveCount(0);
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
  age = null;
  await refresh();
  await expect(meta.locator("time")).toHaveText("Published just now");
  await expect(meta.locator(".historical")).toHaveCount(0);
});
