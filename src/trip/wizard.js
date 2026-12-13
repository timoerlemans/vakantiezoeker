// Wizard: four questions that set the shared dealbreakers (#24).
import { BUDGETS, DEFAULT_DEALBREAKERS, DRIVE_HOURS, count, formatEuro, stack } from "./catalogue.js";
import { escapeHtml as esc } from "./dom.js";

const LOCK_STALE_MS = 20 * 60_000;
const FEW_LEFT = 10;

const STEPS = [
  {
    key: "maxDriveHours",
    title: "Hoe lang mag de rit maximaal zijn?",
    sub: "Enkele reis, zonder pauzes.",
    options: [...DRIVE_HOURS.map((hours) => ({ value: hours, label: `${hours} uur` })), { value: null, label: "Maakt niet uit" }],
    hint: (campings, rules) => `${stack(campings, rules).length} campings`,
  },
  {
    key: "maxBudget",
    title: "Wat mag een week maximaal kosten?",
    sub: "Campings zonder bekende prijs blijven erin.",
    options: [...BUDGETS.map((amount) => ({ value: amount, label: formatEuro(amount) })), { value: null, label: "Maakt niet uit" }],
    hint: (campings, rules) => {
      const { knownPrice, unknownPrice } = count(campings, rules);
      return rules.maxBudget ? `${knownPrice} binnen budget + ${unknownPrice} prijs onbekend` : `${knownPrice + unknownPrice} campings`;
    },
  },
  {
    key: "threeBedrooms",
    title: "Moet de stacaravan 3 slaapkamers hebben?",
    sub: "Als het niet bekend is, blijft de camping erin met een vraagteken.",
    options: [{ value: true, label: "Ja" }, { value: false, label: "Nee" }],
    hint: (campings, rules) => `${stack(campings, rules).length} campings`,
  },
  {
    key: "heatedToddlerPool",
    title: "Moet er een verwarmd peuterbad zijn?",
    sub: "Als het niet bekend is, blijft de camping erin met een vraagteken.",
    options: [{ value: true, label: "Ja" }, { value: false, label: "Nee" }],
    hint: (campings, rules) => `${stack(campings, rules).length} campings`,
  },
];

let draft = null;

export const currentDealbreakers = (state) => state.settings.dealbreakers?.value ?? null;

// Someone else is busy in the wizard right now (a lock older than 20 minutes no longer counts).
export function wizardBusyBy(state, me, now = Date.now()) {
  const lock = state.settings.wizard;
  if (!lock || lock.by === me || now - (lock.value?.since ?? 0) > LOCK_STALE_MS) return null;
  return lock.by;
}

export function openWizard(ctx) {
  draft = { step: 0, rules: { ...DEFAULT_DEALBREAKERS, ...currentDealbreakers(ctx.state) } };
  ctx.view = "wizard";
  ctx.save((api) => api.putSetting({ key: "wizard", value: { since: Date.now() }, by: ctx.me }));
  ctx.render();
}

function closeWizard(ctx) {
  draft = null;
  ctx.view = null;
}

export function renderWizard(ctx) {
  if (!draft) return openWizard(ctx);
  const step = STEPS[draft.step];
  const left = stack(ctx.campings, draft.rules).length;
  const last = draft.step === STEPS.length - 1;
  const busy = wizardBusyBy(ctx.state, ctx.me);
  ctx.app.innerHTML = `<p class="stap">Dealbreaker ${draft.step + 1} van ${STEPS.length}</p>
    <h1>${esc(step.title)}</h1>
    <p class="sub">${esc(step.sub)}</p>
    ${busy ? `<p class="let-op">${esc(ctx.nameOf(busy))} is ook met de dealbreakers bezig. Wie als laatste klaar is, bepaalt ze.</p>` : ""}
    <div class="keuzes">${step.options.map((option, index) => {
      const rules = { ...draft.rules, [step.key]: option.value };
      const chosen = draft.rules[step.key] === option.value;
      return `<button class="optie${chosen ? " gekozen" : ""}" type="button" aria-pressed="${chosen}" data-index="${index}">${esc(option.label)}<small>${esc(step.hint(ctx.campings, rules))}</small></button>`;
    }).join("")}</div>
    <p class="teller${left < FEW_LEFT ? " weinig" : ""}" aria-live="polite">nog <strong>${left}</strong> campings${left === 0 ? " — kies iets ruimers" : left < FEW_LEFT ? " — dat is weinig om uit te kiezen" : ""}</p>
    <div class="knoppen">
      <button class="knop licht" type="button" id="terug">${draft.step ? "Vorige" : "Annuleren"}</button>
      <button class="knop" type="button" id="verder" ${left === 0 ? "disabled" : ""}>${last ? "Klaar" : "Volgende"}</button>
    </div>`;
  for (const button of ctx.app.querySelectorAll(".optie")) {
    button.addEventListener("click", () => {
      draft.rules[step.key] = step.options[button.dataset.index].value;
      ctx.render();
    });
  }
  ctx.app.querySelector("#terug").addEventListener("click", () => {
    if (draft.step) draft.step -= 1;
    else {
      closeWizard(ctx);
      ctx.save((api) => api.putSetting({ key: "wizard", value: null, by: ctx.me }));
    }
    ctx.render();
  });
  ctx.app.querySelector("#verder").addEventListener("click", async () => {
    if (!last) {
      draft.step += 1;
      return ctx.render();
    }
    const rules = draft.rules;
    const saved = await ctx.save(async (api) => {
      await api.putSetting({ key: "dealbreakers", value: rules, by: ctx.me });
      await api.putSetting({ key: "wizard", value: null, by: ctx.me });
    });
    if (saved) {
      closeWizard(ctx);
      ctx.render();
    }
  });
}
