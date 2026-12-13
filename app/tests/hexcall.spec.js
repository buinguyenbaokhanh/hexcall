import { expect, test } from "@playwright/test";

// Exercise the published sample directly. It changes every crawl, so derive
// comp names and recipe choices from the UI rather than pinning a TFT set.
const button = (root, name) => root.getByRole("button", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.route("https://**", (route) => route.abort());
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((error) => error.message)).toEqual([]);
});

test("a failed request can be retried and a failed refresh keeps the last sample", async ({ page }) => {
  let offline = true;
  await page.route("**/data/manifest.json", (route) =>
    offline ? route.fulfill({ status: 503 }) : route.continue());
  await page.goto("/");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Ranked data is unavailable");
  offline = false;
  await button(alert, "Retry").click();
  const first = page.locator(".comp-title button").first();
  const name = await first.innerText();
  offline = true;
  await button(page, "Refresh data").click();
  await expect(alert).toContainText("previous sample");
  await expect(first).toHaveText(name);
});

test("bookmarks persist and a saved comp opens its board and full guide", async ({ page }) => {
  await page.goto("/");
  const name = await page.locator(".comp-title button").first().innerText();
  await button(page, "Save " + name).first().click();
  await page.reload();
  await button(page, "Saved 1").click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await button(page, "View build for " + name).click();
  await expect(page.getByRole("region", { name: "Recommended Positioning" })).toBeVisible();
  await button(page, "Full build guide").click();
  const dialog = page.getByRole("dialog", { name, exact: true });
  await expect(dialog.getByRole("region", { name: "Recommended Positioning" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await button(page, "Unsave " + name).click();
  await expect(page.getByText("No saved comps in this sample")).toBeVisible();
});

test("compare two distinct comps and open one of their guides", async ({ page }) => {
  await page.goto("/#/comps");
  await button(page, "Compare").click();
  const choices = page.getByRole("button", { name: /^Select .+ for comparison$/ });
  await choices.nth(0).click();
  await expect(button(page, "Compare (1/2)")).toBeDisabled();
  await choices.nth(1).click();
  await button(page, "Compare (2/2)").click();
  const comparison = page.getByRole("dialog", { name: "Compare comps" });
  await expect(comparison.getByRole("columnheader")).toHaveCount(3);
  await button(comparison, "View build").first().click();
  await expect(page.getByRole("dialog").getByRole("region", { name: "Recommended Positioning" })).toBeVisible();
});

test("keyboard search deep-links to a ranked comp and filters can be cleared", async ({ page }) => {
  await page.goto("/");
  const name = await page.locator(".comp-title button").first().innerText();
  await page.keyboard.press("Control+k");
  const search = page.getByRole("searchbox", { name: "Search pages and game data" });
  await search.fill(name);
  await search.press("Enter");
  const query = page.getByLabel("Search comps, champions or traits");
  await expect(query).toHaveValue(name);
  await page.reload();
  await expect(query).toHaveValue(name);
  await expect(page.locator(".comp-title button").first()).toHaveText(name);
  await query.fill("no such comp 98765");
  await expect(page.getByText("No matching comps")).toBeVisible();
  await button(page, "Clear filters").click();
  await expect(query).toHaveValue("");
  await expect(page.getByRole("article").first()).toBeVisible();
});

test("the advisor keeps a draft across reloads and resets it", async ({ page }) => {
  await page.goto("/#/advisor");
  await page.getByRole("button", { name: /^Choose .+ for 2-1$/ }).first().click();
  const stages = page.getByRole("heading", { name: /Your augments/ });
  await expect(stages).toContainText("1 / 3");
  await page.reload();
  await expect(stages).toContainText("1 / 3");
  await expect(page.getByRole("button", { name: /^View build for / }).first()).toBeVisible();
  await button(page, "Reset").click();
  await expect(stages).toContainText("0 / 3");
});

test("the planner can complete a recipe, consume its parts and undo", async ({ page }) => {
  await page.goto("/#/planner");
  await page.locator(".ip-row").first().click();
  await button(page, "Add both components").click();
  const inventory = page.getByRole("heading", { name: /Your components/ });
  await expect(inventory).toContainText("2");
  await button(page, "Use components").click();
  await expect(inventory).toContainText("0");
  await button(page, "Undo").click();
  await expect(inventory).toContainText("2");
  await button(page, "Clear").click();
  await expect(inventory).toContainText("0");
});

test("the local journal recalculates results and confirms deletion", async ({ page }) => {
  await page.goto("/#/review");
  await page.getByRole("button", { name: /^Choose / }).first().click();
  await page.getByRole("radio", { name: "2nd" }).check();
  await button(page, "Add match").click();
  const metrics = page.locator(".journal-summary dd");
  await expect(metrics).toHaveText(["1", "2.00", "100%", "0"]);
  await page.reload();
  await button(page, "By comp").click();
  await expect(page.locator(".journal-groups")).toContainText("2.00");
  await button(page, "Clear all").click();
  await button(page.getByRole("dialog"), "Cancel").click();
  await expect(metrics).toHaveText(["1", "2.00", "100%", "0"]);
  await button(page, "Clear all").click();
  await button(page, "Delete all matches").click();
  await expect(metrics).toHaveText(["0", "—", "—", "0"]);
});

test("all nine pages fit a narrow phone without horizontal page scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const pages = {
    comps: ".comp-entry", advisor: ".advisor-stage", planner: ".ip-row",
    champions: ".roster-toolbar", items: 'input[placeholder="Search items"]',
    traits: 'input[placeholder="Search traits"]', augments: ".aug-library",
    trends: ".trends, .feed-message", review: ".journal-form",
  };
  for (const [route, selector] of Object.entries(pages)) {
    await page.goto("/#/" + route);
    await expect(page.locator("main").locator(selector).first()).toBeVisible();
    const overflow = await page.evaluate(async () => {
      await document.fonts.ready;
      return document.documentElement.scrollWidth - window.innerWidth;
    });
    expect(overflow, route).toBeLessThanOrEqual(0);
  }
});

test("the team code stays accessible when clipboard permission is denied", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async () => { throw new Error("Permission denied"); } },
    });
  });
  await page.goto("/");
  await page.locator(".comp-title button").first().click();
  const detail = page.locator(".comp-detail");
  await button(detail, "Full build guide").click();
  const guide = page.getByRole("dialog");
  await button(guide, "Copy team code").click();
  const manual = page.getByRole("dialog", { name: "Copy team code", exact: true });
  const code = manual.getByLabel("Team code", { exact: true });
  await expect(code).toHaveValue(/\S{5,}/);
  await page.keyboard.press("Escape");
  await expect(manual).toHaveCount(0);
  await expect(guide).toBeVisible();
});
