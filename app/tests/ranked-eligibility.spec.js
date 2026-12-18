import { expect, test } from "@playwright/test";

test("a missed support unlock pauses ranked advice without losing the pin or inventory", async ({ page }) => {
  const sig = "DA_KDA19 :: DA_19_Ahri", ahri = "DA_19_Ahri", sera = "DA_Seraphine19_Indie";
  await page.route(/^https:\/\//, route => route.abort());
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    stats.comps = { [sig]: {
      n: 300, avg_placement: 3.5, top4_rate: .68, win_rate: .19, play_rate: .01,
      lineup_ids: [ahri, sera], profile: { carry: ahri, finish_level: 8 },
      board: [{ id: ahri, name: "Ahri", carry: true }, { id: sera, name: "Seraphine" }],
      item_uses: { DA_BlueBuff: { n: 70, holders: [{ id: ahri, n: 61, avg: 3.2 }] } },
    } };
    stats.comp_names = { [sig]: "K/DA Ahri" };
    stats.champion_names[sera] = "Seraphine";
    await route.fulfill({ json: stats });
  });
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto("/#/advisor?compare=" + encodeURIComponent(sig));
  await page.locator(".ranked-toggle").click();
  const ranked = page.getByRole("complementary", { name: "Ranked Mode" });
  const button = (root, name) => root.getByRole("button", { name, exact: true });
  await button(ranked, "Pin K/DA Ahri").click();
  await button(page, "Add Chain Vest").click();
  await button(page, "Your Board").click();
  const stage = page.getByRole("combobox", { name: "Stage", exact: true });
  await stage.selectOption("2-3");
  await expect(button(ranked, "Blue Buff")).toBeVisible();
  await stage.selectOption("3-2");
  await expect(ranked.locator(".rk-title")).toContainText("Missed Unlock · Seraphine");
  await expect(button(ranked, "Unpin K/DA Ahri")).toBeVisible();
  await expect(button(ranked, "Blue Buff")).toHaveCount(0);
  await expect(button(ranked, "Board")).toHaveCount(0);
  expect(await ranked.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await button(ranked, "Show unlocks for K/DA Ahri").click();
  const dialog = page.getByRole("dialog", { name: "Ranked Mode" });
  await expect(dialog.locator(".build-unlocks summary")).toContainText("2-4");
  await expect(dialog.locator(".rk-priorities, .ranked-board")).toHaveCount(0);
  await expect(button(dialog, "Remove Chain Vest")).toBeVisible();
  await button(dialog, "Close").click();

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/#/comps");
  await expect(ranked.locator(".rk-unavailable")).toContainText("Seraphine");
  await expect(ranked.locator(".rk-priorities, .ranked-board")).toHaveCount(0);
  await expect(button(ranked, "Open guide for K/DA Ahri")).toBeEnabled();
  await ranked.getByRole("link", { name: "Build Advisor" }).click();
  await button(page, "Your Board").click();
  await page.getByRole("combobox", { name: "Owned", exact: true }).fill("Seraphine");
  await page.getByRole("listbox", { name: "Owned" }).getByRole("option", { name: "Seraphine", exact: true }).click();
  await expect(button(ranked, "Blue Buff")).toBeVisible();
  await expect(button(ranked, "Board")).toBeVisible();
  await expect(button(ranked, "Unpin K/DA Ahri")).toBeVisible();
  expect((await page.pageErrors()).map(e => e.message)).toEqual([]);
});
