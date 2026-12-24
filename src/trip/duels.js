// Duels between the matches, per participant, and a fair joint ranking (#26).
// Pure logic, ported from the prototype on branch prototype/duels.
import { averageReview } from "../facets.js";
import { driveMinutes, factValue, price } from "./catalogue.js";

export const CRITERIA = [
  { key: "swimming", label: "Zwemmen" },
  { key: "drive", label: "Korte rijtijd" },
  { key: "price", label: "Lage prijs" },
  { key: "reviews", label: "Reviews" },
  { key: "kids", label: "Kinderen" },
  { key: "stay", label: "Verblijf" },
  { key: "weather", label: "Warm weer" },
];
export const MIN_DUELS = 6;
export const MAX_DUELS = 12;
export const EXTRA_DUELS = 5;
const STABLE_STREAK = 3;
const K = 12;
const PRIOR = 0.6;

export const KIDS_FACTS = [["kidsClub", "miniclub"], ["dutchAnimation", "NL animatie"], ["playground", "speeltuin"], ["indoorPlayground", "binnenspeeltuin"], ["pettingZoo", "kinderboerderij"]];
export const STAY_FACTS = [["mobileHome3Bedrooms", "3 slaapkamers"], ["airConditioning", "airco"], ["dishwasher", "vaatwasser"], ["coveredTerrace", "overdekt terras"], ["secondToilet", "2e toilet"]];

export const duelKey = (participant) => `duels-${participant}`;
export const emptyRecord = () => ({ duels: [], manual: null, extraFrom: null, finished: false });
export function recordOf(settings, participant) {
  const record = { ...emptyRecord(), ...(settings?.[duelKey(participant)]?.value ?? {}) };
  return Array.isArray(record.duels) ? record : emptyRecord();
}

const clamp = (x) => Math.max(0, Math.min(1, x));
const pairKey = (a, b) => [a, b].sort().join("|");
// Share of the listed facts that are true; unknown facts count as missing, all unknown gives null.
function share(values) {
  const known = values.filter((value) => value !== null);
  return known.length ? known.filter(Boolean).length / values.length : null;
}

export const reviewCount = (camping) => (camping.reviews ?? []).reduce((sum, review) => sum + (review.count ?? 0), 0);

// Each criterion as a number 0..1 (higher is better) or null when unknown.
export function profile(camping, range) {
  const fact = (key) => factValue(camping, key);
  const slideCount = fact("slideCount");
  const slides = slideCount !== null ? clamp(slideCount / 8) : fact("slides") === true ? 0.5 : fact("slides") === false ? 0 : null;
  const swimShare = share(["indoorPool", "heatedOutdoorPools", "toddlerWaterPark", "lazyRiver"].map(fact));
  const minutes = driveMinutes(camping);
  const amount = price(camping);
  const review = averageReview(camping.reviews);
  const temperature = fact("augMaxTempC");
  return {
    swimming: swimShare === null && slides === null ? null : 0.7 * (swimShare ?? 0.5) + 0.3 * (slides ?? 0.5),
    drive: minutes === null ? null : clamp(1 - (minutes - 60) / (480 - 60)),
    price: amount === null ? null : clamp(1 - (amount - range.minPrice) / (range.maxPrice - range.minPrice || 1)),
    reviews: review === null ? null : clamp((review - 6.5) / (9 - 6.5)),
    kids: share(KIDS_FACTS.map(([key]) => fact(key))),
    stay: share(STAY_FACTS.map(([key]) => fact(key))),
    weather: temperature === null ? null : clamp((temperature - 20) / (26 - 20)),
  };
}

// Profiles of the matches; an unknown value counts as the mean of the matches: no penalty, no bonus.
export function profiles(campings) {
  const prices = campings.map(price).filter((amount) => amount !== null);
  const range = { minPrice: Math.min(...prices), maxPrice: Math.max(...prices) };
  const raw = Object.fromEntries(campings.map((camping) => [camping.id, profile(camping, range)]));
  const mean = {};
  for (const { key } of CRITERIA) {
    const known = campings.map((camping) => raw[camping.id][key]).filter((value) => value !== null);
    mean[key] = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 0.5;
  }
  const filled = Object.fromEntries(campings.map((camping) => [camping.id,
    Object.fromEntries(CRITERIA.map(({ key }) => [key, raw[camping.id][key] ?? mean[key]]))]));
  return { raw, filled, mean, ids: campings.map((camping) => camping.id) };
}

const utility = (weights, x) => CRITERIA.reduce((sum, { key }) => sum + weights[key] * x[key], 0);
export const equalWeights = () => Object.fromEntries(CRITERIA.map(({ key }) => [key, 1 / CRITERIA.length]));
const difference = (x, a, b) => Object.fromEntries(CRITERIA.map(({ key }) => [key, x[a][key] - x[b][key]]));

// Bradley-Terry: P(A over B) = σ(K · w·(xA − xB)), weights ≥ 0 summing to 1,
// with a soft pull towards equal weights so a few duels do not swing everything.
export function fit(duels, x) {
  const weights = equalWeights();
  const equal = equalWeights();
  for (let step = 0; step < 400; step++) {
    const gradient = Object.fromEntries(CRITERIA.map(({ key }) => [key, 0]));
    for (const { a, b, winner } of duels) {
      if (winner == null) continue;
      const diff = winner === a ? difference(x, a, b) : difference(x, b, a);
      const p = 1 / (1 + Math.exp(-K * utility(weights, diff)));
      for (const { key } of CRITERIA) gradient[key] += (1 - p) * K * diff[key];
    }
    for (const { key } of CRITERIA) weights[key] = Math.max(0.001, weights[key] + 0.01 * (gradient[key] - PRIOR * 10 * (weights[key] - equal[key])));
    const sum = Object.values(weights).reduce((a, b) => a + b, 0);
    for (const key in weights) weights[key] /= sum;
  }
  return weights;
}

export const ranking = (weights, x, ids) => ids.map((id) => ({ id, score: utility(weights, x[id]) })).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

// Next pair: where the app is least sure and the campings really differ, favouring campings seen less.
export function nextPair(duels, x, weights, ids) {
  const seen = new Set(duels.map(({ a, b }) => pairKey(a, b)));
  const shown = {};
  for (const { a, b } of duels) { shown[a] = (shown[a] ?? 0) + 1; shown[b] = (shown[b] ?? 0) + 1; }
  let best = null;
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const [a, b] = [ids[i], ids[j]];
      if (seen.has(pairKey(a, b))) continue;
      const diff = difference(x, a, b);
      const p = 1 / (1 + Math.exp(-K * utility(weights, diff)));
      const spread = CRITERIA.reduce((sum, { key }) => sum + Math.abs(diff[key]), 0);
      const fresh = 1 / (1 + (shown[a] ?? 0) + (shown[b] ?? 0));
      const value = (1 - Math.abs(2 * p - 1)) * spread * (0.5 + fresh);
      if (!best || value > best.value) best = { a, b, value };
    }
  }
  return best && { a: best.a, b: best.b };
}

// How many duels in a row the top 3 stayed the same.
export function stableStreak(history) {
  const top = (rank) => rank.slice(0, 3).map(({ id }) => id).join(",");
  let streak = 0;
  for (let i = history.length - 1; i > 0 && top(history[i]) === top(history[i - 1]); i--) streak++;
  return streak;
}

// Everything the duel screen needs for one participant, derived from the stored record.
export function duelState(record, data) {
  const ids = new Set(data.ids);
  const duels = record.duels.filter(({ a, b }) => ids.has(a) && ids.has(b));
  const history = duels.map((_, i) => ranking(fit(duels.slice(0, i + 1), data.filled), data.filled, data.ids));
  const learned = duels.length ? fit(duels, data.filled) : equalWeights();
  const weights = record.manual ?? learned;
  const pair = nextPair(duels, data.filled, learned, data.ids);
  const count = duels.length;
  const streak = stableStreak(history);
  const enough = record.extraFrom != null
    ? count >= record.extraFrom + EXTRA_DUELS
    : (streak >= STABLE_STREAK && count >= MIN_DUELS) || count >= MAX_DUELS;
  return { duels, count, learned, weights, pair, done: enough || !pair, finished: record.finished, manual: Boolean(record.manual) };
}

// −/+ per criterion: make it 1.6× heavier or lighter, then normalise.
export function nudge(weights, key, factor) {
  const next = { ...weights, [key]: Math.max(0.005, weights[key] * factor) };
  const sum = Object.values(next).reduce((a, b) => a + b, 0);
  for (const name in next) next[name] /= sum;
  return next;
}

export const level = (weight) => (weight * CRITERIA.length >= 1.4 ? "telt zwaar" : weight * CRITERIA.length < 0.5 ? "telt nauwelijks" : "telt gewoon");

// Together, fairly: everyone grades each camping 0..1 within their own ranking. The group ranks
// on the lowest grade (who likes it least), then on the mean, so nothing one of you dislikes wins.
export function together(weightsList, x, ids) {
  const per = weightsList.map((weights) => {
    const rank = ranking(weights, x, ids);
    const high = rank[0].score;
    const low = rank.at(-1).score;
    return Object.fromEntries(rank.map(({ id, score }, i) => [id, { grade: (score - low) / (high - low || 1), place: i + 1 }]));
  });
  return ids.map((id) => {
    const grades = per.map((grade) => grade[id].grade);
    const min = Math.min(...grades);
    const mean = grades.reduce((a, b) => a + b, 0) / grades.length;
    return { id, score: min + 0.001 * mean, places: per.map((grade) => grade[id].place) };
  }).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

export const averageWeights = (list) => Object.fromEntries(CRITERIA.map(({ key }) => [key, list.reduce((sum, weights) => sum + weights[key], 0) / list.length]));
