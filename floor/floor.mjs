// The Floor's one module (anecdote.channel#93).
//
// The name is a KEY, not an address. Every <name>.tell.anecdote.channel serves
// this same page; the network's whole job is to hand over the identical clean
// room for any name, forever. What the name actually does happens HERE, on the
// client: the browser's same-origin rule makes each hostname its own hermetic
// local-storage vault, so typing a made-up name MINTS one. By convention the
// name is the slug of the data-pile the user means — colloquially
// anecdote://data/<name> — and this page uses it to open that pile's local
// presence in the vault.
//
// The network stays out of the room. Nothing here fetches anything: a
// data-pile is a PRIVATE repo, never deployed, never addressable — its
// questions arrive in the vault only by the owner's own gesture (pasted in
// from cold storage, or created right here). The one outward surface is the
// iframe, and its destination is not a choice: it points at vanilla Tell,
// puppeted per-question by display params the way a QR would be — never a
// tok, never a credential (only the Tell engine can mint those).
//
// Pure functions are exported for test/floor.test.mjs; mountFloor() is the page.

export const TELL = "https://tell.anecdote.channel";
export const FLOOR_BASE = "tell.anecdote.channel";
export const VAULT_KEY = "floor.questions";

// A DNS-legal, pile-slug-shaped label (data-pile bin/pile-new's charset; the
// 63-char bound is the DNS label rule the alias convention inherits).
const SLUG = /^[a-z0-9][a-z0-9-]*$/;

// The wildcard sub-sub-domain serves THIS SAME template on every path, so the path it loaded on IS the whole
// initial instruction. storageRequest recognizes a storage-adapter request — /storage/.<adapter> — purely by
// that path (mirrors composer/bottle-uri.mjs storageRequest; kept in sync by hand, the constellation's mirror
// discipline). No storage path → not an adapter request.
const STORAGE = "storage";
export function storageRequest(pathname) {
  const segs = String(pathname == null ? "" : pathname).split("/").filter(Boolean);
  if (segs.length !== 2 || segs[0] !== STORAGE || !segs[1].startsWith(".")) return null;
  const adapter = segs[1].slice(1);
  return SLUG.test(adapter) ? { capability: STORAGE, adapter } : null;
}

// The role this template takes from the path it was loaded on: a storage ADAPTER (/storage/.<adapter>) or the
// PILE floor (anything else). Every wildcard path serves this one file; the path selects the role.
export function floorRole(pathname) {
  const s = storageRequest(pathname);
  return s ? { role: "adapter", adapter: s.adapter } : { role: "pile" };
}

// The canonical engine bottle an adapter consumes. Canonical names, NO registry: the `.<adapter>` facet names
// the engine, and that engine lives at its own isolated, provisioned origin <adapter>.bottles.anecdote.channel
// (composer/bottle-uri grammar: label = the engine name, storage = "bottles"; kept in sync by hand, the
// constellation's mirror discipline). The floor-as-adapter iframes THIS url and drives the client the bottle
// delivers — it never enumerates engines (no leak) and never vendors one. An adapter name that isn't a
// DNS-legal slug resolves to no engine (null).
export const BOTTLES = "bottles";
export const APEX = "anecdote.channel";
export function engineBottleUrl(adapter, { storage = BOTTLES, apex = APEX } = {}) {
  const a = String(adapter == null ? "" : adapter);
  if (!SLUG.test(a) || a.length > 63) return null;
  return "https://" + a + "." + storage + "." + apex + "/";
}

// hostname -> the name, or null when this isn't a named Floor (the canonical
// origin the wildcard masks, the template viewed on the mother host, a local
// preview). Exactly one label deep — the TLS wildcard covers one label, so
// deeper names never resolve this far anyway.
export function floorName(hostname, base = FLOOR_BASE) {
  if (!hostname || !hostname.endsWith("." + base)) return null;
  const label = hostname.slice(0, -(base.length + 1));
  if (label.includes(".") || label.length > 63 || !SLUG.test(label)) return null;
  return label;
}

export function pileAddress(name) {
  return "anecdote://data/" + name;
}

// A question is one anecdote.poll/v1-shaped object (one object = one question;
// a pile's questions are its poll slugs, never a multi-question container).
// Minimal shape gate for anything entering the vault.
export function isQuestion(q) {
  return !!q && typeof q.poll === "string" && SLUG.test(q.poll) && typeof q.text === "string" && q.text.length > 0;
}

// Parse an owner's paste — one question object, or an array of them (the
// cold-storage export case). Returns the accepted questions; anything
// unshaped is dropped, not repaired.
export function parseImport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (_) {
    return [];
  }
  const list = Array.isArray(data) ? data : [data];
  return list.filter(isQuestion);
}

// The vault: this name-origin's own localStorage. Merge by poll slug — a
// re-import of the same slug replaces (the pile is the truth; the vault is
// its local presence).
export function readVault(storage) {
  try {
    const raw = storage.getItem(VAULT_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter(isQuestion) : [];
  } catch (_) {
    return [];
  }
}

export function mergeVault(existing, incoming) {
  const bySlug = new Map(existing.map((q) => [q.poll, q]));
  for (const q of incoming) bySlug.set(q.poll, q);
  return [...bySlug.values()];
}

function writeVault(storage, questions) {
  try {
    storage.setItem(VAULT_KEY, JSON.stringify(questions));
    return true;
  } catch (_) {
    return false; // quota/private mode: the session still works, persistence doesn't
  }
}

// The iframe src for one question: vanilla Tell, and ONLY vanilla Tell —
// the destination is fixed, the question's fields ride as display params
// (order mirrors bin/qr, minus the credentials a Floor never has: no tok,
// no post, no su). Absent a token Tell renders its preview branch.
export function tellSrc(q, name) {
  const pairs = [
    ["pile", q.pile || name],
    ["poll", q.poll],
  ];
  const round = q.lifecycle && q.lifecycle.round;
  if (round !== undefined && round !== null) pairs.push(["round", String(round)]);
  if (q.type) pairs.push(["type", q.type]);
  if (q.text) pairs.push(["q", q.text]);
  if (Array.isArray(q.options) && q.options.length) pairs.push(["opts", q.options.join(",")]);
  if (q.guidance) pairs.push(["guidance", q.guidance]);
  // The bottle's law (antidote docs/faces.md, face 2 → slice 4): a question authored under a
  // constitution carries that constitution's content hash forward, so the answer wears it. Only a
  // well-formed sha256 pointer rides — a malformed one is no terms at all and is simply not carried.
  if (q.constitution && /^sha256:[0-9a-f]{64}$/.test(q.constitution)) pairs.push(["constitution", q.constitution]);
  return TELL + "/?" + pairs.map(([k, v]) => k + "=" + encodeURIComponent(v)).join("&");
}

// Creator output: the question as the pile-side anecdote.poll/v1 object, plus
// the Tell-side constitution for whenever the owner registers it out in the
// wild. Both are shown for the owner to carry to the private pile repo by
// their own means — the Floor holds no credential and pushes nothing.
export function draftArtifacts(name, spec) {
  const options = (spec.options || []).map((s) => String(s).trim()).filter(Boolean);
  const type = spec.type === "multichoice" ? "multichoice" : "open";
  const question = {
    schema: "anecdote.poll/v1",
    pile: name,
    poll: spec.poll,
    type,
    text: spec.text,
    options,
    guidance: spec.guidance || "",
    lifecycle: { round: 1 },
    tell: TELL,
  };
  const constitution = {
    pile: name,
    poll: spec.poll,
    type,
    text: spec.text,
    options,
    accept_writein: true,
    guidance: spec.guidance || "",
    lifecycle: { round: 1 },
  };
  return {
    question,
    constitutionPath: "_data/constitutions/" + name + "/" + spec.poll + ".json",
    constitution,
  };
}

// One question's one-line label for the pile panel (slug — question). Exported so
// the panel and the test agree on exactly what a row reads.
export function questionLabel(q) {
  return q.poll + " — " + q.text;
}

// The creator's heading adapts to the pile's state: an empty pile opens STRAIGHT
// into asking its first question (the name was just minted; there is nothing to
// browse yet), while a pile that already holds questions offers to add another.
export function creatorHeading(name, count) {
  return count ? "Add another question" : "Ask " + name + "'s first question";
}

// The two artifacts a created question produces, each ready to CARRY to where it
// belongs — the pile-side object for the private pile repo, and the Tell-side
// constitution for whenever it goes out in the wild (with its destination path in
// the title). The Floor pushes nothing; it hands the owner exactly these bytes.
export function carryBlocks(drafted) {
  return [
    { title: "In the vault, and for the pile repo (poll.json / its questions dir)", json: JSON.stringify(drafted.question, null, 2) },
    { title: "For the Tell, whenever this goes out in the wild → " + drafted.constitutionPath, json: JSON.stringify(drafted.constitution, null, 2) },
  ];
}

// --- page wiring below; everything above is the testable surface -------------

function el(doc, tag, attrs = {}, text) {
  const node = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

// The pile view: a SCROLLING PANEL of this pile's questions beside a single Tell
// stage. Picking a question re-aims the one iframe — one page, no navigation, so a
// pile of a hundred questions stays one view (the panel scrolls, the stage swaps).
function renderViewer(doc, name, questions) {
  const viewer = doc.getElementById("viewer");
  const panel = doc.getElementById("panel");
  const stage = doc.getElementById("stage");
  panel.textContent = "";
  const rows = [];
  const select = (i) => {
    rows.forEach((r, j) => r.setAttribute("aria-current", j === i ? "true" : "false"));
    const q = questions[i];
    if (q) stage.src = tellSrc(q, name);
  };
  questions.forEach((q, i) => {
    const row = el(doc, "button", { type: "button", "aria-current": "false" }, questionLabel(q));
    row.addEventListener("click", () => select(i));
    panel.appendChild(row);
    rows.push(row);
  });
  viewer.style.display = "flex";
  if (questions.length) select(0);
}

function renderImport(doc, name, storage, onChange) {
  const mount = doc.getElementById("import");
  mount.textContent = "";
  mount.appendChild(el(doc, "h2", {}, "Bring this pile's questions into the room"));
  mount.appendChild(
    el(
      doc,
      "p",
      { class: "muted" },
      "Paste anecdote.poll/v1 question objects (one, or an array) from your own pile — cold storage, " +
        "the pile repo, wherever you keep it. Nothing typed here leaves this page; the vault is this " +
        "name's own local storage.",
    ),
  );
  const area = el(doc, "textarea", { placeholder: '{"schema":"anecdote.poll/v1","poll":"…","text":"…"}' });
  const status = el(doc, "p", { class: "muted" });
  const button = el(doc, "button", { type: "button" }, "Import into the vault");
  button.addEventListener("click", () => {
    const accepted = parseImport(area.value);
    if (!accepted.length) {
      status.textContent = "Nothing shaped like a question in that paste.";
      return;
    }
    const merged = mergeVault(readVault(storage), accepted);
    writeVault(storage, merged);
    status.textContent = accepted.length + " question(s) in — the room now holds " + merged.length + ".";
    area.value = "";
    onChange(merged);
  });
  mount.appendChild(area);
  mount.appendChild(button);
  mount.appendChild(status);
  mount.style.display = "block";
}

function renderCreator(doc, name, storage, onChange) {
  const creator = doc.getElementById("creator");
  creator.textContent = "";
  creator.appendChild(el(doc, "h2", { id: "creator-heading" }, creatorHeading(name, readVault(storage).length)));
  creator.appendChild(
    el(
      doc,
      "p",
      { class: "muted" },
      "A question is a filter for what the pile lets in. Creating one writes it into this room's vault " +
        "and shows the objects to carry back to the pile by your own means.",
    ),
  );

  const fields = [
    ["poll", "Poll slug (lowercase, dashes)", "input"],
    ["text", "The question", "textarea"],
    ["options", "Suggested answers (comma-separated; suggestions only — a reply is always custom)", "input"],
    ["guidance", "Guidance shown alongside", "textarea"],
  ];
  const inputs = {};
  const draftKey = "floor.draft";
  let draft = {};
  try {
    draft = JSON.parse(storage.getItem(draftKey) || "{}");
  } catch (_) {
    draft = {};
  }
  for (const [key, label, kind] of fields) {
    const wrap = el(doc, "label", {}, label);
    const input = el(doc, kind, { name: key });
    input.value = draft[key] || "";
    input.addEventListener("input", () => {
      draft[key] = input.value;
      try {
        storage.setItem(draftKey, JSON.stringify(draft));
      } catch (_) {
        /* draft just won't survive reload */
      }
    });
    wrap.appendChild(input);
    creator.appendChild(wrap);
    inputs[key] = input;
  }
  const typeWrap = el(doc, "label", {}, "Type (governance hint only — never gates input)");
  const typeSel = el(doc, "select", { name: "type" });
  typeSel.appendChild(el(doc, "option", { value: "open" }, "open"));
  typeSel.appendChild(el(doc, "option", { value: "multichoice" }, "multichoice"));
  if (draft.type) typeSel.value = draft.type;
  typeSel.addEventListener("change", () => {
    draft.type = typeSel.value;
    try {
      storage.setItem(draftKey, JSON.stringify(draft));
    } catch (_) {
      /* ditto */
    }
  });
  typeWrap.appendChild(typeSel);
  creator.appendChild(typeWrap);

  const out = el(doc, "div", {});
  const button = el(doc, "button", { type: "button" }, "Create in this room");
  button.addEventListener("click", () => {
    out.textContent = "";
    const poll = (inputs.poll.value || "").trim();
    const text = (inputs.text.value || "").trim();
    if (!SLUG.test(poll) || !text) {
      out.appendChild(el(doc, "p", {}, "A poll slug (lowercase, dashes) and a question are required."));
      return;
    }
    const drafted = draftArtifacts(name, {
      poll,
      text,
      type: typeSel.value,
      options: (inputs.options.value || "").split(","),
      guidance: (inputs.guidance.value || "").trim(),
    });
    const merged = mergeVault(readVault(storage), [drafted.question]);
    writeVault(storage, merged);
    for (const block of carryBlocks(drafted)) {
      out.appendChild(el(doc, "h3", {}, block.title));
      out.appendChild(el(doc, "pre", { class: "artifact" }, block.json));
      // Carry it by the owner's own means — the Floor holds no credential and
      // pushes nowhere, so "carry" is a clipboard copy, never a network call.
      const copy = el(doc, "button", { type: "button", class: "copy" }, "Copy");
      copy.addEventListener("click", () => {
        try {
          navigator.clipboard.writeText(block.json);
          copy.textContent = "Copied — carry it to your pile";
        } catch (_) {
          copy.textContent = "Copy unavailable — select the text above";
        }
      });
      out.appendChild(copy);
    }
    onChange(merged);
  });
  creator.appendChild(button);
  creator.appendChild(out);
  creator.style.display = "block";
}

// The READER section (anecdote.channel docs/decisions.md D8): the room shows what its sealed pile
// holds — WITHOUT ever holding the key. It embeds this device's keeper (anecdote.channel/keeper.html,
// visible: the allow surface is the keeper's own pixels) and asks for the capability; the keeper
// pulls, verifies, and decrypts trove-side and returns display frames. The room's request rides the
// standard ladder (behavior "pile-reader", scope {piles:[name]}); until the operator allows it in the
// keeper's panel, the room only ever sees "waiting". Plaintext never RESTS here — displayed, not
// stored — so the teardown story stays trivially true. `reader` is the injected seam
// ({ embedKeeper(url) -> Promise<{client, teardown}> }), keeping this module fetch-free and pure.
export const KEEPER = "https://anecdote.channel/keeper.html";
export const READ_BEHAVIOR = "pile-reader";

function renderReader(doc, name, reader) {
  const mount = doc.getElementById("reader");
  if (!mount || !reader) return;
  mount.textContent = "";
  mount.appendChild(el(doc, "h2", {}, "Read what the pile holds"));
  mount.appendChild(
    el(
      doc,
      "p",
      { class: "muted" },
      "The sealed feed opens through this device's KEEPER — the key never enters this room. The keeper " +
        "appears below and asks for your allow in its own panel; what returns here is display only.",
    ),
  );
  const button = el(doc, "button", { type: "button" }, "Open the sealed feed (via your keeper)");
  const status = el(doc, "p", { class: "muted", id: "reader-status", "aria-live": "polite" });
  const frame = el(doc, "div", { id: "keeper-mount" });
  const list = el(doc, "div", { id: "records" });
  button.addEventListener("click", async () => {
    button.setAttribute("disabled", "");
    status.textContent = "Summoning your keeper…";
    const embedded = await reader.embedKeeper(KEEPER, { mount: frame });
    status.textContent = "Waiting for your allow in the keeper's panel below…";
    // Retry until the operator allows (needsConfirm is the ladder saying "not yet"), or a real
    // refusal lands. The chamber-side timeout discipline stays the caller's job (probe-line §7).
    for (let attempt = 0; attempt < 120; attempt++) {
      try {
        const res = await reader.invoke(embedded.client, "pile.read", {}, { behavior: READ_BEHAVIOR, scope: { piles: [name] } });
        const data = (res.frames || []).find((f) => f.records);
        list.textContent = "";
        list.appendChild(el(doc, "h3", {}, (data.records.length || "No") + " sealed record(s), opened by your keeper"));
        for (const r of data.records) {
          const row = el(doc, "div", { class: "record" });
          row.appendChild(el(doc, "span", { class: "muted" }, "#" + r.seq + " "));
          row.appendChild(el(doc, "span", {}, r.text));
          list.appendChild(row);
        }
        status.textContent = "Opened — verified and decrypted by the keeper; nothing here holds a key.";
        return;
      } catch (e) {
        if (!e || !e.needsConfirm) {
          status.textContent = "The keeper refused: " + ((e && e.message) || e);
          return;
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    status.textContent = "No allow arrived — the keeper's panel is still waiting for you.";
  });
  mount.appendChild(button);
  mount.appendChild(status);
  mount.appendChild(list);
  mount.appendChild(frame);
  mount.style.display = "block";
}

// The DESTROY section (anecdote.channel docs/decisions.md D7): the room can be returned to mint
// condition — every storage surface this origin holds, enumerated and wiped (floor/teardown.mjs),
// behind the deliberate confirm-by-name gate. After the wipe the name serves the same blank template
// as any never-visited name; the report shows exactly what was destroyed, surface by surface.
// `teardown` is the injected seam ({ confirmTeardown, wipeOrigin, reportLines }) so this stays pure.
function renderTeardown(doc, name, teardown, win) {
  const mount = doc.getElementById("teardown");
  if (!mount || !teardown) return;
  mount.textContent = "";
  mount.appendChild(el(doc, "h2", {}, "Tear this room down"));
  mount.appendChild(
    el(
      doc,
      "p",
      { class: "muted" },
      "Destroy EVERYTHING this name holds on this device — the vault, its questions, any repo, every " +
        "cache — so the name returns to mint condition: the same blank slate any made-up name gets. " +
        "Nothing server-side exists for a name, so nothing else needs asking. This cannot be undone.",
    ),
  );
  const gate = el(doc, "input", { type: "text", placeholder: "type the name — " + name + " — to unlock" });
  const btn = el(doc, "button", { type: "button", disabled: "" }, "Wipe " + name);
  const out = el(doc, "div", { class: "muted", "aria-live": "polite" });
  gate.addEventListener("input", () => {
    if (teardown.confirmTeardown(name, gate.value.trim())) btn.removeAttribute("disabled");
    else btn.setAttribute("disabled", "");
  });
  btn.addEventListener("click", async () => {
    btn.setAttribute("disabled", "");
    const report = await teardown.wipeOrigin({ window: win });
    out.textContent = "";
    for (const line of teardown.reportLines(report)) out.appendChild(el(doc, "p", { class: "wipe-line" }, line));
    out.appendChild(el(doc, "p", { id: "wipe-done" },
      report.blank
        ? "This room is blank. The name is just a key again — reload and it mints fresh, or never come back."
        : "Wiped what this page can reach — see the lines above; the browser's own site-data clear covers the rest."));
  });
  mount.appendChild(gate);
  mount.appendChild(btn);
  mount.appendChild(out);
  mount.style.display = "block";
}

export function mountFloor(doc, loc, { storage, teardown, reader, window: win } = {}) {
  const local =
    storage || (typeof localStorage !== "undefined" ? localStorage : { getItem: () => null, setItem: () => {} });
  const notice = doc.getElementById("notice");
  const name = floorName(loc.hostname);

  if (!name) {
    doc.getElementById("pile-address").textContent = "";
    notice.textContent =
      "This is the Floor template — the same blank slate every name gets. Make up a name " +
      "(<name>.tell.anecdote.channel) and that name is your key: it carves out a local vault of its own, " +
      "and by convention it is the slug of the data-pile you mean — anecdote://data/<name>.";
    return;
  }

  doc.getElementById("pile-address").textContent = pileAddress(name);
  notice.style.display = "none";

  const count = doc.getElementById("pile-count");
  const refresh = (questions) => {
    if (count) count.textContent = questions.length ? questions.length + (questions.length === 1 ? " question" : " questions") : "";
    const ch = doc.getElementById("creator-heading");
    if (ch) ch.textContent = creatorHeading(name, questions.length);
    if (questions.length) renderViewer(doc, name, questions);
  };
  const questions = readVault(local);
  renderImport(doc, name, local, refresh);
  renderCreator(doc, name, local, refresh);
  renderReader(doc, name, reader);
  renderTeardown(doc, name, teardown, win || (typeof window !== "undefined" ? window : globalThis));
  refresh(questions);
}

// Adapter mode: this template was loaded on a /storage/.<adapter> path, so it IS that adapter — a storage
// CONSUMER, not the pile UI. Post-glove (the anecdote.channel install grammar): the adapter does NOT vendor a
// storage engine. It iframes the engine's OWN canonical bottle (engineBottleUrl) and drives the client that
// bottle DELIVERS over the install handshake — embed → hello → install → verify against the pinned platform
// key → wear the entry (composer/open-engine). That consumer bootstrap is the injected `open` seam, supplied
// by the served page where the vendored bootstrap lives, and kept out of this pure module so the floor stays
// self-contained and fetch-free. An adapter whose name resolves to no engine, or with no `open` seam wired,
// reaches for nothing (the safe default, exactly like an unprovisioned bottle) and only names its role + the
// engine it would consume. Returns { role, adapter, engine, handle } so a test can see the dispatch resolve.
function mountAdapter(doc, loc, role, { open } = {}) {
  const engine = engineBottleUrl(role.adapter);
  const notice = doc.getElementById("notice");
  if (notice) {
    notice.style.display = "block";
    notice.textContent = engine
      ? "storage adapter: " + role.adapter + " — consuming " + engine + " over the probe" + (open ? "" : " (bootstrap not wired here)") + "."
      : "storage adapter: " + role.adapter + " — not a resolvable engine name.";
  }
  const addr = doc.getElementById("pile-address");
  if (addr) addr.textContent = "";
  // Only a resolvable engine with a wired `open` seam actually reaches for its bottle; else just name the role.
  const handle = engine && typeof open === "function" ? open({ url: engine, adapter: role.adapter }) : null;
  return { role: "adapter", adapter: role.adapter, engine, handle };
}

// THE ENTRY: every wildcard path loads this same template; boot reads the path and takes its role. A
// /storage/.<adapter> path → the adapter; anything else → the pile floor.
export function boot(doc, loc, opts = {}) {
  const role = floorRole(loc.pathname || "/");
  if (role.role === "adapter") return mountAdapter(doc, loc, role, opts);
  return mountFloor(doc, loc, opts) || { role: "pile" };
}
