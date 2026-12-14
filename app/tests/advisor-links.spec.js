import { expect, test } from "@playwright/test";

const button = (root, name) => root.getByRole("button", { name, exact: true });
const compare = page => page.getByLabel("Compare For", { exact: true });

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
});

test("planning a recipe from Items replaces stale filters without adding or spending components", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/#/advisor");
  await button(page, "Add Tear Of The Goddess").click();
  await compare(page).selectOption({ index: 1 });
  await page.goto("/#/items");
  await page.getByPlaceholder("Search Items").fill("Blue Buff");
  await button(page, "Open Details for Blue Buff").click();
  await page.getByRole("link", { name: "Plan This Item" }).click();
  await expect(page).toHaveURL(/#\/advisor$/);
  await expect(compare(page)).toHaveValue("");
  await expect(page.locator(".ip-detail-name h3")).toHaveText("Blue Buff");
  await expect(page.locator(".ip-detail-name h3")).toBeInViewport();
  await expect(button(page, "Complete with Tear Of The Goddess")).toBeInViewport();
  await expect(button(page, "Remove Tear Of The Goddess")).toContainText("× 1");
  await expect(page.locator(".ip-built")).toHaveCount(0);
  await button(page, "Clear").click();
  await page.reload();
  await expect(page.getByRole("searchbox", { name: "Search Recipes" })).toHaveValue("");
  await expect(button(page, "Clear")).toBeDisabled();
});

test("Plan Items uses the expanded comp and can also return from an Advisor guide", async ({ page }) => {
  await page.goto("/#/comps");
  const row = page.locator(".comp-entry").first();
  const title = row.locator(".comp-title button");
  const name = await title.innerText();
  await title.click();
  await row.getByRole("link", { name: "Plan Items" }).click();
  await expect(page).toHaveURL(/#\/advisor$/);
  await expect(compare(page).locator("option:checked")).toHaveText(name);
  await compare(page).selectOption("");
  await button(page, "Add Recurve Bow").click();
  await button(page, "Add B.F. Sword").click();
  const build = page.locator(".advisor-board[data-featured] .advisor-open");
  const target = (await build.getAttribute("aria-label")).replace(/^View Build for /, "");
  await build.click();
  await page.getByRole("dialog").getByRole("link", { name: "Plan Items" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(compare(page).locator("option:checked")).toHaveText(target);
  await expect(page.locator(".ip-header h2")).toContainText("2");
  await expect(page).toHaveURL(/#\/advisor$/);
  await compare(page).selectOption("");
  await page.reload();
  await expect(compare(page)).toHaveValue("");
});
