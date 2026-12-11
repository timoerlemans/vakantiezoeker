// PROTOTYPE: bouwt duels.html uit duels.template.html en campings.json.
// node src/prototype-duels/build.mjs [--people "Naam,Naam,Naam"] [--inline <uitvoer.html>]
// Echte namen alleen via --people meegeven: de repo is openbaar, de template bevat fictieve namen.
// Met --inline worden de foto's verkleind en als data-URI ingebed (nodig voor een artifact).
import { readFileSync, writeFileSync } from "node:fs";
import { averageReview } from "../facets.mjs";

const here = new URL(".", import.meta.url);
const all = JSON.parse(readFileSync(new URL("../../campings.json", here), "utf8"));
const ids = ["capfun-wondermolen", "capfun-ponderosa", "capfun-de-eikenhof", "de-leistert", "rcn-de-schotsman", "capfun-la-mirabelle", "sandaya-les-alicourts", "capfun-fredland", "flower-les-aubepines", "capfun-de-fruithof", "sudsee-camp", "auf-kengert", "europacamping-nommerlayen", "l-escapade", "papillon-country-resort"];
const order = ["zwemmen", "accommodatie", "park", "omgeving"];
const fix = (src) => (/^https?:/.test(src) ? src : `../../${src.replace(/^\//, "")}`);

const data = ids.map((id) => {
  const c = all.find((x) => x.id === id);
  const prices = Object.values(c.priceQuotes ?? {}).map((q) => q.amountEUR).filter((n) => typeof n === "number");
  const photos = c.photos ?? [];
  const picked = [];
  for (let round = 0; round < 4; round++)
    for (const cat of order) {
      const ph = photos.filter((x) => x.category === cat)[round];
      if (ph && picked.length < 6) picked.push({ src: fix(ph.src), category: cat });
    }
  return {
    id, name: c.name, region: [c.region, c.country].filter(Boolean).join(", "),
    price: prices.length ? Math.min(...prices) : null,
    review: averageReview(c.reviews ?? []),
    reviewCount: (c.reviews ?? []).reduce((n, r) => n + (Number.isFinite(r.count) ? r.count : 0), 0) || null,
    photos: picked, photo: picked[0]?.src ?? "",
    facts: Object.fromEntries(Object.entries(c.facts ?? {}).map(([k, v]) => [k, v?.value ?? null])),
  };
});

const pi = process.argv.indexOf("--people");
const people = pi > 0 ? process.argv[pi + 1].split(",").map((n) => n.trim()).filter(Boolean) : null;
const tpl0 = readFileSync(new URL("duels.template.html", here), "utf8");
const tpl = people ? tpl0.replace(/\/\*PEOPLE\*\/\[[^\]]*\]/, JSON.stringify(people)) : tpl0;
writeFileSync(new URL("duels.html", here), tpl0.replace("/*DATA*/", JSON.stringify(data)));

const at = process.argv.indexOf("--inline");
if (at > 0) {
  const { chromium } = await import("/mnt/c/dev/vermogenteller/node_modules/playwright/index.mjs");
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 560, height: 420 } });
  const shot = async (url) => {
    if (!/^https?:\/\//.test(url)) return "";
    await p.setContent(`<body style="margin:0"><img id=i style="width:560px;height:420px;object-fit:cover;display:block"></body>`);
    await p.$eval("#i", (i, u) => { i.src = u; }, url);
    await p.waitForFunction(() => document.getElementById("i").complete, null, { timeout: 15000 });
    if (!(await p.$eval("#i", (i) => i.naturalWidth > 0))) return "";
    return "data:image/jpeg;base64," + (await p.screenshot({ type: "jpeg", quality: 62 })).toString("base64");
  };
  for (const d of data) {
    const out = [];
    for (const ph of d.photos) { try { const u = await shot(ph.src); if (u) out.push({ ...ph, src: u }); } catch {} }
    d.photos = out; d.photo = out[0]?.src ?? "";
    console.log(d.id, out.length);
  }
  await b.close();
  const html = tpl.replace("/*DATA*/", JSON.stringify(data)).replace("<title>PROTOTYPE · duels en gewichten</title>",
    `<title>Duels en gewichten</title>\n<meta name="claude:search" content="Prototype waarin je steeds tussen twee campings kiest: liever A of B. Elke kaart toont foto's, reviewscore met aantal, prijs en de belangrijkste verschillen. Uit de keuzes leidt de pagina af hoe zwaar kenmerken tellen en toont een top 3 die je kunt bijstellen; vergelijkbaar met een paarsgewijze vergelijking.">`);
  writeFileSync(process.argv[at + 1], html);
  console.log(html.length);
}
