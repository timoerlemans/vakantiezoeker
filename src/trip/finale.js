// Finale logic without HTML (#27): winner and reserve from the joint ranking,
// approvals, "liever een andere", "vol" and the hand-checked price.
//
// Everything lives in small settings, so two people tapping at once rarely overwrite each other:
//   finale            { winner, reserve }   the pick, set by whoever changed it last
//   akkoord-<person>  { winner, reserve, price }  an approval counts only while all three still hold
//   wens-<person>     campingId             "liever deze"
//   vol-<camping>     true                  fully booked: drops out of the finale
//   prijs-<camping>   amount in euros       price checked by hand
//   booked            { camping }           the trip is done and read-only (the Worker enforces it)
import { price } from "./catalogue.js";

export const PICK_KEY = "finale";
export const BOOKED_KEY = "booked";
export const TOP = 3;
export const MAX_PRICE = 20_000;
export const approvalKey = (participant) => `akkoord-${participant}`;
export const wishKey = (participant) => `wens-${participant}`;
export const fullKey = (camping) => `vol-${camping}`;
export const priceKey = (camping) => `prijs-${camping}`;

const valueOf = (settings, key) => settings[key]?.value ?? null;

// Price checked by hand wins over the catalogue: that is the price someone just looked up.
export function priceOf(camping, settings) {
  const checked = valueOf(settings, priceKey(camping.id));
  return Number.isFinite(checked) ? checked : price(camping);
}

// Amount typed by someone: whole euros, "1.234", "1234,50" or "€ 900"; null when it is not a price.
export function parsePrice(text) {
  const cleaned = String(text ?? "").replace(/[€\s]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const amount = Math.round(Number(cleaned));
  return amount > 0 && amount <= MAX_PRICE ? amount : null;
}

const unique = (ids) => [...new Set(ids.filter(Boolean))];

// order: camping ids in joint-ranking order. Returns who is winner and reserve, who approved and who wishes what.
export function finaleState(order, settings, participants, campingsById) {
  const full = order.filter((id) => valueOf(settings, fullKey(id)));
  const available = order.filter((id) => !full.includes(id));
  const top = available.slice(0, TOP);
  const stored = valueOf(settings, PICK_KEY) ?? {};
  const allowed = (id) => available.includes(id);
  // A full winner hands over to the reserve; the next one in the top becomes reserve.
  const winner = unique([stored.winner, stored.reserve, ...top]).find(allowed) ?? null;
  const reserve = unique([stored.reserve, ...top]).find((id) => allowed(id) && id !== winner) ?? null;
  const winnerPrice = winner && campingsById[winner] ? priceOf(campingsById[winner], settings) : null;
  const holds = (approval) => approval && approval.winner === winner && approval.reserve === reserve && approval.price === winnerPrice;
  const approved = participants.filter((participant) => holds(valueOf(settings, approvalKey(participant.id)))).map((participant) => participant.id);
  const wishes = Object.fromEntries(participants
    .map((participant) => [participant.id, valueOf(settings, wishKey(participant.id))])
    .filter(([, id]) => allowed(id)));
  const booked = valueOf(settings, BOOKED_KEY);
  return {
    winner,
    reserve,
    shown: unique([winner, reserve, ...top]),
    full,
    winnerPrice,
    approved,
    wishes,
    everyoneApproved: winner !== null && winnerPrice !== null && approved.length === participants.length,
    booked: booked?.camping ?? null,
  };
}

// New pick when someone makes a camping winner or reserve; swapping when it already had the other role.
export function choose(state, role, id) {
  const { winner, reserve } = state;
  if (role === "winner") return { winner: id, reserve: id === reserve ? winner : reserve };
  return { winner: id === winner ? reserve : winner, reserve: id };
}

// What an approval stores: it stops counting as soon as winner, reserve or price changes.
export const approval = (state) => ({ winner: state.winner, reserve: state.reserve, price: state.winnerPrice });

// Where to book: the camping's own site, otherwise the page the price came from.
export function bookingLink(camping) {
  if (camping?.bookingUrl) return camping.bookingUrl;
  return Object.values(camping?.priceQuotes ?? {}).find((quote) => quote.sourceUrl)?.sourceUrl ?? null;
}
