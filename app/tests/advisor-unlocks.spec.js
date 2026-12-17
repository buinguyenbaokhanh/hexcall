import { expect, test } from "@playwright/test";
import { buildUnlocks, emptyGame, nextMove, rankForGame } from "../src/boardAdvice.js";
import { coachFacts } from "../src/coachFacts.js";

const sona = "DA_Sona19", alune = "DA_Alune19", ahri = "DA_19_Ahri";
const comp = {
  lineup_ids: [alune, sona, ahri], profile: { carry: sona, finish_level: 10 },
  board: [{ id: sona, name: "Sona", carry: true }, { id: "DA_Ashe19", name: "Ashe" }],
  n: 302, avg_placement: 2.3, top4_rate: .84, win_rate: .6, play_rate: .003,
  item_uses: { DA_BlueBuff: { n: 226, holders: [{ id: sona, n: 199, avg: 1.87 }] } },
};

test("unlock advice follows actual lineup IDs, current holders and owned champions", () => {
  expect(buildUnlocks(comp).map(row => row.id)).toEqual([sona, alune]);
  expect(buildUnlocks(comp, { ...emptyGame, owned: [sona] }).map(row => row.id)).toEqual([alune]);
  expect(buildUnlocks(comp, { ...emptyGame, owned: [sona, alune] })).toHaveLength(0);
  expect(buildUnlocks({ board: comp.board }).map(row => row.id)).toEqual([sona, "DA_Ashe19"]);
  const game = { ...emptyGame, level: "10" };
  expect(nextMove(comp, game, {})).toMatch(/Sona.*20.*Collab/);
  expect(nextMove(comp, { ...game, hp: "20" }, {})).toContain("Protect HP");
  const alt = { ...comp, profile: { carry: ahri }, match: { gear: [{ holder: { id: alune } }] } };
  expect(buildUnlocks(alt, game, [alune])[0].id).toBe(alune);
  expect(nextMove(alt, game, {})).toContain("Alune");
  expect(nextMove(alt, { ...game, owned: [alune] }, {})).not.toContain("Alune");
  const seraphine = { board: [{ id: "DA_Seraphine19_Indie", carry: true }] };
  expect(nextMove(seraphine, { ...game, stage: "2-3" }, {})).toMatch(/4 times/);
  expect(nextMove(seraphine, { ...game, stage: "2-4" }, {})).toContain("deadline has passed");
});

const seraphine = "DA_Seraphine19_Indie";
const kda = "DA_AkaliKDA19", td = "DA_Akali_TrueDamage19";
test("Seraphine’s deadline matters in support slots, including a low-HP board with a different carry", () => {
  const withSupport = { ...comp, lineup_ids: [...comp.lineup_ids, seraphine] };
  const game = { ...emptyGame, stage: "4-1", level: "7", hp: "20" };
  expect(nextMove(withSupport, { ...game, hp: "", stage: "2-2" }, {})).toMatch(/Seraphine.*Reroll 4 times/);
  expect(buildUnlocks(withSupport, game, [alune])[0]).toMatchObject({ id: seraphine, expired: true });
  expect(nextMove(withSupport, game, {})).toMatch(/Protect HP.*Seraphine.*deadline has passed.*substitute/);
  expect(coachFacts({ comp: withSupport, game }).risk[0].text).toContain("deadline has passed");
  const route = { comp: withSupport, moves: [{ kind: "move", id: "DA_BlueBuff", to: { id: seraphine } }],
    matched: 1, add: [seraphine], keep: [sona] };
  const analysis = { items: [{ id: "DA_BlueBuff" }], source: comp, routes: [route] };
  const pivot = coachFacts({ comp, analysis, game }).pivot.map(row => row.text).join(" ");
  expect(pivot).toContain("deadline has passed");
  expect(pivot).not.toMatch(/Give|Move|look for/);
  const done = { ...game, hp: "", owned: [seraphine] };
  expect(nextMove(withSupport, done, {})).toContain("Sona");
  expect(nextMove({ ...withSupport, profile: { carry: ahri } }, done, {})).not.toContain("Seraphine");
});

test("owning either Akali excludes only the other form, even in a support slot", () => {
  for (const [have, other] of [[td, kda], [kda, td]]) {
    const game = { ...emptyGame, owned: [have] };
    const incompatible = { ...comp, lineup_ids: [ahri, other, sona], avg_placement: 1.8 };
    const options = [comp, incompatible];
    expect(rankForGame(options, game).map(c => c.avg_placement)).toEqual([comp.avg_placement]);
    expect(rankForGame(options, { ...emptyGame, contested: [have] })).toHaveLength(2);
    expect(buildUnlocks(incompatible, game)[0]).toMatchObject({ id: other, blocked: true });
    expect(nextMove(incompatible, game, {})).toContain("Only one Akali");
  }
});

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
test("an incompatible target shows a warning and switching Akali updates both Advisor and Ranked Mode", async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  const sig = "DA_TrueDamage19 :: " + td;
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    stats.comps = { [sig]: { ...comp, lineup_ids: [td, ahri], profile: { carry: td },
      board: [{ id: td, name: "Akali", carry: true }] }, ["DA_KDA19 :: " + sona]: comp };
    stats.comp_names = { [sig]: "True Damage Akali", ["DA_KDA19 :: " + sona]: "K/DA Sona" };
    await route.fulfill({ json: stats });
  });
  await page.goto("/#/advisor?compare=" + encodeURIComponent(sig));
  const compare = page.getByRole("combobox", { name: "Compare For" });
  await expect(compare).toHaveValue(sig);
  await page.locator(".ranked-toggle").tap();
  await page.getByRole("button", { name: "Your Board" }).tap();
  const owned = page.getByRole("combobox", { name: "Owned" });
  await owned.fill("Akali");
  await page.getByRole("option", { name: /Akali.*K\/DA/ }).tap();
  await expect(page.locator(".advisor .feed-message")).toContainText("Unavailable because you own K/DA Akali");
  await expect(page.locator(".advisor-board")).toHaveCount(1);
  await expect(page.locator(".advisor-board")).toContainText("Sona");
  await expect(page.locator(".rk-strip .rk-title")).toContainText("Unavailable");
  await page.locator(".rk-strip").getByRole("button", { name: /Show unlocks for True Damage/ }).tap();
  const dialog = page.getByRole("dialog", { name: "Ranked Mode" });
  await expect(dialog.locator(".build-unlocks summary")).toContainText("Unavailable because you own K/DA Akali");
  await dialog.getByRole("button", { name: "Close", exact: true }).tap();
  await owned.fill("Akali");
  await page.getByRole("option", { name: /Akali.*True Damage/ }).tap();
  await expect(page.getByRole("button", { name: /Remove Akali.*from Owned/ })).toHaveCount(1);
  await expect(page.locator(".advisor .feed-message")).toHaveCount(0);
  await expect(page.locator(".advisor-board")).toContainText("True Damage Akali");
  await expect(page.locator(".rk-unlocks")).toHaveCount(0);
  expect((await page.pageErrors()).map(e => e.message)).toEqual([]);
});
test("a mobile pin opens both quests and carries the requirement to the Advisor", async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  await page.route("**/data/global-all.json*", async route => {
    const stats = await (await route.fetch()).json();
    const sig = "DA_KDA19 :: DA_Sona19";
    stats.comps = { [sig]: comp };
    stats.comp_names = { [sig]: "K/DA Sona" };
    await route.fulfill({ json: stats });
  });
  await page.goto("/#/comps");
  await page.locator(".ranked-toggle").tap();
  const strip = page.locator(".rk-strip");
  await strip.getByRole("button", { name: "Pin K/DA Sona" }).tap();
  await strip.getByRole("button", { name: "Show unlocks for K/DA Sona" }).tap();
  const dialog = page.getByRole("dialog", { name: "Ranked Mode" });
  const details = dialog.locator(".build-unlocks");
  await expect(details.locator("summary")).toContainText(/Sona.*10.*20.*Collab/);
  await expect(details.locator("div")).toBeVisible();
  await expect(details).toContainText("Alune");
  await expect(details).not.toContainText("Ashe");
  await dialog.getByRole("button", { name: "Close", exact: true }).tap();
  await page.locator(".mobile-nav").getByRole("link", { name: "Build Advisor" }).tap();
  const add = page.getByRole("button", { name: "Add Tear Of The Goddess" });
  await add.tap();
  await add.tap();
  const card = page.locator(".recommended-build");
  const summary = card.locator(".build-unlocks summary");
  await expect(summary).toContainText(/Sona.*10.*20.*Collab/);
  const actions = await card.locator(".rb-actions").boundingBox();
  expect(actions.y + actions.height).toBeLessThan((await strip.locator(".rk-shortcuts").boundingBox()).y);
  await summary.tap();
  await expect(card.locator(".build-unlocks div")).toBeVisible();
  await expect(card.locator(".build-unlocks")).toContainText("Alune");
  await expect(page.locator(".ip-header h2 span")).toHaveText("2");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect((await page.pageErrors()).map(e => e.message)).toEqual([]);
});
