// Decision flow: from the trip link to one booking.
// Steps: who are you → dealbreakers → swipe → matches → duels → finale.
import { createApi, follow, readToken } from "./api.js";
import { loadCatalogue } from "./catalogue.js";
import { escapeHtml as esc } from "./dom.js";
import { renderDuels } from "./duel-screen.js";
import { renderFinale } from "./finale-screen.js";
import { renderMatches } from "./matches.js";
import { renderStart } from "./start.js";
import { bindSwipeKeys, renderSwipe } from "./swipe.js";
import { renderWizard } from "./wizard.js";

const app = document.querySelector("#app");
const bar = document.querySelector("#balk");
const notice = document.querySelector("#melding");

const token = readToken();
const meKey = `vz-ik:${token}`;
const api = token ? createApi(token) : null;
let follower;

// Shared context for all screens.
const ctx = {
  app,
  api,
  state: null,
  campings: null,
  view: null,
  error: null,
  me: localStorage.getItem(meKey),
  nameOf: (id) => ctx.state?.participants.find((participant) => participant.id === id)?.name,
  save,
  render,
};

function chooseMe(id) {
  ctx.me = id;
  if (id) localStorage.setItem(meKey, id);
  else localStorage.removeItem(meKey);
  render();
}

// Writes to the server; on failure the choice stays put with a retry button.
async function save(action) {
  try {
    await action(api);
    notice.hidden = true;
    await follower.refresh();
    return true;
  } catch (error) {
    if (error.status === 409) showNotice("Deze reis is al geboekt en kan niet meer veranderen.");
    else showNotice("Niet opgeslagen, geen verbinding.", () => save(action));
    return false;
  }
}

function showNotice(text, retry) {
  notice.innerHTML = `<span>${esc(text)}</span>${retry ? "<button type=\"button\">opnieuw</button>" : ""}`;
  notice.hidden = false;
  notice.querySelector("button")?.addEventListener("click", retry);
}

function renderNoLink() {
  app.innerHTML = `<h1>Open jullie reislink</h1>
    <p class="sub">Deze pagina werkt alleen via de link die je hebt gekregen, bijvoorbeeld in de gezinsapp.</p>
    <a class="knop licht" href="./">Bekijk alle campings</a>`;
}

function renderError() {
  const unknown = ctx.error?.status === 404;
  app.innerHTML = unknown
    ? `<h1>Deze reislink werkt niet (meer)</h1><p class="sub">Vraag om de nieuwste link en open die opnieuw.</p>`
    : `<h1>Geen verbinding</h1><p class="sub">We proberen het zo opnieuw.</p><button class="knop licht" type="button" id="opnieuw">Nu opnieuw proberen</button>`;
  app.querySelector("#opnieuw")?.addEventListener("click", () => follower.refresh());
}

function progress(id) {
  const count = ctx.state.verdicts.filter((verdict) => verdict.participant === id).length;
  return count ? `${count} beoordeeld` : "nog niet begonnen";
}

function renderWho() {
  app.innerHTML = `<h1>Wie ben je?</h1>
    <p class="sub">Je telefoon onthoudt je keuze. Samen één telefoon gebruiken kan ook: wissel dan bovenin.</p>
    <div class="keuzes">${ctx.state.participants.map((participant) => `<button class="wie" type="button" data-id="${esc(participant.id)}">${esc(participant.name)}<small>${esc(progress(participant.id))}</small></button>`).join("")}</div>`;
  for (const button of app.querySelectorAll(".wie")) button.addEventListener("click", () => chooseMe(button.dataset.id));
}

function renderBar() {
  const name = ctx.nameOf(ctx.me);
  bar.hidden = !name;
  bar.innerHTML = name ? `<span><strong>${esc(name)}</strong></span><button class="link" type="button">iemand anders</button>` : "";
  bar.querySelector("button")?.addEventListener("click", () => chooseMe(null));
}

function render() {
  if (!token) return renderNoLink();
  if (!ctx.state || !ctx.campings) return ctx.error ? renderError() : undefined;
  if (ctx.me && !ctx.nameOf(ctx.me)) ctx.me = null;
  renderBar();
  if (!ctx.me) return renderWho();
  if (ctx.view === "wizard") return renderWizard(ctx);
  if (ctx.view === "swipe") return renderSwipe(ctx);
  if (ctx.view === "matches") return renderMatches(ctx);
  if (ctx.view === "duels") return renderDuels(ctx);
  // Once booked, the finale with the booked camping is the home screen.
  if (ctx.view === "finale" || (!ctx.view && ctx.state.settings.booked)) return renderFinale(ctx);
  return renderStart(ctx);
}

// Another trip link in the same tab: start over with that token.
addEventListener("hashchange", () => { if (/(?:^#|&)r=/.test(location.hash)) location.reload(); });

bindSwipeKeys(ctx);

if (api) {
  loadCatalogue().then((campings) => { ctx.campings = campings; render(); }, (error) => { ctx.error = error; render(); });
  follower = follow(api, (state, error) => {
    if (state) {
      ctx.state = state;
      ctx.error = null;
    } else if (!ctx.state || error?.status === 404) {
      ctx.state = error?.status === 404 ? null : ctx.state;
      ctx.error = error;
    }
    render();
  });
} else {
  render();
}
