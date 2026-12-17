import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const { codes } = JSON.parse(readFileSync(new URL("../../pipeline/reference/planner-set19.json", import.meta.url)));
const roster = JSON.parse(readFileSync(new URL("../../data/champion-meta.json", import.meta.url)));
const names = new Map(Object.entries(codes).map(([id, n]) => [n, roster[id]?.name]));
const button = (root, name) => root.getByRole("button", { name, exact: true });
const picked = root => root.locator("button.position-hex");
const occupiedSlots = team => team.length + Number(team.includes("Baron Nashor"));
const finalLevels = root => root.getByRole("button", { name: /^Final Level Shares/ });

async function openRow(page, context, sample) {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.route(/^https:\/\//, route => route.abort());
  if (sample) await page.route("**/data/comps/*/*.json*", async route => {
    const detail = await (await route.fetch()).json();
    Object.assign(detail.base, sample);
    await route.fulfill({ json: detail });
  });
  await page.goto("/");
  const row = page.locator(".comp-entry").first();
  await row.locator(".comp-title button").click();
  await expect(button(row, "Quick Start")).toHaveAttribute("aria-pressed", "true");
  await expect(row.locator(".qs-board-source")).toHaveText("Ranked Example");
  return row;
}

// A mirrored or staggered board has a different visual order from the
// Team Planner. Read the names from the placed hexes in lineup order.
async function placedNames(root) {
  const hexes = await picked(root).evaluateAll(nodes => nodes.map(node => ({
    index: Number(node.dataset.lineupIndex),
    name: node.getAttribute("aria-label").replace(/, (?:Carry, )?Row \d, Column \d$/, ""),
  })).sort((a, b) => a.index - b.index));
  expect(hexes.map(h => h.index)).toEqual(hexes.map((_, i) => i));
  return hexes.map(h => h.name);
}

// Decode the clipboard independently. Suggested variants must never
// silently copy the ranked example.
async function verifyBoard(page, root, level) {
  const quick = root.locator(".quick-start");
  await expect(quick.locator(".position-level")).toHaveText("Level " + level);
  await expect(button(quick, "Level " + level)).toHaveAttribute("aria-pressed", "true");
  const selected = await placedNames(quick);
  expect(occupiedSlots(selected)).toBe(level);
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await button(quick, "Copy Board Code").click();
  await expect(button(quick, "Copied")).toBeVisible();
  const code = await page.evaluate(() => navigator.clipboard.readText());
  expect(code).toMatch(/^02[0-9a-f]{30}TFTSet19$/);
  const ids = code.slice(2, 32).match(/.../g).map(s => parseInt(s, 16));
  expect(ids.slice(selected.length)).toEqual(Array(10 - selected.length).fill(0));
  expect(ids.slice(0, selected.length).map(id => names.get(id))).toEqual(selected);
  return selected;
}

test.describe("item priorities on touch", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("the first screen includes both holders and the carousel before any levelling choices", async ({ page, context }) => {
    const units = ["DA_19_Ahri", "DA_Alune19", "DA_DrMundo19", "DA_Garen19", "DA_KSante19",
      "DA_Leona19", "DA_Malzahar19", "DA_Sona19", "DA_Viego19", "DA_Yone19"];
    const items = (holder, names) => names.map((name, i) => ({
      id: "DA_" + name, n: 100, holders: [{ id: holder, n: 90 - i * 20 }],
    }));
    const row = await openRow(page, context, {
      boards: 302, carries: [{ id: "DA_Sona19" }], units: units.map(id => ({ id })),
      lineup: { level: 10, units },
      top_items: [
        ...items("DA_Sona19", ["BlueBuff", "AdaptiveHelm", "JeweledGauntlet"]),
        ...items("DA_Leona19", ["GargoyleStoneplate", "WarmogsArmor", "SpiritVisage"]),
      ],
    });
    const quick = row.locator(".quick-start");
    const priorities = quick.getByRole("region", { name: "Item Priorities" });
    await expect(priorities.getByRole("group", { name: "Sona Item Options" })).toContainText("Blue Buff");
    await expect(priorities.getByRole("group", { name: "Leona Item Options" })).toContainText("Warmog's Armor");
    await expect(priorities.locator(".qs-components .qs-item").first()).toHaveText(/Tear/);
    await expect(priorities).toBeInViewport({ ratio: 1 });
    const box = await priorities.boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual((await page.locator(".mobile-nav").first().boundingBox()).y);
    expect(box.y).toBeLessThan((await quick.locator(".qs-pace").boundingBox()).y);
    await button(priorities, "Blue Buff").tap();
    await expect(page.getByRole("tooltip").locator(".recipe-part")).toHaveCount(2);
    await expect(page.getByRole("tooltip").locator(".recipe-part")).toHaveText([/Tear/, /Tear/]);
    await page.keyboard.press("Escape");
    await button(quick, "Jump to Board").tap();
    await expect(quick.locator(".position-grid")).toBeInViewport({ ratio: 1 });
    const tools = await page.locator(".comp-tools").boundingBox();
    expect((await quick.locator(".position-header").boundingBox()).y).toBeGreaterThan(tools.y + tools.height);
    const levels = quick.getByRole("group", { name: "Board Level" });
    await levels.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const top = (await levels.boundingBox()).y;
    for (const level of [6, 4, 7, 10]) {
      await button(levels, "Level " + level).tap();
      await expect(quick.locator(".position-level")).toHaveText("Level " + level);
      expect(Math.abs((await levels.boundingBox()).y - top)).toBeLessThan(2);
    }
    await button(quick, "Custom Board").tap();
    await quick.getByLabel("Champion to Replace").selectOption("DA_Sona19");
    await button(quick, "Swap in Alistar").tap();
    await expect(priorities.getByRole("group", { name: "Sona Item Options" })).toHaveCount(0);
    await expect(priorities.locator(".qs-components")).toHaveCount(0);
  });
});

test("level controls stay separate from the ranked finish across board changes", async ({ page, context }) => {
  const row = await openRow(page, context, {
    boards: 73, level_curve: [{ level: 10, pct: 1, avg: 2.29 }],
  });
  const levels = row.getByRole("group", { name: "Board Level", exact: true });
  await expect(levels.getByRole("button")).toHaveCount(7);
  for (let level = 4; level <= 10; level++) {
    const step = button(levels, "Level " + level);
    await expect(step).toContainText("Lv. " + level);
    await expect(step).toContainText(/\d-\d|After rolls|Late/);
  }
  await expect(levels).not.toContainText(/%|Plan/);
  await expect(finalLevels(row)).toHaveText("All 73 boards finished at Lv. 10");
  await button(levels, "Level 7").click();
  await expect(button(levels, "Level 7")).toHaveAttribute("aria-pressed", "true");
  await expect(finalLevels(row)).toHaveText("All 73 boards finished at Lv. 10");
});

test("unreported final levels do not borrow a summary from the overall comp", async ({ page, context }) => {
  const row = await openRow(page, context, { boards: 11, level_curve: [] });
  await expect(finalLevels(row)).toHaveCount(0);
  await expect(button(row, "Level 7")).toBeVisible();
});

test("Quick Start follows the selected opener, level and flex lineup through the guide", async ({ page, context }) => {
  const row = await openRow(page, context, {
    boards: 250, level_curve: [
      { level: 8, pct: 0.372, avg: 4.84 },
      { level: 9, pct: 0.628, avg: 3.25 },
    ],
  });
  const rankedLevel = occupiedSlots(await placedNames(row));
  const ranked = await verifyBoard(page, row, rankedLevel);
  for (const level of [4, 5, 6]) {
    await button(row, "Level " + level).click();
    await expect(row.locator(".qs-board-source")).toHaveText("Suggested Opener");
    await verifyBoard(page, row, level);
  }
  await button(row, "Level 7").click();
  const core = await verifyBoard(page, row, 7);
  await button(row, "Flex Swaps").click();
  await row.locator(".qs-swap[aria-pressed=false]").first().click();
  const alternative = await verifyBoard(page, row, 7);
  expect(alternative).not.toEqual(core);
  await expect(finalLevels(row)).toHaveText("62.8% of boards finished at Lv. 9");
  await finalLevels(row).click();
  await expect(button(row, "Final Levels")).toHaveAttribute("aria-pressed", "true");
  await expect(row.locator(".cc-levels")).toContainText("62.8%");
  await expect(row.locator(".cc-levels")).toContainText("37.2%");
  await button(row, "Quick Start").click();
  expect(await placedNames(row)).toEqual(alternative);
  await button(row, "Full Build Guide").click();
  const guide = page.getByRole("dialog");
  expect(await verifyBoard(page, guide, 7)).toEqual(alternative);
  await button(guide, "Level " + rankedLevel).click();
  expect(await verifyBoard(page, guide, rankedLevel)).toEqual(ranked);
});

test("on a phone, flex swaps show only the changes and update one board", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const row = await openRow(page, context);
  await expect(row.locator(".comp-summary .comp-roster")).toBeHidden();
  const quick = row.locator(".quick-start");
  const core = await placedNames(quick);
  const toggle = button(quick, "Flex Swaps");
  const swaps = quick.locator(".qs-swap[aria-pressed]");
  await expect(swaps.first()).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const swap = swaps.first();
  const text = await swap.innerText();
  await swap.click();
  const changed = await verifyBoard(page, row, occupiedSlots(core));
  const removed = core.filter(name => !changed.includes(name));
  const added = changed.filter(name => !core.includes(name));
  expect(removed).toHaveLength(1);
  expect(added).toHaveLength(1);
  expect(text).toContain(removed[0]);
  expect(text).toContain(added[0]);
  await expect(swap).toHaveAccessibleName("Swap " + removed[0] + " for " + added[0]);
  await expect(swap).toHaveAttribute("aria-pressed", "true");
  await expect(swap).toContainText("Undo");
  await expect(quick.locator(".position-grid")).toHaveCount(1);
  await expect(quick.locator(".lineup-traits")).toHaveCount(1);
  await expect(quick.locator(".qs-roster")).toHaveCount(0);
  await swap.click();
  await expect(swap).toHaveAttribute("aria-pressed", "false");
  expect(await verifyBoard(page, row, occupiedSlots(core))).toEqual(core);
});

test("a ranked Baron uses two slots but one planner entry through swaps, level changes and custom edits", async ({ page, context }) => {
  const units = ["BaronNashor", "Malzahar", "Sett", "Leona", "Neeko", "Lillia", "Gragas", "KSante"]
    .map(name => "DA_" + name + "19");
  const carry = units[0];
  const board = units.map(id => ({ id, name: roster[id].name, carry: id === carry }));
  const lineup_code = "02" + units.map(id => codes[id].toString(16).padStart(3, "0")).join("").padEnd(30, "0") + "TFTSet19";
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    const sig = Object.keys(stats.comps)[0];
    stats.comps = { [sig]: { n: 302, avg_placement: 2.3, board, lineup_ids: units, lineup_level: 9, lineup_code,
      profile: { carry, finish_level: 9, champion_ids: units } } };
    stats.comp_names = { [sig]: "One Monster Band Baron Nashor" };
    await route.fulfill({ json: stats });
  });
  const row = await openRow(page, context, { boards: 302, carries: [{ id: carry }], units: board, lineup: { units, level: 9 } });
  expect(await verifyBoard(page, row, 9)).toEqual(board.map(u => u.name));
  await button(row, "Level 10").click();
  expect(await verifyBoard(page, row, 10)).toContain("Baron Nashor");
  await button(row, "Flex Swaps").click();
  await row.locator(".qs-swap").first().click();
  expect(await verifyBoard(page, row, 10)).toContain("Baron Nashor");
  await button(row, "Level 9").click();
  await button(row, "Custom Board").click();
  await row.getByLabel("Champion to Replace").selectOption(carry);
  await button(row, "Swap in Ahri").click();
  await expect(row.getByLabel("Champion to Replace")).toHaveValue("");
  await button(row, "Swap in Kayn").click();
  await button(row, "Done Editing").click();
  expect(await verifyBoard(page, row, 9)).toEqual(["Ahri", ...board.slice(1).map(u => u.name), "Kayn"]);
});

test("a custom swap changes the copied board and reset survives tab switches", async ({ page, context }) => {
  const row = await openRow(page, context);
  await button(row, "Level 5").click();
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
  expect(await placedNames(row)).toEqual(edited);
  await button(row, "Custom Board").click();
  await button(row, "Reset").click();
  expect(await placedNames(row)).toEqual(initial);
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
  const search = page.getByPlaceholder("Filter Current Comps");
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
