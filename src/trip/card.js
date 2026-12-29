// Parts of a camping card shared by the swipe screen and the match page.
import { averageReview, reviewSources } from "../facets.js";
import { driveMinutes, factValue, formatDuration, formatEuro, price } from "./catalogue.js";
import { escapeHtml as esc } from "./dom.js";

export const PHOTO_ORDER = ["zwemmen", "accommodatie", "park", "omgeving"];
export const CATEGORY_LABELS = { zwemmen: "Zwemmen", accommodatie: "Accommodatie", park: "Park", omgeving: "Omgeving" };
const photoRank = (photo) => {
  const rank = PHOTO_ORDER.indexOf(photo.category);
  return rank === -1 ? PHOTO_ORDER.length : rank;
};

// Swimming photos first (#25), the original order within a category.
export const orderedPhotos = (camping) => [...(camping.photos ?? [])]
  .map((photo, index) => ({ photo, index }))
  .sort((a, b) => photoRank(a.photo) - photoRank(b.photo) || a.index - b.index)
  .map(({ photo }) => photo);

export function keyFacts(camping, questions) {
  const minutes = driveMinutes(camping);
  const pool = factValue(camping, "heatedToddlerPool");
  const amount = price(camping);
  return [
    minutes === null ? { label: "rijtijd ?", tone: "unk" } : { label: `${formatDuration(minutes)} rijden`, tone: "" },
    pool === true ? { label: "verwarmd peuterbad", tone: "ok" } : pool === false ? { label: "geen warm peuterbad", tone: "bad" } : { label: "peuterbad ?", tone: "unk" },
    amount === null ? { label: "prijs ?", tone: "unk" } : { label: `${formatEuro(amount)} p/w`, tone: "" },
    ...questions.filter((question) => !question.includes("peuterbad")).map((question) => ({ label: question, tone: "unk" })),
  ];
}

export function quickLine(camping) {
  const score = averageReview(camping.reviews);
  // Non-breaking spaces keep a source and its score on one line.
  const perSource = reviewSources(camping.reviews).map((source) => source.replaceAll(" ", "\u00a0"));
  const temperature = factValue(camping, "augMaxTempC");
  return [
    score === null ? "geen reviews" : `★ ${String(score).replace(".", ",")}${perSource.length ? ` (${perSource.join(", ")})` : ""}`,
    temperature === null ? null : `${Math.round(temperature)}° in augustus`,
  ].filter(Boolean).join(" · ");
}

export const chips = (camping, questions = []) => keyFacts(camping, questions).map((chip) => `<span class="chip ${chip.tone}">${esc(chip.label)}</span>`).join("");
