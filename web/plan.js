// What is free and what needs a paid plan. Today everything is free.
//
// To charge for something later: add its name to PAID, for example
// 'look:hologram' (any option is "<option>:<value>") or a new name such as
// 'sync'. Options in PAID show a lock and open the offer by themselves; other
// code asks allowed('sync'). The phone's store is reached through
// platform.store, an account through platform.account. See
// docs/architecture.md.
export const PAID = [];

// store: null, or { owned(): Promise<boolean>, buy(): Promise<boolean>, restore(): Promise<boolean> }
export function createPlan(paid, store) {
  const names = new Set(paid);
  const listeners = new Set();
  let owned = false;
  const set = (now) => {
    if (now === owned) return;
    owned = now;
    for (const l of listeners) l();
  };
  return {
    // Without a store nothing can be bought, so nothing is ever locked.
    allowed: (feature) => !store || owned || !names.has(feature),
    sells: () => !!store && names.size > 0,
    owned: () => owned,
    onChange: (l) => listeners.add(l),
    // Offline or not answering: keep what was known, never lock by accident.
    async load() {
      try {
        if (store) set(await store.owned());
      } catch { /* asked again next time */ }
    },
    async buy() { if (await store.buy()) set(true); return owned; },
    async restore() { if (await store.restore()) set(true); return owned; },
  };
}
