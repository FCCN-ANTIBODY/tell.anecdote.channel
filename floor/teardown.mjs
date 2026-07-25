// floor/teardown.mjs — THE BLANK STATE, restorable (anecdote.channel docs/decisions.md D7). A made-up
// name minted this room by being visited; this module is how the room UN-mints: enumerate every storage
// surface the PLATFORM gives an origin and destroy each one directly — never asking the vault, the
// repo, or any feature to clean up after itself. Cooperative teardown rots as features accumulate;
// enumerated teardown doesn't care what was stored or by whom. After a wipe the name serves the same
// blank template as any never-visited name — it might not be a data-pile anymore, and that is the
// point: "if we want a blank state, we need to know we can make a blank state."
//
// Teardown needs NO counterparty: nothing was ever provisioned server-side for a name, and there is no
// registry to scrub (the device's bottle-book is the operator's own, forgotten separately — the mild
// rung; this is the strong one). The wipe returns an honest REPORT — what was destroyed, per surface,
// and what failed or wasn't supported — because a wipe you can't observe is a promise, not a state.
// The browser's own site-data clear remains the user's root-level guarantee above us.
//
// Pure-ish: every surface reached through the injected `win`, so the enumeration is Node-testable with
// stubs and the real page passes nothing. The wipe order puts the service worker FIRST so nothing
// re-caches behind the broom.

// The confirm gate: destroying a room takes typing its NAME back — a deliberate act the owner cannot
// fat-finger. (The gesture gate can raise this later; the shape of "make them do something deliberate
// to proceed" is already here.) Exported so the page and the test agree on exactly what unlocks.
export function confirmTeardown(name, typed) {
  return typeof name === "string" && name.length > 0 && typed === name;
}

export async function wipeOrigin({ window: win = globalThis } = {}) {
  const wiped = { serviceWorkers: 0, caches: [], localStorage: 0, sessionStorage: 0, indexedDB: [], opfs: 0 };
  const failures = [];
  const attempt = async (surface, fn) => {
    try { await fn(); } catch (e) { failures.push({ surface, reason: String((e && e.message) || e) }); }
  };

  // 1 — the service worker, first: nothing may re-cache behind the broom.
  await attempt("serviceWorker", async () => {
    const sw = win.navigator && win.navigator.serviceWorker;
    if (!sw || !sw.getRegistrations) return;
    for (const reg of await sw.getRegistrations()) { await reg.unregister(); wiped.serviceWorkers++; }
  });

  // 2 — CacheStorage (the shell's precache and anything else).
  await attempt("caches", async () => {
    if (!win.caches || !win.caches.keys) return;
    for (const name of await win.caches.keys()) { await win.caches.delete(name); wiped.caches.push(name); }
  });

  // 3/4 — the web storages (the vault lives here; it burns with the rest — no special pleading).
  await attempt("localStorage", async () => {
    if (!win.localStorage) return;
    wiped.localStorage = win.localStorage.length;
    win.localStorage.clear();
  });
  await attempt("sessionStorage", async () => {
    if (!win.sessionStorage) return;
    wiped.sessionStorage = win.sessionStorage.length;
    win.sessionStorage.clear();
  });

  // 5 — IndexedDB, by enumeration. databases() is the honest path; where a browser can't enumerate,
  // that limit is REPORTED, never silently skipped.
  await attempt("indexedDB", async () => {
    const idb = win.indexedDB;
    if (!idb) return;
    if (!idb.databases) { failures.push({ surface: "indexedDB", reason: "databases() unsupported — cannot enumerate; use the browser's site-data clear" }); return; }
    for (const db of await idb.databases()) {
      if (!db.name) continue;
      await new Promise((resolve, reject) => {
        const req = idb.deleteDatabase(db.name);
        req.onsuccess = resolve; req.onerror = () => reject(req.error || new Error("deleteDatabase failed"));
        req.onblocked = resolve; // a blocked delete still completes once holders go; don't hang the wipe
      });
      wiped.indexedDB.push(db.name);
    }
  });

  // 6 — the origin-private file system.
  await attempt("opfs", async () => {
    const storage = win.navigator && win.navigator.storage;
    if (!storage || !storage.getDirectory) return;
    const root = await storage.getDirectory();
    for await (const [name] of root.entries()) { await root.removeEntry(name, { recursive: true }); wiped.opfs++; }
  });

  return { wiped, failures, blank: failures.length === 0 };
}

// One line per surface, for the room to show what actually happened.
export function reportLines({ wiped, failures } = {}) {
  const lines = [
    `service workers unregistered: ${wiped.serviceWorkers}`,
    `caches destroyed: ${wiped.caches.length}${wiped.caches.length ? " (" + wiped.caches.join(", ") + ")" : ""}`,
    `local storage entries destroyed: ${wiped.localStorage}`,
    `session storage entries destroyed: ${wiped.sessionStorage}`,
    `databases destroyed: ${wiped.indexedDB.length}${wiped.indexedDB.length ? " (" + wiped.indexedDB.join(", ") + ")" : ""}`,
    `private files destroyed: ${wiped.opfs}`,
  ];
  for (const f of failures) lines.push(`NOT wiped — ${f.surface}: ${f.reason}`);
  return lines;
}
