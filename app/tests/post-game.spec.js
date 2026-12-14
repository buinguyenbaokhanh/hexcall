import { expect, test } from "@playwright/test";

const xayah = "DA_Heavenscale19 :: DA_Xayah19";
const mf = "DA_Jazz19 :: DA_MissFortune19";
const button = (root, name) => root.getByRole("button", { name, exact: true });
const coaching = page => page.getByRole("region", { name: "Post-Game Coaching" });
const journal = page => page.getByRole("region", { name: "Match Journal" });
const fitPhone = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth))
  .toBeLessThanOrEqual(320);

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  // The daily feed may change. Give the player exactly one supported alternative.
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    const team = (carry, tank) => {
      const lineup_ids = [carry, tank];
      return {
        n: 500, avg_placement: 4.2, top4_rate: .55, lineup_ids, lineup_level: 9,
        profile: { carry, finish_level: 9 }, levels: [{ level: 9, pct: .7, avg: 3.8 }],
        board: lineup_ids.map(id => ({ id, name: stats.champion_names[id], carry: id === carry,
          star: "2", items: id === carry ? ["DA_SpearOfShojin"] : [] })),
        item_uses: { DA_SpearOfShojin: { n: 100, holders: [{ id: carry, n: 80, avg: 4.2 }] } },
      };
    };
    stats.comps = {
      [xayah]: team("DA_Xayah19", "DA_Wukong19"),
      [mf]: team("DA_MissFortune19", "DA_DrMundo19"),
    };
    stats.comp_names = { [xayah]: "Gu Feng Xayah", [mf]: "Jazz Miss Fortune" };
    stats.unit_items = { DA_Xayah19: [{ n: 100, avg_placement: 4.1,
      items: ["DA_LastWhisper", "DA_Deathblade", "DA_SpearOfShojin"] }] };
    await route.fulfill({ json: stats });
  });
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map(e => e.message)).toEqual([]);
});

test("a contested finish suggests a pivot using the logged item and preserves zero gold on edit", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const posts = [];
  page.on("request", req => { if (req.method() === "POST") posts.push(req.url()); });
  await page.goto("/#/review");
  const level = page.getByRole("combobox", { name: "Final Level" });
  const gold = page.getByRole("spinbutton", { name: "Gold Left" });
  const stars = page.getByRole("combobox", { name: "Carry Stars" });
  await button(page, "Choose Gu Feng Xayah").click();
  await page.getByRole("radio", { name: "6th" }).check();
  await button(page, "Match Details").click();
  await level.selectOption("8");
  await gold.fill("0");
  await stars.selectOption("2");
  await button(page, "Contested").click();
  await page.getByRole("searchbox", { name: "Search Carry Items" }).fill("Shojin");
  await button(page, "Add Spear of Shojin").click();
  await fitPhone(page);
  await button(page, "Add Match").click();
  const card = coaching(page);
  await expect(card).toContainText("Gu Feng Xayah");
  await expect(card).toContainText(/Level 8/i);
  await expect(card).toContainText(/0 Gold/i);
  await expect(card).toContainText(/2\s*★\s*Xayah/);
  await expect(card).toContainText(/scout/i);
  await expect(card).toContainText("Miss Fortune");
  await expect(button(card, "Practice This")).toBeVisible();
  await fitPhone(page);
  await page.reload();
  await button(card, "Edit Match Details").click();
  await expect(level).toHaveValue("8");
  await expect(gold).toHaveValue("0");
  await expect(stars).toHaveValue("2");
  await expect(button(page, "Contested")).toHaveAttribute("aria-pressed", "true");
  await expect(button(page, "Remove Spear of Shojin")).toBeVisible();
  await page.getByRole("radio", { name: "3rd" }).check();
  await level.selectOption("9");
  await button(page, "Save Changes").click();
  await page.reload();
  await expect(page.locator(".journal-summary dd")).toHaveText(["1", "3.00", "100%", "0"]);
  await expect(card).toContainText("3rd");
  await expect(card).toContainText(/Level 9/i);
  await button(card, "Edit Match Details").click();
  await expect(level).toHaveValue("9");
  expect(posts).toEqual([]);
});

test("legacy and missing comps stay reviewable alongside quick entries without guessing what went wrong", async ({ page }) => {
  const prior = [
    { sig: xayah, name: "Gu Feng Xayah", place: 6, at: 1738100000000 },
    { sig: "old :: unavailable", name: "Old Lineup", place: 7, at: 1738000000000 },
  ];
  await page.goto("/#/review");
  await page.evaluate(rows => localStorage.setItem("hexcall:journal:19", JSON.stringify(rows)), prior);
  await page.reload();
  const card = coaching(page);
  await expect(card).toContainText("Gu Feng Xayah");
  await expect(card).not.toContainText(/you (?:were contested|missed upgrades|lost HP|held too much gold)/i);
  await button(page, "Choose Jazz Miss Fortune").click();
  await page.getByRole("radio", { name: "1st" }).check();
  await button(page, "Add Match").click();
  await expect(card).toContainText("Jazz Miss Fortune");
  await expect(page.locator(".journal-summary dd")).toHaveText(["3", "4.67", "33%", "1"]);
  await button(journal(page), "Review Gu Feng Xayah").click();
  await expect(card).toContainText("6th");
  await button(journal(page), "Review Old Lineup").click();
  await expect(card).toContainText("Old Lineup");
  await expect(card).toContainText(/no ranked sample/i);
  await expect(card).not.toContainText(/Gu Feng Xayah|Jazz Miss Fortune|NaN|undefined/);
  await button(journal(page), "Clear All").click();
  await button(page.getByRole("dialog"), "Delete All Matches").click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".journal-summary dd")).toHaveText(["0", "—", "—", "0"]);
});

test("practice follows explicit check-ins across reloads, edits and deletions", async ({ page }) => {
  await page.goto("/#/review");
  const goal = page.getByRole("region", { name: "Practice Goal" });
  const check = page.getByRole("group", { name: "Practice Check-In" });
  async function add(placement, response) {
    await button(page, "Choose Gu Feng Xayah").click();
    await page.getByRole("radio", { name: placement }).check();
    if (response) await button(check, response).click();
    await button(page, "Add Match").click();
  }
  await add("2nd");
  await button(coaching(page), "Practice This").click();
  await expect(goal).toContainText("Scout the Final Fight");
  await add("4th", "Yes");
  await add("5th");
  await add("8th", "No");
  await page.reload();
  await expect(goal).toContainText("1 of 2 check-ins");
  await button(journal(page), "Edit Gu Feng Xayah").nth(1).click();
  await button(check, "Yes").click();
  await button(page, "Save Changes").click();
  await expect(goal).toContainText("2 of 3 games");
  await expect(check).toHaveCount(0);
  await button(journal(page), "Delete Gu Feng Xayah").first().click();
  await button(page.getByRole("dialog"), "Delete Match").click();
  await expect(goal).toContainText("2 of 2 check-ins");
  await add("3rd", "No");
  await expect(goal).toContainText("2 of 3 games");
  await button(goal, "Finish").click();
  await expect(goal).toHaveCount(0);
  await button(coaching(page), "Practice This").click();
  await button(check, "Yes").click();
  await button(goal, "End Practice").click();
  await button(coaching(page), "Practice This").click();
  await expect(button(check, "Yes")).toHaveAttribute("aria-pressed", "false");
  await expect(goal).toContainText("Game 1");
});

test("the third-item recipe and practice question reflect the actual pair", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/#/review");
  await button(page, "Choose Gu Feng Xayah").click();
  await page.getByRole("radio", { name: "3rd" }).check();
  await button(page, "Match Details").click();
  for (const name of ["Spear of Shojin", "Last Whisper"]) {
    await page.getByRole("searchbox", { name: "Search Carry Items" }).fill(name);
    await button(page, "Add " + name).click();
  }
  await button(page, "Add Match").click();
  const card = coaching(page);
  await expect(card).toContainText("100 boards");
  await expect(card.locator(".pg-recipe")).toContainText(/B.F. Sword.*B.F. Sword.*Deathblade/);
  await fitPhone(page);
  await button(card, "Practice This").click();
  await expect(page.getByRole("group", { name: "Practice Check-In" })).toContainText("third carry item");
});
