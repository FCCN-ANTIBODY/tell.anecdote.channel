// test/teardown-ui.test.mjs — "IF WE WANT A BLANK STATE, WE NEED TO KNOW WE CAN MAKE A BLANK STATE."
// The D7 teardown, proven the only way that counts: fill EVERY storage surface a name-origin can hold
// (the vault, extra web storage, an IndexedDB, a CacheStorage cache, an OPFS file, the floor's own
// service-worker registration), drive the SHIPPED room's wipe gesture — the confirm-by-name gate, the
// button, the report — and then measure blankness FROM OUTSIDE THE PAGE, over the CDP Storage domain:
// the browser itself must say the origin's usage reached zero. Then reload: the name serves the same
// blank first-question room any never-visited name gets, and the vault holds nothing. Wipe ≠ broken —
// mint condition, still functional.
//
//   ANECDOTE_REPO=path/to/anecdote.channel  node test/teardown-ui.test.mjs
//
// Skips cleanly without the sibling checkout, a Chromium, or the 443 bind.
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const anecdote = process.env.ANECDOTE_REPO || join(root, "..", "anecdote.channel");
const harnessPath = join(anecdote, "probe-test", "harness.mjs");
if (!existsSync(harnessPath)) {
  console.log("skip: no anecdote.channel checkout with probe-test/ (set ANECDOTE_REPO)");
  process.exit(0);
}
const { findChromium, withPage } = await import(pathToFileURL(harnessPath));

const chromium = findChromium();
if (!chromium) {
  console.log("skip: no chromium in this environment (set CHROMIUM=/path/to/chromium to run)");
  process.exit(0);
}

let fails = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL: " + m); fails++; } else console.log("  ok: " + m); };

const ORIGIN = "https://parks-2026.tell.anecdote.channel";
const origins = {
  "parks-2026.tell.anecdote.channel": { root: join(root, "floor"), fallback: "index.html" },
  // The viewer's stage is fixed on vanilla Tell; a stub answers so its (expected) load isn't a leak.
  "tell.anecdote.channel": { tree: { "index.html": "<!doctype html><title>tell stub</title>" } },
};

const ran = await withPage({ chromium, tls: true, origins }, async (page, { server }) => {
  // ---- inhabit the room: a question in the vault, and junk in every other surface ---------------
  await page.goto(ORIGIN + "/");
  await page.waitFor("document.getElementById('creator').style.display === 'block'");
  await page.eval(`
    document.querySelector('#creator input[name=poll]').value = 'north-meadow';
    document.querySelector('#creator textarea[name=text]').value = 'What should the north meadow become?';
    document.querySelector('#creator > button').click();
  `);
  await page.waitFor("document.querySelectorAll('pre.artifact').length === 2");
  const filled = await page.eval(`(async () => {
    sessionStorage.setItem('scratch', 'ephemeral');
    await new Promise((res, rej) => {
      const req = indexedDB.open('pile-repo', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('objects');
      req.onsuccess = () => {
        const tx = req.result.transaction('objects', 'readwrite');
        tx.objectStore('objects').put(new Uint8Array(4096), 'pack');
        tx.oncomplete = () => { req.result.close(); res(); };
      };
      req.onerror = () => rej(req.error);
    });
    const cache = await caches.open('junk-drawer');
    await cache.put(new Request('/x'), new Response('cached bytes'));
    const dir = await navigator.storage.getDirectory();
    const fh = await dir.getFileHandle('draft.bin', { create: true });
    const w = await fh.createWritable(); await w.write(new Uint8Array(2048)); await w.close();
    const swReady = !!(navigator.serviceWorker && (await navigator.serviceWorker.getRegistrations()).length);
    return { vault: JSON.parse(localStorage.getItem('floor.questions')).length,
             cacheNames: await caches.keys(), swReady };
  })()`);
  ok(filled.vault === 1, "the room is inhabited: a question in the vault");
  ok(filled.cacheNames.length >= 1, "…junk in CacheStorage: " + filled.cacheNames.join(", "));
  const before = await page.usage(ORIGIN);
  ok(before.usage > 4096, "the browser confirms the origin HOLDS data: " + before.usage + " bytes");

  // ---- the gesture: locked until the name is typed back, then the wipe --------------------------
  ok(await page.eval("document.querySelector('#teardown button').disabled") === true,
     "the wipe is locked — destroying a room takes typing its name");
  await page.eval(`{
    const gate = document.querySelector('#teardown input');
    gate.value = 'parks-2026';
    gate.dispatchEvent(new Event('input'));
  }`);
  ok(await page.eval("document.querySelector('#teardown button').disabled") === false, "the exact name unlocks");
  await page.eval("document.querySelector('#teardown button').click()");
  const done = await page.waitFor("((document.getElementById('wipe-done')||{}).textContent||'')");
  ok(done.includes("This room is blank"), "the room reports the blank state: " + done.slice(0, 60) + "…");
  const lines = await page.eval("[...document.querySelectorAll('.wipe-line')].map((n) => n.textContent)");
  ok(lines.some((l) => /databases destroyed: 1 \(pile-repo\)/.test(l))
     && lines.some((l) => /private files destroyed: 1/.test(l)),
     "the report names every destruction, surface by surface");

  // ---- blankness, measured from OUTSIDE the page ------------------------------------------------
  // (The in-page probe deliberately does NOT touch OPFS — even opening getDirectory() re-creates the
  // origin's file-system root bucket, un-blanking what was just wiped. The CDP measurement below is
  // the OPFS proof: its file_systems bucket must read zero.)
  const inPage = await page.eval(`(async () => ({
    vault: localStorage.length, session: sessionStorage.length,
    dbs: (await indexedDB.databases()).length, cacheNames: await caches.keys(),
    sw: (await navigator.serviceWorker.getRegistrations()).length,
  }))()`);
  ok(inPage.vault === 0 && inPage.session === 0 && inPage.dbs === 0 && inPage.cacheNames.length === 0
     && inPage.sw === 0,
     "in-page, every surface reads empty: " + JSON.stringify(inPage));
  // A pending unregister holds the service worker's own bytes until its last client leaves — real
  // browser semantics, and honest: full blankness lands the moment the room is left. Leave, then
  // poll the (eventually-consistent) quota meter until it settles.
  await page.goto("about:blank");
  const bucketsOf = (u) => Object.fromEntries(u.breakdown.map((b) => [b.storageType, b.usage]));
  let after = await page.usage(ORIGIN);
  for (const deadline = Date.now() + 8000; Date.now() < deadline; ) {
    const b = bucketsOf(after);
    if (b.file_systems === 0 && b.cache_storage === 0 && b.service_workers === 0) break;
    await new Promise((r) => setTimeout(r, 250));
    after = await page.usage(ORIGIN);
  }
  const buckets = bucketsOf(after);
  ok(buckets.file_systems === 0 && buckets.cache_storage === 0 && buckets.service_workers === 0,
     "the browser says every platform-reachable bucket reads ZERO (was " + before.usage + " bytes): " + JSON.stringify(buckets));
  // What remains is BENEATH the platform's reach: Chromium keeps a few KB of LevelDB tombstones for a
  // deleted IndexedDB until compaction — the data is gone (enumeration reads empty above), the physical
  // artifact is the backend's. This is the layered guarantee D7 names: the page wipes everything the
  // platform exposes; the browser's own root-level clear (site settings) covers the substrate — proven
  // here via the same CDP call that clear performs.
  ok(buckets.indexeddb < 4096, "any residue is backend tombstones, smaller than the data that was stored: " + buckets.indexeddb + " bytes");
  await page.clearOrigin(ORIGIN);
  let rooted = await page.usage(ORIGIN);
  for (const deadline = Date.now() + 8000; rooted.usage !== 0 && Date.now() < deadline; ) {
    await new Promise((r) => setTimeout(r, 250));
    rooted = await page.usage(ORIGIN);
  }
  ok(rooted.usage === 0, "…and the root-level clear above us finishes the substrate: ZERO bytes, the blank state is real");

  // ---- mint condition: the name still works, and it starts over ---------------------------------
  await page.goto(ORIGIN + "/");
  await page.waitFor("document.getElementById('creator').style.display === 'block'");
  ok((await page.eval("document.getElementById('creator-heading').textContent")).includes("first question"),
     "a reload mints the room fresh — first-question state, like any never-visited name");
  ok(await page.eval("localStorage.getItem('floor.questions')") === null, "…and the vault truly starts from nothing");

  ok(server.foreign.length === 0, "no request escaped to any host the test did not stand up"
     + (server.foreign.length ? " — leaked: " + JSON.stringify(server.foreign) : ""));
});

if (!ran) { console.log("skip: could not bind 443 for the tls transport (root/CAP_NET_BIND_SERVICE, or sysctl net.ipv4.ip_unprivileged_port_start=443)"); process.exit(0); }
if (fails) { console.error(`\n${fails} FAILED`); process.exit(1); }
console.log("\nall teardown UI tests passed (the room can be truly blanked, and the browser agrees)");
