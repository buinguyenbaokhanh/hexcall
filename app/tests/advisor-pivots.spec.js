import { expect, test } from "@playwright/test";

const button = (root, name) => root.getByRole("button", { name, exact: true });
const add = async (page, ...parts) => {
  for (const name of parts) await button(page, "Add " + name).click();
};

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  // Fix the holder relationships so tomorrow's sample can change independently.
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    const [x, s, m] = Object.keys(stats.comps);
    const [xayah, wukong, senna, amumu, mf, mundo] =
      ["Xayah", "Wukong", "Senna", "Amumu", "MissFortune", "DrMundo"].map(name => "DA_" + name + "19");
    const use = (...ids) => ({ n: 50 * ids.length, holders: ids.map(id => ({ id, n: 50, avg: 4 })) });
    const team = (sig, lineup_ids, item_uses) => ({
      ...stats.comps[sig], lineup_ids, item_uses, profile: { carry: lineup_ids[0] },
      board: lineup_ids.map((id, i) => ({ id, name: stats.champion_names[id], carry: i === 0, items: [] })),
    });
    stats.comps = {
      [x]: team(x, [xayah, wukong], {
        DA_SpearOfShojin: use(xayah), DA_LastWhisper: use(xayah), DA_GargoyleStoneplate: use(wukong),
        DA_InfinityEdge: use(xayah), DA_GiantSlayer: use(xayah),
      }),
      [s]: team(s, [senna, xayah, amumu], {
        DA_SpearOfShojin: use(senna), DA_LastWhisper: use(senna, xayah), DA_GargoyleStoneplate: use(amumu),
        DA_InfinityEdge: use(wukong), DA_GiantSlayer: use(senna),
      }),
      [m]: team(m, [mf, mundo], {
        DA_SpearOfShojin: use(mf), DA_LastWhisper: use(mf), DA_GargoyleStoneplate: use(mundo),
      }),
    };
    stats.comp_names = { [x]: "Gu Feng Xayah", [s]: "True Damage Senna", [m]: "Jazz Miss Fortune" };
    await route.fulfill({ json: stats });
  });
  await page.goto("/#/advisor");
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map(e => e.message)).toEqual([]);
});

test("a pivot shows locked items, full transfers and a guide without spending components", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const compare = page.getByLabel("Compare For", { exact: true });
  await compare.selectOption({ label: "Gu Feng Xayah" });
  await add(page, "B.F. Sword", "Recurve Bow", "Tear Of The Goddess", "Sparring Gloves", "Chain Vest", "Negatron Cloak");
  const panel = page.locator(".if-panel");
  const toggle = button(panel, "View Item Pivots");
  const destination = panel.getByLabel("Pivot Destination", { exact: true });
  const move = name => panel.locator(".if-move").filter({ hasText: name });
  const choose = async name => {
    const option = destination.locator("option").filter({ hasText: name });
    await expect(option).toHaveCount(1);
    await destination.selectOption(await option.getAttribute("value"));
  };
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(panel.locator(".if-delay")).toContainText("Spear of Shojin");
  await expect(panel.locator(".if-toggle")).toContainText("1 other comp fits all 3 items");
  await button(panel, "Fewest Changes").click();
  await expect(destination.locator("option:checked")).toContainText("True Damage Senna");
  await button(panel, "Item Fit").click();
  await expect(destination.locator("option:checked")).toContainText("Jazz Miss Fortune");
  await choose("True Damage Senna");
  await expect(move("Last Whisper")).toContainText("Xayah");
  await expect(move("Spear of Shojin")).toContainText(/remov|locked|blocked/i);
  await expect(move("Gargoyle Stoneplate")).toContainText(/Wukong.*Amumu/);
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await choose("Jazz Miss Fortune");
  await expect(move("Spear of Shojin")).toContainText("Miss Fortune");
  await expect(move("Last Whisper")).toContainText("Miss Fortune");
  await expect(move("Gargoyle Stoneplate")).toContainText("Dr. Mundo");
  await button(panel, "Open Pivot Guide").click();
  await expect(page.getByRole("dialog", { name: "Jazz Miss Fortune" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(compare.locator("option:checked")).toHaveText("Gu Feng Xayah");
  await expect(page.locator(".ip-header h2 span")).toHaveText("6");
  await expect(page.locator(".ip-built")).toHaveCount(0);
  await button(page, "Remove Chain Vest").click();
  await expect(page.locator(".ic-row")).toHaveCount(2);
  await expect(move("Gargoyle Stoneplate")).toHaveCount(0);
});

test("Most Flexible sorts by supported comps, counting each comp once and excluding bench holders", async ({ page }) => {
  await add(page, "B.F. Sword", "Recurve Bow", "Sparring Gloves");
  const flex = button(page, "Most Flexible");
  const rows = page.locator(".ip-row");
  await expect(rows).toHaveCount(3);
  const names = () => rows.evaluateAll(nodes => nodes.map(n => n.getAttribute("aria-label")));
  const before = await names();
  await flex.click();
  await expect(flex).toHaveAttribute("aria-pressed", "true");
  expect(await names()).toEqual(["Last Whisper", "Giant Slayer", "Infinity Edge"]);
  await expect(rows.locator(".if-reach")).toHaveText([/^\D*3(?!\d)/, /^\D*2(?!\d)/, /^\D*1(?!\d)/]);
  await flex.click();
  await expect(flex).toHaveAttribute("aria-pressed", "false");
  expect(await names()).toEqual(before);
  await expect(page.locator(".ip-header h2 span")).toHaveText("3");
});
