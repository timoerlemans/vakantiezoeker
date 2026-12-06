// Bouwt de vergelijkingstabel: per kenmerkgroep de rijen met de waarde van
// elke camping en of die waarden verschillen.

import { FACETS, GROUPS } from "./facets.mjs";
import { PRICE_FACET, valueOf } from "./search.mjs";

export const MAX_COMPARE = 4;

const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Voegt een camping toe aan of haalt hem uit de vergelijking. Is de lijst vol,
// dan blijft hij ongewijzigd: de gebruiker kiest zelf wat eruit gaat.
export function toggleCompare(ids, id) {
  if (ids.includes(id)) return ids.filter((other) => other !== id);
  if (ids.length >= MAX_COMPARE) return ids;
  return [...ids, id];
}

export function compareRows(campings, { arrival, onlyDifferences = false } = {}) {
  const facetsByGroup = [
    { key: "prijs", label: "Prijs", facets: [PRICE_FACET] },
    ...GROUPS.map((group) => ({ ...group, facets: FACETS.filter((facet) => facet.group === group.key) })),
  ];
  return facetsByGroup
    .map(({ key, label, facets }) => {
      const rows = facets
        .map((facet) => {
          const values = campings.map((camping) => valueOf(camping, facet.key, arrival));
          const known = values.filter((value) => value !== null);
          return {
            key: facet.key,
            facet,
            values,
            differs: values.some((value) => !sameValue(value, values[0])),
            allUnknown: known.length === 0,
          };
        })
        .filter((row) => !row.allUnknown && (!onlyDifferences || row.differs));
      return { key, label, rows };
    })
    .filter((group) => group.rows.length);
}

// De beste waarde in een rij, voor een subtiele markering: de laagste prijs
// en afstand, de hoogste score. Alleen bij getallen met een duidelijke richting.
const BETTER = { price: "low", distanceKm: "low", driveMinutes: "low", beachDistanceKm: "low", reviewScore: "high", slideCount: "high", augMaxTempC: "high", augSeaTempC: "high", augRainDays: "low" };

export function bestIndexes(row) {
  const direction = BETTER[row.key];
  const numbers = row.values.filter(Number.isFinite);
  if (!direction || numbers.length < 2) return new Set();
  const best = direction === "low" ? Math.min(...numbers) : Math.max(...numbers);
  if (numbers.every((value) => value === best)) return new Set();
  return new Set(row.values.flatMap((value, index) => (value === best ? [index] : [])));
}
