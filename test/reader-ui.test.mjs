// test/reader-ui.test.mjs — IDENTITY ARRIVAL (D8), the whole loop in one browser: Tell's real
// bin/deliver seals a feed; the pile's room — the shipped floor, holding NO credential — embeds this
// device's KEEPER (anecdote.channel/keeper.html, visible); the operator's allow happens in the
// KEEPER'S OWN pixels; the keeper pulls from the address its own record names, verifies, decrypts
// trove-side, and the room displays the plaintext. Asserted along the way: before the allow the room
// only waits; the identity appears NOWHERE in the room's origin (memory-of-record: its storages);
// the vend lands in the keeper's hash-chained chronicle with the covering session grant; and a
// FOREIGN room embedding the same keeper is bound to its own empty scope — it cannot read this pile.
//
//   ANECDOTE_REPO=… node test/reader-ui.test.mjs
//
// Skips cleanly without the sibling checkout, the producer tools, a Chromium, or the 443 bind.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
import os from "node:os";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const anecdote = process.env.ANECDOTE_REPO || join(root, "..", "anecdote.channel");
if (!existsSync(join(anecdote, "probe-test", "harness.mjs")) || !existsSync(join(anecdote, "keeper.html"))) {
  console.log("skip: need an anecdote.channel checkout with probe-test/ and keeper.html (set ANECDOTE_REPO)");
  process.exit(0);
}
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", ...opts });
for (const tool of ["age", "age-keygen", "openssl", "jq", "ssh-keygen"]) {
  try { sh("which", [tool]); } catch { console.log(`skip: ${tool} not available for the producer`); process.exit(0); }
}
const { findChromium, withPage } = await import(pathToFileURL(join(anecdote, "probe-test", "harness.mjs")));
const chromium = findChromium();
if (!chromium) { console.log("skip: no chromium in this environment (set CHROMIUM=/path/to/chromium to run)"); process.exit(0); }

let fails = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL: " + m); fails++; } else console.log("  ok: " + m); };

// ---- the producer: a real sealed feed --------------------------------------------------------------
const work = mkdtempSync(join(os.tmpdir(), "reader-ui-"));
sh("age-keygen", ["-o", join(work, "owner.txt")], { stdio: ["ignore", "ignore", "ignore"] });
const identity = readFileSync(join(work, "owner.txt"), "utf8").split("\n").find((l) => l.startsWith("AGE-SECRET-KEY-"));
const recipient = sh("age-keygen", ["-y", join(work, "owner.txt")]).trim();
sh("age-keygen", ["-o", join(work, "tell-id.txt")], { stdio: ["ignore", "ignore", "ignore"] });
sh("ssh-keygen", ["-t", "ed25519", "-N", "", "-C", "tell-signer", "-f", join(work, "sign")], { stdio: ["ignore", "ignore", "ignore"] });
const signerLine = readFileSync(join(work, "sign.pub"), "utf8").trim();
const RECORDS = ['the meadow answer — "rewild it"\n', "the flooding account — east bank, march\n"];
writeFileSync(join(work, "b0"), RECORDS[0]);
writeFileSync(join(work, "b1"), RECORDS[1]);
const env = { ...process.env, TELL_IDENTITY_FILE: join(work, "tell-id.txt") };
sh(join(root, "bin", "deliver"), ["--dir", join(work, "feed"), "--recipient", recipient, "--signkey", join(work, "sign"), "--block", join(work, "b0"), "--block", join(work, "b1")], { env, stdio: ["ignore", "ignore", "ignore"] });
const feedTree = {};
for (const f of readdirSync(join(work, "feed", "inbox"))) feedTree["piles/parks-2026/feed/" + f] = readFileSync(join(work, "feed", "inbox", f));

const floorSite = { root: join(root, "floor"), fallback: "index.html" };
const origins = {
  "parks-2026.tell.anecdote.channel": floorSite,
  "quiet-creek.tell.anecdote.channel": floorSite,
  "tell.anecdote.channel": { tree: feedTree },
  "anecdote.channel": { root: anecdote },
};

const ran = await withPage({ chromium, tls: true, origins }, async (page, { server }) => {
  // Seed the keeper's trove — the adoption a provision/transfer flow would have done — on the
  // keeper's own origin. (Direct visit: the keeper page un-embedded only explains itself.)
  await page.goto("https://anecdote.channel/keeper.html");
  ok((await page.eval("document.body.textContent")).includes("custody surface"),
     "visited directly, the keeper only explains itself — nothing to serve");
  await page.eval(`localStorage.setItem("anecdote.pile-keyring", JSON.stringify({
    "parks-2026": { identity: ${JSON.stringify(identity)},
                    feed: "https://tell.anecdote.channel/piles/parks-2026/feed/",
                    signer: ${JSON.stringify(signerLine)}, adopted_at: "2026-07-25T00:00:00Z" } }))`);

  // ---- the room asks; the keeper's pixels decide ---------------------------------------------------
  await page.goto("https://parks-2026.tell.anecdote.channel/");
  await page.waitFor("document.getElementById('reader').style.display === 'block'");
  await page.eval("document.querySelector('#reader button').click()");
  const waiting = await page.waitFor("((document.getElementById('reader-status')||{}).textContent||'').includes('keeper') && document.getElementById('reader-status').textContent");
  await page.waitFor("!!document.getElementById('allow')", { frame: "keeper.html" });
  ok((await page.eval("document.body.textContent", { frame: "keeper.html" })).includes("parks-2026 asks"),
     "the keeper names WHO is asking, in its own pixels");
  ok(await page.eval("document.getElementById('records').textContent === ''"), "before the allow, the room has nothing: " + waiting);

  await page.eval("document.getElementById('allow').click()", { frame: "keeper.html" });
  await page.waitFor("((document.getElementById('reader-status')||{}).textContent||'').includes('Opened')", { timeout: 30000 });
  const shown = await page.eval("[...document.querySelectorAll('#records .record')].map((r) => r.textContent)");
  ok(shown.length === 2 && shown[0].includes(RECORDS[0].trim()) && shown[1].includes(RECORDS[1].trim()),
     "the room DISPLAYS both sealed records — verified and decrypted by the keeper");

  // The secret never entered the room's origin.
  const roomHolds = await page.eval(`JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage } })`);
  ok(!roomHolds.includes("AGE-SECRET-KEY-"), "the identity appears NOWHERE in the room's storages");
  ok(!(await page.eval("document.documentElement.outerHTML")).includes("AGE-SECRET-KEY-"),
     "…nor anywhere in the room's page");

  // The vend is in the keeper's chronicle, chained, with the covering session grant.
  const log = await page.eval(`JSON.parse(localStorage.getItem("anecdote.keeper-chronicle") || "[]")`, { frame: "keeper.html" });
  ok(log.length === 1 && log[0].op === "pile.read" && log[0].pile === "parks-2026"
     && log[0].origin === "https://parks-2026.tell.anecdote.channel" && log[0].grantId === "session:parks-2026",
     "the keeper chronicled the vend: who asked, what for, which grant covered it");

  // ---- the foreign room: same keeper, its OWN empty scope ------------------------------------------
  await page.goto("https://quiet-creek.tell.anecdote.channel/");
  await page.waitFor("document.getElementById('reader').style.display === 'block'");
  await page.eval("document.querySelector('#reader button').click()");
  await page.waitFor("!!document.getElementById('allow')", { frame: "keeper.html" });
  await page.eval("document.getElementById('allow').click()", { frame: "keeper.html" });
  const refused = await page.waitFor("((document.getElementById('reader-status')||{}).textContent||'').includes('refused') && document.getElementById('reader-status').textContent", { timeout: 30000 });
  ok(refused.includes("no identity held for 'quiet-creek'"),
     "a different room is bound to ITS name — it cannot reach this pile's key: " + refused);

  const hosts = [...new Set(page.requests.filter((r) => /^https?:/.test(r.url)).map((r) => new URL(r.url).hostname))];
  ok(hosts.every((h) => ["anecdote.channel", "tell.anecdote.channel"].includes(h) || h.endsWith(".tell.anecdote.channel")),
     "every request stayed inside the constellation: " + hosts.join(", "));
  ok(server.foreign.length === 0, "no request escaped to any host the test did not stand up"
     + (server.foreign.length ? " — leaked: " + JSON.stringify(server.foreign) : ""));
});

rmSync(work, { recursive: true, force: true });
if (!ran) { console.log("skip: could not bind 443 for the tls transport (root/CAP_NET_BIND_SERVICE, or sysctl net.ipv4.ip_unprivileged_port_start=443)"); process.exit(0); }
if (fails) { console.error(`\n${fails} FAILED`); process.exit(1); }
console.log("\nall reader UI tests passed (the capability arrived; the secret never did)");
