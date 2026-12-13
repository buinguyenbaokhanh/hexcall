import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const { codes } = JSON.parse(readFileSync(new URL("../../pipeline/reference/planner-set19.json", import.meta.url)));
const roster = JSON.parse(readFileSync(new URL("../../data/champion-meta.json", import.meta.url)));
const names = new Map(Object.entries(codes).map(([id, n]) => [n, roster[id]?.name]));
const button = (root, name) => root.getByRole("button", { name, exact: true });
const picked = (root) => root.locator('.qs-option[data-active="true"] .qs-name');

async function openRow(page, context) {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.route(/^https:\/\//, route => route.abort());
  await page.goto("/");
  const row = page.locator(".comp-entry").first();
  await row.locator(".comp-title button").click();
  await expect(button(row, "Quick Start")).toHaveAttribute("aria-pressed", "true");
  await expect(button(row, "Ranked Example")).toHaveAttribute("aria-pressed", "true");
  return row;
}

// Decode the clipboard independently and compare with both representations
// of the board. Suggested variants must never silently copy the ranked example.
async function verifyBoard(page, root, level) {
  const quick = root.locator(".quick-start");
  await expect(picked(quick)).toHaveCount(level);
  await expect(quick.locator(".position-level")).toHaveText("Level " + level);
  await expect(button(quick, "Plan Level " + level)).toHaveAttribute("aria-pressed", "true");
  const selected = await picked(quick).allTextContents();
  const placed = await quick.locator("button.position-hex").evaluateAll(hexes =>
    hexes.map(h => h.getAttribute("aria-label").replace(/, (?:Carry, )?Row \d, Column \d$/, "")));
  expect(placed.sort()).toEqual([...selected].sort());
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await button(quick, "Copy Board Code").click();
  await expect(button(quick, "Copied")).toBeVisible();
  const code = await page.evaluate(() => navigator.clipboard.readText());
  expect(code).toMatch(/^02[0-9a-f]{30}TFTSet19$/);
  const ids = code.slice(2, 32).match(/.../g).map(s => parseInt(s, 16));
  expect(ids.slice(level)).toEqual(Array(10 - level).fill(0));
  expect(ids.slice(0, level).map(id => names.get(id))).toEqual(selected);
  return selected;
}

test("Quick Start follows the selected opener, level and flex lineup through the guide", async ({ page, context }) => {
  const row = await openRow(page, context);
  const rankedLevel = await picked(row).count();
  const ranked = await verifyBoard(page, row, rankedLevel);
  await row.getByRole("button", { name: /^Early/ }).click();
  await verifyBoard(page, row, 4);
  await button(row, "Level 6").click();
  await verifyBoard(page, row, 6);
  await button(row, "Plan Level 7").click();
  const core = await verifyBoard(page, row, 7);
  await button(row, "Alternative 1").click();
  const alternative = await verifyBoard(page, row, 7);
  expect(alternative).not.toEqual(core);
  await button(row, "Final Level Shares").click();
  await expect(button(row, "Final Levels")).toHaveAttribute("aria-pressed", "true");
  await button(row, "Quick Start").click();
  await expect(picked(row)).toHaveText(alternative);
  await button(row, "Full Build Guide").click();
  const guide = page.getByRole("dialog");
  expect(await verifyBoard(page, guide, 7)).toEqual(alternative);
  await button(guide, "Level " + rankedLevel).click();
  expect(await verifyBoard(page, guide, rankedLevel)).toEqual(ranked);
});

test("a custom swap changes the copied board and reset survives tab switches", async ({ page, context }) => {
  const row = await openRow(page, context);
  await button(row, "Plan Level 5").click();
  const initial = await verifyBoard(page, row, 5);
  await button(row, "Custom Board").click();
  const incoming = Object.values(roster).find(u => u.cost === 4 && !initial.includes(u.name)).name;
  await row.getByLabel("Champion to Replace").selectOption({ index: 1 });
  await row.getByLabel("Find a Replacement").fill(incoming);
  await button(row, "Swap in " + incoming).click();
  await button(row, "Done Editing").click();
  const edited = [...initial];
  edited[1] = incoming;
  expect(await verifyBoard(page, row, 5)).toEqual(edited);
  await button(row, "Units & Items").click();
  await button(row, "Quick Start").click();
  await expect(picked(row)).toHaveText(edited);
  await button(row, "Custom Board").click();
  await button(row, "Reset").click();
  await expect(picked(row)).toHaveText(initial);
  await button(row, "Traits & Stats").click();
  await button(row, "Quick Start").click();
  expect(await verifyBoard(page, row, 5)).toEqual(initial);
});

test("exact item search uses real holders in both ranking views and supports shorthand", async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  await page.route("**/data/global-all.json*", async route => {
    const data = await (await route.fetch()).json();
    // A partial match against two unrelated item names cannot supply a holder.
    data.item_names.mock_void = "Void Staff";
    data.item_names.mock_gauntlet = "Jeweled Gauntlet";
    data.item_names.mock_combo = "Void Gauntlet";
    for (const comp of Object.values(data.comps)) {
      comp.item_uses ||= {};
      for (const id of Object.keys(comp.item_uses)) {
        if (data.item_names[id] === "Void Gauntlet") delete comp.item_uses[id];
      }
      comp.item_uses.mock_void = comp.item_uses.mock_gauntlet = { holders:[] };
    }
    await route.fulfill({ json: data });
  });
  await page.goto("/");
  const search = page.getByPlaceholder("Comp, Champion, Trait or Item");
  await search.fill("Void Gauntlet");
  await expect(page.getByText("No Matching Comps")).toBeVisible();
  await search.fill("bb");
  await page.locator(".comp-title button").first().click();
  await expect(page.locator(".ci-profile")).toContainText("Blue Buff");
  await button(page, "Tier View").click();
  await page.locator(".tile-guide").first().click();
  await expect(page.getByRole("dialog").locator(".ci-profile")).toContainText("Blue Buff");
});

test("suggested augments explain the selected effect and distinguish it from placement data", async ({ page, context }) => {
  const row = await openRow(page, context);
  await button(row, "Augments & Tips").click();
  const pick = row.locator(".gt-list button").nth(1);
  await pick.click();
  await expect(pick).toHaveAttribute("aria-pressed", "true");
  await expect(row.locator(".gt-layout article strong").first()).toHaveText(await pick.locator("span").last().innerText());
  await expect(row.locator(".gt-reason")).not.toBeEmpty();
  await expect(row.getByText(/don’t report augment picks/)).toBeVisible();
});
