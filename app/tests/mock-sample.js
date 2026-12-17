// A new patch can publish only the all-ranks sample. Give switching tests
// a second selection without relying on the apex sample being published.
export async function mockApexSample(page, customize = () => {}) {
  const apex = { id: "global-apex", label: "Challenger + GM" };
  await page.route("**/data/manifest.json*", async route => {
    const manifest = await (await route.fetch()).json();
    manifest.slices = [...manifest.slices.filter(s => s.id !== apex.id), apex];
    await route.fulfill({ json: manifest });
  });
  await page.route("**/data/global-apex.json*", async route => {
    const url = route.request().url().replace("/global-apex.json", "/global-all.json");
    const stats = await (await route.fetch({ url })).json();
    stats.slice_id = apex.id;
    stats.slice_label = apex.label;
    customize(stats);
    await route.fulfill({ json: stats });
  });
}
