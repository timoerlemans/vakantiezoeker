// Bewaarlijst en eigen notities per camping, in localStorage van de browser.
// Een kapotte of ontbrekende opslag (privémodus, vol geheugen) mag de pagina
// niet breken: dan werkt alles alleen tijdens dit bezoek.

const KEY = "vakantiezoeker:persoonlijk";
const VERSION = 1;

function read(storage) {
  try {
    const data = JSON.parse(storage?.getItem(KEY) ?? "null");
    if (data?.version !== VERSION) return { saved: [], notes: {} };
    return {
      saved: Array.isArray(data.saved) ? data.saved.filter((id) => typeof id === "string") : [],
      notes: data.notes && typeof data.notes === "object" ? data.notes : {},
    };
  } catch {
    return { saved: [], notes: {} };
  }
}

export function createPersonalStore(storage = globalThis.localStorage) {
  const data = read(storage);
  const listeners = new Set();

  function persist() {
    try {
      storage?.setItem(KEY, JSON.stringify({ version: VERSION, ...data }));
    } catch {
      // Opslaan lukt niet; de wijziging geldt dan alleen voor dit bezoek.
    }
    for (const listener of listeners) listener();
  }

  return {
    isSaved: (id) => data.saved.includes(id),
    saved: () => new Set(data.saved),
    toggleSaved(id) {
      data.saved = data.saved.includes(id) ? data.saved.filter((other) => other !== id) : [...data.saved, id];
      persist();
    },
    note: (id) => data.notes[id] ?? "",
    setNote(id, text) {
      const trimmed = text.trim();
      if (trimmed) data.notes[id] = text;
      else delete data.notes[id];
      persist();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
