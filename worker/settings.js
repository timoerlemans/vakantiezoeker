// Which settings a trip may hold and what their value looks like. Every participant's
// screen renders these, so a value of the wrong shape could break the flow for everyone.
// The keys are described in src/trip/finale.js, duels.js, verdicts.js and wizard.js.
import { FEATURES } from "../src/trip/catalogue.js";
import { CRITERIA } from "../src/trip/duels.js";
import { MAX_PRICE } from "../src/trip/finale.js";

const ID = /^[a-z0-9][a-z0-9-]{0,80}$/;
const MAX_DUELS_STORED = 40;

const isId = (value) => typeof value === "string" && ID.test(value);
const isBoolean = (value) => typeof value === "boolean";
const isAmount = (value) => Number.isFinite(value) && value > 0;
const orNull = (check) => (value) => value === null || check(value);

// An object with only the listed fields; all of them must be there unless `partial`.
const shape = (fields, { partial = false } = {}) => (value) => value !== null && typeof value === "object" && !Array.isArray(value)
  && Object.keys(value).every((key) => Object.hasOwn(fields, key) && fields[key](value[key]))
  && (partial || Object.keys(fields).every((key) => Object.hasOwn(value, key)));
const all = (keys, check) => Object.fromEntries(keys.map((key) => [key, check]));

const isDuel = shape({ a: isId, b: isId, winner: orNull(isId) });
const featureFlags = all(Object.keys(FEATURES), isBoolean);

const FIXED = {
  dealbreakers: shape({ maxDriveHours: orNull(isAmount), maxBudget: orNull(isAmount), ...featureFlags }, { partial: true }),
  wizard: shape({ since: isAmount }),
  finale: shape({ winner: isId, reserve: orNull(isId) }),
  booked: shape({ camping: isId }),
};

// Settings per participant or per camping: "<prefix>-<id>".
const PREFIXED = {
  duels: shape({
    duels: (value) => Array.isArray(value) && value.length <= MAX_DUELS_STORED && value.every(isDuel),
    manual: orNull(shape(all(CRITERIA.map(({ key }) => key), isAmount))),
    extraFrom: orNull((value) => Number.isInteger(value) && value >= 0),
    finished: isBoolean,
  }),
  akkoord: shape({ winner: isId, reserve: orNull(isId), price: isAmount }),
  wens: isId,
  vol: (value) => value === true,
  prijs: (value) => isAmount(value) && value <= MAX_PRICE,
  check: shape(featureFlags, { partial: true }),
};

export function validSetting(key, value) {
  if (Object.hasOwn(FIXED, key)) return FIXED[key](value);
  const dash = key.indexOf("-");
  const prefix = key.slice(0, dash);
  return dash > 0 && Object.hasOwn(PREFIXED, prefix) && isId(key.slice(dash + 1)) && PREFIXED[prefix](value);
}
