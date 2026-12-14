import { test, expect } from "@playwright/test";
import { emptyGame, rankForGame } from "../src/boardAdvice.js";

test("board input uses actual lineup and item holders, respects recipe counts and keeps sample stats", () => {
  const meta = { buff: { recipe: [{ id: "tear" }, { id: "tear" }] } };
  const comps = [
    { lineup_ids: ["a", "b"], profile: { carry: "a" }, board: [{ id: "c" }], avg_placement: 4.4,
      item_uses: { buff: { n: 8, holders: [{ id: "a", n: 7, share: 0.875 }] } } },
    { lineup_ids: ["c", "b"], profile: { carry: "c" }, avg_placement: 4.1 },
  ];
  const rank = game => rankForGame(comps, { ...emptyGame, ...game }, meta);
  expect(rank({})).toBe(comps);
  expect(rank({ items: ["tear"] })[1].match.gear).toHaveLength(0);
  const craft = rank({ items: ["tear", "tear"] })[0];
  expect(craft.avg_placement).toEqual(4.4);
  expect(craft.match.gear).toMatchObject([{ id: "buff", held: false, holder: { id: "a" } }]);
  expect(rank({ items: ["buff"] })[0].match.gear[0].held).toBe(true);
  const contested = rank({ owned: ["a", "b", "c"], contested: ["a"] });
  expect(contested[0].profile.carry).toBe("c");
  expect(contested[1].match).toMatchObject({ blocked: ["a"], keep: ["a", "b"] });
});

test("Your Board suggests moves without augments and preserves an editable draft on mobile", async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  await page.route("**/data/augment-meta.json*", route => route.fulfill({ json: {
    econ: { name: "Test Income", rarity: "Silver", description: "Gain 4 gold." },
  } }));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#/advisor");
  await page.getByLabel("Search Recipes").waitFor();
  const button = name => page.getByRole("button", { name, exact: true });
  const box = name => page.getByRole("combobox", { name, exact: true });
  await button("Your Board").click();
  await box("Stage").selectOption("3-2");
  await box("Level").selectOption("6");
  await page.getByLabel("HP", { exact: true }).fill("25");
  await page.getByLabel("Gold", { exact: true }).fill("13");
  await box("Owned").focus();
  await box("Owned").press("Enter");
  await box("Contested").focus();
  await box("Contested").press("ArrowDown");
  await box("Contested").press("Enter");
  await box("Items").fill("bb");
  await box("Items").press("Enter");
  await expect(button("Remove Blue Buff from Items")).toBeVisible();
  await button("View Picks").click();
  const picks = page.getByRole("heading", { name: "Picks for Your Board" });
  await expect(picks).toBeInViewport();
  await expect(page.getByText(/Protect HP/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Alternative Builds" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.reload();
  await expect(picks).toBeVisible();
  await expect(button("Your Board")).toContainText("1 owned · 1 contested · 1 item");
  await button("Your Board").click();
  await expect(box("Stage")).toHaveValue("3-2");
  await expect(box("Level")).toHaveValue("6");
  await button("Clear Board & Items").click();
  await expect(picks).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Built Items" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Most Played" })).toBeVisible();
  await expect(box("Level")).toHaveValue("");
});

test("Your Board shares completed items and pairs with Planner and opens the specified level without a catalogue", async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  await page.route("**/data/augment-meta.json*", route => route.fulfill({ json: {} }));
  const button = name => page.getByRole("button", { name, exact: true });
  await page.goto("/#/planner");
  await page.getByRole("searchbox", { name: "Search Recipes" }).fill("bb");
  await button("Add Both Components").click();
  await button("Use Components").click();
  await button("Add Both Components").click();
  await expect(page.getByRole("heading", { name: /Your Components/ })).toContainText("2");
  await page.goto("/#/advisor");
  await button("Your Board").click();
  await expect(button("Use Planner Items")).toHaveCount(0);
  await expect(button("Remove Blue Buff from Items")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /Remove Tear .* from Items/ })).toHaveCount(2);
  await page.getByRole("combobox", { name: "Level", exact: true }).selectOption("6");
  await expect(page.getByText(/Equip Blue Buff for/).first()).toBeVisible();
  await button("Remove Blue Buff from Items").click();
  await expect(page.getByText(/Craft Blue Buff for/).first()).toBeVisible();
  await page.getByRole("button", { name: /^View Build for / }).first().click();
  await expect(button("Plan Level 6")).toHaveAttribute("aria-pressed", "true");
  expect((await page.pageErrors()).map(e => e.message)).toEqual([]);
});
