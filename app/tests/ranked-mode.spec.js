import { expect, test } from "@playwright/test";
import { mockApexSample } from "./mock-sample.js";

const button = (root, name) => root.getByRole("button", { name, exact: true });
const mode = page => button(page.locator(".site-header"), "Ranked Mode");
const desk = page => page.getByRole("complementary", { name: "Ranked Mode" });
const sig = "DA_KDA19 :: DA_Sona19";
const tear = "Tear Of The Goddess";

// Keep the two targets and holder counts stable across daily sample updates.
function comp(name, avg, item) {
  const id = "DA_" + name + "19";
  return {
    n: 500, avg_placement: avg, top4_rate: .66, win_rate: .2, play_rate: .01,
    board: [{ id, name, carry: true }, { id: "DA_Rell19", name: "Rell" }],
    lineup_ids: [id, "DA_Rell19"], profile: { carry: id, finish_level: 8 },
    item_uses: { [item]: { n: 80, avg, holders: [{ id, n: 80, avg, share: 1 }] } },
  };
}

test.use({ viewport: { width: 1366, height: 768 } });
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    stats.comps = { vayne: comp("Vayne", 3.6, "DA_InfinityEdge"), [sig]: comp("Sona", 3.1, "DA_BlueBuff") };
    stats.comp_names = { [sig]: "K/DA Sona", vayne: "Demon Vision Vayne" };
    await route.fulfill({ json: stats });
  });
});
test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map(error => error.message)).toEqual([]);
});

test("Ranked Mode labels role-based suggestions and still places Sona behind Rell", async ({ page }) => {
  await page.route("**/data/champion-meta.json*", async route => {
    const catalog = await (await route.fetch()).json();
    for (const unit of Object.values(catalog)) {
      delete unit.attack_range;
      delete unit.stats;
    }
    await route.fulfill({ json: catalog });
  });
  await page.goto("/#/comps");
  await mode(page).click();
  const board = desk(page).locator(".ranked-board");
  await expect(board).toContainText("Role-based positions");
  await expect(board.getByRole("button", { name: /Sona, Carry, Row 4/ })).toBeVisible();
  await expect(board.getByRole("button", { name: /Rell, Row 1/ })).toBeVisible();
});

test("the preview follows filters until pinned, independently of bookmarks and the normal layout", async ({ page }) => {
  await page.goto("/#/comps");
  await expect(mode(page)).toHaveAttribute("aria-pressed", "false");
  await expect(desk(page)).toHaveCount(0);
  await mode(page).click();
  const filter = page.getByLabel("Filter Current Comps", { exact: true });
  await expect(button(desk(page), "Pin K/DA Sona")).toBeVisible();
  await filter.fill("Vayne");
  await expect(button(desk(page), "Pin Demon Vision Vayne")).toBeVisible();
  const main = page.getByRole("main");
  await button(main, "Pin Demon Vision Vayne").click();
  await expect(button(main, "Save Demon Vision Vayne")).toHaveAttribute("aria-pressed", "false");
  await filter.fill("Sona");
  await button(main, "Save K/DA Sona").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(mode(page)).toHaveAttribute("aria-pressed", "true");
  await expect(filter).toHaveValue("Sona");
  await expect(button(main, "Unsave K/DA Sona")).toBeVisible();
  await button(desk(page), "Unpin Demon Vision Vayne").click();
  await expect(button(desk(page), "Pin K/DA Sona")).toBeVisible();
  await mode(page).click();
  await expect(desk(page)).toHaveCount(0);
  await expect(button(main, "List View")).toHaveAttribute("aria-pressed", "true");
  await expect(filter).toHaveValue("Sona");
});

test("a legacy Compact Mode preference migrates and an explicit exit takes precedence on reload", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hexcall:compact", "1"));
  await page.goto("/#/comps");
  await expect(desk(page)).toBeVisible();
  await mode(page).click();
  await page.reload();
  await expect(mode(page)).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".comp-entry")).toHaveCount(2);
  await expect(desk(page)).toHaveCount(0);
});

test("the Advisor shares components and undo while a recipe link leaves the pin intact", async ({ page }) => {
  await page.goto("/#/comps");
  await mode(page).click();
  const panel = desk(page);
  await button(panel, "Pin K/DA Sona").click();
  const add = button(panel, "Add " + tear);
  await add.click();
  await expect(panel.getByText(/Blue Buff · Needs Tear/)).toBeVisible();
  await add.click();
  await expect(panel.getByText(/Ready to build · Blue Buff/)).toBeVisible();
  const targetLink = panel.getByRole("link", { name: "Build Advisor" });
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: "Build Advisor" })).toHaveAttribute("href", await targetLink.getAttribute("href"));
  await targetLink.click();
  const compare = page.getByLabel("Compare For", { exact: true });
  await expect(compare).toHaveValue(sig);
  const main = page.getByRole("main");
  await expect(button(main, "Remove " + tear)).toContainText("× 2");
  await page.goto("/#/advisor?item=DA_BlueBuff");
  await expect(compare).toHaveValue("");
  await expect(main.locator(".ip-detail-name h3")).toHaveText("Blue Buff");
  await expect(button(panel, "Unpin K/DA Sona")).toBeVisible();
  await button(main, "Undo").click();
  await expect(button(main, "Remove " + tear)).toContainText("× 1");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Team Comps" }).click();
  await expect(add).toHaveAttribute("data-held", "1");
  await button(panel, "Clear Items").click();
  await expect(button(panel, "Remove " + tear)).toHaveCount(0);
  await button(panel, "Undo").click();
  await expect(add).toHaveAttribute("data-held", "1");
});

test("changing samples never substitutes a different board for an unavailable pin", async ({ page }) => {
  await mockApexSample(page, stats => {
    stats.comps = { vayne: comp("Vayne", 3.6, "DA_InfinityEdge") };
    stats.comp_names = { vayne: "Demon Vision Vayne" };
  });
  await page.goto("/#/comps");
  await mode(page).click();
  await button(desk(page), "Pin K/DA Sona").click();
  const sample = page.getByLabel("Ranked Match Sample", { exact: true });
  await sample.selectOption("global-apex");
  await expect(desk(page)).toContainText("Pinned comp unavailable in this sample");
  await expect(desk(page).getByRole("region", { name: "Item Priorities" })).toHaveCount(0);
  await sample.selectOption("global-all");
  await expect(button(desk(page), "Unpin K/DA Sona")).toBeVisible();
  await expect(button(desk(page), "Blue Buff")).toBeVisible();
});

test.describe("Ranked Mode on touch", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test("a recipe tap opens only the recipe and Board mirrors the carry across the back row", async ({ page }) => {
    await page.clock.install();
    await page.goto("/#/comps");
    await button(page, "More").tap();
    const menu = page.getByRole("dialog", { name: "Browse HexCall" });
    await button(menu, "Ranked Mode").tap();
    await button(menu, "Close").tap();
    const buff = button(desk(page), "Blue Buff");
    await buff.tap();
    await page.clock.runFor(400);
    await expect(page.getByRole("tooltip").locator(".recipe-part")).toHaveText([/Tear/, /Tear/]);
    await expect(page.locator(".champion-preview, .champion-dialog, .hc-dialog")).toHaveCount(0);
    await buff.tap();
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await button(desk(page), "Board").tap();
    const dialog = page.getByRole("dialog", { name: "Ranked Mode" });
    const board = dialog.getByRole("region", { name: "Positioning" });
    await expect(button(board, "Inspect Sona, Carry, Row 4, Column 7")).toBeVisible();
    await button(board, "Mirror Board").tap();
    await expect(button(board, "Mirror Board")).toHaveAttribute("aria-pressed", "true");
    await expect(button(board, "Inspect Sona, Carry, Row 4, Column 1")).toBeVisible();
    await button(dialog, "Close").tap();
    await expect(dialog).toHaveCount(0);
    await expect(buff).toBeVisible();
    await button(desk(page), "Board").tap();
    await expect(button(board, "Mirror Board")).toHaveAttribute("aria-pressed", "true");
    await button(dialog, "Close").tap();
  });
});
