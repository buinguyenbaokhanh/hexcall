import { expect, test } from "@playwright/test";

const button = (page, name) => page.getByRole("button", { name, exact: true });
const choices = page => page.getByRole("region", { name: "Get Started", exact: true });
const start = (page, name) => choices(page).getByRole("link", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map(error => error.message)).toEqual([]);
});

test("the item shortcut waits for recipes and keeps the player's components on return", async ({ page }) => {
  let release;
  const ready = new Promise(resolve => { release = resolve; });
  await page.route("**/data/item-meta.json*", async route => {
    await ready;
    await route.continue();
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await start(page, "I Have Items").press("Enter");
  await expect(page.getByText("Loading Recipes…")).toBeVisible();
  release();
  const first = page.locator(".ip-grid button").first();
  await expect(first).toBeFocused();
  await expect(page).toHaveURL(/#\/advisor$/);
  await expect(first).toBeInViewport();
  for (let i = 0; i < 2; i++) await button(page, "Add Tear Of The Goddess").click();
  await expect(page.locator(".ip-detail-name h3")).toHaveText("Blue Buff");
  await page.goBack();
  await button(page, "Get Started").click();
  await start(page, "I Have Items").click();
  await expect(button(page, "Remove Tear Of The Goddess")).toContainText("× 2");
});

test("a phone user can add a champion directly and see pivot directions", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/#/comps");
  await expect(choices(page)).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await button(page, "Dismiss Get Started").click();
  await expect(button(page, "Get Started")).toBeFocused();
  await button(page, "Get Started").press("Enter");
  await expect(start(page, "I Have Items")).toBeFocused();
  await start(page, "I Have Champions").click();
  const owned = page.getByRole("combobox", { name: "Owned", exact: true });
  await expect(owned).toBeFocused();
  await expect(page).toHaveURL(/#\/advisor\?mode=pivot$/);
  await expect(owned).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("listbox", { name: "Owned" }).getByRole("option").first()).toBeVisible();
  await owned.press("Enter");
  await expect(page.getByRole("button", { name: /^Remove .+ from Owned$/ })).toBeVisible();
  await expect(page.locator(".pv-choice").first()).toBeVisible();
  await page.goBack();
  await expect(button(page, "Get Started")).toBeVisible();
  await expect(choices(page)).toHaveCount(0);
});

test("exploring the meta keeps the current filters and remembers the choice", async ({ page }) => {
  await page.goto("/#/comps");
  await button(page, "Tier A").click();
  await button(page, "Explore the Meta").click();
  const all = page.getByRole("button", { name: /^All Comps/ });
  await expect(all).toBeFocused();
  await expect(all).toBeInViewport();
  await expect(button(page, "Tier A")).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/#\/comps$/);
  await page.reload();
  await expect(button(page, "Get Started")).toBeVisible();
  await expect(choices(page)).toHaveCount(0);
  await button(page, "Get Started").click();
  await button(page, "Dismiss Get Started").click();
  await page.reload();
  await expect(button(page, "Get Started")).toBeVisible();
  await expect(choices(page)).toHaveCount(0);
});

test("dismissal works for this tab even when browser storage is blocked", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "localStorage", {
    get() { throw new DOMException("Storage blocked", "SecurityError"); },
  }));
  await page.goto("/");
  await button(page, "Dismiss Get Started").click();
  await page.getByRole("link", { name: "Build Advisor", exact: true }).click();
  await expect(page).toHaveURL(/#\/advisor$/);
  await page.goBack();
  await expect(button(page, "Get Started")).toBeVisible();
  await expect(choices(page)).toHaveCount(0);
  await button(page, "Get Started").click();
  await expect(choices(page)).toBeVisible();
});

test("linked searches, saved comps and ranked mode bypass the introduction", async ({ page }) => {
  await page.goto("/#/comps?q=Ahri");
  await expect(page.getByLabel("Filter Current Comps", { exact: true })).toHaveValue("Ahri");
  await expect(choices(page)).toHaveCount(0);
  await page.goto("/#/saved");
  await expect(page.getByRole("heading", { name: "Saved Comps", exact: true })).toBeVisible();
  await expect(choices(page)).toHaveCount(0);
  await page.goto("/#/comps");
  await button(page.locator(".site-header"), "Ranked Mode").click();
  await expect(page.getByRole("complementary", { name: "Ranked Mode" })).toBeVisible();
  await expect(choices(page)).toHaveCount(0);
});
