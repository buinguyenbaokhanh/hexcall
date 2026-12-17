import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const roster = JSON.parse(readFileSync(new URL("../../data/champion-meta.json", import.meta.url)));
const { codes } = JSON.parse(readFileSync(new URL("../../pipeline/reference/planner-set19.json", import.meta.url)));
const sona = "DA_Sona19", smeech = "DA_Smeech19";
const target = ["DA_19_Ahri", "DA_Alune19", "DA_DrMundo19", "DA_Garen19", "DA_KSante19",
  "DA_Leona19", "DA_Malzahar19", sona, "DA_Viego19", "DA_Yone19"];
const jazz = ["DA_Annie19", "DA_Braum19", "DA_Galio19", "DA_Jinx19", "DA_Lucian19",
  "DA_Mel19", "DA_Shyvana19", smeech, "DA_Yuumi19"];
const trio = ["DA_Elise19", "DA_Karthus19", "DA_Qiyana19"];
const button = (root, name) => root.getByRole("button", { name, exact: true });

// Keep these two cases stable when ranked samples change.
async function guide(page, ids = target, unavailable = false) {
  const [sig, title, carry] = ids.includes(sona)
    ? ["DA_KDA19 :: DA_Sona19", "K/DA Sona", sona]
    : ["DA_Jazz19 :: DA_Smeech19", "Jazz Smeech", smeech];
  const board = ids.map(id => ({ id, name: roster[id].name, carry: id === carry }));
  await page.route(/^https:\/\//, route => route.abort());
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    stats.comps = { [sig]: { n: 302, avg_placement: 2.3, play_rate: .0023, win_rate: .596, top4_rate: .838,
      board, lineup_ids: ids, lineup_level: ids.length,
      profile: { carry, finish_level: ids.length, champion_ids: ids }, levels: [{ level: ids.length, pct: 1 }] } };
    stats.comp_slugs = { [sig]: "example" };
    stats.comp_names = { [sig]: title };
    await route.fulfill({ json: stats });
  });
  await page.route("**/data/comps/global-all/example.json*", route => unavailable ? route.abort() :
    route.fulfill({ json: { base: { boards: 302, carries: [{ id: carry }], units: board,
      lineup: { level: ids.length, units: ids } } } }));
  await page.goto("/#/comps");
  const row = page.locator(".comp-entry").first();
  if (carry === sona) {
    await expect(row.locator(".comp-quest")).toContainText(/10.*20 Collab Inspirations/);
    await expect(row.locator(".comp-lock")).toHaveCount(2);
  }
  await row.locator(".comp-title button").click();
  if (unavailable) return row;
  const quick = row.locator(".quick-start");
  await expect(quick.locator(".qs-board-source")).toHaveText("Ranked Example");
  return quick;
}

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map(error => error.message)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test.describe("phone", () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 680 } });
  test("Collab instructions persist at early levels, preview a real team code and restore the ranked board", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const q = await guide(page);
    const section = q.getByRole("region", { name: "Champion Unlocks" });
    const hexes = q.locator("button.position-hex");
    const final = await hexes.evaluateAll(nodes => nodes.map(n => n.getAttribute("aria-label")));
    await expect(section.locator(".unlock-steps")).toContainText(/3 different.*8 times.*20\/20.*7 gold.*K\/DA/);
    await expect(section.locator(".unlock-steps")).toContainText("even before level 10");
    await expect(section.locator("summary").last()).toContainText(/Alune.*7.*4 different/);
    await button(q, "Level 4").tap();
    await expect(section.locator("summary").first()).toContainText(/Sona.*Later.*20 Collab/);
    await expect(q.locator(".qs-call")).toContainText("Collab");
    await button(q, "Level 10").tap();
    const picker = section.locator(".collab-picker");
    await picker.locator("summary").tap();
    const apply = button(picker, "Preview Collab Board");
    await expect(apply).toBeDisabled();
    for (const [index, id] of trio.entries()) {
      await picker.getByLabel("Collab champion " + (index + 1)).selectOption(id);
      if (!index) await expect(picker.locator("select").nth(1).locator('option[value="' + id + '"]')).toBeDisabled();
      if (index === 1) await expect(picker.locator("select").nth(2).locator('option[value="DA_Taric19"]')).toHaveCount(0);
    }
    await apply.tap();
    await expect(q.locator(".unlock-trio")).toHaveText(/Elise, Karthus, Qiyana/);
    await expect(q.locator(".unlock-reminder")).toContainText(/Also in Collab.*K'Sante.*Ahri/);
    await expect(button(q, "5 Collab Champions")).toBeVisible();
    await expect(q.locator(".position-hex[data-contributor=true]")).toHaveCount(5);
    await expect(hexes).toHaveCount(10);
    await expect(q.locator(".position-grid")).toBeInViewport();
    await expect(q.getByRole("button", { name: /^Sona, / })).toHaveCount(0);
    await button(q, "Copy Board Code").tap();
    await expect(button(q, "Copied")).toBeVisible();
    const code = await page.evaluate(() => navigator.clipboard.readText());
    const team = code.slice(2,32).match(/.../g).map(n => parseInt(n,16));
    expect(team).toEqual(expect.arrayContaining([...trio, "DA_Sett19", "DA_KSante19", "DA_Neeko19", "DA_Malzahar19"].map(id => codes[id])));
    expect(team).not.toContain(codes[sona]);
    for (const level of [4, 7, 9]) {
      await button(q, "Collab Level " + level).tap();
      await expect(hexes).toHaveCount(level);
      await expect(q.locator(".unlock-trio")).toHaveText(/Elise, Karthus, Qiyana/);
    }
    await button(q, "Restore Board").tap();
    await expect(q.locator(".qs-board-source")).toHaveText("Ranked Example");
    await expect(button(q, "5 Collab Champions")).toHaveCount(0);
    expect(await hexes.evaluateAll(nodes => nodes.map(n => n.getAttribute("aria-label")))).toEqual(final);
  });
});

test("Smeech's setup shows all nine qualifying traits and returns to the starting level", async ({ page }) => {
  const q = await guide(page, jazz);
  await button(q, "Level 7").click();
  await button(q, "Preview 9-Trait Board").click();
  await expect(q.locator(".position-level")).toHaveText("Level 9");
  await expect(q.locator("button.position-hex")).toHaveCount(9);
  await expect(q.locator(".lineup-trait")).toHaveCount(9);
  await expect(q.locator(".lineup-traits")).toContainText("Heartsteel");
  await button(q, "Return to Guide").click();
  await expect(q.locator(".position-level")).toHaveText("Level 7");
});

test("custom swaps replace the quest list and reserve two slots before inserting Baron", async ({ page }) => {
  const q = await guide(page);
  const rules = q.locator(".unlock-plan");
  await button(q, "Custom Board").click();
  const out = q.getByLabel("Champion to Replace", { exact: true });
  await out.selectOption(sona);
  await button(q, "Swap in Pyke").click();
  await expect(rules).not.toContainText("Sona");
  await expect(rules).toContainText("85 gold");
  await button(q, "Swap in Baron Nashor").click();
  await expect(q.locator(".qs-custom")).toContainText("2 slots");
  await q.getByLabel("Second Champion to Remove").selectOption("DA_Alune19");
  await expect(rules).toContainText(/Baron Nashor.*60,000/);
  await expect(rules).not.toContainText("Alune");
  await expect(q.locator("button.position-hex")).toHaveCount(9);
  await button(q, "Swap in Sona").click();
  await expect(out).toHaveValue("");
  await button(q, "Swap in Alune").click();
  await expect(q.locator("button.position-hex")).toHaveCount(10);
  await expect(rules).toContainText(/Sona.*Alune/);
});

test("the lineup summary still provides unlocks if the detail request fails", async ({ page }) => {
  const row = await guide(page, target, true);
  await expect(row.locator(".build-unlocks summary")).toContainText(/Sona.*20 Collab/);
  await expect(row.locator(".build-unlocks div")).toContainText("Alune");
  await expect(button(row, "Retry")).toBeVisible();
});

test("the supporting Alune setup is playable before her unlock and leaves Sona’s final team intact", async ({ page }) => {
  const q = await guide(page);
  await q.locator(".unlock-plan summary").filter({ hasText: "Alune" }).click();
  await button(q, "Preview Alune Setup").click();
  await expect(q.locator(".position-level")).toHaveText("Level 7");
  await expect(q.locator(".position-hex[data-contributor=true]")).toHaveCount(4);
  await expect(q.locator("button.position-hex")).toHaveCount(7);
  await expect(q.getByRole("button", { name: /^(Alune|Sona), / })).toHaveCount(0);
  await button(q, "Restore Board").click();
  await expect(q.locator(".position-level")).toHaveText("Level 10");
  await expect(q.getByRole("button", { name: /^Alune, / })).toBeVisible();
});

for (const noStats of [false, true]) test("Taliyah and Vladimir previews honor their positioning requirements on both sides" +
  (noStats ? " without attack ranges or roles" : ""), async ({ page }) => {
  if (noStats) await page.route("**/data/champion-meta.json*", route => {
    const catalog = structuredClone(roster);
    for (const unit of Object.values(catalog)) {
      delete unit.attack_range;
      delete unit.stats;
      delete unit.role;
      delete unit.role_group;
    }
    return route.fulfill({ json: catalog });
  });
  const q = await guide(page);
  await button(q, "Custom Board").click();
  await q.getByLabel("Champion to Replace").selectOption(sona);
  await button(q, "Swap in Taliyah").click();
  await button(q, "Done Editing").click();
  if (!await button(q, "Preview Taliyah Setup").isVisible())
    await q.locator(".unlock-plan summary").filter({ hasText: "Taliyah" }).click();
  await button(q, "Preview Taliyah Setup").click();
  for (const mirrored of [false, true]) {
    if (mirrored) await button(q, "Mirror Board").click();
    await expect(q.locator(".position-intro")).toContainText("Quest formation");
    if (noStats) await expect(q.locator(".position-coordinates dd").last()).toHaveText("—");
    await expect(q.getByRole("img", { name: "Beach Pop Instrument" })).toBeVisible();
    await expect(q.locator(".position-hex[data-contributor=true]")).toHaveCount(5);
    await expect(q.locator("button.position-hex")).toHaveCount(8);
  }
  await button(q, "Restore Board").click();
  await button(q, "Custom Board").click();
  await q.getByLabel("Champion to Replace").selectOption("DA_Taliyah19");
  await button(q, "Swap in Vladimir").click();
  await button(q, "Done Editing").click();
  if (!await button(q, "Preview Vladimir Setup").isVisible())
    await q.locator(".unlock-plan summary").filter({ hasText: "Vladimir" }).click();
  await button(q, "Preview Vladimir Setup").click();
  await expect(q.locator(".position-intro")).toContainText("Quest formation");
  if (noStats) await expect(q.locator(".position-coordinates dd").last()).toHaveText("—");
  await expect(q.locator(".position-row:nth-child(-n+2) button.position-hex")).toHaveCount(1);
  await button(q, "Mirror Board").click();
  await expect(q.locator(".position-row:nth-child(-n+2) button.position-hex")).toHaveCount(1);
});
