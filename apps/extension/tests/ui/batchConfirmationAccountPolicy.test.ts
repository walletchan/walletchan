import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as executionPolicy from "../../src/chrome/gridplus/executionPolicy";

async function loadPolicy(gridPlusEnabled: boolean) {
  const evaluate = (source: string, imports: Record<string, unknown>) => {
    const module = { exports: {} as Record<string, any> };
    const code = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText;
    runInNewContext(`(function(require, module, exports) { ${code}\n})`)(
      (name: string) => {
        assert.ok(name in imports, `Unexpected dependency: ${name}`);
        return imports[name];
      }, module, module.exports,
    );
    return module.exports;
  };
  const capabilities = evaluate(await readFile(new URL(
    "../../src/chrome/hardware/accountCapabilities.ts", import.meta.url,
  ), "utf8"), {
    "../gridplus/executionPolicy": executionPolicy,
    "../../app/buildFeatures": { GRIDPLUS_BUILD_ENABLED: gridPlusEnabled },
  });
  return evaluate(await readFile(new URL(
    "../../src/components/BatchConfirmation/accountPolicy.ts", import.meta.url,
  ), "utf8"), { "@/chrome/hardware/accountCapabilities": capabilities })
    .getBatchConfirmationAccountPolicy;
}

for (const enabled of [false, true]) {
  test(`batch confirmation follows signer capabilities (GridPlus supported ${enabled})`, async () => {
    const policy = await loadPolicy(enabled);
    for (const type of ["privateKey", "seedPhrase", "bankr", "gridplus", "ledger", "trezor", "impersonator", "safe", undefined, "unknown"]) {
      const eligible = ["privateKey", "seedPhrase", "bankr"].includes(type ?? "") ||
        (type === "gridplus" && enabled);
      const result = policy(type, false);
      assert.equal(result.canConfirmBatch, eligible, `${type}: confirm`);
      assert.equal(result.canBatchAccount, eligible, `${type}: assemble`);
      assert.equal(result.unsupportedHardware,
        ["ledger", "trezor", "gridplus"].includes(type ?? "") && !eligible,
        `${type}: hardware notice`);
      // Internal compositions retain ownership of their existing confirmation transport.
      assert.equal(policy(type, true).canConfirmBatch, true, `${type}: custom transport`);
    }
  });
}
