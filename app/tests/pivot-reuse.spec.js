import { expect, test } from "@playwright/test";

const button = (root, name) => root.getByRole("button", { name, exact: true });

async function pivots(page, recorded = true) {
  await page.route(/^https:\/\//, route => route.abort());
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    const [x, y, z] = Object.keys(stats.comps);
    const [a, b, c, d, e] = Object.keys(stats.champion_names);
    const [one, two, other] = ["DA_GiantSlayer", "DA_SpearOfShojin", "DA_LastWhisper"];
    const use = id => ({ n: 40, holders: [{ id, n: 40 }] });
    const comp = (sig, avg, lineup_ids, item_uses, items) => ({
      ...stats.comps[sig], avg_placement: avg, lineup_ids, item_uses, profile: { carry: lineup_ids[0] },
      board: lineup_ids.map((id, index) => ({ id, name: stats.champion_names[id],
        carry: index === 0, items: index === 0 ? items : [] })),
    });
    stats.comps = {
      [x]: comp(x, 3, [a, b, c], { [one]: use(a), [two]: use(a), [other]: use(b) }, recorded ? [one, two, other] : []),
      [y]: comp(y, 4, [a, b, d], { [one]: use(a), [two]: use(d) }),
      [z]: comp(z, 5, [e, d], { [one]: use(e), [two]: use(d) }),
    };
    stats.comp_names = { [x]: "Start", [y]: "Closest", [z]: "Best Items" };
    await route.fulfill({ json: stats });
  });
  await page.goto("/#/comps");
  const row = page.locator(".comp-entry").first();
  await row.locator(".view-comp").click();
  await button(row, "Matchups & Pivots").click();
  return row.getByRole("region", { name: "Pivot Options" });
}

test("a full item transfer can beat a closer roster without assuming free removals", async ({ page }) => {
  const panel = await pivots(page);
  await expect(button(panel, "Pivot to Closest")).toHaveAttribute("aria-pressed", "true");
  await button(panel, "Reuse Items").click();
  await expect(button(panel, "Pivot to Best Items")).toHaveAttribute("aria-pressed", "true");
  await expect(panel.locator(".pv-transfer")).toHaveCount(2);
  await expect(panel.locator(".pv-transfer button")).toHaveCount(2);
  await expect(panel).toContainText("2 of 3");
  await page.setViewportSize({ width: 320, height: 800 });
  await button(panel, "Pivot to Closest").click();
  await expect(panel.locator(".pv-transfers")).toContainText("Keep on");
  await expect(panel.locator(".pv-transfers")).toContainText("Requires removal");
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await button(panel, "Open Guide").click();
  await expect(page.getByRole("dialog", { name: "Closest" })).toBeVisible();
  expect(await page.pageErrors()).toEqual([]);
});

test("popular individual items cannot stand in for a recorded carry build", async ({ page }) => {
  const panel = await pivots(page, false);
  await button(panel, "Reuse Items").click();
  await expect(panel).toContainText("No recorded carry build");
  await expect(button(panel, "Open Guide")).toHaveCount(0);
  await button(panel, "Keep Champions").click();
  await expect(button(panel, "Pivot to Closest")).toHaveAttribute("aria-pressed", "true");
});
