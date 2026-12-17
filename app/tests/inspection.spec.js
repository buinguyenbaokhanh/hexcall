import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((e) => e.message)).toEqual([]);
});

test("players can scan a whole lineup, pin a portrait and dismiss it without opening the comp", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const row = page.locator(".comp-entry").first();
  const portraits = row.locator(".comp-face");
  const tip = page.locator("#champion-preview");
  const catalog = await (await page.request.get("/data/champion-meta.json")).json();
  const manifest = await (await page.request.get("/data/manifest.json")).json();
  await expect(portraits.first()).toBeVisible();
  for (const portrait of await portraits.all()) {
    const id = await portrait.getAttribute("data-champion-id");
    const unit = catalog[id];
    await portrait.hover({ timeout: 3000 });
    await expect(tip.getByRole("heading")).toHaveText(await portrait.locator(".unit-name").textContent());
    await expect(tip).toContainText("Ranked Results");
    if (unit?.classes) {
      await expect(tip).toContainText(unit.role);
      await expect(tip).toContainText(unit.classes[0] || "No Fixed Class");
    }
    if (unit?.stats_patch === manifest.patch_label && unit?.stats?.Health) {
      await expect(tip.locator(".peek-base dd").first()).toHaveText(String(unit.stats.Health));
      await expect(tip).toContainText("Range " + unit.attack_range);
    }
  }
  await portraits.last().click();
  await expect(page.locator(".champion-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".champion-dialog")).toHaveCount(0);
  await expect(row).toHaveAttribute("data-open", "false");
  await expect(tip).toHaveCount(0);
  await portraits.first().hover();
  await expect(tip).toBeVisible();
  await page.mouse.move(4, 4);
  await expect(tip).toHaveCount(0);
});

test("keyboard inspection follows the arrows and restores focus after Escape", async ({ page }) => {
  await page.goto("/");
  const row = page.locator(".comp-entry").first();
  const portraits = row.locator(".comp-face");
  await row.locator(".comp-title button").focus();
  await page.keyboard.press("Tab");
  await expect(portraits.first()).toBeFocused();
  await expect(portraits.first()).toHaveAttribute("aria-describedby", "champion-preview");
  await page.keyboard.press("ArrowRight");
  await expect(portraits.nth(1)).toBeFocused();
  await expect(page.locator(".champion-preview h3")).toHaveText(await portraits.nth(1).locator(".unit-name").textContent());
  await page.keyboard.press("Enter");
  await expect(page.locator(".champion-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(portraits.nth(1)).toBeFocused();
  await expect(page.locator(".peek-card")).toHaveCount(0);
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".champion-preview")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".peek-card")).toHaveCount(0);
});

test("a build guide stays open under a champion preview and a pinned card", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", {name: "Card View with Champion Names"}).click();
  await page.locator(".comp-title button").first().click();
  const guide = page.locator(".hc-dialog");
  const portrait = guide.locator(".champion-trigger").first();
  await portrait.hover();
  await expect(guide.locator(".champion-preview")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(guide.locator(".champion-preview")).toHaveCount(0);
  await portrait.click();
  await expect(page.locator(".champion-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(guide).toBeVisible();
  await expect(page.locator(".peek-card")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(guide).toHaveCount(0);
});

test("champion search combines role and class and hides base stats for an outdated patch", async ({ page }) => {
  await page.route("**/data/champion-meta.json*", async (route) => {
    const catalog = await (await route.fetch()).json();
    const first = Object.values(catalog)[0];
    Object.assign(first, { name: "Demo", role: "Magic Caster", role_group: "Caster",
      traits: ["Band", "Choreographer"], classes: ["Choreographer"], stats: { Health: 500 },
      stats_patch: "old", attack_range: 3 });
    await route.fulfill({ json: catalog });
  });
  await page.goto("/#/champions");
  await page.getByPlaceholder("Name, Trait, Class or Role").fill("choreographer caster demo");
  const portraits = page.locator(".db-champion .champion-trigger");
  await expect(portraits).toHaveCount(1);
  await portraits.first().click();
  const panel = page.locator(".champion-dialog");
  await expect(panel).toContainText("Choreographer");
  await expect(panel).toContainText("Magic Caster");
  await expect(panel).toContainText("Band");
  await expect(panel).not.toContainText("Base Stats");
  await expect(panel).toContainText("Ranked Results");
  await panel.getByRole("button", { name: "Close Champion Stats" }).click();
  await expect(page.locator(".row-toggle[aria-expanded=true]")).toHaveCount(0);
});

test.describe("touch screens", () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 700 } });
  test("tap a champion to see stats and jump to the matching champion listing", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", {name: "Card View with Champion Names"}).tap();
    await expect(page.locator(".inspect-hint .with-touch")).toHaveText(/Tap a champion for class and stats.*Tap an item for its recipe/);
    const first = page.locator(".comp-face").first();
    const name = await first.locator(".unit-name").innerText();
    await first.tap();
    const dialog = page.locator(".champion-dialog");
    await expect(dialog.getByRole("heading")).toHaveText(name);
    await expect(page.locator(".hc-dialog, .champion-preview")).toHaveCount(0);
    const bounds = await dialog.boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(360);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(700);
    await dialog.getByRole("button", { name: "View in Champions" }).tap();
    await expect(page.locator(".champions-page input").first()).toHaveValue(name);
    await expect(page.locator(".peek-card")).toHaveCount(0);
  });
});

test("the champion sample expands in place with the same scope on hover and after pinning", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const face = page.locator(".comp-face").first();
  const toggle = page.locator(".peek-evidence button");
  const info = page.locator("#peek-sample");
  await face.hover();
  await expect(info).toBeHidden();
  await expect(page.locator(".peek-ranks")).toContainText("Win Rate");
  await toggle.click();
  await expect(info).toBeVisible();
  await expect(info).toContainText("final boards across all comps");
  await toggle.click();
  await expect(info).toBeHidden();
  await face.click();
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(info).toContainText("final boards across all comps");
  await expect(info).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".peek-card")).toHaveCount(0);
});

test("scrolling expanded item results keeps an unpinned champion open", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 720 });
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    for (const comp of Object.values(stats.comps)) {
      comp.item_uses = {};
      for (const unit of comp.board) unit.items = ["shield"];
    }
    stats.item_names.shield = "Shield";
    const items = Array.from({ length: 24 }, (_, i) => {
      const id = "other" + i;
      stats.item_names[id] = "Other " + i;
      return { id, n: 100, win_rate: .12 };
    });
    stats.pairings = { items: { shield: { items } } };
    await route.fulfill({ json: stats });
  });
  await page.goto("/");
  await page.locator(".comp-face").first().hover();
  const card = page.locator(".champion-preview");
  await card.locator(".peek-choice").first().hover();
  await page.locator(".pair-toggle").click();
  const results = page.locator(".hc-tooltip [role=tooltip]");
  await results.evaluate(el => new Promise(resolve => {
    el.scrollTop = 80;
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
  await expect(results).toHaveJSProperty("scrollTop", 80);
  await expect(card).toBeVisible();
  await expect(page.locator(".champion-dialog")).toHaveCount(0);
});
