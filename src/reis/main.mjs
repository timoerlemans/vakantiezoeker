// Beslisflow: van de reislink naar één boeking.
// Stappen: wie ben je → dealbreakers → swipen → matches → duels → finale.
import { leesToken, maakApi, volg } from "./api.mjs";

const app = document.querySelector("#app");
const balk = document.querySelector("#balk");
const melding = document.querySelector("#melding");

const token = leesToken();
const ikSleutel = `vz-ik:${token}`;
const store = { staat: null, fout: null, ik: localStorage.getItem(ikSleutel) };
const api = token ? maakApi(token) : null;
let volger;

export const esc = (tekst) => String(tekst ?? "").replace(/[&<>"']/g, (teken) => `&#${teken.charCodeAt(0)};`);

function naamVan(id) {
  return store.staat?.deelnemers.find((deelnemer) => deelnemer.id === id)?.naam;
}

function kiesIk(id) {
  store.ik = id;
  if (id) localStorage.setItem(ikSleutel, id);
  else localStorage.removeItem(ikSleutel);
  render();
}

// Schrijft naar de server; mislukt het, dan blijft de keuze staan met "opnieuw".
export async function bewaar(actie) {
  try {
    await actie(api);
    melding.hidden = true;
    await volger.ververs();
  } catch (error) {
    if (error.status === 409) {
      toonMelding("Deze reis is al geboekt en kan niet meer veranderen.");
      return;
    }
    toonMelding("Niet opgeslagen, geen verbinding.", () => bewaar(actie));
  }
}

function toonMelding(tekst, opnieuw) {
  melding.innerHTML = `<span>${esc(tekst)}</span>${opnieuw ? "<button type=\"button\">opnieuw</button>" : ""}`;
  melding.hidden = false;
  melding.querySelector("button")?.addEventListener("click", opnieuw);
}

function viewGeenLink() {
  app.innerHTML = `<h1>Open jullie reislink</h1>
    <p class="sub">Deze pagina werkt alleen via de link die je hebt gekregen, bijvoorbeeld in de gezinsapp.</p>
    <a class="knop licht" href="./">Bekijk alle campings</a>`;
}

function viewFout() {
  const onbekend = store.fout?.status === 404;
  app.innerHTML = onbekend
    ? `<h1>Deze reislink werkt niet (meer)</h1><p class="sub">Vraag om de nieuwste link en open die opnieuw.</p>`
    : `<h1>Geen verbinding</h1><p class="sub">We proberen het zo opnieuw.</p><button class="knop licht" type="button" id="opnieuw">Nu opnieuw proberen</button>`;
  app.querySelector("#opnieuw")?.addEventListener("click", () => volger.ververs());
}

function viewWie() {
  const { deelnemers } = store.staat;
  app.innerHTML = `<h1>Wie ben je?</h1>
    <p class="sub">Je telefoon onthoudt je keuze. Samen één telefoon gebruiken kan ook: wissel dan bovenin.</p>
    <div class="keuzes">${deelnemers.map((deelnemer) => `<button class="wie" type="button" data-id="${esc(deelnemer.id)}">${esc(deelnemer.naam)}<small>${esc(voortgang(deelnemer.id))}</small></button>`).join("")}</div>`;
  for (const knop of app.querySelectorAll(".wie")) knop.addEventListener("click", () => kiesIk(knop.dataset.id));
}

function voortgang(id) {
  const aantal = store.staat.oordelen.filter((oordeel) => oordeel.deelnemer === id).length;
  return aantal ? `${aantal} beoordeeld` : "nog niet begonnen";
}

function viewStart() {
  app.innerHTML = `<h1>Hoi ${esc(naamVan(store.ik))}</h1>
    <p class="sub">Hier komen de dealbreakers, daarna het swipen.</p>`;
}

function renderBalk() {
  const naam = naamVan(store.ik);
  balk.hidden = !naam;
  balk.innerHTML = naam ? `<span><strong>${esc(naam)}</strong></span><button class="link" type="button">iemand anders</button>` : "";
  balk.querySelector("button")?.addEventListener("click", () => kiesIk(null));
}

export function render() {
  if (!token) return viewGeenLink();
  if (!store.staat) return store.fout ? viewFout() : undefined;
  if (store.ik && !naamVan(store.ik)) store.ik = null;
  renderBalk();
  if (!store.ik) return viewWie();
  return viewStart();
}

// Een andere reislink in hetzelfde tabblad: begin opnieuw met dat token.
addEventListener("hashchange", () => { if (/(?:^#|&)r=/.test(location.hash)) location.reload(); });

if (api) {
  volger = volg(api, (staat, fout) => {
    if (staat) {
      store.staat = staat;
      store.fout = null;
    } else if (!store.staat || fout?.status === 404) {
      store.staat = fout?.status === 404 ? null : store.staat;
      store.fout = fout;
    }
    render();
  });
} else {
  render();
}
