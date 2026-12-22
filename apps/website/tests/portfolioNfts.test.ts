import assert from "node:assert/strict";
import test from "node:test";
import { maxUint256 } from "viem";
import { GET } from "../app/api/portfolio/nfts/route";

const address = "0x" + "ab".repeat(20);
const contract = "0x" + "ef".repeat(20);
const tokenId = maxUint256.toString();
const endpoint = "https://walletchan.eth.sh/api/portfolio/nfts?address=";
const alchemy = "https://api.g.alchemy.com/data/v1/alchemy-test/assets/nfts/by-address";
const zerion = "https://api.zerion.io/v1/wallets/" + address + "/nft-positions/";
const cdn = "https://nft2-cdn.alchemy.com/base-mainnet/preview";
const position = {
  relationships: { chain: { data: { id: "base" } } },
  attributes: {
    amount: "8",
    nft_info: {
      interface: "ERC1155",
      token_id: tokenId,
      contract_address: contract,
      name: "Night\u202efall",
      flags: { is_spam: true },
      content: { preview: { url: cdn } },
    },
    collection_info: { name: "Editions" },
  },
};
const get = (cursor?: string) =>
  GET(new Request(endpoint + address + (cursor ? "&cursor=" + encodeURIComponent(cursor) : "")));

async function withProviders(mock: typeof fetch, run: () => Promise<void>) {
  const original = globalThis.fetch;
  const env = process.env;
  process.env = { ...env, ZERION_API_KEY: "zerion-test", ALCHEMY_API_KEY: "alchemy-test" };
  globalThis.fetch = async (url, init) =>
    String(url).endsWith("/chains/") ? Response.json({ data: [] }) : mock(url, init);
  try {
    await run();
  } finally {
    globalThis.fetch = original;
    process.env = env;
  }
}

test("Alchemy rate limits fall back to Zerion and continuations stay on Zerion", async () => {
  let alchemyCalls = 0;
  let calls = 0;
  await withProviders(
    async (input, init) => {
      if (String(input) === alchemy) {
        alchemyCalls++;
        return new Response(null, { status: 429 });
      }
      const url = new URL(String(input));
      assert.equal(url.origin + url.pathname, zerion);
      assert.equal(init?.cache, "no-store");
      assert.equal(init?.redirect, "error");
      if (++calls === 1)
        return Response.json({
          data: [position],
          links: { next: zerion + "?page[after]=abc%2B%3D&untrusted=yes" },
        });
      assert.equal(url.searchParams.get("page[after]"), "abc+=");
      assert.equal(url.searchParams.has("untrusted"), false);
      return Response.json({ data: [] });
    },
    async () => {
      const first = await (await get()).json();
      assert.equal(first.source, "zerion");
      assert.equal(first.nextCursor, "zerion:abc+=");
      assert.deepEqual(first.items, [
        {
          tokenAddress: contract,
          chainId: 8453,
          tokenId,
          standard: "erc1155",
          balance: "8",
          name: "Nightfall",
          collectionName: "Editions",
          imageUrl: cdn,
          spam: true,
        },
      ]);
      const last = await (await get(first.nextCursor)).json();
      assert.deepEqual(last.items, []);
      assert.equal(last.nextCursor, undefined);
      assert.equal(alchemyCalls, 1);
      assert.equal(calls, 2);
    },
  );
});

test("Alchemy is first and keeps partial results and pagination without querying Zerion", async () => {
  const requests: string[] = [];
  const keys: string[] = [];
  await withProviders(
    async (url, init) => {
      requests.push(String(url));
      assert.equal(String(url), alchemy);
      const body = JSON.parse(String(init?.body));
      assert.equal(body.addresses[0].address, address);
      assert.ok(body.addresses[0].networks.includes("base-mainnet"));
      assert.ok(!body.addresses[0].networks.includes("megaeth-mainnet"));
      if (body.pageKey) {
        keys.push(body.pageKey);
        return Response.json({ data: { ownedNfts: [] } });
      }
      const nft = {
        address,
        network: "arb-mainnet",
        contract: { address: contract, name: "Gallery" },
        tokenId: "0x0",
        tokenType: "ERC721",
        balance: "1",
        image: { thumbnailUrl: "https://tracker.example/1", cachedUrl: cdn },
      };
      return Response.json({
        data: {
          ownedNfts: [nft, { ...nft, address: contract }, { ...nft, tokenId: tokenId + "0" }],
          pageKey: "two",
        },
        error: { partialErrors: [{ network: "base-mainnet" }] },
      });
    },
    async () => {
      const first = await (await get()).json();
      assert.equal(first.source, "alchemy");
      assert.equal(first.incomplete, true);
      assert.deepEqual(first.items, [
        {
          tokenAddress: contract,
          chainId: 42161,
          tokenId: "0",
          standard: "erc721",
          balance: "1",
          collectionName: "Gallery",
          imageUrl: cdn,
          spam: false,
        },
      ]);
      assert.equal((await get(first.nextCursor)).status, 200);
      assert.deepEqual(requests, [alchemy, alchemy]);
      assert.deepEqual(keys, ["two"]);
    },
  );
});

test("unsupported NFT standards do not mark a page incomplete or trigger fallback", async () => {
  const unsupported = {
    address,
    network: "avax-mainnet",
    contract: { address: contract, isSpam: true },
    tokenId: "14",
    tokenType: "UNKNOWN",
    balance: "1",
  };
  const supported = { ...unsupported, tokenId: "15", tokenType: "ERC721" };
  const requests: string[] = [];
  await withProviders(
    async (url) => {
      requests.push(String(url));
      return Response.json({
        data: requests.length === 1
          ? { ownedNfts: [unsupported, supported], pageKey: "last" }
          : { ownedNfts: [unsupported] },
      });
    },
    async () => {
      const first = await (await get()).json();
      assert.equal(first.incomplete, false);
      assert.equal(first.items.length, 1);
      assert.equal(first.items[0].spam, true);
      assert.equal(first.nextCursor, "alchemy:last");
      const last = await (await get(first.nextCursor)).json();
      assert.equal(last.incomplete, false);
      assert.deepEqual(last.items, []);
      assert.equal(last.nextCursor, undefined);
      assert.deepEqual(requests, [alchemy, alchemy]);
    },
  );
});

test("valid empty Alchemy holdings end discovery, but a missing key uses Zerion", async () => {
  const requests: string[] = [];
  await withProviders(
    async (url) => {
      requests.push(String(url));
      return Response.json(String(url) === alchemy ? { data: { ownedNfts: [] } } : { data: [] });
    },
    async () => {
      assert.equal((await (await get()).json()).source, "alchemy");
      assert.deepEqual(requests, [alchemy]);
      delete process.env.ALCHEMY_API_KEY;
      assert.equal((await (await get()).json()).source, "zerion");
      assert.equal(requests.length, 2);
      assert.ok(requests[1].startsWith(zerion));
    },
  );
});

test("no keys, invalid addresses or malformed cursors never reach providers", async () => {
  let calls = 0;
  await withProviders(
    async () => {
      calls++;
      throw Error();
    },
    async () => {
      assert.equal((await GET(new Request(endpoint + "bad"))).status, 400);
      for (const cursor of [
        "weird:key",
        "alchemy:../key",
        "zerion:one:two",
        "zerion:" + "x".repeat(1025),
      ])
        assert.equal((await get(cursor)).status, 400);
      delete process.env.ZERION_API_KEY;
      delete process.env.ALCHEMY_API_KEY;
      assert.equal((await get()).status, 503);
      assert.equal(calls, 0);
    },
  );
});

test("unsafe continuation targets fail closed without following links or leaking errors", async () => {
  const calls: string[] = [];
  await withProviders(
    async (url) => {
      calls.push(String(url));
      if (String(url).startsWith(zerion))
        return Response.json({
          data: [position],
          links: { next: "https://tracker.example/?page[after]=bad" },
        });
      throw Error("alchemy-test");
    },
    async () => {
      const response = await get();
      assert.equal(response.status, 502);
      assert.doesNotMatch(await response.text(), /alchemy-test/);
      assert.equal((await get("zerion:old")).status, 502);
      assert.equal(calls.length, 3);
      assert.ok(calls.every((url) => !url.includes("tracker.example")));
    },
  );
});
