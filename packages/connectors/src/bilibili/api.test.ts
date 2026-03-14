import assert from "node:assert/strict";
import test from "node:test";

import {
  buildBilibiliCookieHeader,
  buildBilibiliPublicVideoUrl,
  extractRequiredBilibiliCookies,
  publishVideoViaBilibiliApi
} from "./api.js";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    headers: {
      "content-type": "application/json"
    },
    status
  });
}

test("extractRequiredBilibiliCookies keeps the cookie subset needed for API publish", () => {
  const cookies = extractRequiredBilibiliCookies([
    { name: "foo", value: "bar" },
    { name: "SESSDATA", value: "sess" },
    { name: "bili_jct", value: "csrf" },
    { name: "DedeUserID", value: "42" },
    { name: "DedeUserID__ckMd5", value: "md5" }
  ]);

  assert.deepEqual(cookies, [
    { name: "SESSDATA", value: "sess" },
    { name: "bili_jct", value: "csrf" },
    { name: "DedeUserID", value: "42" },
    { name: "DedeUserID__ckMd5", value: "md5" }
  ]);
  assert.match(buildBilibiliCookieHeader(Object.fromEntries(cookies.map((cookie) => [cookie.name, cookie.value]))), /SESSDATA=sess/);
});

test("publishVideoViaBilibiliApi uploads cover, uploads video chunks, and returns the final BV url", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ body?: BodyInit | null; method: string; url: string }> = [];
  const handlers = [
    async (url: string, init: RequestInit) => {
      assert.match(url, /x\/web-interface\/nav/);
      assert.equal(init.method, "GET");
      return jsonResponse({ code: 0 });
    },
    async (url: string, init: RequestInit) => {
      assert.match(url, /x\/vu\/web\/cover\/up/);
      assert.equal(init.method, "POST");
      return jsonResponse({ data: { url: "http://archive.example.com/cover.png" } });
    },
    async (url: string, init: RequestInit) => {
      assert.match(url, /preupload\?r=probe/);
      assert.equal(init.method, "GET");
      return jsonResponse({
        lines: [
          {
            os: "upos",
            probe_url: "//upos.example.com/OK",
            query: "upcdn=bda&probe_version=20221109"
          }
        ]
      });
    },
    async (url: string, init: RequestInit) => {
      assert.match(url, /member\.bilibili\.com\/preupload/);
      assert.equal(init.method, "GET");
      return jsonResponse({
        auth: "auth-token",
        biz_id: 42,
        chunk_size: 4,
        endpoint: "//upos.example.com",
        upos_uri: "upos://ugcfx/demo-video.mp4"
      });
    },
    async (url: string, init: RequestInit) => {
      assert.match(url, /uploads&output=json/);
      assert.equal(init.method, "POST");
      return jsonResponse({ upload_id: "upload-1" });
    },
    async (url: string, init: RequestInit) => {
      assert.match(url, /chunk=0/);
      assert.equal(init.method, "PUT");
      return new Response(null, { status: 200 });
    },
    async (url: string, init: RequestInit) => {
      assert.match(url, /chunk=1/);
      assert.equal(init.method, "PUT");
      return new Response(null, { status: 200 });
    },
    async (url: string, init: RequestInit) => {
      assert.match(url, /uploadId=upload-1/);
      assert.equal(init.method, "POST");
      return jsonResponse({ OK: 1 });
    },
    async (url: string, init: RequestInit) => {
      assert.match(url, /x\/geetest\/pre\/add/);
      assert.equal(init.method, "GET");
      return new Response("", { status: 200 });
    },
    async (url: string, init: RequestInit) => {
      assert.match(url, /x\/vu\/web\/add/);
      assert.equal(init.method, "POST");
      const payload = JSON.parse(String(init.body));
      assert.equal(payload.title, "Bilibili API Test");
      assert.equal(payload.tid, 231);
      assert.equal(payload.copyright, 2);
      assert.equal(payload.cover, "https://archive.example.com/cover.png");
      assert.equal(payload.dynamic, "自动发布系统项目进展");
      assert.equal(payload.source, "https://github.com/openai");
      assert.equal(payload.subtitle.open, 1);
      assert.equal(payload.subtitle.lan, "zh-CN");
      assert.equal(payload.dtime, 1_900_000_000);
      assert.equal(payload.videos[0]?.filename, "demo-video");
      return jsonResponse({
        code: 0,
        data: {
          aid: 123,
          bvid: "BV1apiTest"
        }
      });
    }
  ];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    calls.push({
      body: init?.body ?? null,
      method: init?.method ?? "GET",
      url
    });
    const handler = handlers.shift();
    if (!handler) {
      throw new Error(`unexpected fetch: ${url}`);
    }
    return handler(url, init ?? {});
  }) as typeof globalThis.fetch;

  try {
    const result = await publishVideoViaBilibiliApi({
      cookies: [
        { name: "SESSDATA", value: "sess" },
        { name: "bili_jct", value: "csrf" },
        { name: "DedeUserID", value: "42" },
        { name: "DedeUserID__ckMd5", value: "md5" }
      ],
      copyright: 2,
      cover: {
        buffer: Buffer.from("cover"),
        mimeType: "image/png",
        name: "cover.png"
      },
      dtime: 1_900_000_000,
      description: "desc",
      dynamic: "自动发布系统项目进展",
      source: "https://github.com/openai",
      subtitle: {
        lan: "zh-CN",
        open: true
      },
      tags: ["tag1", "tag2"],
      tid: 231,
      title: "Bilibili API Test",
      video: {
        buffer: Buffer.from("hello"),
        mimeType: "video/mp4",
        name: "demo.mp4"
      }
    });

    assert.equal(result.aid, 123);
    assert.equal(result.bvid, "BV1apiTest");
    assert.equal(result.url, buildBilibiliPublicVideoUrl("BV1apiTest"));
    assert.equal(calls.length, 10);
    assert.equal(handlers.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("publishVideoViaBilibiliApi rejects source without repost copyright", async () => {
  await assert.rejects(
    () =>
      publishVideoViaBilibiliApi({
        cookies: [
          { name: "SESSDATA", value: "sess" },
          { name: "bili_jct", value: "csrf" },
          { name: "DedeUserID", value: "42" },
          { name: "DedeUserID__ckMd5", value: "md5" }
        ],
        description: "desc",
        source: "https://github.com/openai",
        tags: [],
        tid: 231,
        title: "Bilibili API Test",
        video: {
          buffer: Buffer.from("hello"),
          mimeType: "video/mp4",
          name: "demo.mp4"
        }
      }),
    /source is only valid when copyright=2/
  );
});

test("publishVideoViaBilibiliApi rejects native schedule timestamps that are too near", async () => {
  await assert.rejects(
    () =>
      publishVideoViaBilibiliApi({
        cookies: [
          { name: "SESSDATA", value: "sess" },
          { name: "bili_jct", value: "csrf" },
          { name: "DedeUserID", value: "42" },
          { name: "DedeUserID__ckMd5", value: "md5" }
        ],
        description: "desc",
        dtime: Math.floor(Date.now() / 1000) + 60,
        tags: [],
        tid: 231,
        title: "Bilibili API Test",
        video: {
          buffer: Buffer.from("hello"),
          mimeType: "video/mp4",
          name: "demo.mp4"
        }
      }),
    /at least 2 hours in the future/
  );
});
