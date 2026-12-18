import { test, expect } from "@playwright/test";

const button = (root, name) => root.getByRole("button", { name, exact: true });
test.use({ hasTouch: true, viewport: { width: 320, height: 830 } });

// Keep the original report reproducible after the next stats publication.
test("two Vests surface sample holders and honest costs even without a comp breakdown", async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  await page.route("**/data/global-all.json*", async route => {
    const data = await (await route.fetch()).json();
    for (const comp of Object.values(data.comps)) delete comp.item_uses?.DA_BrambleVest;
    data.items.DA_BrambleVest = { n: 983, avg_placement: 4.03, top4_rate: .5961, win_rate: .1465 };
    data.item_holders.DA_BrambleVest = [
      { champion: "DA_Nasus19", n: 44, avg_placement: 3.86 },
      { champion: "DA_Yorick19", n: 122, avg_placement: 3.721 },
    ];
    data.champion_names.DA_Yorick19 = "Yorick";
    await route.fulfill({ json: data });
  });
  await page.goto("/#/advisor");
  await button(page, "Add Chain Vest").tap();
  await button(page, "Add Chain Vest").tap();
  const card = page.getByRole("region", { name: "Bramble Vest Advice" });
  await expect(card).toContainText("983 boards");
  await expect(card.locator(".ca-holder").first()).toContainText(/Yorick.*122 copies.*3.72 avg/);
  await expect(card).toContainText("Hold Components");
  await expect(page.locator(".ip-comp, .advisor-board")).toHaveCount(0);
  await expect(page.locator(".item-planner")).not.toContainText("Try another recipe");
  const cost = button(card, "Preview Gargoyle Stoneplate");
  if (!await cost.count()) await card.locator(".ca-costs .ca-head button").tap();
  await expect(cost).toContainText("Needs Negatron Cloak");
  await expect(cost).toContainText("Needs Chain Vest + Negatron Cloak");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await cost.tap();
  await expect(page.locator(".ip-detail-name h3")).toHaveText("Gargoyle Stoneplate");
  await expect(page.locator(".ip-header h2 span")).toHaveText("2");
  await expect(page.locator(".ip-built")).toHaveCount(0);
  await page.getByRole("button", { name: /^Ready / }).tap();
  await button(page, "Your Board").tap();
  await page.getByRole("combobox", { name: "Owned", exact: true }).fill("Yorick");
  await page.getByRole("option", { name: "Yorick", exact: true }).tap();
  await expect(card).toContainText("Craft Now");
  await button(page, "Use Components").tap();
  await expect(card).toContainText("Already Built");
  await expect(card.locator(".ca-costs")).toHaveCount(0);
  await button(page, "Undo").tap();
  await expect(card).toContainText("Craft Now");
  await expect(page.locator(".ip-header h2 span")).toHaveText("2");
  expect((await page.pageErrors()).map(e => e.message)).toEqual([]);
});
