// Verdicts per participant: swipe order, who liked what and matches (#25, #27).
import { stack } from "./catalogue.js";

export const MATCH_LIKES = 2;

// Same order on every visit, different per participant, so nobody gets the catalogue order.
function hash(text) {
  let value = 2166136261;
  for (const char of text) value = Math.imul(value ^ char.codePointAt(0), 16777619);
  return value >>> 0;
}

export function verdictIndex(verdicts) {
  const index = new Map();
  for (const { participant, camping, kind } of verdicts) {
    if (!index.has(camping)) index.set(camping, new Map());
    index.get(camping).set(participant, kind);
  }
  return index;
}

export const likeCount = (byParticipant) => [...(byParticipant?.values() ?? [])].filter((kind) => kind === "like").length;

// The swipe stack of one participant: dealbreakers apply, own verdicts are left out.
export function swipeStack(campings, dealbreakers, verdicts, me) {
  const index = verdictIndex(verdicts);
  const all = stack(campings, dealbreakers).sort((a, b) => hash(`${me}:${a.id}`) - hash(`${me}:${b.id}`));
  return { all, open: all.filter((camping) => !index.get(camping.id)?.has(me)) };
}

export function matches(campings, dealbreakers, verdicts) {
  const index = verdictIndex(verdicts);
  return stack(campings, dealbreakers).filter((camping) => likeCount(index.get(camping.id)) >= MATCH_LIKES);
}
