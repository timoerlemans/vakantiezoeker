// Catalogue helpers for the flow: price, drive time and the wizard dealbreakers (#24).

export const DRIVE_HOURS = [3, 4, 5, 6, 7];
export const BUDGETS = [750, 1000, 1500, 2000];
export const DEFAULT_DEALBREAKERS = { maxDriveHours: null, maxBudget: null, threeBedrooms: true, heatedToddlerPool: true };

// Features that can be a dealbreaker; unknown = stays in the stack, with a question mark.
export const FEATURES = {
  threeBedrooms: { fact: "mobileHome3Bedrooms", question: "3 slaapkamers?" },
  heatedToddlerPool: { fact: "heatedToddlerPool", question: "verwarmd peuterbad?" },
};

export const factValue = (camping, fact) => camping.facts?.[fact]?.value ?? null;

export function price(camping) {
  const amounts = Object.values(camping.priceQuotes ?? {}).map((quote) => quote.amountEUR).filter(Number.isFinite);
  return amounts.length ? Math.min(...amounts) : null;
}

export const driveMinutes = (camping) => factValue(camping, "driveMinutes");

// Whether a camping stays in the stack, and which features still need checking.
// `checked` holds what someone verified by hand on the match page: { threeBedrooms: true }.
export function assess(camping, dealbreakers = DEFAULT_DEALBREAKERS, checked = {}) {
  const rules = { ...DEFAULT_DEALBREAKERS, ...dealbreakers };
  const minutes = driveMinutes(camping);
  if (rules.maxDriveHours && minutes !== null && minutes > rules.maxDriveHours * 60) return { keep: false };
  const amount = price(camping);
  if (rules.maxBudget && amount !== null && amount > rules.maxBudget) return { keep: false };
  const questions = [];
  for (const [key, feature] of Object.entries(FEATURES)) {
    if (!rules[key]) continue;
    const has = checked[key] ?? factValue(camping, feature.fact);
    if (has === false) return { keep: false };
    if (has === null) questions.push(feature.question);
  }
  return { keep: true, questions };
}

export function stack(campings, dealbreakers, checks = {}) {
  return campings.filter((camping) => assess(camping, dealbreakers, checks[camping.id]).keep);
}

export function count(campings, dealbreakers, checks = {}) {
  const kept = stack(campings, dealbreakers, checks);
  const unknownPrice = kept.filter((camping) => price(camping) === null).length;
  return { total: kept.length, knownPrice: kept.length - unknownPrice, unknownPrice };
}

export function formatDuration(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return hours ? `${hours}u${String(rest).padStart(2, "0")}` : `${rest} min`;
}

export const formatEuro = (amount) => `€ ${Math.round(amount).toLocaleString("nl-NL")}`;

export async function loadCatalogue(fetch = globalThis.fetch) {
  const response = await fetch("campings.json");
  if (!response.ok) throw new Error(`campings.json: HTTP ${response.status}`);
  return response.json();
}
