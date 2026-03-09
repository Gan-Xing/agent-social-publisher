import assert from "node:assert/strict";
import test from "node:test";

import { buildResolvedSocialCardSpec } from "./social-card.js";

test("buildResolvedSocialCardSpec derives title and bullets from text", () => {
  const spec = buildResolvedSocialCardSpec(
    {
      text: "Agent social publisher update\n\n- unify browser runtime\n- persist login state\n- add MCP tools"
    },
    "/tmp/agent-social-publisher"
  );

  assert.equal(spec.title, "Agent social publisher update");
  assert.deepEqual(spec.bullets, [
    "unify browser runtime",
    "persist login state",
    "add MCP tools"
  ]);
  assert.match(spec.outputPath, /\/tmp\/agent-social-publisher\/runtime\/outbox\/.+social-card\.png$/);
});
