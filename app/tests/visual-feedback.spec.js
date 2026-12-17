import { expect, test } from "@playwright/test";

const button = (scope, name) => scope.getByRole("button", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map(error => error.message)).toEqual([]);
});

test("a phone player can copy, bookmark and undo hiding a team without losing the lineup", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/");
  const row = page.locator(".comp-entry").first();
  const title = row.locator(".comp-title button");
  const name = await title.innerText();
  const note = page.locator(".comp-notice");
  await button(row, "Copy Comp Link").click();
  await expect(note).toContainText("Comp Link Copied");
  await button(row, "Save " + name).click();
  await expect(note).toContainText(name + " Saved");
  await button(row, "Hide " + name).click();
  await expect(title).not.toHaveText(name);
  await expect(note).toContainText(name + " Hidden");
  const bottom = await page.locator(".mobile-nav").boundingBox();
  const box = await note.boundingBox();
  expect(box.y + box.height).toBeLessThan(bottom.y);
  await button(note, "Undo").click();
  await expect(title).toHaveText(name);
  await expect(button(row, "Unsave " + name)).toBeVisible();
  await expect(row).toHaveAttribute("data-open", "false");
  await page.reload();
  await expect(title).toHaveText(name);
  await expect(button(row, "Unsave " + name)).toBeVisible();
});

test("loading placeholders give way to the rankings and reduced motion disables even spinner effects", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  let resume;
  const gate = new Promise(resolve => { resume = resolve; });
  await page.route("**/data/manifest.json", async route => { await gate; await route.continue(); });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const loading = page.locator(".loading-boards");
  await expect(loading).toContainText("Loading Ranked Boards");
  await expect(loading.locator(".loading-lineups")).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator(".site-header .animate-spin")).toHaveCSS("animation-name", "none");
  resume();
  await expect(loading).toHaveCount(0);
  await button(page, "Card View with Champion Names").click();
  const controls = page.locator(".view-controls");
  expect(await controls.evaluate(node => getComputedStyle(node, "::before").transitionDuration)).toBe("0s");
  await page.locator(".comp-title button").first().click();
  const modal = page.getByRole("dialog");
  await expect(modal).toHaveCSS("animation-name", "none");
  await expect(modal.locator(".position-grid")).toBeVisible();
  await button(modal, "Mirror Board").click();
  await expect(button(modal, "Mirror Board")).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(0);
});

test("changing levels preserves board orientation and label preference", async ({ page }) => {
  // Narrow boards intentionally leave out labels and their toggle.
  await page.setViewportSize({ width: 1600, height: 960 });
  await page.goto("/");
  const row = page.locator(".comp-entry").first();
  await row.locator(".comp-title button").click();
  const names = row.getByRole("switch", { name: "Show Names" });
  const mirror = button(row, "Mirror Board");
  await names.click();
  await mirror.click();
  for (const level of [7, 8]) {
    await button(row, "Level " + level).click();
    await expect(row.locator(".position-level")).toHaveText("Level " + level);
    await expect(row.locator(".position-hex:not(.empty)")).toHaveCount(level);
    await expect(names).toHaveAttribute("aria-checked", "false");
    await expect(mirror).toHaveAttribute("aria-pressed", "true");
  }
});

test("Ranked Mode reserves the guide and rows while a phone or laptop waits for data", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hexcall:ranked", "1"));
  let resume;
  const gate = new Promise(resolve => { resume = resolve; });
  await page.route("**/data/manifest.json", async route => { await gate; await route.continue(); });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const rail = page.locator(".sk-reference.rk-side");
  const strip = page.locator(".sk-reference.rk-strip");
  const row = page.locator(".sk-ranked").first();
  await expect(rail).toBeVisible();
  await expect(strip).toBeHidden();
  await expect(rail.locator(".sk-board i")).toHaveCount(28);
  const box = await row.boundingBox();
  expect(box.x + box.width).toBeLessThan((await rail.boundingBox()).x);
  await page.setViewportSize({ width: 320, height: 720 });
  await expect(rail).toBeHidden();
  await expect(strip).toBeVisible();
  const phone = await row.boundingBox();
  expect(phone.width).toBeGreaterThan(270);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  resume();
  const ready = page.locator(".rk-row").first();
  await expect(ready).toBeVisible();
  await expect(page.locator(".sk-reference, .loading-boards")).toHaveCount(0);
  expect((await ready.boundingBox()).width).toBeCloseTo(phone.width, 0);
});

test("inline and full guides reserve Quick Start space and replace the loading status", async ({ page }) => {
  let resume;
  const gate = new Promise(resolve => { resume = resolve; });
  await page.route("**/data/comps/**/*", async route => { await gate; await route.continue(); });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/");
  const row = page.locator(".comp-entry").first();
  await row.locator(".comp-title button").click();
  await expect(row.locator(".sk-detail")).toContainText("Loading Detail");
  await expect(row.locator(".sk-priorities")).toBeVisible();
  await button(row, "Full Build Guide").click();
  const modal = page.getByRole("dialog");
  await expect(modal.locator(".sk-detail")).toContainText("Loading Build Data");
  await expect(modal.locator(".sk-board i")).toHaveCount(28);
  const width = await modal.evaluate(el => el.offsetWidth);
  resume();
  await expect(modal.locator(".quick-start")).toBeVisible();
  await expect(page.locator(".sk-detail")).toHaveCount(0);
  expect(await modal.evaluate(el => el.offsetWidth)).toBe(width);
  await page.keyboard.press("Escape");
  await expect(row.locator(".quick-start")).toBeVisible();
});

for (const [layout, placeholder, result] of [
  ["cards", ".sk-card", ".comp-entry"],
  ["tiers", ".sk-tile", ".tier-tile"],
]) {
  test("loading respects the saved " + layout + " layout until Ranked Mode takes over", async ({ page }) => {
    await page.addInitScript(id => localStorage.setItem("hexcall:comp-layout", id), layout);
    let resume;
    const gate = new Promise(resolve => { resume = resolve; });
    await page.route("**/data/manifest.json", async route => { await gate; await route.continue(); });
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const first = page.locator(placeholder).first();
    await expect(first).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.setViewportSize({ width: 1366, height: 768 });
    const toggle = button(page, "Ranked Mode").first();
    await toggle.click();
    await expect(page.locator(".sk-ranked").first()).toBeVisible();
    await expect(first).toHaveCount(0);
    await toggle.click();
    await expect(first).toBeVisible();
    const width = await first.evaluate(el => el.offsetWidth);
    resume();
    const rendered = page.locator(result).first();
    await expect(rendered).toBeVisible();
    await expect(page.locator(".loading-lineups")).toHaveCount(0);
    expect(await rendered.evaluate(el => el.offsetWidth)).toBe(width);
  });
}
