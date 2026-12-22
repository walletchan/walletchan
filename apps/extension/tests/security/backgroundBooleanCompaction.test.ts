import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { compactExecutable } from "../../scripts/build/compactExecutable";

for (const [target, shorten] of [["background", false], ["background", true], ["offscreen", true]] as const) {
  test(`${target} compaction (shorten locals: ${shorten}) preserves guards, strict comparisons and branch ordering`, async () => {
    const hook = compactExecutable(target, shorten).renderChunk;
    assert.equal(typeof hook, "function");
    const render = hook as (...args: unknown[]) => Promise<{ code: string }>;
    const source = `
      const events = [];
      function guard(value) { events.push(value); return value; }
      let released = false;
      if (guard(false) && guard(true)) released = true;
      if (guard(true) || guard(false)) events.push("branch");
      const exact = [true === 1, false === 0, true === true, false !== false];
      globalThis.result = JSON.stringify({ events, released, exact, values: [true, false] });
    `;
    const output = await render(source, { fileName: `${target}.js` }, { format: "es" });
    const before = { result: "" };
    const after = { result: "" };
    runInNewContext(source, before);
    runInNewContext(output.code, after);
    assert.equal(after.result, before.result);
    assert.match(output.code, /function guard/);
  });
}
