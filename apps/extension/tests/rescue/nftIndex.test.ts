import assert from "node:assert/strict";
import test from "node:test";
import { getAddress, maxUint256, zeroAddress } from "viem";
import { WALLETCHAN_NFT_API } from "../../src/constants/externalUrls";
import { loadNftPage, type NftIndex } from "../../src/components/Rescue/nftIndex";

const owner = getAddress("0x" + "ab".repeat(20));
const token = getAddress("0x" + "cd".repeat(20));
const base = { tokenAddress: token.toLowerCase(), tokenId: "0", chainId: 1, standard: "erc721", balance: "1" };
const signal = new AbortController().signal;
const load = (index?: NftIndex) => loadNftPage(owner, index, signal);
const page = { address: owner.toLowerCase(), source: "zerion" };

test("one multichain page preserves exact IDs and balances, deduplicating within each chain", async (t) => {
  const requests: { url: string; init: RequestInit }[] = [];
  const imageUrl = "https://nft2-cdn.alchemy.com/eth-mainnet/preview";
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    requests.push({ url: String(url), init });
    if (!url.searchParams.has("cursor")) return Response.json({
      ...page, nextCursor: "zerion:page2+=", items: [
        { ...base, name: "Dusk", collectionName: "Test", imageUrl, data: "0x1234" },
        { ...base, chainId: 8453, imageUrl: "https://tracker.example/test" },
      ],
    });
    return Response.json({ ...page, items: [
      { ...base, chainId: 8453 },
      { ...base, standard: "erc1155", tokenId: String(maxUint256), balance: "7", collectionName: "Bad\u202Ename" },
    ] });
  });
  const first = await load();
  assert.equal(requests.length, 1);
  assert.deepEqual(first.rows[0], {
    chainId: 1, kind: "erc721", token, id: "0", quantity: "1", collection: "Test", nftName: "Dusk", imageUrl, spam: false,
  });
  assert.equal(first.rows[1].imageUrl, undefined);
  const second = await load(first);
  assert.equal(second.rows.length, 3);
  assert.equal(second.rows[1].chainId, 8453);
  assert.equal(second.rows[2].id, String(maxUint256));
  assert.equal(second.rows[2].quantity, "7");
  assert.equal(second.rows[2].collection, undefined);
  assert.equal(second.incomplete, false);
  assert.equal(await load(second), second);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].url, WALLETCHAN_NFT_API + "?address=" + page.address);
  assert.equal(requests[1].url, requests[0].url + "&cursor=zerion%3Apage2%2B%3D");
  for (const { init } of requests) {
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    assert.equal(init.referrerPolicy, "no-referrer");
  }
  await assert.rejects(loadNftPage(token, second, signal));
  await assert.rejects(loadNftPage(zeroAddress, undefined, signal));
});

test("malformed holdings and unsafe artwork cannot become NFT suggestions or executable fields", async (t) => {
  const invalid = [
    { chainId: 0 }, { chainId: "1" }, { tokenAddress: zeroAddress }, { tokenId: "-1" },
    { tokenId: String(maxUint256 + 1n) }, { balance: "0" }, { balance: "2" }, { tokenId: 1 }, { standard: "erc20" },
  ];
  t.mock.method(globalThis, "fetch", async () => Response.json({
    ...page, source: "alchemy", items: [
      ...invalid.map(fields => ({ ...base, ...fields })),
      { ...base, imageUrl: "data:image/svg+xml,test", spam: true },
      { ...base, tokenId: "2", imageUrl: "https://res.cloudinary.com/user/image/upload/test" },
    ],
  }));
  const result = await load();
  assert.equal(result.rows.length, 2);
  assert.ok(result.rows.every(row => !row.imageUrl));
  assert.equal(result.rows[0].spam, true);
  assert.equal(result.incomplete, false);
});

test("real provider failures stay visible after loading the remaining pages", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: URL) => Response.json(
    url.searchParams.has("cursor")
      ? { ...page, items: [base], incomplete: false }
      : { ...page, items: [], incomplete: true, nextCursor: "zerion:next" },
  ));
  const result = await load(await load());
  assert.equal(result.nextCursor, undefined);
  assert.equal(result.incomplete, true);
});

test("oversized, failed and wrong-owner pages reject without replacing the prior page", async (t) => {
  const responses = [
    Response.json({ ...page, items: [base], nextCursor: "zerion:page2" }),
    new Response("", { status: 502 }),
    Response.json({ ...page, items: [], address: token }),
    Response.json({ ...page, items: Array(51).fill(base) }),
    Response.json({ ...page, items: [], oversized: "a".repeat(256 * 1024) }),
  ];
  t.mock.method(globalThis, "fetch", async () => responses.shift()!);
  const first = await load();
  for (let i = 0; i < 4; i++) await assert.rejects(load(first));
  assert.equal(first.rows.length, 1);
  assert.equal(first.nextCursor, "zerion:page2");
});

test("pagination stops on arbitrary URLs, provider switches, repeated cursors and the page limit", async (t) => {
  let calls = 0;
  let nextCursor = "https://tracker.example";
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return Response.json({ ...page, items: [], nextCursor });
  });
  assert.equal((await load()).nextCursor, undefined);
  nextCursor = "alchemy:foo";
  assert.equal((await load()).nextCursor, undefined);
  nextCursor = "zerion:foo";
  const repeated = await load(await load());
  assert.ok(repeated.incomplete && !repeated.nextCursor);
  calls = 0;
  let state: NftIndex | undefined;
  for (let i = 0; i < 25; i++) {
    nextCursor = "zerion:" + i;
    state = await load(state);
  }
  assert.equal(calls, 20);
  assert.ok(state?.incomplete && !state.nextCursor);
});

test("aborted lookups cannot update a different account or inventory", async (t) => {
  const controller = new AbortController();
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return Response.json({ ...page, items: [base] });
  });
  const pending = loadNftPage(owner, undefined, controller.signal);
  controller.abort();
  await assert.rejects(pending);
  await assert.rejects(loadNftPage(owner, undefined, controller.signal));
  assert.equal(calls, 1);
});
