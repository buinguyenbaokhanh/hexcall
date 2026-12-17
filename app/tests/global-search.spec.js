import { expect, test } from "@playwright/test";

const selected = page => page.getByRole("dialog").getByRole("option", { selected: true });
const search = page => page.getByRole("searchbox", { name: "Search Pages and Game Data" });

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map(error => error.message)).toEqual([]);
});

test("global search and the current list filter have independent text and Escape handling", async ({ page }) => {
  await page.goto("/#/comps");
  const local = page.getByLabel("Filter Current Comps", { exact: true });
  await expect(page.getByRole("button", { name: "Search HexCall", exact: true })).toBeVisible();
  await expect(search(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Tier A", exact: true }).click();
  await local.fill("Ahri");
  await expect(page).toHaveURL(/#\/comps\?q=Ahri$/);
  for (const shortcut of ["Control+k", "Meta+k"]) {
    await local.press(shortcut);
    await expect(search(page)).toBeFocused();
    await expect(search(page)).toHaveValue("");
    await search(page).fill("Blue Buff");
    await search(page).press("Escape");
    await expect(search(page)).toHaveCount(0);
    await expect(local).toHaveValue("Ahri");
    await expect(page).toHaveURL(/#\/comps\?q=Ahri$/);
  }
  await local.press("Escape");
  await expect(local).toHaveValue("");
  await expect(page).toHaveURL(/#\/comps$/);
  await expect(page.getByRole("button", { name: "Tier A", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("search opens a comp guide in place and Back restores the same filtered list and position", async ({ page }) => {
  await page.goto("/#/comps");
  const name = await page.locator(".comp-title button").first().innerText();
  await page.getByRole("button", { name: "Tier A", exact: true }).click();
  await page.evaluate(() => window.scrollTo(0, 300));
  const position = await page.evaluate(() => scrollY);
  const url = page.url();
  await page.keyboard.press("Control+k");
  await search(page).fill(name);
  await expect(selected(page)).toContainText("Comp Guide");
  await search(page).press("Enter");
  const guide = page.getByRole("dialog", { name, exact: true });
  await expect(guide).toBeVisible();
  await expect(page).toHaveURL(url);
  await page.goBack();
  await expect(guide).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tier A", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(position);
  await page.goForward();
  await expect(guide).toBeVisible();
});

test("arrow navigation keeps the input editable and a recipe shortcut preserves the tray", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/#/advisor");
  await page.getByRole("button", { name: "Add B.F. Sword", exact: true }).click();
  await page.getByRole("button", { name: "Search HexCall", exact: true }).click();
  const input = search(page);
  await input.fill("item planner");
  await expect(selected(page)).toContainText("Build Advisor");
  await input.fill("bb");
  await expect(selected(page)).toContainText("Blue Buff");
  await input.press("ArrowDown");
  await expect(input).toBeFocused();
  await expect(selected(page)).toContainText("Plan Blue Buff");
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await page.getByRole("dialog").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await input.press("Enter");
  await expect(page.locator(".ip-detail-name h3")).toHaveText("Blue Buff");
  await expect(page.locator(".ip-detail-name h3")).toBeInViewport();
  await expect(page.locator(".ip-header h2")).toContainText("1");
  await page.keyboard.press("Control+k");
  await input.fill("Blue Buff");
  await input.press("ArrowDown");
  await page.keyboard.type("zzz");
  await expect(input).toHaveValue("Blue Buffzzz");
  await expect(page.getByText(/No matches for/)).toBeVisible();
  await input.press("Escape");
  await expect(input).toHaveCount(0);
});
