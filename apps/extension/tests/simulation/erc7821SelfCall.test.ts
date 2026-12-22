import assert from "node:assert/strict";
import test from "node:test";
import { createPublicClient, custom } from "viem";
import { simulateErc7821SelfCall } from "../../src/chrome/simulation/erc7821SelfCall";

const from = "0x1111111111111111111111111111111111111111";
const data = "0xe9ae5c53";
const empty = {
  txSuccess: true,
  nativeChange: null,
  tokenChanges: [],
  approvalChanges: [],
  approvalDetectionIncomplete: false,
  simulationFailed: false,
  metadataComplete: true,
};

for (const [message, code, reverted] of [
  ["execution reverted", 3, true],
  ["service unavailable", -32603, false],
] as const) {
  test(`ERC-7821 checks the original call without overrides or retries on ${message}`, async () => {
    const requests: unknown[] = [];
    const client = createPublicClient({
      transport: custom({
        async request(request) {
          requests.push(request);
          throw Object.assign(new Error(message), { code });
        },
      }, { retryCount: 0 }),
    });
    const result = await simulateErc7821SelfCall(client, from, data, 3n, 1, empty);
    assert.deepEqual(requests, [{
      method: "eth_call",
      params: [{ from, to: from, data, value: "0x3", gas: "0x989680" }, "latest"],
    }]);
    assert.equal(result.txSuccess, !reverted);
    assert.equal(result.simulationFailed, !reverted);
    assert.equal(result.nativeChange, null);
    assert.deepEqual(result.tokenChanges, []);
  });
}
