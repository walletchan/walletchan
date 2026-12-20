import assert from "node:assert/strict";
import test from "node:test";
import { decodeSwapTokenList } from "../../src/chrome/swap/tokenListCodec";
import { createTokenSearch } from "../../src/chrome/swap/tokenSearch";

const dai = {
  address: "0x6b175474e89094c44da98b954eedeac495271d0f",
  name: "Dai", symbol: "DAI", decimals: 18, logoURI: "",
};
const query = { term: "", offset: 0, limit: 60, exclude: [], popular: [] };

test("DAI beyond the old cap is searchable without returning the whole catalog", async () => {
  const tokens = Array.from({ length: 9_999 }, (_, i) => ({
    ...dai, symbol: "aDAI", address: "0x" + i.toString(16).padStart(40, "0"),
  }));
  let loads = 0;
  const search = createTokenSearch(async (id) => {
    loads++;
    return id === 1 ? decodeSwapTokenList([...tokens, dai]) : [];
  });
  const [first, second, exact] = await Promise.all([
    search(1, query),
    search(1, { ...query, offset: 60 }),
    search(1, { ...query, term: "dai", limit: 1 }),
  ]);
  assert.equal(loads, 1);
  assert.equal(first.rows.length, 60);
  assert.equal(first.more, true);
  assert.equal(second.rows[0], tokens[60]);
  assert.deepEqual(exact.rows, [dai]);
  assert.equal(exact.more, true);
  assert.deepEqual((await search(1, { ...query, term: dai.address })).rows, [dai]);
  assert.deepEqual((await search(1, { ...query, term: dai.address, exclude: [dai.address] })).rows, []);
  assert.deepEqual((await search(1, { ...query, limit: 0, popular: ["DAI"] })).popular, [dai]);
  assert.deepEqual((await search(8453, query)).rows, []);
  await assert.rejects(search(8453, { ...query, limit: 61 }));
});
