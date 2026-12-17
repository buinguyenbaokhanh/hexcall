import { test, expect } from "@playwright/test";

const button = (page, name) => page.getByRole("button", { name, exact: true });
const selectedRecipe = page => page.locator('.ip-row[aria-expanded="true"]');
const itemFit = page => page.locator(".advisor-board[data-featured] .ad-equipped").first();

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  await page.goto("/#/advisor");
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map(e => e.message)).toEqual([]);
});

test("the first screen gives the same build, item holder and results as the detailed picks", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const card = page.getByRole("region", { name: "Recommended Build" });
  await button(page, "Add B.F. Sword").click();
  await expect(card).toHaveCount(0);
  for (const part of ["Recurve Bow", "Sparring Gloves"]) await button(page, "Add " + part).click();
  const featured = page.locator(".advisor-board[data-featured]");
  const name = (await featured.locator(".advisor-open strong").innerText()).trim();
  await expect(card.locator(".rb-comp strong")).toHaveText(name);
  await expect(card.locator(".rb-results b").first()).toHaveText(await featured.locator(".advisor-stat strong").innerText());
  await expect(card.locator(".rb-results b").nth(1)).toHaveText(await featured.locator(".advisor-open small b").first().innerText());
  await expect(card.locator(".rb-spare")).toContainText(await selectedRecipe(page).locator("small").innerText());
  await expect(card.locator(".rb-pair")).toContainText(await itemFit(page).locator("b").innerText());
  await expect(button(card, "Why This Pick")).toHaveAttribute("aria-pressed", "true");
  await expect(card.locator(".coach-answer")).toBeInViewport({ ratio: 1 });
  await button(card, "View Build").click();
  await expect(page.getByRole("dialog")).toContainText(name);
});

test.describe("touch advisor", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("tapping the artwork and previewing another recipe never spends components", async ({ page }) => {
    const card = page.locator(".recommended-build");
    for (const part of ["B.F. Sword", "Recurve Bow", "Sparring Gloves"])
      await button(page, "Add " + part).locator(".item-hover").tap();
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await expect(card.locator(".rb-results")).toBeInViewport({ ratio: 1 });
    const compare = button(card, "Compare Alternatives");
    await expect(compare).toBeInViewport({ ratio: 1 });
    await compare.tap();
    const recipe = card.locator(".rb-option").filter({ hasText: "Preview" }).first();
    await expect(recipe).toBeInViewport({ ratio: 1 });
    const preview = await recipe.innerText();
    const [item, holder] = (await recipe.locator("strong").innerText()).split(" → ");
    await recipe.tap();
    await expect(compare).toHaveAttribute("aria-expanded", "false");
    await expect(card.locator(".rb-pair strong")).toHaveText([item, holder]);
    await expect(card.locator(".rb-pair")).toBeInViewport({ ratio: 1 });
    await expect(selectedRecipe(page)).toHaveAccessibleName(item);
    expect(preview).toContain(await selectedRecipe(page).locator("small").innerText());
    await expect(page.locator(".ip-header h2 span")).toHaveText("3");
    await expect(page.locator(".ip-built")).toHaveCount(0);
  });
});

test("a single component suggests pairs, then each possible craft drives the same comp results", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await button(page, "Add B.F. Sword").click();
  await expect(page.locator(".ip-tip")).toContainText("second component");
  await expect(page.locator(".advisor-results")).toHaveCount(0);
  await expect(page.locator(".ip-row").first()).toContainText("Needs");
  await button(page, "Add Recurve Bow").click();
  await button(page, "Add Sparring Gloves").click();
  const choices = page.locator(".ip-row");
  await expect(choices).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    const row = choices.nth(i);
    if (i) await row.click();
    const name = await row.getAttribute("aria-label");
    await expect(selectedRecipe(page)).toHaveAccessibleName(name);
    await expect(page.locator(".ip-detail-name h3")).toHaveText(name);
    await expect(page.locator(".ip-outcome b")).toHaveText(await row.locator("small").innerText());
    await expect(itemFit(page)).toContainText("Craft " + name + " for");
    const shortcut = page.locator(".ip-jump");
    await expect(shortcut).toContainText(name);
    await expect(shortcut).toContainText(await itemFit(page).locator("b").innerText());
    if (!i) {
      await shortcut.click();
      await expect(page.locator(".ip-detail-name")).toBeInViewport();
    }
  }
  const comp = await page.locator(".advisor-board[data-featured] .advisor-open").getAttribute("aria-label");
  const target = comp.replace(/^View Build for /, "");
  const compare = page.getByLabel("Compare For", { exact: true });
  await compare.selectOption({ label: target });
  await expect(page.locator(".ip-target-note")).toBeVisible();
  await expect(page.locator(".advisor-board")).toHaveCount(1);
  await expect(button(page, comp)).toBeVisible();
  const focused = await selectedRecipe(page).getAttribute("aria-label");
  await expect(itemFit(page)).toContainText("Craft " + focused + " for");
  await button(page, "Use Components").click();
  await expect(itemFit(page)).toContainText("Equip " + focused + " for");
  await expect(page.locator(".rb-pair small").first()).toHaveText("Equip");
  await expect(page.locator(".rb-comp strong")).toHaveText(target);
  await expect(page.locator(".ip-header h2")).toContainText("1");
  await page.reload();
  await expect(compare.locator("option:checked")).toHaveText(target);
  await expect(itemFit(page)).toContainText("Equip " + focused + " for");
  await button(page, "Undo").click();
  await expect(page.locator(".ip-header h2")).toContainText("3");
  await expect(itemFit(page)).toContainText("Craft " + focused + " for");
  await expect(page.locator(".rb-pair small").first()).toHaveText("Craft");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("adding an existing item keeps loose components and makes it available in the board editor", async ({ page }) => {
  await button(page, "Add Recurve Bow").click();
  await page.getByRole("searchbox", { name: "Search Recipes" }).fill("Blue Buff");
  await button(page, "Add Built Blue Buff").click();
  await expect(itemFit(page)).toContainText("Equip Blue Buff for");
  await expect(page.locator(".ip-header h2")).toContainText("1");
  await button(page, "Your Board").click();
  await expect(button(page, "Remove Blue Buff from Items")).toBeVisible();
  await expect(button(page, "Remove Recurve Bow from Items")).toBeVisible();
  await button(page, "Undo").click();
  await expect(button(page, "Remove Blue Buff from Items")).toHaveCount(0);
  await expect(button(page, "Remove Recurve Bow from Items")).toBeVisible();
});

test("a manual recipe survives crafting, Undo, and reopening the holder in the guide", async ({ page }) => {
  for (const part of ["B.F. Sword", "Recurve Bow", "Sparring Gloves"]) await button(page, "Add " + part).click();
  const pick = page.locator(".ip-row").nth(1);
  const name = await pick.getAttribute("aria-label");
  await pick.click();
  const match = page.locator(".advisor-board[data-featured] .advisor-open");
  const comp = await match.getAttribute("aria-label");
  const holder = await itemFit(page).locator("b").innerText();
  await button(page, "Use Components").click();
  await expect(match).toHaveAccessibleName(comp);
  await page.reload();
  await button(page, "Undo").click();
  await expect(selectedRecipe(page)).toHaveAccessibleName(name);
  await expect(match).toHaveAccessibleName(comp);
  await expect(itemFit(page)).toContainText("Craft " + name + " for " + holder);
  await itemFit(page).click();
  const guide = page.getByRole("dialog");
  await expect(guide.locator(".ci-title h3")).toHaveText(name);
  await expect(guide.locator(".ci-row[aria-current=true]")).toContainText(holder);
  await page.goBack();
  await expect(selectedRecipe(page)).toHaveAccessibleName(name);
});

test("finished items give the same result in either input order", async ({ page }) => {
  const built = async name => {
    await page.getByRole("searchbox", { name: "Search Recipes" }).fill(name);
    await button(page, "Add Built " + name).click();
  };
  const summary = async () => {
    const best = page.locator(".advisor-board[data-featured]");
    await expect(best).toBeVisible();
    // Compare the recommendation and its evidence. A loading icon can
    // asynchronously switch to a single-letter fallback.
    const gear = best.locator(".ad-equipped > span:has(b), .ad-equipped > small");
    await expect(gear.first()).toBeVisible();
    return [await best.locator(".advisor-open").getAttribute("aria-label"),
      ...await gear.allTextContents()];
  };
  await built("Sunfire Cape");
  await built("Dragon's Claw");
  const original = await summary();
  await button(page, "Clear").click();
  await built("Dragon's Claw");
  await built("Sunfire Cape");
  expect(await summary()).toEqual(original);
});
