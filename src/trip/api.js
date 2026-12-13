// Connection with the Worker: trip token, fetching state, saving changes and
// checking every 10 seconds whether someone else changed something.

const STORAGE_KEY = "vz-reis";
const POLL_MS = 10_000;

export function readToken(location = globalThis.location, storage = globalThis.localStorage) {
  const match = /(?:^#|&)r=([A-Za-z0-9_-]{16,64})/.exec(location.hash);
  if (match) {
    storage.setItem(STORAGE_KEY, match[1]);
    return match[1];
  }
  return storage.getItem(STORAGE_KEY);
}

export function createApi(token, { fetch = globalThis.fetch } = {}) {
  const request = async (method, path, body) => {
    const response = await fetch(`/api/trip${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(data.error ?? `HTTP ${response.status}`), { status: response.status });
    return data;
  };
  return {
    state: () => request("GET", ""),
    rev: () => request("GET", "/rev"),
    putVerdict: (body) => request("PUT", "/verdict", body),
    putSetting: (body) => request("PUT", "/setting", body),
  };
}

// Keeps the state current: refetches everything when rev changes, pauses in the background.
export function follow(api, onChange, { document = globalThis.document } = {}) {
  let rev = -1;
  let timer;
  const refresh = async (force = false) => {
    try {
      const latest = await api.rev();
      if (force || latest.rev !== rev) {
        const state = await api.state();
        rev = state.rev;
        onChange(state);
      }
    } catch (error) {
      onChange(null, error);
    }
  };
  const schedule = () => {
    clearTimeout(timer);
    if (!document.hidden) timer = setTimeout(async () => { await refresh(); schedule(); }, POLL_MS);
  };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh().then(schedule); else clearTimeout(timer); });
  refresh(true).then(schedule);
  return { refresh: () => refresh(true).then(schedule) };
}
