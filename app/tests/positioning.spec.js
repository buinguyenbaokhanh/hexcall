import { expect, test } from "@playwright/test";

const championName = (label) => label.replace(/, (?:Carry, )?Row [1-4], Column [1-7]$/, "");

// Keep the published lineup. Exercise all states even when a new patch
// arrives before its attack ranges or the portrait CDN is unavailable.
async function openGuide(page, data = "ranges") {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.route("**/data/champion-meta.json*", async (route) => {
    const catalog = await (await route.fetch()).json();
    for (const unit of Object.values(catalog)) {
      if (data === "ranges") unit.attack_range ||= 1;
      else {
        delete unit.attack_range;
        delete unit.stats;
        if (data === "none") {
          delete unit.role;
          delete unit.role_group;
        }
      }
    }
    await route.fulfill({ json: catalog });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Card View with Champion Names" }).click();
  await page.locator(".comp-title button").first().click();
  const region = page.getByRole("region", { name: data === "none" ? "Sample Lineup" : "Recommended Positioning" });
  await expect(region).toBeVisible();
  return region;
}

test("a portrait loading under a stationary cursor leaves Escape for the build guide", async ({ page }) => {
  const guide = await openGuide(page);
  const hex = guide.locator("button.position-hex").first();
  // A layout change generates pointerover without a corresponding pointermove.
  await hex.dispatchEvent("pointerover", { pointerType: "mouse" });
  await page.keyboard.press("Escape");
  await expect(page.locator(".hc-dialog")).toHaveCount(0);
});

test("keyboard selection follows a champion through both board orientations", async ({ page }) => {
  const guide = await openGuide(page);
  const field = guide.locator(".position-field");
  await expect(field.locator(".position-hex")).toHaveCount(28);
  // Column 4 is its own reflection, so choose an off-centre champion.
  const next = field.getByRole("button", { pressed: false, name: /Column [123567]$/ }).first();
  const label = await next.getAttribute("aria-label");
  const name = championName(label);
  const column = Number(label.at(-1));
  const mirrored = label.slice(0, -1) + (8 - column);
  await next.hover();
  await expect(page.locator(".champion-preview h3")).toHaveText(name);
  await page.keyboard.press("Escape");
  const x = (await next.boundingBox()).x;
  await next.press("Enter");
  const selected = field.getByRole("button", { pressed: true });
  const detail = guide.locator(".position-unit strong");
  const displayedColumn = guide.locator(".position-coordinates div").filter({ hasText: "Column" }).locator("dd");
  await expect(selected).toHaveAccessibleName(label);
  await expect(detail).toHaveText(name);
  await expect(displayedColumn).toHaveText(String(column));
  const flip = guide.getByRole("button", { name: "Mirror Board" });
  await flip.press("Space");
  await expect(flip).toHaveAttribute("aria-pressed", "true");
  await expect(selected).toHaveAccessibleName(mirrored);
  await expect.poll(async () => (await selected.boundingBox()).x).not.toBe(x);
  await expect(detail).toHaveText(name);
  await expect(displayedColumn).toHaveText(String(8 - column));
  await flip.press("Space");
  await expect(flip).toHaveAttribute("aria-pressed", "false");
  await expect(selected).toHaveAccessibleName(label);
  await expect(displayedColumn).toHaveText(String(column));
});

test.describe("narrow phones", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 700 } });
  test("the board fits the guide and shows stats for the tapped champion", async ({ page }) => {
    const guide = await openGuide(page);
    const field = guide.locator(".position-field");
    const next = field.getByRole("button", { pressed: false }).first();
    const label = await next.getAttribute("aria-label");
    await next.tap();
    await expect(field.getByRole("button", { pressed: true })).toHaveAccessibleName(label);
    const detail = guide.locator(".position-detail");
    const name = championName(label);
    await expect(detail.locator(".position-unit strong")).toHaveText(name);
    for (const part of [guide, field, detail]) {
      expect(await part.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
    await detail.getByRole("button", { name: /Champion Stats/ }).tap();
    await expect(page.locator(".champion-dialog h3")).toHaveText(name);
    await page.getByRole("button", { name: "Close Champion Stats" }).tap();
    await expect(field.getByRole("button", { pressed: true })).toHaveAccessibleName(label);
  });
});

test("a role-only patch keeps the whole lineup and labels suggestions without inventing range", async ({ page }) => {
  const guide = await openGuide(page, "roles");
  const level = Number((await guide.locator(".position-level").innerText()).replace("Level ", ""));
  await expect(guide.locator("button.position-hex")).toHaveCount(level);
  await expect(guide.locator(".position-intro")).toContainText("Role-based positions");
  await expect(guide.locator(".position-coordinates dd").last()).toHaveText("—");
  await guide.getByRole("button", { name: "Mirror Board" }).click();
  await expect(guide.locator("button.position-hex")).toHaveCount(level);
  await expect(guide.locator(".position-coordinates dd").last()).toHaveText("—");
});

test("missing ranges and roles keep the sampled lineup inspectable without a suggested board", async ({ page }) => {
  const guide = await openGuide(page, "none");
  await expect(guide.getByRole("button", { name: "Mirror Board" })).toHaveCount(0);
  await guide.getByRole("button", { name: /^Inspect / }).first().click();
  await expect(page.locator(".champion-dialog")).toBeVisible();
});
