import assert from "node:assert/strict";
import test from "node:test";
import {
  decodeFunctionData,
  encodeFunctionResult,
  getContractAddress,
  zeroAddress,
  type Address,
  type PublicClient,
  type Hex,
} from "viem";
import { simulateDeployment } from "../../src/chrome/simulation/deploymentSimulation";
import { DEPLOYMENT_SIMULATOR_ABI } from "../../src/chrome/simulation/simulatorContract";

const from = "0x1111111111111111111111111111111111111111";
const tx = { chainId: 1, nonce: 7, data: "0x60006000f3" };
const predicted = getContractAddress({ from, nonce: 7n });

function clientReturning(created: Address) {
  return {
    request: async () => {
      throw { code: -32601 };
    },
    call: async (call: {
      account: Address;
      to: Address;
      stateOverride: { nonce: number }[];
      data: Hex;
    }) => {
      assert.equal(call.account, from);
      assert.equal(call.to, from);
      assert.equal(call.stateOverride[0].nonce, 6);
      const { args } = decodeFunctionData({
        abi: DEPLOYMENT_SIMULATOR_ABI,
        data: call.data,
      });
      assert.deepEqual(args, [0n, tx.data, [predicted]]);
      return {
        data: encodeFunctionResult({
          abi: DEPLOYMENT_SIMULATOR_ABI,
          functionName: "simulateDeployment",
          result: [
            true,
            0n,
            [created],
            [123n],
            [],
            { created, name: "0x", symbol: "0xff", decimals: "0x" },
          ],
        }),
      };
    },
  } as unknown as PublicClient;
}

test("deployment refuses an unexpected CREATE address", async () => {
  await assert.rejects(
    simulateDeployment(clientReturning(zeroAddress), tx, from),
    /Unexpected deployment result/,
  );
});

test("malformed constructor metadata retains the balance in raw units", async () => {
  const result = await simulateDeployment(clientReturning(predicted), tx, from);
  assert.equal(result.tokenChanges[0].symbol, predicted.slice(0, 8));
  assert.equal(result.tokenChanges[0].formattedAmount, "123 raw units");
  assert.equal(result.tokenChanges[0].valueUsd, null);
});

test("partial access lists retain touched tokens and add constructor arguments", async () => {
  const touched = "0x2222222222222222222222222222222222222222";
  const argument = "0x3333333333333333333333333333333333333333";
  const data = tx.data + "0".repeat(24) + argument.slice(2);
  const client = {
    request: async ({ method }: { method: string }) => {
      if (method !== "eth_createAccessList") throw { code: -32601 };
      return {
        error: "execution reverted",
        accessList: [{ address: touched }],
      };
    },
    call: async (call: { data: Hex }) => {
      const { args } = decodeFunctionData({
        abi: DEPLOYMENT_SIMULATOR_ABI,
        data: call.data,
      });
      assert.deepEqual(args[2], [predicted, touched, argument]);
      return {
        data: encodeFunctionResult({
          abi: DEPLOYMENT_SIMULATOR_ABI,
          functionName: "simulateDeployment",
          result: [
            true,
            0n,
            [],
            [],
            [],
            {
              created: predicted,
              name: "0x",
              symbol: "0x",
              decimals: "0x",
            },
          ],
        }),
      };
    },
  } as unknown as PublicClient;
  await simulateDeployment(client, { ...tx, data }, from);
});
