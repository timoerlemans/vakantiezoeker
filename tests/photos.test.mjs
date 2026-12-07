import assert from "node:assert/strict";
import test from "node:test";

import { captionFromAlt, categorize, extractGallery, mergePhotos } from "../scripts/import-photos.mjs";

const PAGE = `
<img class="owl-lazy" data-src="photo/VOORBEELD/Web/grandes1280/01.webp" alt="Kleurrijke waterglijbanen en buitenzwembaden op camping CAPFUN Voorbeeldpark in Ergens.">
<img class="owl-lazy" data-src="photo/VOORBEELD/Web/grandes1280/01.webp" alt="Kleurrijke waterglijbanen en buitenzwembaden op camping CAPFUN Voorbeeldpark in Ergens.">
<img data-src="photo/VOORBEELD/Web/grandes1280/02.webp" alt="Speeltuin met glijbaan en houten stacaravans op camping Voorbeeldpark in Ergens.">
<img src="photo/VOORBEELD/Web/grandes1280/03.webp" alt="Houten stacaravans met terras, camping CAPFUN Voorbeeldpark in Ergens.">
<img data-src="photo/ANDERPARK/Web/grandes1280/01.webp" alt="Buitenzwembad op camping CAPFUN Anderpark in Elders.">
<img data-src="photo/VOORBEELD/Web/grandes1280/04.webp" alt="Pretpark met achtbaan, te bezoeken nabij de camping.">
<img src="photo/VOORBEELD/Web/grandes1280/03.jpg" alt="Houten stacaravans met terras, camping CAPFUN Voorbeeldpark in Ergens.">
<img src="img/logo.svg" alt="Logo">
<img data-src="photo/VOORBEELD/Web/grandes1280/05.webp" alt="">
`;

test("gallery extraction keeps the dominant photo folder, unique (webp and jpg once) and with alt text", () => {
  const photos = extractGallery(PAGE, "https://www.example.org/camping-voorbeeld.html");
  assert.deepEqual(
    photos.map(({ src }) => src.split("/").at(-1)),
    ["01.webp", "02.webp", "03.webp", "04.webp"],
  );
  assert.equal(photos[0].src, "https://www.example.org/photo/VOORBEELD/Web/grandes1280/01.webp");
});

test("captions drop the camping name and place", () => {
  assert.equal(captionFromAlt("Kleurrijke waterglijbanen op camping CAPFUN Voorbeeldpark in Ergens."), "Kleurrijke waterglijbanen");
  assert.equal(captionFromAlt("Houten stacaravans met terras, camping CAPFUN Voorbeeldpark in Ergens."), "Houten stacaravans met terras");
  assert.equal(captionFromAlt("Houten stacaravan met terras, stel op stoelen bij CAPFUN Voorbeeldpark in Ergens."), "Houten stacaravan met terras, stel op stoelen");
  assert.equal(captionFromAlt("Sanitairblok op grasrijke staanplaats op CAPFUN Voorbeeldpark Ergens"), "Sanitairblok op grasrijke staanplaats");
  assert.equal(captionFromAlt("Luchtfoto van de jachthaven en de camping CAPFUN Voorbeeldpark in Ergens"), "Luchtfoto van de jachthaven");
  assert.equal(captionFromAlt("Camping CAPFUN Voorbeeldpark in Ergens: luchtfoto, stacaravans, meer."), "Luchtfoto, stacaravans, meer");
  assert.equal(captionFromAlt("Pretpark met achtbaan, te bezoeken nabij de camping."), "Pretpark met achtbaan, te bezoeken nabij de camping");
});

test("category follows the first keyword in the text", () => {
  assert.equal(categorize("Kleurrijke waterglijbanen en buitenzwembaden op camping X"), "zwemmen");
  assert.equal(categorize("Familie speelt in het kinderbad"), "zwemmen");
  assert.equal(categorize("Houten stacaravans met uitzicht op het zwembad op camping X"), "accommodatie");
  assert.equal(categorize("Badkamer met douche in de stacaravan op camping X"), "accommodatie");
  assert.equal(categorize("Kleurrijke speeltuin met glijbanen en zand op camping X"), "park");
  assert.equal(categorize("Speeltuin met glijbaan en houten stacaravans op camping X"), "park");
  assert.equal(categorize("Schuimfeest met blije kinderen op camping X"), "park");
  assert.equal(categorize("Water speelparadijs met glijbanen"), "zwemmen");
  assert.equal(categorize("Moderne Mobil-homes en kinderspeeltuin"), "accommodatie");
  assert.equal(categorize("Kinderen op een springkussen op CAPFUN Voorbeeldpark"), "park");
  assert.equal(categorize("Pretpark met achtbaan, te bezoeken nabij de camping"), "omgeving");
  assert.equal(categorize("Stedelijk kanaal met traditionele boot in Tilburg"), "omgeving");
});

test("merging keeps existing photos and fills per category up to the maximum", () => {
  const existing = [{ src: "https://x.test/1.webp", caption: "Bad", category: "zwemmen", source: "site" }];
  const candidates = [
    { src: "https://x.test/1.webp", alt: "Zwembad op camping X" },
    ...Array.from({ length: 8 }, (_, index) => ({ src: `https://x.test/z${index}.webp`, alt: `Zwembad ${index} op camping X` })),
    { src: "https://x.test/a.webp", alt: "Stacaravan op camping X" },
    { src: "https://x.test/p.webp", alt: "Speeltuin op camping X" },
  ];
  const merged = mergePhotos(existing, candidates, "site", { max: 8, quota: { zwemmen: 4, accommodatie: 2, park: 2, omgeving: 1 } });
  assert.equal(merged[0], existing[0]);
  assert.equal(merged.length, 8);
  assert.equal(merged.filter(({ category }) => category === "zwemmen").length, 6, "leftover room is filled after the quotas");
  assert.ok(merged.some(({ category }) => category === "accommodatie"));
  assert.ok(merged.some(({ category }) => category === "park"));
  assert.equal(new Set(merged.map(({ src }) => src)).size, merged.length);
  assert.equal(merged.at(-1).source, "site");
});
