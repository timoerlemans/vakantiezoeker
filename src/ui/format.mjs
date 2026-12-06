export function formatFact(value) {
  if (value === null || value === undefined) return "Onbekend";
  if (value === true) return "Ja";
  if (value === false) return "Nee";
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "number") return formatNumber(value);
  return String(value);
}

export function formatNumber(value) {
  return new Intl.NumberFormat("nl-NL", { maximumFractionDigits: 1 }).format(value);
}

export function formatPrice(price) {
  if (price === null || price === undefined) return formatFact(price);
  return new Intl.NumberFormat("nl-NL", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(price);
}

// Een waarde met de eenheid van het kenmerk: "590 km", "8,3 / 10", "€ 1.250".
export function formatValue(facet, value) {
  if (value === null || value === undefined || typeof value !== "number") return formatFact(value);
  if (facet.unit === "€") return formatPrice(value);
  return facet.unit ? `${formatNumber(value)} ${facet.unit}` : formatNumber(value);
}

export function formatRange(facet, { min, max }) {
  const has = Number.isFinite;
  if (has(min) && has(max)) return `${formatValue(facet, min)} – ${formatValue(facet, max)}`.replace(` ${facet.unit} –`, " –");
  if (has(min)) return `vanaf ${formatValue(facet, min)}`;
  return `tot ${formatValue(facet, max)}`;
}

export function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}
