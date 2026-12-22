import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as executionPolicy from "../../src/chrome/gridplus/executionPolicy";

test("only opt-in GridPlus builds join PK/seed shared 7702 execution, with shared execution features", async () => {
  const source = await readFile(new URL("../../src/chrome/hardware/accountCapabilities.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const enabled of [false, true]) {
    const module = { exports: {} as any };
    runInNewContext(`(function(require,module,exports) { ${code}\n})`)((name: string) => {
      if (name === "../gridplus/executionPolicy") return executionPolicy;
      assert.equal(name, "../../app/buildFeatures"); return { GRIDPLUS_BUILD_ENABLED: enabled };
    }, module, module.exports);
    const policy = module.exports;
    assert.equal(policy.isEoa7702ExecutionAccount({ type: "gridplus", eip7702Disabled: true }), false);
    assert.equal(policy.isEoa7702SupportedAccount({ type: "gridplus", eip7702Disabled: true }), enabled);
    for (const type of ["privateKey", "seedPhrase", "gridplus", "bankr", "ledger", "trezor", "safe", "impersonator"]) {
      assert.equal(policy.isEoa7702ExecutionAccount({ type }), type === "privateKey" || type === "seedPhrase" || (type === "gridplus" && enabled));
    }
    for (const feature of ["eip7702", "erc5792Batch", "crossDappBatch", "erc7715", "feeTokenExecution", "sponsoredTransfer", "directSwap", "privacyPoolsSingleTransaction", "privacyPoolsMultiExit", "approvalCleanupMutation"]) assert.equal(policy.hasAccountTypeCapability("gridplus", feature), enabled);
    assert.equal(policy.hasAccountTypeCapability("gridplus", "forceInclusion"), false);
  }
});

test("optional GridPlus capabilities can be withdrawn independently of signing and revocation", async () => {
  const source = await readFile(new URL("../../src/chrome/hardware/accountCapabilities.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const optional = ["erc5792Batch", "crossDappBatch", "erc7715", "feeTokenExecution", "sponsoredTransfer", "directSwap",
    "privacyPoolsSingleTransaction", "privacyPoolsMultiExit", "approvalCleanupMutation"];
  for (const disabled of optional) {
    const module = { exports: {} as any };
    runInNewContext(`(function(require,module,exports){${code}\n})`, { __GRIDPLUS_DISABLED_FEATURES__: [disabled] })(
      (name: string) => name === "../gridplus/executionPolicy" ? executionPolicy : { GRIDPLUS_BUILD_ENABLED: true },
      module, module.exports);
    const policy = module.exports.ACCOUNT_TYPE_CAPABILITIES.gridplus;
    for (const feature of optional) assert.equal(policy[feature], feature !== disabled, feature);
    assert.equal(module.exports.supportsPrivacyMultiExit("gridplus"),
      !["privacyPoolsMultiExit", "privacyPoolsSingleTransaction", "erc5792Batch"].includes(disabled));
    assert.equal(policy.personalSign, true);
    assert.equal(policy.eip7702, true);
  }
});
