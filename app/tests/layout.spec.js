import { expect, test } from "@playwright/test";

const button = (root, name) => root.getByRole("button", { name, exact: true });

test.beforeEach(async ({ page }) => {
  // Use the same offline fallback as users with an unavailable art CDN.
  await page.route("**/*", (route) => route.request().url().startsWith("https:")
    ? route.abort() : route.continue());
  await page.goto("/");
  await expect(page.locator(".comp-entry").first()).toBeVisible();
});

test("the sample selector and comp filters use title case", async ({ page }) => {
  const samples = page.getByLabel("Ranked Match Sample", { exact: true });
  await expect(samples.locator('option[value="global-all"]')).toHaveText("All Regions, All Ranks");
  await expect(page.getByPlaceholder("Comp, Champion or Trait", { exact: true })).toBeVisible();
  await expect(button(page, "All Tiers")).toBeVisible();
  await expect(page.getByLabel("Playstyle").locator("option:checked")).toHaveText("All Styles");
  await expect(page.getByLabel("Minimum Boards").locator("option:checked")).toHaveText("All Samples");
});

test("the two ranking layouts share filters, sorting and bookmarks", async ({ page }) => {
  await button(page, "Tier S").click();
  await button(page, "Card View with Champion Names").click();
  const first = page.getByRole("article").first();
  await expect(first.locator(".unit-name").first()).toBeVisible();
  await expect(button(page, "Tier S")).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Sort Comps", { exact: true }).selectOption("win_rate");
  const name = await first.locator(".comp-title button").innerText();
  await button(first, "Save " + name).click();
  await button(first, "View Build for " + name).click();
  await expect(page.getByRole("dialog", { name, exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await button(page, "List View").click();
  await expect(first.locator(".comp-title button")).toHaveText(name);
  await button(page, "Saved 1").click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await button(page, "Card View with Champion Names").click();
  await page.reload();
  await expect(button(page, "Card View with Champion Names")).toHaveAttribute("aria-pressed", "true");
  await expect(button(page, "Saved 1")).toBeVisible();
});

test("the sidebar can collapse without losing keyboard-accessible links", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const main = page.getByRole("main");
  const before = (await main.boundingBox()).width;
  await button(page, "Collapse Sidebar").click();
  expect((await main.boundingBox()).width).toBeGreaterThan(before);
  await page.reload();
  await expect(button(page, "Expand Sidebar")).toBeVisible();
  const link = page.getByRole("link", { name: "Champions", exact: true });
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Champion Tier List" })).toBeVisible();
  await button(page, "Expand Sidebar").click();
  await expect(link.locator("span")).toBeInViewport();
});

test("More opens a mobile directory without invoking search", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 770 });
  await button(page, "More").click();
  const menu = page.getByRole("dialog", { name: "Browse HexCall" });
  await expect(menu.getByRole("link")).toHaveCount(9);
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  await menu.getByRole("link", { name: "Traits", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Trait Breakpoints" })).toBeVisible();
  await expect(menu).toHaveCount(0);
  await button(page, "More").click();
  await button(menu, "How It Works").click();
  await expect(page.getByRole("dialog", { name: "How HexCall Works" })).toBeVisible();
});

test("ranking columns stay aligned and controls fit at each breakpoint", async ({ page }) => {
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 360, 390, 740, 905, 1140, 1280, 1400, 1680]) {
    await page.setViewportSize({ width, height: 840 });
    for (const mode of ["List View", "Card View with Champion Names"]) {
      await button(page, mode).click();
      const errors = await page.evaluate(() => {
        const failures = [];
        for (const selector of [".comp-tabs", ".comp-tools", ".comp-summary"]) {
          const el = document.querySelector(selector);
          if (el.scrollWidth > el.clientWidth + 1) failures.push(selector);
        }
        for (const header of document.querySelectorAll(".comp-columns button")) {
          const a = header.getBoundingClientRect();
          const b = document.querySelector(".comp-metric." + header.className).getBoundingClientRect();
          if (a.width && (!b.width || Math.abs(a.x - b.x) > 1)) failures.push(header.className);
        }
        return failures;
      });
      expect(errors, width + " " + mode).toEqual([]);
    }
  }
});

test("Tier View keeps the filters and opens the same detailed guide as a list row", async ({ page }) => {
  await button(page, "Tier S").click();
  await button(page, "Tier View").click();
  const tile = page.locator(".tier-tile").first();
  const name = await tile.locator(".tile-guide strong").innerText();
  await expect(page.locator(".tier-overview section")).toHaveCount(1);
  await tile.locator(".tile-guide").click();
  const guide = page.getByRole("dialog", { name, exact: true });
  await button(guide, "Units").click();
  await expect(guide.locator(".units-guide")).toBeVisible();
  await button(guide, "Items").click();
  await expect(guide.locator(".ci")).toBeVisible();
  await button(guide, "Stats").click();
  await expect(guide.getByText("Placement Distribution")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button(page, "Tier S")).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(button(page, "Tier View")).toHaveAttribute("aria-pressed", "true");
});
