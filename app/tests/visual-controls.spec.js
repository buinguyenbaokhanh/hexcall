import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#/comps");
  await page.locator(".comp-actions").first().waitFor();
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map(e => e.message)).toEqual([]);
});

test("action hints follow the keyboard and stay in the viewport at the right edge", async ({ page }) => {
  const row = page.locator(".comp-entry").first();
  const copy = row.getByRole("button", { name: "Copy Comp Link" });
  await copy.hover();
  const hint = page.locator(".action-hint");
  await expect(hint).toHaveText("Copy Comp Link");
  await page.mouse.move(0, 0);
  await expect(hint).toHaveCount(0);
  const save = row.locator(".icon-btn[aria-pressed]");
  await save.focus();
  await page.keyboard.press("Tab");
  await expect(row.locator(".comp-category")).toBeFocused();
  await page.keyboard.press("Tab");
  const view = row.locator(".view-comp");
  await expect(view).toBeFocused();
  await expect(hint).toHaveText(await view.getAttribute("aria-label"));
  await expect(hint).toBeInViewport({ ratio: 1 });
  expect(await view.getAttribute("aria-describedby")).toBe(await hint.getAttribute("id"));
  await page.keyboard.press("Escape");
  await expect(hint).toHaveCount(0);
  await expect(view).toBeFocused();
  await expect(row).toHaveAttribute("data-open", "false");
});

test("selected filters and comparison rows share the selected background and outline", async ({ page }) => {
  const toolbar = page.locator(".tier-group");
  const s = toolbar.getByRole("button", { name: "Tier S" });
  await s.click();
  await expect(s).toHaveAttribute("aria-pressed", "true");
  await expect(s).not.toHaveCSS("box-shadow", "none");
  await toolbar.getByRole("button", { name: "All Tiers" }).click();
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  const first = page.locator(".comp-entry").first();
  await first.locator(".comp-check").click();
  await expect(first).toHaveAttribute("data-selected", "true");
  const active = toolbar.getByRole("button", { name: "All Tiers" });
  const { fill, ring } = await active.evaluate(e => ({
    fill: getComputedStyle(e).backgroundColor, ring: getComputedStyle(e).boxShadow,
  }));
  await expect(first).toHaveCSS("background-color", fill);
  expect(ring).toContain(await first.evaluate(e => getComputedStyle(e).borderTopColor));
});

test("controls leave the four stat baselines aligned on cards, laptops and phones", async ({ page }) => {
  for (const width of [320, 370, 390, 900, 1140, 1366, 1440, 1920]) {
    await page.setViewportSize({ width, height: 844 });
    for (const name of ["Card View with Champion Names", "List View"]) {
      await page.getByRole("button", { name, exact: true }).click();
      const results = await page.locator(".comp-summary").first().evaluate(row => {
        const controls = [...row.querySelectorAll(".comp-actions .icon-btn")].map(b => b.getBoundingClientRect());
        const title = row.querySelector(".comp-title");
        const tops = selector => new Set([...row.querySelectorAll(selector)].map(b => Math.round(b.getBoundingClientRect().top))).size;
        return {
          size: Math.min(...controls.map(b => Math.min(b.width, b.height))),
          titleFits: title.scrollWidth <= title.clientWidth + 1,
          figures: tops(".comp-metric strong"), labels: tops(".comp-metric small"),
          overlap: controls.some((a, i) => controls.slice(i + 1).some(b =>
            Math.min(a.right, b.right) > Math.max(a.left, b.left) + .1 &&
            Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + .1)),
        };
      });
      expect(results.size, width + " " + name).toBeGreaterThanOrEqual(width <= 900 ? 40 : 36);
      expect(results).toMatchObject({ titleFits: true, figures: 1, labels: 1, overlap: false });
    }
  }
});

test.describe("mobile shortcuts", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("ranked actions stay immediately above the tabs as the player browses", async ({ page }) => {
    await page.locator(".ranked-toggle").tap();
    await page.locator(".rk-row .rk-pin").first().tap();
    const bar = page.locator(".rk-shortcuts");
    const tabs = page.locator(".mobile-nav").first();
    const target = page.locator(".rk-title strong");
    const name = await target.innerText();
    for (const width of [320, 390, 640]) {
      await page.setViewportSize({ width, height: 740 });
      await page.evaluate(() => window.scrollBy(0, 680));
      const box = await bar.boundingBox();
      expect(Math.abs(box.y + box.height - (await tabs.boundingBox()).y)).toBeLessThan(1);
      expect(await bar.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      await expect(target).toBeInViewport();
      await expect(target).toHaveText(name);
      for (const action of await bar.locator("button").all()) {
        expect((await action.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
    }
    await bar.getByRole("button", { name: /Components/ }).tap();
    const modal = page.getByRole("dialog");
    await modal.getByRole("button", { name: "Add Recurve Bow" }).tap();
    await modal.getByRole("button", { name: "Close", exact: true }).tap();
    await expect(bar.locator(".rk-actions b")).toHaveText("1");
    await tabs.getByRole("link", { name: "Build Advisor" }).tap();
    await expect(page.locator(".ip-inventory")).toBeVisible();
    await expect(bar).toBeInViewport({ ratio: 1 });
    await expect(target).toHaveText(name);
    await page.locator(".ranked-toggle").tap();
    await expect(bar).toHaveCount(0);
    await expect(tabs).toBeInViewport({ ratio: 1 });
  });
});
