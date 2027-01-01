// Cloudflare Worker: the Tell's SUBMIT GATEWAY — a pure relay that shields the POST credential.

const OWNER = "FCCN-ANTIBODY";
const REPO = "tell.anecdote.channel";
const API = "https://api.github.com";
import { unseal } from "./seal.mjs";

// POST /repos/OWNER/REPO/issues/<n>/comments — nothing else.
const PATH_OK = new RegExp(
  `^/repos/${OWNER}/${REPO}/issues/[0-9]{1,10}/comments$`
);
// Any relay target must at least be SOME repo's canonical-issue comment thread.
const PATH_SHAPE = /^\/repos\/[\w.-]+\/[\w.-]+\/issues\/[0-9]{1,10}\/comments$/;
const MAX_BODY = 64 * 1024; // a submission block is small; a relay stays polite

const CORS = {
  "Access-Control-Allow-Origin": "*", // the reply lands on a public repo; the block is public by design
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

function reply(status, obj, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json", "X-Tell-Gateway": "submit", ...CORS, ...extra },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/submit") return fetch(request); // not ours — pass through to the origin

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "POST") return reply(405, { error: "POST only" });

    const raw = await request.text();
    if (raw.length > MAX_BODY) return reply(413, { error: "body too large" });
    let req;
    try {
      req = JSON.parse(raw);
    } catch {
      return reply(400, { error: "body must be JSON: { path, body }" });
    }
    // Unprovisioned fails closed BEFORE anything else is judged: a legacy request needs TELL_POST_TOKEN.
    if (typeof req.sealed !== "string" && !env.TELL_POST_TOKEN) {
      return reply(503, { error: "relay not provisioned (wrangler secret put TELL_POST_TOKEN)" });
    }
    const path = typeof req.path === "string" ? req.path : "";
    if (!PATH_SHAPE.test(path)) {
      return reply(403, { error: "path not allowed" });
    }
    if (typeof req.body !== "object" || req.body === null) {
      return reply(400, { error: "body.body must be the GitHub request object" });
    }

    // The sealed path (docs/sealed-credential.md).
    let bearer = null;
    if (typeof req.sealed === "string") {
      if (!env.TELL_SEAL_KEY) return reply(503, { error: "sealed relay not provisioned (wrangler secret put TELL_SEAL_KEY)" });
      const sealed = await unseal(req.sealed, env.TELL_SEAL_KEY);
      if (!sealed) return reply(400, { error: "cipher does not open here" });
      // The binding IS the allowlist here.
      const bound = `/repos/${sealed.repo}/issues/${sealed.issue}/comments`;
      if (path !== bound || !path.endsWith("/comments")) {
        return reply(403, { error: "path is not the sealed binding" });
      }
      bearer = sealed.token;
    } else {
      // The canonical Tell's own mailbox — the original single-token posture, unchanged.
      if (!PATH_OK.test(path)) {
        return reply(403, { error: "path not allowed", allowed: PATH_OK.source });
      }
      bearer = env.TELL_POST_TOKEN;
    }

    // Relay verbatim; inject the credential HEADER-ONLY (the three-token discipline — composer/egress-github.mjs).
    const gh = await fetch(API + path, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${bearer}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "User-Agent": `tell-submit-gateway (${OWNER}/${REPO})`,
      },
      body: JSON.stringify(req.body),
    });

    // Project the response: enough for the respondent to see their reply landed.
    let out = {};
    try {
      const j = await gh.json();
      out = { html_url: j.html_url, id: j.id, number: j.number };
      if (!gh.ok) out = { error: j.message || "upstream error" };
    } catch {
      out = gh.ok ? {} : { error: "upstream error" };
    }
    return reply(gh.status, out);
  },
};
