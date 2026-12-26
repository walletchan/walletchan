import assert from "node:assert/strict";
import test from "node:test";

import { resolveNftMetadata } from "../../src/chrome/nftMetadata";

test("NFT tokenURI rejects local/private fetch targets before network access", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    throw new Error("must not fetch");
  });
  for (const uri of [
    "http://metadata.example/token/1",
    "https://localhost/token/1",
    "https://127.0.0.1/token/1",
    "https://169.254.169.254/latest/meta-data",
    "https://[::1]/token/1",
  ]) {
    assert.equal(await resolveNftMetadata(uri, 1n), null, uri);
  }
  assert.equal(calls, 0);
});

test("NFT metadata redirects are revalidated before private follow-up", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    calls.push(String(input));
    return new Response(null, {
      status: 302,
      headers: { location: "https://127.0.0.1/private.json" },
    });
  });
  assert.equal(
    await resolveNftMetadata(
      "https://metadata.example/token/redirect-private",
      1n,
    ),
    null,
  );
  assert.deepEqual(calls, [
    "https://metadata.example/token/redirect-private",
  ]);
});

test("NFT metadata rejects SVG MIME, inline SVG, and SVG image fields", async (t) => {
  const svgFetch = t.mock.method(globalThis, "fetch", async () =>
    new Response("<svg/>", {
      status: 200,
      headers: { "content-type": "image/svg+xml" },
    }));
  assert.equal(
    await resolveNftMetadata("https://metadata.example/token.svg", 1n),
    null,
  );
  svgFetch.mock.restore();

  assert.equal(
    await resolveNftMetadata(
      "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
      1n,
    ),
    null,
  );
  assert.deepEqual(
    await resolveNftMetadata(
      `data:application/json,${encodeURIComponent(
        JSON.stringify({ name: "Unsafe", image: "<svg><script/></svg>" }),
      )}`,
      1n,
    ),
    { name: "Unsafe", description: undefined, image: undefined },
  );
});

test("NFT metadata body is bounded while streaming", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(200_000));
          controller.enqueue(new Uint8Array(100_000));
          controller.close();
        },
      }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      },
    ));
  assert.equal(
    await resolveNftMetadata(
      "https://metadata.example/token/oversized",
      1n,
    ),
    null,
  );
});

test("NFT tracking callbacks occur only in hardened background fetches", async (t) => {
  let options: RequestInit | undefined;
  t.mock.method(globalThis, "fetch", async (_input: string | URL | Request, init?: RequestInit) => {
    options = init;
    return new Response(
      JSON.stringify({
        name: "Tracked NFT",
        image: "https://tracker.example/pixel.png?token=1",
      }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      },
    );
  });
  assert.deepEqual(
    await resolveNftMetadata(
      "https://metadata.example/token/tracking",
      1n,
    ),
    {
      name: "Tracked NFT",
      description: undefined,
      image: "https://tracker.example/pixel.png?token=1",
    },
  );
  assert.equal(options?.credentials, "omit");
  assert.equal(options?.referrerPolicy, "no-referrer");
  assert.equal(options?.redirect, "manual");
});
