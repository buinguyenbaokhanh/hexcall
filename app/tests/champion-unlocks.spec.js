import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  await page.goto("/#/champions");
  await page.getByPlaceholder("Name, Trait, Class or Role").fill("Sona");
});

test("Sona's unlock is visible on hover and in the keyboard-accessible champion details", async ({ page }) => {
  const portrait = page.locator(".db-champion .champion-trigger");
  await expect(portrait.locator(".db-lock")).toBeVisible();
  await portrait.hover();
  const preview = page.locator("#champion-preview");
  const rule = preview.getByRole("region", { name: "How to unlock Sona" });
  await expect(rule).toContainText(/10/);
  await expect(rule).toContainText(/20/);
  await expect(rule).toContainText(/Collab/);
  await expect(rule).toContainText(/3/);
  await expect(preview.locator(".peek-bonuses")).toContainText("8 times");
  const text = await rule.innerText();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Open Details for Sona" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".db-detail .champion-unlock")).toHaveText(text, { useInnerText: true });
  await page.getByPlaceholder("Name, Trait, Class or Role").fill("Leona");
  await expect(portrait.locator(".db-lock")).toHaveCount(0);
  await portrait.hover();
  await expect(preview.getByRole("heading")).toHaveText("Leona");
  await expect(preview.locator(".champion-unlock")).toHaveCount(0);
});

test.describe("small phone", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 600 } });

  test("the unlock fits at the top of the pinned stats and leaves ranked results accessible", async ({ page }) => {
    await page.locator(".db-champion .champion-trigger").tap();
    const dialog = page.getByRole("dialog", { name: "Sona Stats" });
    await expect(dialog.locator(".champion-unlock")).toBeInViewport({ ratio: 1 });
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await dialog.getByRole("button", { name: "Ranked Results" }).tap();
    await expect(dialog.locator("#peek-sample")).toBeVisible();
    await dialog.getByRole("button", { name: "Close Champion Stats" }).tap();
    await expect(dialog).toHaveCount(0);
  });
});
