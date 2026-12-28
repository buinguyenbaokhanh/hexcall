import { expect, test } from "@playwright/test";

const ahri = "DA_19_Ahri", sera = "DA_Seraphine19_Indie", jax = "DA_Jax19";
const kda = "DA_KDA19 :: " + ahri, choreo = "DA_Choreographer19 :: " + ahri;
const carry = "DA_Bodyguard19 :: " + sera, support = "DA_Bodyguard19 :: " + jax;
const roster = {
  [ahri]: ["Ahri", 4], DA_Galio19: ["Galio", 3], DA_Garen19: ["Garen", 4],
  DA_Illaoi19: ["Illaoi", 2], DA_KSante19: ["K'Sante", 3], DA_Leona19: ["Leona", 4],
  DA_Lucian19: ["Lucian", 2], DA_Yuumi19: ["Yuumi", 4], DA_Nidalee19: ["Nidalee", 5],
  DA_Neeko19: ["Neeko", 1], [sera]: ["Seraphine", 2], [jax]: ["Jax", 2],
};
const base = [ahri, "DA_Galio19", "DA_Garen19", "DA_Illaoi19", "DA_KSante19", "DA_Leona19", "DA_Lucian19", "DA_Yuumi19"];
const names = { [kda]: "K/DA Ahri", [choreo]: "Choreographer Ahri",
  [carry]: "Bodyguard Seraphine", [support]: "Bodyguard Jax" };
const button = (page, name) => page.getByRole("button", { name, exact: true });
const field = (page, name) => page.getByRole("combobox", { name, exact: true });
const choice = (page, sig) => page.locator(".pv-choice").filter({ hasText: names[sig] });

function comp(ids, avg) {
  return {
    n: 400, avg_placement: avg, top4_rate: .6, win_rate: .14, play_rate: .02,
    lineup_ids: ids, lineup_level: ids.length, profile: { carry: ids[0], finish_level: ids.length },
    board: ids.map((id, i) => ({ id, name: roster[id][0], carry: !i, play_rate: .9 })),
    item_uses: { DA_BlueBuff: { n: 90, holders: [{ id: ids[0], n: 90, avg }] } },
  };
}

// Fix the lineups and shop prices so a daily refresh cannot change these swaps.
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  await page.route("**/data/champion-meta.json*", route => route.fulfill({
    json: Object.fromEntries(Object.entries(roster).map(([id, [name, cost]]) => [id, { name, cost }])),
  }));
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch({ maxRetries: 2 })).json();
    stats.comps = {
      [kda]: comp(base, 4.2), [choreo]: comp([...base, "DA_Nidalee19"], 4.1),
      [carry]: comp([sera, jax, ...base.slice(0, 6)], 2.5),
      [support]: comp([jax, sera, ...base.slice(0, 6)], 3.1),
    };
    stats.comp_names = names;
    stats.champion_names = Object.fromEntries(Object.entries(roster).map(([id, [name]]) => [id, name]));
    stats.item_names = { DA_BlueBuff: "Blue Buff" };
    await route.fulfill({ json: stats });
  });
});

async function add(page, input, name) {
  await field(page, input).fill(name);
  await page.getByRole("option", { name, exact: true }).click();
}

test("missed unlocks block both carry and support routes and invalidate the selected plan", async ({ page }) => {
  await page.goto("/#/advisor");
  await page.getByRole("link", { name: "Pivot Assistant", exact: true }).click();
  await expect(page).toHaveURL(/mode=pivot/);
  await add(page, "Owned", "Ahri");
  await field(page, "Stage").selectOption("4-1");
  for (const sig of [carry, support]) {
    await expect(choice(page, sig)).toHaveCount(0);
    await expect(page.locator(".pv-blocked").filter({ hasText: names[sig] })).toHaveCount(1);
  }
  await page.locator("summary").filter({ hasText: "Champion Unlocks" }).click();
  await expect(button(page, "Missed Unlock")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Unlocked").click();
  await choice(page, carry).click();
  await expect(page.locator(".pv-buy")).toContainText("Seraphine");
  await button(page, "Missed Unlock").click();
  await expect(choice(page, carry)).toHaveCount(0);
  await expect(page.locator(".pv-plan")).not.toContainText("Seraphine");
  await field(page, "Stage").selectOption("2-3");
  await expect(choice(page, carry)).toBeVisible();
  expect(await page.pageErrors()).toEqual([]);
});

test("a narrow board compares two Ahri routes and sends the selected target and inventory to the planner", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/#/advisor?mode=pivot");
  await field(page, "Stage").selectOption("4-1");
  await field(page, "Level").selectOption("7");
  await page.getByLabel("HP", { exact: true }).fill("52");
  const gold = page.getByLabel("Gold", { exact: true });
  await gold.fill("38");
  for (const name of ["Ahri", "Galio", "Garen", "Lucian", "Leona", "Illaoi", "Neeko"]) {
    await add(page, "Owned", name);
  }
  await add(page, "Items", "Blue Buff");
  const holder = field(page, "Current Holder for Blue Buff");
  await holder.selectOption("DA_Neeko19");
  await expect(choice(page, kda)).toContainText("High");
  await expect(choice(page, choreo)).toContainText("Medium");
  await choice(page, kda).click();
  const plan = page.locator(".pv-plan");
  const money = plan.locator(".pv-money");
  await expect(plan.locator(".pv-keep")).toContainText("Ahri");
  await expect(plan.locator(".pv-sell")).toContainText("Neeko");
  await expect(plan.locator(".pv-buy")).toContainText("K'Sante");
  await expect(plan.locator(".pv-buy")).toContainText("Yuumi");
  await expect(plan.locator(".pv-buy")).not.toContainText("Nidalee");
  await expect(money).toContainText(/(?:^|\D)7(?!\d)/);
  await expect(plan.locator(".pv-moves")).toContainText("Blue Buff");
  await expect(plan.locator(".pv-moves")).toContainText("Neeko");
  await expect(plan.locator(".pv-moves")).toContainText("Ahri");
  // Garen remains on this board and can't release his item simply by swapping Neeko.
  await holder.selectOption("DA_Garen19");
  await expect(plan.locator(".pv-moves")).toContainText("Garen");
  await expect(plan.locator(".pv-moves")).toContainText(/remov|block|lock|stay|keep/i);
  await holder.selectOption("DA_Neeko19");
  await gold.fill("2");
  await button(page, "View Pivots").click();
  await choice(page, choreo).click();
  await expect(plan.locator(".pv-buy")).toContainText("Nidalee");
  const round = page.getByRole("region", { name: "Round Plan" });
  await expect(round).toContainText("save at least 10g more");
  await expect(round.getByRole("button", { name: "Inspect upgrade Choreographer Ahri" })).toBeVisible();
  await expect(money).toContainText(/(?:^|\D)12(?!\d)/);
  await expect(money).toContainText(/(?:^|\D)10(?!\d)/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await plan.getByRole("link", { name: "Plan Items" }).click();
  await expect(field(page, "Compare For")).toHaveValue(choreo);
  await expect(button(page, "View Built Blue Buff")).toContainText("× 1");
  await page.getByRole("link", { name: "Pivot Assistant", exact: true }).click();
  await expect(field(page, "Stage")).toHaveValue("4-1");
  await expect(gold).toHaveValue("2");
  await expect(button(page, "Remove Neeko from Owned")).toBeVisible();
  await expect(button(page, "Remove Blue Buff from Items")).toHaveCount(1);
  expect(await page.pageErrors()).toEqual([]);
});

test("holder assignments survive navigation and expire when a duplicate is removed", async ({ page }) => {
  await page.goto("/#/advisor?mode=pivot");
  await add(page, "Owned", "Neeko");
  await add(page, "Items", "Blue Buff");
  const holder = field(page, "Current Holder for Blue Buff");
  await holder.selectOption("DA_Neeko19");
  await page.reload();
  await expect(holder).toHaveValue("DA_Neeko19");
  await add(page, "Items", "Blue Buff");
  await expect(field(page, "Current Holder for Blue Buff #1")).toHaveValue("DA_Neeko19");
  await button(page, "Remove Blue Buff from Items").first().click();
  await expect(holder).toHaveValue("");
  await button(page, "Clear Board & Items").click();
  await expect(page.locator(".pv-choice")).toHaveCount(0);
  await expect(page.locator(".pv-money")).toHaveCount(0);
  expect(await page.pageErrors()).toEqual([]);
});
