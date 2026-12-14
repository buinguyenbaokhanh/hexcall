import { expect, test } from "@playwright/test";

const button = (root, name) => root.getByRole("button", { name, exact: true });

async function prepare(page, mode) {
  await page.route(/^https:\/\//, route => route.abort());
  // Keep one full pivot and one that opens only when Last Whisper is delayed.
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    const team = (carry, tank, full = true) => {
      const lineup_ids = [carry, tank].map(name => "DA_" + name + "19");
      const items = [["DA_SpearOfShojin", ...(full ? ["DA_LastWhisper"] : [])], ["DA_GargoyleStoneplate"]];
      const board = lineup_ids.map((id, i) => ({ id, name: stats.champion_names[id], carry: !i, items: items[i] }));
      const item_uses = Object.fromEntries(board.flatMap(unit => unit.items.map(id =>
        [id, { n: 100, holders: [{ id: unit.id, n: 80, avg: 4.2 }] }])));
      return { n: 500, avg_placement: 4.2, top4_rate: .55, board, lineup_ids, item_uses,
        profile: { carry: lineup_ids[0], finish_level: 9 } };
    };
    stats.comps = { x: team("Xayah", "Wukong"), m: team("MissFortune", "DrMundo"), s: team("Senna", "Amumu", false) };
    stats.comp_names = { x: "Gu Feng Xayah", m: "Jazz Miss Fortune", s: "True Damage Senna" };
    await route.fulfill({ json: stats });
  });
  await page.addInitScript(mode => {
    window.calls = [];
    Object.defineProperty(window, "LanguageModel", { configurable: true, value: {
      availability: async () => mode === "downloadable" ? mode : "available",
      create: async () => {
        window.calls.push("create");
        return {
          prompt: async prompt => {
            const { facts } = JSON.parse(prompt);
            window.calls.push("prompt");
            const fact = facts.at(-1);
            window.chosenFact = fact.text;
            if (mode === "invalid") return JSON.stringify({ ids: [fact.id, "invented winner"] });
            if (mode === "late") await new Promise(resolve => { window.release = resolve; });
            return JSON.stringify({ ids: [fact.id] });
          },
          destroy: () => window.calls.push("destroy"),
        };
      },
    } });
  }, mode);
  await page.goto("/#/advisor");
  await page.getByLabel("Compare For", { exact: true }).selectOption({ label: "Gu Feng Xayah" });
  for (const part of ["B.F. Sword", "Recurve Bow", "Tear Of The Goddess", "Sparring Gloves", "Chain Vest", "Negatron Cloak"]) {
    await button(page, "Add " + part).click();
  }
  const coach = page.getByRole("region", { name: "Build Explanation" });
  await expect(coach).toContainText("Xayah");
  await expect(coach).toContainText(/Spear of Shojin|Last Whisper/);
  return coach;
}

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map(e => e.message)).toEqual([]);
});

test("instant explanations follow crafting and Undo without a model download or server request", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const posts = [];
  page.on("request", r => { if (r.method() === "POST") posts.push(r.url()); });
  const coach = await prepare(page, "downloadable");
  await expect(button(coach, "AI Brief")).toHaveCount(0);
  await button(coach, "Risks").click();
  await expect(coach).toContainText(/separate matches|loadout|appeared together/);
  const pivot = button(coach, "Pivot");
  await pivot.click();
  await expect(coach).toContainText("Jazz Miss Fortune");
  const delay = /Wait on Last Whisper/i;
  await expect(coach).toContainText(delay);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await button(page, "Craft 3 Items").click();
  await pivot.click();
  await expect(coach).toContainText("Jazz Miss Fortune");
  await expect(coach).not.toContainText(delay);
  await button(page, "Undo").click();
  await pivot.click();
  await expect(coach).toContainText(delay);
  expect(await page.evaluate(() => window.calls)).toEqual([]);
  expect(posts).toEqual([]);
});

test("AI runs on request and displays evidence selected from this build", async ({ page }) => {
  const coach = await prepare(page, "valid");
  const brief = button(coach, "AI Brief");
  await expect(brief).toBeVisible();
  expect(await page.evaluate(() => window.calls)).toEqual([]);
  await brief.click();
  await expect(coach).toContainText("AI Summary");
  await expect(coach).toContainText(await page.evaluate(() => window.chosenFact));
  expect(await page.evaluate(() => window.calls)).toEqual(["create", "prompt", "destroy"]);
});

test("an unknown model fact leaves instant advice intact", async ({ page }) => {
  const coach = await prepare(page, "invalid");
  await button(coach, "AI Brief").click();
  await expect(coach).toContainText("Showing the instant explanation.");
  await expect(coach).toContainText("Xayah");
  await expect(coach).not.toContainText(/invented winner|AI Summary/);
});

test("late AI responses never overwrite another question", async ({ page }) => {
  const coach = await prepare(page, "late");
  await button(coach, "AI Brief").click();
  await page.waitForFunction(() => !!window.release);
  await button(coach, "Pivot").click();
  await page.evaluate(() => window.release());
  await expect.poll(() => page.evaluate(() => window.calls)).toContain("destroy");
  await expect(coach).toContainText("Jazz Miss Fortune");
  await expect(coach).not.toContainText("AI Summary");
});
