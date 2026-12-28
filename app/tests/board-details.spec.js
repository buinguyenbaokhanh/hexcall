import { test, expect } from "@playwright/test";

test("optional fight and unit details follow the board across advisors and expire on sale", async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#/advisor?mode=pivot");
  const field = name => page.getByLabel(name, { exact: true });
  const button = name => page.getByRole("button", { name, exact: true });
  const details = page.locator(".ad-details summary");
  const stars = page.getByRole("combobox", { name: / Stars$/ });
  const copies = page.getByRole("combobox", { name: / Copies$/ });
  const xp = field("Gold to next level");
  const owned = page.getByRole("combobox", { name: "Owned", exact: true });
  const addUnit = async () => {
    await owned.focus();
    await owned.press("Enter");
  };
  await expect(details).toBeVisible();
  await expect(xp).toBeHidden();
  await details.click();
  await expect(xp).toBeDisabled();
  await page.getByRole("combobox", { name: "Level", exact: true }).selectOption("7");
  await xp.fill("28");
  await page.getByRole("combobox", { name: "Recent Fights", exact: true }).selectOption("losing");
  await field("Item Removers").fill("1");
  await addUnit();
  const round = page.getByRole("region", { name: "Round Plan" });
  for (const name of ["Play Now", "Next Move", "Late-game Upgrade"]) {
    await expect(round.getByRole("heading", { name, exact: true })).toBeVisible();
  }
  await stars.selectOption("2");
  await expect(copies).toHaveValue("");
  await copies.selectOption("8");
  await expect(stars).toHaveValue("2");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await page.getByRole("link", { name: "Item Planner", exact: true }).click();
  await page.reload();
  await expect(round.locator(".round-units")).toContainText("2★");
  await expect(button("Your Board")).toContainText("Losing · 28g to level · 1 remover");
  await button("Your Board").click();
  await details.click();
  await expect(copies).toHaveValue("8");
  await expect(stars).toHaveValue("2");
  await copies.selectOption("9");
  await expect(stars).toHaveValue("3");
  await stars.selectOption("1");
  await expect(copies).toHaveValue("");
  await copies.selectOption("4");
  await page.getByRole("button", { name: /^Remove .* from Owned$/ }).click();
  await addUnit();
  await expect(stars).toHaveValue("");
  await expect(copies).toHaveValue("");
  await page.getByRole("combobox", { name: "Level", exact: true }).selectOption("8");
  await expect(xp).toHaveValue("");
  await button("Clear Board & Items").click();
  await expect(page.getByRole("combobox", { name: "Recent Fights", exact: true })).toHaveValue("");
  await expect(field("Item Removers")).toHaveValue("");
  await expect(stars).toHaveCount(0);
  await expect(round).toHaveCount(0);
  expect(await page.pageErrors()).toEqual([]);
});
