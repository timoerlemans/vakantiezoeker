// Verbinding met de Worker: reistoken, staat ophalen, wijzigingen bewaren en
// elke 10 seconden kijken of iemand anders iets heeft veranderd.

const OPSLAG = "vz-reis";
const POLL_MS = 10_000;

export function leesToken(location = globalThis.location, opslag = globalThis.localStorage) {
  const match = /(?:^#|&)r=([A-Za-z0-9_-]{16,64})/.exec(location.hash);
  if (match) {
    opslag.setItem(OPSLAG, match[1]);
    return match[1];
  }
  return opslag.getItem(OPSLAG);
}

export function maakApi(token, { fetch = globalThis.fetch } = {}) {
  const verzoek = async (method, pad, body) => {
    const response = await fetch(`/api/reis${pad}`, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(data.fout ?? `HTTP ${response.status}`), { status: response.status });
    return data;
  };
  return {
    staat: () => verzoek("GET", ""),
    rev: () => verzoek("GET", "/rev"),
    oordeel: (body) => verzoek("PUT", "/oordeel", body),
    instelling: (body) => verzoek("PUT", "/instelling", body),
  };
}

// Houdt de staat bij: haalt alles op als rev verandert, pauzeert op de achtergrond.
export function volg(api, opWijziging, { document = globalThis.document } = {}) {
  let rev = -1;
  let timer;
  const ververs = async (forceer = false) => {
    try {
      const nu = await api.rev();
      if (forceer || nu.rev !== rev) {
        const staat = await api.staat();
        rev = staat.rev;
        opWijziging(staat);
      }
    } catch (error) {
      opWijziging(null, error);
    }
  };
  const plan = () => {
    clearTimeout(timer);
    if (!document.hidden) timer = setTimeout(async () => { await ververs(); plan(); }, POLL_MS);
  };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) ververs().then(plan); else clearTimeout(timer); });
  ververs(true).then(plan);
  return { ververs: () => ververs(true).then(plan) };
}
