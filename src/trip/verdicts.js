// Verdicts per participant: swipe order, who liked what and matches (#25, #27).
import { stack } from "./catalogue.js";

export const MATCH_LIKES = 2;
const CHECK_PREFIX = "check-";

export const checkKey = (camping) => `${CHECK_PREFIX}${camping}`;

// Hand checks from the match page, per camping: { campingId: { threeBedrooms: true } }.
export function checksFrom(settings) {
  const checks = {};
  for (const [key, { value }] of Object.entries(settings)) if (key.startsWith(CHECK_PREFIX)) checks[key.slice(CHECK_PREFIX.length)] = value;
  return checks;
}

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
export function swipeStack(campings, dealbreakers, verdicts, me, checks = {}) {
  const index = verdictIndex(verdicts);
  const all = stack(campings, dealbreakers, checks).sort((a, b) => hash(`${me}:${a.id}`) - hash(`${me}:${b.id}`));
  return { all, open: all.filter((camping) => !index.get(camping.id)?.has(me)) };
}

// Matches: two likes or more, most likes first (until the duels give a joint ranking).
export function matches(campings, dealbreakers, verdicts, checks = {}) {
  const index = verdictIndex(verdicts);
  return stack(campings, dealbreakers, checks)
    .filter((camping) => likeCount(index.get(camping.id)) >= MATCH_LIKES)
    .sort((a, b) => likeCount(index.get(b.id)) - likeCount(index.get(a.id)));
}

// One vote: exactly one like, so one of the others might still change their mind.
export function singleVotes(campings, dealbreakers, verdicts, checks = {}) {
  const index = verdictIndex(verdicts);
  return stack(campings, dealbreakers, checks).filter((camping) => likeCount(index.get(camping.id)) === 1);
}
