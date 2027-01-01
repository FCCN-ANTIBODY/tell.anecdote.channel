// builds the floor's `open({ url, adapter })` seam (the one floor.mjs mountAdapter injects).

import { openEngine } from "./open-engine.mjs";
import { embedBottle } from "./probe-client.mjs";

// Returns a function `open({ url, adapter }) -> { engine, opened }` or null (no pin).
export function makeOpen({ platformKey, embed = embedBottle, document: doc, mount, loadOpts } = {}) {
  if (!platformKey) return null;
  return ({ url }) => {
    const embedded = embed(url, doc ? { document: doc, mount } : undefined);
    const opened = Promise.resolve(embedded).then((e) =>
      openEngine(e.client, { platformKey, loadOpts }).then(
        (o) => ({ ...o, teardown: e.teardown }),
        (err) => { try { e.teardown && e.teardown(); } catch {} throw err; },
      ),
    );
    return { engine: url, opened };
  };
}

export default makeOpen;
