// Unit: floor/teardown.mjs — the enumerate-and-destroy wipe (D7): every platform surface reached and
// destroyed through the injected window, order pinned (service worker FIRST, so nothing re-caches
// behind the broom), failures REPORTED never swallowed, and the confirm-by-name gate exact.
// Run: node test/teardown.test.mjs
import { wipeOrigin, confirmTeardown, reportLines } from "../floor/teardown.mjs";

let fails = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL: " + m); fails++; } else console.log("  ok: " + m); };

// 1. the confirm gate: the exact name, nothing less.
ok(confirmTeardown("parks-2026", "parks-2026"), "typing the name unlocks");
ok(!confirmTeardown("parks-2026", "parks-202") && !confirmTeardown("parks-2026", "") && !confirmTeardown("", ""),
   "anything less stays locked (including the empty-name edge)");

// 2. every surface enumerated and destroyed, in order; counts honest.
{
  const order = [];
  const store = (n) => ({ length: n, clear() { order.push(this === win.localStorage ? "localStorage" : "sessionStorage"); this.length = 0; } });
  const reg = { unregister: async () => { order.push("sw"); } };
  const idbDeleted = [];
  const win = {
    navigator: {
      serviceWorker: { getRegistrations: async () => [reg, reg] },
      storage: { getDirectory: async () => ({
        async *entries() { yield ["repo-bytes", {}]; yield ["scratch", {}]; },
        removeEntry: async (name) => { order.push("opfs:" + name); },
      }) },
    },
    caches: { keys: async () => ["floor-shell-v4"], delete: async (n) => { order.push("cache:" + n); return true; } },
    localStorage: null, sessionStorage: null,
    indexedDB: {
      databases: async () => [{ name: "pile-repo" }, { name: "trove" }],
      deleteDatabase: (name) => { const r = {}; idbDeleted.push(name); order.push("idb:" + name);
        setTimeout(() => r.onsuccess && r.onsuccess(), 0); return r; },
    },
  };
  win.localStorage = store(3); win.sessionStorage = store(1);
  const report = await wipeOrigin({ window: win });
  ok(report.wiped.serviceWorkers === 2 && report.wiped.caches.join() === "floor-shell-v4"
     && report.wiped.localStorage === 3 && report.wiped.sessionStorage === 1
     && report.wiped.indexedDB.join("|") === "pile-repo|trove" && report.wiped.opfs === 2,
     "every surface wiped with honest counts: " + JSON.stringify(report.wiped));
  ok(order[0] === "sw" && order[1] === "sw" && order[2] === "cache:floor-shell-v4",
     "the service worker goes FIRST, then its caches — nothing re-caches behind the broom");
  ok(report.blank === true && report.failures.length === 0, "a clean wipe declares the blank state");
  ok(reportLines(report).some((l) => l.includes("databases destroyed: 2 (pile-repo, trove)")),
     "the report names what was destroyed, surface by surface");
}

// 3. a failing surface is REPORTED, and the rest still burns.
{
  const win = {
    navigator: { serviceWorker: { getRegistrations: async () => { throw new Error("registry unreachable"); } } },
    caches: { keys: async () => ["c"], delete: async () => { win._cacheGone = true; return true; } },
    localStorage: { length: 1, clear() { this.length = 0; } },
  };
  const report = await wipeOrigin({ window: win });
  ok(report.blank === false && report.failures.some((f) => f.surface === "serviceWorker" && /unreachable/.test(f.reason)),
     "a surface that refuses is reported, never swallowed");
  ok(win._cacheGone === true && report.wiped.localStorage === 1, "…and every other surface still burns");
  ok(reportLines(report).some((l) => l.startsWith("NOT wiped — serviceWorker")), "the report says what did NOT wipe");
}

// 4. an environment that can't enumerate IndexedDB says so honestly.
{
  const win = { indexedDB: {}, localStorage: { length: 0, clear() {} } };
  const report = await wipeOrigin({ window: win });
  ok(report.failures.some((f) => f.surface === "indexedDB" && /cannot enumerate/.test(f.reason)),
     "no databases() → the limit is stated, not silently skipped");
}

// 5. a bare environment (nothing to wipe) is a clean blank — absence of surfaces is not a failure.
{
  const report = await wipeOrigin({ window: {} });
  ok(report.blank === true && reportLines(report).length === 6, "nothing held, nothing failed — already blank");
}

if (fails) { console.error(`\n${fails} FAILED`); process.exit(1); }
console.log("\nok: teardown — enumerate the platform's surfaces and destroy each; the report is the honesty");
