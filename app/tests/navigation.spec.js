import { expect, test } from "@playwright/test";
import { mockApexSample } from "./mock-sample.js";

const button = (root, name) => root.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name, exact: true });
const scrollTop = page => page.evaluate(() => window.scrollY);
const compSearch = page => page.getByPlaceholder("Filter Current Comps", { exact: true });

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  await page.goto("/#/comps");
  await expect(page.locator(".comp-entry").first()).toBeVisible();
});
test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map(e => e.message)).toEqual([]);
});

test("switching tabs resumes each list, while Back keeps separate visits", async ({ page }) => {
  await button(page, "Tier A").click();
  await page.evaluate(() => window.scrollTo(0, 430));
  const before = await scrollTop(page);
  expect(before).toBeGreaterThan(0);
  await link(page, "Items").click();
  await page.getByPlaceholder("Search Items").fill("Blue Buff");
  await button(page, "Open Details for Blue Buff").click();
  await link(page, "Team Comps").click();
  await expect(button(page, "Tier A")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => scrollTop(page)).toBe(before);
  await link(page, "Team Comps").click();
  await expect.poll(() => scrollTop(page)).toBe(0);
  await button(page, "Tier B").click();
  await page.goBack();
  await expect(page.getByPlaceholder("Search Items")).toHaveValue("Blue Buff");
  await expect(page.getByRole("link", { name: "Plan This Item" })).toBeVisible();
  await page.goBack();
  await expect(button(page, "Tier A")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => scrollTop(page)).toBe(before);
  await page.goForward();
  await expect(page.getByPlaceholder("Search Items")).toHaveValue("Blue Buff");
  await page.goForward();
  await expect(button(page, "Tier B")).toHaveAttribute("aria-pressed", "true");
});

test("expanded comp, search and filters survive a detour to the Advisor", async ({ page }) => {
  await compSearch(page).fill("a");
  await button(page, "Tier S").click();
  const first = page.locator(".comp-entry").first();
  await first.locator(".comp-title button").click();
  const name = await first.locator(".comp-title button").innerText();
  await first.getByRole("link", { name: "Plan Items" }).click();
  await expect(page.getByLabel("Compare For").locator("option:checked")).toHaveText(name);
  await button(page, "Add Recurve Bow").click();
  await link(page, "Team Comps").click();
  await expect(compSearch(page)).toHaveValue("a");
  await expect(button(page, "Tier S")).toHaveAttribute("aria-pressed", "true");
  await expect(first).toHaveAttribute("data-open", "true");
  await expect(first.locator(".comp-title button")).toHaveText(name);
  await expect(link(page, "Build Advisor")).toContainText("1 Item Selected");
  await link(page, "Build Advisor").click();
  await expect(button(page, "Remove Recurve Bow")).toBeVisible();
});

test("Saved Comps keeps its own filter and restores the bookmarked lineup on reload", async ({ page }) => {
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link")).toHaveCount(9);
  for (const [group, count] of [["Play", 3], ["Database", 4], ["Insights", 2]]) {
    await expect(nav.getByRole("group", { name: group }).getByRole("link")).toHaveCount(count);
  }
  const saved = nav.getByRole("group", { name: "Play" }).getByRole("link", { name: "Saved Comps", exact: true });
  await expect(saved).toHaveAttribute("href", "#/saved");
  const first = page.locator(".comp-entry").first();
  const name = await first.locator(".comp-title button").innerText();
  await button(first, "Save " + name).click();
  await compSearch(page).fill("unmatched98765");
  await expect(page.getByText("No Matching Comps")).toBeVisible();
  await saved.click();
  await expect(page).toHaveURL(/#\/saved$/);
  await expect(saved).toHaveAttribute("aria-current", "page");
  const filter = page.getByLabel("Filter Saved Comps", { exact: true });
  await expect(filter).toHaveAttribute("placeholder", "Filter Saved Comps");
  await expect(filter).toHaveValue("");
  await expect(page.locator(".comp-title button")).toHaveText([name]);
  await filter.fill(name);
  await expect(page).toHaveURL(/#\/saved\?q=/);
  await page.goBack();
  await expect(compSearch(page)).toHaveValue("unmatched98765");
  await page.goForward();
  await expect(filter).toHaveValue(name);
  await page.reload();
  await expect(filter).toHaveValue(name);
  await filter.press("Escape");
  await expect(filter).toHaveValue("");
  await expect(page).toHaveURL(/#\/saved$/);
  await expect(page.locator(".comp-title button")).toHaveText([name]);
});

test("bookmarks survive navigation when the browser blocks storage", async ({ page }) => {
  await page.evaluate(() => {
    Object.defineProperty(window, "localStorage", {
      get() { throw new DOMException("Storage blocked", "SecurityError"); },
    });
  });
  const first = page.locator(".comp-entry").first();
  const name = await first.locator(".comp-title button").innerText();
  await button(first, "Save " + name).click();
  await expect(link(page, "Saved Comps").locator(".nav-count")).toHaveText("1");
  await link(page, "Items").click();
  await button(page, "Search HexCall").click();
  const global = page.getByRole("searchbox", { name: "Search Pages and Game Data" });
  await global.fill("bookmarks");
  await global.press("Enter");
  await expect(page).toHaveURL(/#\/saved$/);
  await expect(page.locator(".comp-title button")).toHaveText([name]);
  await expect(page.getByText(/reset on reload/)).toBeVisible();
  const filter = page.getByLabel("Filter Saved Comps", { exact: true });
  await filter.fill("unmatched98765");
  await button(page, "Clear Comp Filter").click();
  await expect(filter).toBeFocused();
  await expect(filter).toHaveValue("");
  await expect(page.locator(".comp-title button")).toHaveText([name]);
});

test("mobile navigation keeps the primary tabs visible and labels the secondary controls", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const tabs = page.locator(".mobile-nav").first();
  await expect(tabs.locator(".nav-short")).toHaveText(["Comps", "Advisor", "Items", "Champions"]);
  await link(page, "Build Advisor").click();
  await button(page, "Add Recurve Bow").click();
  await expect(link(page, "Build Advisor").locator(".nav-symbol b")).toBeVisible();
  await button(page, "More").click();
  const menu = page.getByRole("dialog", { name: "Browse HexCall" });
  await expect(button(menu, "Refresh Data")).toBeVisible();
  await menu.getByRole("button", { name: /Ranked Mode/ }).click();
  await expect(menu.getByRole("button", { name: /Ranked Mode/ })).toHaveAttribute("aria-pressed", "true");
  await menu.getByRole("link", { name: "Items", exact: true }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.getByPlaceholder("Search Items")).toBeVisible();
  await expect(link(page, "Items")).toHaveAttribute("aria-current", "page");
  await link(page, "Champions").click();
  await expect(page.locator("h1")).toHaveText("Champion Tier List");
  await button(page, "More").click();
  await menu.getByRole("link", { name: "Traits", exact: true }).click();
  await expect(button(page, "More")).toHaveAttribute("data-selected", "true");
  await expect(page.locator("h1")).toHaveText("Trait Breakpoints");
  await button(page, "More").click();
  await menu.getByRole("link", { name: "Saved Comps", exact: true }).click();
  await expect(menu).toHaveCount(0);
  await expect(page).toHaveURL(/#\/saved$/);
  await expect(button(page, "More")).toHaveAttribute("data-selected", "true");
  await expect(page.getByText("No Saved Comps in This Sample")).toBeVisible();
  await expect(page.locator(".comp-tools")).toHaveCount(0);
  await button(page, "Browse All Comps").click();
  await expect(compSearch(page)).toBeVisible();
  await expect(tabs.locator(".nav-short")).toHaveText(["Comps", "Advisor", "Items", "Champions"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("a missing bookmark survives a one-sample patch without suggesting an unavailable switch", async ({ page }) => {
  const first = page.locator(".comp-entry").first();
  const name = await first.locator(".comp-title button").innerText();
  await button(first, "Save " + name).click();
  await link(page, "Saved Comps").click();
  await page.route("**/data/manifest.json*", async route => {
    const manifest = await (await route.fetch()).json();
    manifest.slices = manifest.slices.filter(s => s.id === manifest.default_slice);
    await route.fulfill({ json: manifest });
  });
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    stats.comps = Object.fromEntries(Object.entries(stats.comps)
      .filter(([sig]) => (stats.comp_names?.[sig] || sig) !== name).slice(0, 5));
    await route.fulfill({ json: stats });
  }, { times: 1 });
  await page.reload();
  await expect(page.getByLabel("Ranked Match Sample").locator("option")).toHaveCount(1);
  await expect(page.locator(".comp-empty")).toContainText("These comps will reappear");
  await page.reload();
  await expect(page.locator(".comp-title button")).toHaveText([name]);
});

test("changing ranked samples retires links to old lists and keeps the inventory", async ({ page }) => {
  await mockApexSample(page);
  await page.reload();
  await compSearch(page).fill("Ahri");
  await button(page, "Tier A").click();
  await link(page, "Build Advisor").click();
  await button(page, "Add B.F. Sword").click();
  const comps = link(page, "Team Comps");
  await expect(comps).toHaveAttribute("href", "#/comps?q=Ahri");
  const sample = page.getByLabel("Ranked Match Sample", { exact: true });
  await sample.selectOption("global-apex");
  await expect(sample).toHaveValue("global-apex");
  await expect(comps).toHaveAttribute("href", "#/comps");
  await comps.click();
  await expect(compSearch(page)).toHaveValue("");
  await expect(button(page, "All Tiers")).toHaveAttribute("aria-pressed", "true");
  await link(page, "Build Advisor").click();
  await expect(button(page, "Remove B.F. Sword")).toBeVisible();
});
