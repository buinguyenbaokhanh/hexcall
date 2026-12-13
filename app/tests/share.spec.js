import { expect, test } from "@playwright/test";

const sample = (page) => page.getByLabel("Ranked Match Sample", { exact: true });

test.beforeEach(async ({ context }) => {
  await context.route(/^https:\/\//, (route) => route.abort());
});

test("a copied guide link opens the same comp and sample on a fresh page", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  const initial = await sample(page).inputValue();
  const choices = await sample(page).locator("option").evaluateAll((options) => options.map((o) => o.value));
  const selected = choices.find((value) => value !== initial) || initial;
  await sample(page).selectOption(selected);
  await expect(sample(page)).toHaveValue(selected);
  await expect(page.getByRole("button", { name: "Refresh Data" })).toBeEnabled();
  await page.getByRole("button", { name: "Card View with Champion Names" }).click();
  const card = page.locator(".comp-title button").first();
  const name = await card.innerText();
  await card.click();
  const guide = page.getByRole("dialog", { name, exact: true });
  await guide.getByRole("button", { name: "Copy Comp Link", exact: true }).click();
  await expect(guide.getByRole("button", { name: "Copied", exact: true })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(new URL(link).origin).toBe(new URL(page.url()).origin);
  const params = new URLSearchParams(new URL(link).hash.split("?")[1]);
  expect(params.get("slice")).toBe(selected);
  expect(params.get("comp")).toBeTruthy();

  const receiver = await context.newPage();
  await receiver.goto(link);
  await expect(sample(receiver)).toHaveValue(selected);
  await expect(receiver.getByRole("dialog", { name, exact: true }).locator(".comp-detail")).toBeVisible();
  await receiver.keyboard.press("Escape");
  await expect(receiver).toHaveURL(/#\/comps$/);
  await receiver.reload();
  await expect(receiver.locator(".comp-entry").first()).toBeVisible();
  await expect(receiver.getByRole("dialog")).toHaveCount(0);
});

test("an expired comp link keeps the search usable and clears its stale parameters", async ({ page }) => {
  await page.goto("/#/comps?comp=expired&slice=global-all&q=Ahri");
  await expect(page.getByText(/shared comp is unavailable/)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/#\/comps\?q=Ahri$/);
  await expect(page.getByPlaceholder("Comp, Champion, Trait or Item")).toHaveValue("Ahri");
  await page.getByRole("button", { name: "Dismiss", exact: true }).click();
  await expect(page.getByText(/shared comp is unavailable/)).toHaveCount(0);
});

test("the row and the positioning example copy the same sampled roster", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const rowCode = "023f03f241642e43043f442444000000TFTSet19";
  const boardCode = "023e93ee3fb40141141241842c43943eTFTSet19";
  await page.route("**/data/global-all.json*", async (route) => {
    const stats = await (await route.fetch()).json();
    for (const comp of Object.values(stats.comps)) {
      comp.team_code = rowCode;
      comp.lineup_code = boardCode;
    }
    await route.fulfill({ json: stats });
  });
  await page.goto("/");
  await sample(page).selectOption("global-all");
  await expect(page.getByRole("button", { name: "Refresh Data" })).toBeEnabled();
  const row = page.locator(".comp-entry").first();
  await row.getByRole("button", { name: "Copy Team Code" }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(boardCode);
  await row.locator(".view-comp").click();
  await row.getByRole("button", { name: "Copy Board Code" }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(boardCode);
  await expect(row).toHaveAttribute("data-open", "true");
});
