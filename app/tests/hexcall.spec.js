import { expect, test } from "@playwright/test";

// Use the published rankings and recipes. Augment descriptions and team
// codes are optional, so exercise their absence and presence on every crawl.
const button = (root, name) => root.getByRole("button", { name, exact: true });
const augmentUrl = "**/data/augment-meta.json*";
const augments = {
  income: { name: "Test Income", rarity: "Silver", description: "Gain 4 gold." },
  shield: { name: "Test Shield", rarity: "Gold", description: "Gain a shield." },
};

async function openCompWithCode(page, teamCode) {
  const response = await page.request.get("/data/manifest.json");
  const manifest = await response.json();
  const slice = manifest.default_slice || manifest.slices[0].id;
  await page.route(`**/data/${slice}.json*`, async (route) => {
    const ranked = await route.fetch();
    const stats = await ranked.json();
    for (const comp of Object.values(stats.comps)) comp.lineup_code = comp.team_code = teamCode;
    await route.fulfill({ json: stats });
  });
  await page.goto("/");
  await page.locator(".comp-title button").first().click();
}

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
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
  await button(page, "Refresh Data").click();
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
  await button(page, "View Build for " + name).click();
  await expect(page.getByRole("region", { name: /^(Recommended Positioning|Sample Lineup)$/ })).toBeVisible();
  await button(page, "Full Build Guide").click();
  const dialog = page.getByRole("dialog", { name, exact: true });
  await expect(dialog.getByRole("region", { name: /^(Recommended Positioning|Sample Lineup)$/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await button(page, "Unsave " + name).click();
  await expect(page.getByText("No Saved Comps in This Sample")).toBeVisible();
});

test("compare two distinct comps and open one of their guides", async ({ page }) => {
  await page.goto("/#/comps");
  await button(page, "Compare").click();
  const choices = page.getByRole("button", { name: /^Select .+ for comparison$/ });
  await choices.nth(0).click();
  await expect(button(page, "Compare (1/2)")).toBeDisabled();
  await choices.nth(1).click();
  await button(page, "Compare (2/2)").click();
  const comparison = page.getByRole("dialog", { name: "Compare Comps" });
  await expect(comparison.getByRole("columnheader")).toHaveCount(3);
  await button(comparison, "View Build").first().click();
  await expect(page.getByRole("dialog").getByRole("region", { name: /^(Recommended Positioning|Sample Lineup)$/ })).toBeVisible();
});

test("Search Team Comps deep-links to the filtered rankings and filters can be cleared", async ({ page }) => {
  await page.goto("/");
  const name = await page.locator(".comp-title button").first().innerText();
  await page.keyboard.press("Control+k");
  const search = page.getByRole("searchbox", { name: "Search Pages and Game Data" });
  await search.fill(name);
  await button(page, "Search Team Comps").click();
  const query = page.getByLabel("Search Comps, Champions, Traits or Items");
  await expect(query).toHaveValue(name);
  await page.reload();
  await expect(query).toHaveValue(name);
  await expect(page.locator(".comp-title button").first()).toHaveText(name);
  await query.fill("no such comp 98765");
  await expect(page.getByText("No Matching Comps")).toBeVisible();
  await button(page, "Clear Filters").click();
  await expect(query).toHaveValue("");
  await expect(page.getByRole("article").first()).toBeVisible();
});

test("the advisor keeps a draft across reloads and resets it", async ({ page }) => {
  await page.route(augmentUrl, (route) => route.fulfill({ json: augments }));
  await page.goto("/#/advisor");
  await button(page, "Your Augments").click();
  await button(page, "Choose Test Income for 2-1").click();
  const stages = page.getByRole("heading", { name: /Your Augments/ });
  await expect(stages).toContainText("1 / 3");
  await page.reload();
  await button(page, "Your Augments").click();
  await expect(stages).toContainText("1 / 3");
  await expect(button(page, "Stage 2-1, Test Income")).toBeVisible();
  await expect(page.getByRole("button", { name: /^View Build for / }).first()).toBeVisible();
  await button(page, "Reset").click();
  await expect(stages).toContainText("0 / 3");
});

test("an empty augment catalogue still lets players find builds by carry", async ({ page }) => {
  await page.route(augmentUrl, (route) => route.fulfill({ json: {} }));
  await page.goto("/#/augments");
  await expect(page.getByRole("heading", { name: "Augment Catalogue Unavailable" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.getByRole("main").getByRole("link", { name: "Build Advisor" }).click();
  const carry = page.getByRole("combobox", { name: "Carry", exact: true });
  const [name] = await carry.selectOption({ index: 1 });
  const results = page.getByRole("region", { name: "Comp Suggestions" });
  const build = results.getByRole("button", { name: /^View Build for / }).first();
  await expect(build.getByRole("img", { name, exact: true })).toBeVisible();
  await build.click();
  const guide = page.getByRole("dialog");
  await expect(guide.getByRole("region", { name: /^(Recommended Positioning|Sample Lineup)$/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await button(page, "Reset").click();
  await expect(carry).toHaveValue("");
});

test("a failed augment catalogue can be retried and searched by effect", async ({ page }) => {
  await page.route(augmentUrl, (route) => route.fulfill({ json: augments }));
  await page.route(augmentUrl, (route) => route.fulfill({ status: 503 }), { times: 1 });
  await page.goto("/#/augments");
  await expect(page.getByRole("alert")).toContainText("Some reference data");
  await button(page, "Try Again").click();
  const library = page.getByRole("region", { name: "Augment Catalogue" });
  await expect(library.getByText("Test Shield")).toBeVisible();
  await library.getByLabel("Search Augments").fill("4 gold");
  await expect(library.getByRole("status")).toHaveText("1 Augment");
  await expect(library.getByText("Test Income")).toBeVisible();
  await expect(library.getByText("Test Shield")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("unrated augments keep their effect variants in the catalogue and advisor", async ({ page }) => {
  const variants = {
    first: { name: "Test Income", description: "Gain 4 gold." },
    second: { name: "Test Income", description: "Gain 6 gold." },
    distinct: { name: "TEST Income", description: "Gain 12 gold." },
  };
  await page.route(augmentUrl, (route) => route.fulfill({ json: variants }));
  const rarity = page.getByRole("group", { name: "Filter by Rarity" });
  await page.goto("/#/augments");
  await page.getByText("Test Income", { exact: true }).click();
  await expect(page.getByText("TEST Income", { exact: true })).toBeVisible();
  await expect(rarity).toHaveCount(0);
  const detail = page.locator("details[open] .aug-detail");
  await expect(detail).toContainText("Gain 4 gold.");
  await expect(detail).toContainText("Gain 6 gold.");
  await expect(detail).not.toContainText("Gain 12 gold.");

  await page.goto("/#/advisor");
  await button(page, "Your Augments").click();
  await button(page, "Effect of Test Income").click();
  await expect(button(page, "Choose TEST Income for 2-1")).toBeVisible();
  await expect(rarity).toHaveCount(0);
  const effect = page.locator(".advisor-effect");
  await expect(effect).toContainText("2 Effect Variants");
  await expect(effect).toContainText("Gain 4 gold.");
  await expect(effect).toContainText("Gain 6 gold.");
});

test("the planner can retry missing recipes, consume their parts and undo", async ({ page }) => {
  await page.route("**/data/item-meta.json*", (route) => route.fulfill({ json: {} }), { times: 1 });
  await page.goto("/#/planner");
  await expect(page.getByRole("status").filter({ hasText: "Recipes are unavailable" })).toBeVisible();
  await button(page, "Retry").click();
  await page.locator(".ip-row").first().click();
  await button(page, "Add Both Components").click();
  const inventory = page.getByRole("heading", { name: /Your Components/ });
  await expect(inventory).toContainText("2");
  await button(page, "Use Components").click();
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
  await button(page, "Add Match").click();
  const metrics = page.locator(".journal-summary dd");
  await expect(metrics).toHaveText(["1", "2.00", "100%", "0"]);
  await page.reload();
  await button(page, "By Comp").click();
  await expect(page.locator(".journal-groups")).toContainText("2.00");
  await button(page, "Clear All").click();
  await button(page.getByRole("dialog"), "Cancel").click();
  await expect(metrics).toHaveText(["1", "2.00", "100%", "0"]);
  await button(page, "Clear All").click();
  await button(page, "Delete All Matches").click();
  await expect(metrics).toHaveText(["0", "—", "—", "0"]);
});

test("all pages and the legacy planner link fit a narrow phone without horizontal page scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const pages = {
    comps: ".comp-entry", advisor: ".ip-grid", planner: ".ip-row",
    champions: ".roster-toolbar", items: 'input[placeholder="Search Items"]',
    traits: 'input[placeholder="Search Traits"]', augments: ".aug-library",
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

test("a build without a team code has no copy action in rankings, details or guide", async ({ page }) => {
  await openCompWithCode(page);
  const openGuide = button(page, "Full Build Guide");
  await expect(openGuide).toBeVisible();
  await expect(button(page, "Copy Team Code")).toHaveCount(0);
  await openGuide.click();
  const guide = page.getByRole("dialog");
  await expect(guide.getByRole("region", { name: /^(Recommended Positioning|Sample Lineup)$/ })).toBeVisible();
  await expect(button(guide, "Copy Team Code")).toHaveCount(0);
});

test("the team code stays accessible when clipboard permission is denied", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async () => { throw new Error("Permission denied"); } },
    });
  });
  const teamCode = "test-only-team-code";
  await openCompWithCode(page, teamCode);
  const detail = page.locator(".comp-detail");
  await button(detail, "Full Build Guide").click();
  const guide = page.getByRole("dialog");
  await button(guide, "Copy Team Code").click();
  const manual = page.getByRole("dialog", { name: "Copy Team Code", exact: true });
  const code = manual.getByLabel("Team Code", { exact: true });
  await expect(code).toHaveValue(teamCode);
  await page.keyboard.press("Escape");
  await expect(manual).toHaveCount(0);
  await expect(guide).toBeVisible();
});
