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
  await expect(page.getByPlaceholder("Filter Current Comps", { exact: true })).toBeVisible();
  await expect(button(page, "All Tiers")).toBeVisible();
  await expect(page.getByLabel("Playstyle").locator("option:checked")).toHaveText("All Styles");
  await expect(page.getByLabel("Minimum Boards").locator("option:checked")).toHaveText("All Samples");
});

test("comp labels keep full carry names and foreground playstyle over sample size", async ({ page }) => {
  await page.route("**/data/global-all.json*", async (route) => {
    const stats = await (await route.fetch()).json();
    const [a, b] = Object.keys(stats.comps);
    const comp = {
      ...stats.comps[a], main_trait: { name: "Beach Pop" }, n: 1204,
      // Keep the fixture independent of snapshots with a split Level 8–9 finish.
      levels: [{ level: 8, n: 301, pct: .25 }, { level: 9, n: 903, pct: .75 }],
      board: [{ id: "fixture_tf", name: "Twisted Fate", carry: true }], lineup_ids: ["fixture_tf"],
    };
    stats.comps = {
      [a]: { ...comp, profile: { finish_level: 9 } },
      [b]: { ...comp, profile: { finish_level: 9, reroll: true } },
    };
    stats.comp_names = { [a]: "Beach Pop Twisted Fate (2)", [b]: "Custom Title" };
    await route.fulfill({ json: stats });
  });
  await page.reload();
  const title = button(page, "Beach Pop Twisted Fate (2)");
  await expect(title.locator(".comp-trait")).toHaveText("Beach Pop");
  await expect(title.locator(".comp-carry")).toHaveText("Twisted Fate");
  const traitColor = await title.locator(".comp-trait").evaluate(el => getComputedStyle(el).color);
  await expect(title.locator(".comp-carry")).not.toHaveCSS("color", traitColor);
  await expect(button(page, "Custom Title")).toBeVisible();
  for (const mode of ["List View", "Card View with Champion Names"]) {
    await button(page, mode).click();
    for (const style of ["Level 9", "Reroll"]) {
      const badge = page.locator(".comp-playstyle", { hasText: style });
      const sizes = await badge.evaluate(el => [el, el.nextElementSibling].map(n => parseFloat(getComputedStyle(n).fontSize)));
      expect(sizes[0]).toBeGreaterThan(sizes[1]);
    }
  }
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
  await expect(link.locator(".nav-name")).toBeInViewport();
});

test("More opens a mobile directory without invoking search", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 770 });
  await button(page, "More").click();
  const menu = page.getByRole("dialog", { name: "Browse HexCall" });
  await expect(menu.getByRole("link")).toHaveCount(9);
  await expect(menu.getByRole("link", { name: "Saved Comps", exact: true })).toHaveAttribute("href", "#/saved");
  await expect(menu.getByRole("link", { name: "Build Advisor" })).toHaveCount(1);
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
        const row = document.querySelector(".comp-summary");
        const metrics = [...row.querySelectorAll(".comp-metric")];
        if (metrics.length !== 4) failures.push("missing metrics");
        let lastRight = 0;
        for (const metric of metrics) {
          const value = metric.querySelector("strong").getBoundingClientRect();
          const label = metric.querySelector("small").getBoundingClientRect();
          if (!label.width || value.bottom > label.top || Math.min(value.left, label.left) < lastRight) {
            failures.push(metric.className);
          }
          lastRight = Math.max(value.right, label.right);
        }
        for (const team of document.querySelectorAll(".comp-summary")) {
          const title = team.querySelector(".comp-title button").getBoundingClientRect();
          const actions = team.querySelector(".comp-actions").getBoundingClientRect();
          if (title.right > actions.left || actions.right > team.getBoundingClientRect().right) {
            failures.push("crowded actions");
            break;
          }
          const badge = team.querySelector(".comp-category");
          const box = badge.getBoundingClientRect();
          const toggle = team.querySelector(".view-comp").getBoundingClientRect();
          if (box.height < 32 || badge.scrollWidth > badge.clientWidth + 1 ||
              (box.left < toggle.right && box.right > toggle.left && box.top < toggle.bottom && box.bottom > toggle.top)) {
            failures.push("crowded category " + badge.textContent);
            break;
          }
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
  await button(guide, "Units & Items").click();
  await expect(guide.locator(".units-guide")).toBeVisible();
  await button(guide, "Items").click();
  await expect(guide.locator(".ci")).toBeVisible();
  await button(guide, "Traits & Stats").click();
  await button(guide, "Stats").click();
  await expect(guide.getByText("Placement Distribution")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button(page, "Tier S")).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(button(page, "Tier View")).toHaveAttribute("aria-pressed", "true");
});

test("row actions copy a code without expanding, hide persistently and restore a saved comp", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const first = page.locator(".comp-entry").first();
  const name = await first.locator(".comp-title button").innerText();
  const haveCode = await button(first, "Copy Team Code").count();
  await button(first, haveCode ? "Copy Team Code" : "Copy Champion Names").click();
  await expect(button(first, "Copied")).toBeVisible();
  const value = await page.evaluate(() => navigator.clipboard.readText());
  if (haveCode) expect(value).toMatch(/^(02[0-9a-f]{30}TFTSet19|01[0-9a-f]+TFTSet\d+)$/);
  else expect(value).toEqual((await first.locator(".unit-name").allTextContents()).join(", "));
  await expect(first).toHaveAttribute("data-open", "false");
  await button(first, "Save " + name).click();
  await button(first, "Hide " + name).click();
  await expect(first.locator(".comp-title button")).not.toHaveText(name);
  await page.reload();
  await button(page, "Show Hidden (1)").click();
  await expect(first.locator(".comp-title button")).toHaveText(name);
  await button(first, "Unhide " + name).click();
  await expect(button(page, "Show Hidden (1)")).toHaveCount(0);
  await button(page, "Saved 1").click();
  await expect(first.locator(".comp-title button")).toHaveText(name);
});

test("comp categories filter the sample and explain late-game results", async ({ page }) => {
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    const [a, b] = Object.keys(stats.comps);
    stats.comps = {
      [a]: { ...stats.comps[a], levels: [{ level: 10, pct: 1 }], n: 293, win_rate: .6 },
      [b]: { ...stats.comps[b], levels: [{ level: 8, pct: 1 }], n: 600, top4_rate: .56 },
    };
    await route.fulfill({ json: stats });
  });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.reload();
  const rows = page.locator(".comp-entry");
  await button(page, "High Ceiling").click();
  await expect(rows).toHaveCount(1);
  await expect(rows.locator(".board-label .sample-flag")).toHaveAttribute("title", /Small sample/);
  await expect(rows.locator(".comp-category")).toHaveText("High Ceiling");
  await rows.locator(".comp-category").click();
  const guide = page.getByRole("dialog");
  await expect(guide).toContainText("All 293 boards finished at level 10");
  await expect(guide).toContainText("Small sample");
  await expect(guide.locator("meter")).toHaveAttribute("value", "1");
  expect(await guide.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await button(page, "Consistent").click();
  await expect(rows.locator(".comp-category")).toHaveText("Consistent");
  await expect(rows.locator(".board-label .sample-flag")).toHaveCount(0);
  await button(page, "Consistent").click();
  await expect(rows).toHaveCount(2);
  await button(page, "How comp categories work").click();
  await expect(guide).toContainText("How to Read the Rankings");
});

test("switching expanded comps keeps the chosen board below the sticky filters", async ({ page }) => {
  for (const width of [1340, 390]) {
    await page.setViewportSize({ width, height: 820 });
    const entries = page.locator(".comp-entry");
    for (const index of [0, 3]) {
      const entry = entries.nth(index);
      await entry.locator(".comp-title button").click();
      await expect(entry.locator(".quick-start")).toBeVisible();
      await expect(page.locator(".comp-detail")).toHaveCount(1);
      const toolbar = await page.locator(".comp-tools").boundingBox();
      const row = await entry.boundingBox();
      expect(Math.abs(row.y - toolbar.y - toolbar.height - 8)).toBeLessThan(2);
    }
    await entries.nth(3).locator(".comp-title button").click();
    await page.evaluate(() => window.scrollTo(0, 0));
  }
});
