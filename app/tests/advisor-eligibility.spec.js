import { expect, test } from "@playwright/test";

const sera = "DA_Seraphine19_Indie", sona = "DA_Sona19", ahri = "DA_19_Ahri", jax = "DA_Jax19";
const carry = "DA_Bodyguard19 :: " + sera;
const support = "DA_Bodyguard19 :: " + jax;
const playable = "DA_Choreographer19 :: " + ahri;
const collab = "DA_KDA19 :: " + sona;
const names = { [sera]: "Seraphine", [ahri]: "Ahri", [jax]: "Jax", [sona]: "Sona" };
const button = (page, name) => page.getByRole("button", { name, exact: true });
const select = (page, name) => page.getByRole("combobox", { name, exact: true });
const picks = page => page.locator(".advisor-board .advisor-open strong");

function comp(ids, avg) {
  return {
    n: 300, avg_placement: avg, top4_rate: .68, win_rate: .19, play_rate: .01,
    lineup_ids: ids, profile: { carry: ids[0], finish_level: 8 },
    board: ids.map((id, i) => ({ id, name: names[id], carry: i === 0 })),
    item_uses: { DA_BlueBuff: { n: 100, holders: [
      { id: sera, n: 60, avg: 3.1 }, { id: ahri, n: 40, avg: 3.2 },
    ] } },
  };
}

async function sample(page, comps) {
  await page.route(/^https:\/\//, route => route.abort());
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    stats.comps = comps;
    stats.comp_names = { [carry]: "Bodyguard Seraphine", [support]: "Bodyguard Jax",
      [playable]: "Choreographer Ahri", [collab]: "K/DA Sona" };
    Object.assign(stats.champion_names, names);
    stats.item_holders = { DA_BlueBuff: [{ champion: sera, n: 180 }, { champion: ahri, n: 120 }] };
    await route.fulfill({ json: stats });
  });
}

test("a late stage filters carry, support and variant holders even with a targeted item", async ({ page }) => {
  await sample(page, { [carry]: comp([sera, ahri], 2), [support]: comp([jax, sera, ahri], 3),
    [playable]: comp([ahri], 4) });
  await page.goto("/#/advisor?compare=" + encodeURIComponent(carry));
  await expect(select(page, "Compare For")).toHaveValue(carry);
  await button(page, "Your Board").click();
  const stage = select(page, "Stage");
  await stage.selectOption("2-3");
  await expect(button(page, "Still Achievable")).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Rerolls Before 2-4").fill("3");
  await expect(page.locator(".cu-editor")).toContainText("1 more reroll");
  await stage.selectOption("2-4");
  await expect(picks(page)).toHaveText(["Choreographer Ahri"]);
  await stage.selectOption("3-2");
  await expect(button(page, "Missed Unlock")).toHaveAttribute("aria-pressed", "true");
  await expect(button(page, "Still Achievable")).toBeDisabled();
  await expect(page.locator(".cu-editor")).toContainText("2 lineups excluded");
  await expect(page.locator(".advisor .feed-message")).toContainText("Bodyguard Seraphine excluded");
  await expect(select(page, "Compare For").locator("option:enabled")).toHaveText(["All Comps", "Choreographer Ahri"]);
  await button(page, "Add Tear Of The Goddess").click();
  await button(page, "Add Tear Of The Goddess").click();
  await expect(page.locator(".recommended-build .rb-comp")).toContainText("Choreographer Ahri");
  await expect(page.locator(".ca-holder b")).toHaveText(["Ahri"]);
  await expect(page.locator(".ip-comp")).toHaveCount(1);
  await expect(page.locator(".ip-comp")).toContainText("Ahri · 40 of 100");
  await button(page, "Unlocked").click();
  await expect(page.locator(".recommended-build .rb-comp")).toContainText("Bodyguard Seraphine");
  await expect(page.locator(".advisor .feed-message")).toHaveCount(0);
  await expect(page.locator("#ad-owned")).toHaveValue("");
  await page.reload();
  await button(page, "Your Board").click();
  await expect(stage).toHaveValue("3-2");
  await expect(button(page, "Unlocked")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Missed Unlock").click();
  await expect(page.locator(".recommended-build .rb-comp")).toContainText("Choreographer Ahri");
  await stage.selectOption("2-3");
  await expect(page.getByLabel("Rerolls Before 2-4")).toHaveValue("3");
  await page.getByLabel("Rerolls Before 2-4").fill("4");
  await stage.selectOption("3-2");
  await expect(button(page, "Unlocked")).toHaveAttribute("aria-pressed", "true");
  expect(await page.pageErrors()).toEqual([]);
});

test("Sona progress, manual exclusion, inline confirmation and reset work on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await sample(page, { [collab]: comp([sona], 2) });
  await page.addInitScript(() => sessionStorage.setItem("hexcall:advisor:19:game",
    JSON.stringify({ level: "9", gold: "33", owned: [], contested: [], missed: ["retired"] })));
  await page.goto("/#/advisor");
  await button(page, "Your Board").click();
  await expect(select(page, "Level")).toHaveValue("9");
  await select(page, "Quest Champion").selectOption(sona);
  const counter = page.getByLabel("Collab Inspirations", { exact: true });
  await counter.fill("14");
  await expect(page.locator(".advisor-board .build-unlocks summary")).toContainText("6 more Collab Inspirations");
  await counter.fill("20");
  await expect(page.locator(".cu-editor p")).toContainText("Collab complete. Reach level 10.");
  await select(page, "Level").selectOption("10");
  await expect(button(page, "Unlocked")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".advisor-board .build-unlocks")).toHaveCount(0);
  await button(page, "Still Achievable").click();
  await page.locator(".advisor-board .build-unlocks summary").click();
  await button(page, "Mark Sona Missed").click();
  await expect(picks(page)).toHaveCount(0);
  await expect(page.locator(".advisor-results")).toContainText("No sampled lineup fits");
  await button(page, "Still Achievable").click();
  await page.locator(".advisor-board .build-unlocks summary").click();
  await button(page, "Mark Sona Unlocked").click();
  await expect(picks(page)).toHaveText(["K/DA Sona"]);
  await expect(button(page, "Unlocked")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Clear Board & Items").click();
  await expect(button(page, "Still Achievable")).toHaveAttribute("aria-pressed", "true");
  await expect(counter).toHaveValue("");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(await page.pageErrors()).toEqual([]);
});
