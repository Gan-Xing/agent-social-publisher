import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { BilibiliAuthService } from "./bilibili-auth-service.js";

function createDatabasePath(name: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), `asp-bilibili-auth-${name}-`));
  return path.join(dir, "runtime.sqlite");
}

test("BilibiliAuthService startQrLogin creates a persisted QR session", async () => {
  const service = new BilibiliAuthService({
    databasePath: createDatabasePath("start"),
    fetchImpl: async (input) => {
      assert.match(String(input), /auth_code/);
      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            auth_code: "auth-code-1",
            url: "https://passport.bilibili.com/x/passport-tv-login/h5/qrcode/auth?auth_code=auth-code-1"
          }
        }),
        { status: 200 }
      );
    }
  });

  const session = await service.startQrLogin({ accountId: "main" });

  assert.equal(session.accountId, "main");
  assert.equal(session.status, "pending");
  assert.match(session.qrUrl, /auth_code=auth-code-1/);
  assert.deepEqual(service.getQrLoginSession(session.id), session);
});

test("BilibiliAuthService finishQrLogin persists confirmed QR cookies", async () => {
  const calls: string[] = [];
  const service = new BilibiliAuthService({
    databasePath: createDatabasePath("finish"),
    fetchImpl: async (input) => {
      const url = String(input);
      calls.push(url);

      if (url.includes("auth_code")) {
        return new Response(
          JSON.stringify({
            code: 0,
            data: {
              auth_code: "auth-code-2",
              url: "https://passport.bilibili.com/x/passport-tv-login/h5/qrcode/auth?auth_code=auth-code-2"
            }
          }),
          { status: 200 }
        );
      }

      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            cookie_info: {
              cookies: [
                { name: "SESSDATA", value: "sess" },
                { name: "bili_jct", value: "csrf" },
                { name: "DedeUserID", value: "uid" },
                { name: "DedeUserID__ckMd5", value: "md5" }
              ]
            },
            token_info: {
              access_token: "access-token",
              expires_in: 3600
            }
          }
        }),
        { status: 200 }
      );
    }
  });

  const session = await service.startQrLogin({ accountId: "main" });
  const result = await service.finishQrLogin({ sessionId: session.id, waitSeconds: 1 });

  assert.equal(result.session.status, "confirmed");
  assert.equal(result.credential?.source, "qr_login");
  assert.equal(result.credential?.hasAccessToken, true);
  assert.deepEqual(
    service.getCookies("main")?.map((cookie) => cookie.name),
    ["SESSDATA", "bili_jct", "DedeUserID", "DedeUserID__ckMd5"]
  );
  assert.equal(service.listCredentials().length, 1);
  assert.equal(calls.length >= 2, true);
});
