import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";

import type {
  BilibiliAuthCredentialRecord,
  BilibiliAuthSource,
  BilibiliQrLoginSessionRecord,
  BilibiliQrLoginStatus,
  FinishBilibiliQrLoginRequest,
  StartBilibiliQrLoginRequest
} from "../../schemas/src/index.js";
import { resolveRuntimePaths } from "./runtime-paths.js";

type BilibiliCookieRecord = {
  name: string;
  value: string;
};

type BilibiliQrSessionRow = {
  account_id: string;
  auth_code: string;
  created_at: string;
  expires_at: string | null;
  id: string;
  last_error: string | null;
  last_poll_at: string | null;
  qr_url: string;
  status: BilibiliQrLoginStatus;
  updated_at: string;
};

type BilibiliAuthCredentialRow = {
  access_token: string | null;
  account_id: string;
  cookie_json: string;
  created_at: string;
  expires_at: string | null;
  id: string;
  source: BilibiliAuthSource;
  updated_at: string;
};

type BilibiliQrCreateResponse = {
  code: number;
  data?: {
    auth_code?: string;
    url?: string;
  };
  message?: string;
};

type BilibiliQrPollResponse = {
  code: number;
  data?: {
    cookie_info?: {
      cookies?: Array<{ name?: string; value?: string }>;
    };
    token_info?: {
      access_token?: string;
      expires_in?: number;
    };
  };
  message?: string;
};

export interface BilibiliAuthServiceOptions {
  cwd?: string;
  databasePath?: string;
  fetchImpl?: typeof fetch;
}

type PersistCookiesInput = {
  accessToken?: string;
  accountId: string;
  cookies: readonly BilibiliCookieRecord[];
  expiresAt?: string;
  source: BilibiliAuthSource;
};

const BILIBILI_TV_APP_KEY = "4409e2ce8ffd12b8";
const BILIBILI_TV_APP_SECRET = "59b43e04ad6965f34319062b478f83dd";
const BILIBILI_QR_CREATE_URL = "http://passport.bilibili.com/x/passport-tv-login/qrcode/auth_code";
const BILIBILI_QR_POLL_URL = "http://passport.bilibili.com/x/passport-tv-login/qrcode/poll";
const BILIBILI_REQUIRED_COOKIE_NAMES = ["SESSDATA", "bili_jct", "DedeUserID", "DedeUserID__ckMd5"] as const;
const BILIBILI_DEFAULT_HEADERS = {
  connection: "keep-alive",
  referer: "https://www.bilibili.com/",
  "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/63.0.3239.108"
} as const;

function nowIso(): string {
  return new Date().toISOString();
}

function addSeconds(iso: string, seconds: number): string {
  return new Date(new Date(iso).valueOf() + seconds * 1_000).toISOString();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseJsonField<T>(value: string, fieldName: string): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    throw new Error(`failed to parse persisted JSON field: ${fieldName}`);
  }
}

function describePayload(payload: unknown): string {
  try {
    return JSON.stringify(payload);
  } catch {
    return String(payload);
  }
}

function normalizeCookies(cookies: readonly BilibiliCookieRecord[]): BilibiliCookieRecord[] {
  const entries = new Map<string, string>();

  for (const cookie of cookies) {
    if (!cookie.name || !cookie.value) {
      continue;
    }

    if (!BILIBILI_REQUIRED_COOKIE_NAMES.includes(cookie.name as (typeof BILIBILI_REQUIRED_COOKIE_NAMES)[number])) {
      continue;
    }

    entries.set(cookie.name, cookie.value);
  }

  return BILIBILI_REQUIRED_COOKIE_NAMES.flatMap((name) => {
    const value = entries.get(name);
    return value ? [{ name, value }] : [];
  });
}

function cookiesAreComplete(cookies: readonly BilibiliCookieRecord[]): boolean {
  const names = new Set(cookies.map((cookie) => cookie.name));
  return BILIBILI_REQUIRED_COOKIE_NAMES.every((name) => names.has(name));
}

function toCredentialRecord(row: BilibiliAuthCredentialRow): BilibiliAuthCredentialRecord {
  const cookies = parseJsonField<Array<{ name: string }>>(row.cookie_json, "bilibili_auth_credentials.cookie_json");

  return {
    accountId: row.account_id,
    cookieNames: cookies.map((cookie) => cookie.name),
    createdAt: row.created_at,
    expiresAt: row.expires_at ?? undefined,
    hasAccessToken: Boolean(row.access_token),
    id: row.id,
    platform: "bilibili",
    source: row.source,
    updatedAt: row.updated_at
  };
}

function toQrSessionRecord(row: BilibiliQrSessionRow): BilibiliQrLoginSessionRecord {
  return {
    accountId: row.account_id,
    createdAt: row.created_at,
    expiresAt: row.expires_at ?? undefined,
    id: row.id,
    lastError: row.last_error ?? undefined,
    lastPollAt: row.last_poll_at ?? undefined,
    platform: "bilibili",
    qrUrl: row.qr_url,
    status: row.status,
    updatedAt: row.updated_at
  };
}

function signTvLoginParams(params: Record<string, string>): string {
  const serialized = new URLSearchParams(params).toString();
  return createHash("md5").update(`${serialized}${BILIBILI_TV_APP_SECRET}`).digest("hex");
}

function buildFormBody(params: Record<string, string>): URLSearchParams {
  const body = new URLSearchParams(params);
  body.set("sign", signTvLoginParams(params));
  return body;
}

function resolvePollStatus(payload: BilibiliQrPollResponse): {
  lastError?: string;
  status: BilibiliQrLoginStatus;
  terminal: boolean;
} {
  if (payload.code === 0) {
    return {
      status: "confirmed",
      terminal: true
    };
  }

  if (payload.code === 86038 || payload.message?.includes("过期")) {
    return {
      lastError: payload.message ?? "二维码已过期",
      status: "expired",
      terminal: true
    };
  }

  if (payload.code === 86090 || payload.message?.includes("已扫描")) {
    return {
      status: "scanned",
      terminal: false
    };
  }

  if (payload.code === 86039 || payload.message?.includes("尚未确认") || payload.message?.includes("未扫描")) {
    return {
      status: "pending",
      terminal: false
    };
  }

  return {
    lastError: payload.message ?? `unexpected bilibili QR poll response code: ${payload.code}`,
    status: "failed",
    terminal: true
  };
}

export class BilibiliAuthService {
  private readonly db: DatabaseSync;

  private readonly fetchImpl: typeof fetch;

  readonly databasePath: string;

  constructor(options: BilibiliAuthServiceOptions = {}) {
    const cwd = options.cwd ?? process.cwd();
    const runtimePaths = resolveRuntimePaths(cwd);
    this.databasePath = options.databasePath
      ? path.resolve(options.databasePath)
      : runtimePaths.databasePath;
    mkdirSync(path.dirname(this.databasePath), { recursive: true });

    this.db = new DatabaseSync(this.databasePath);
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.initialize();
  }

  async startQrLogin(request: StartBilibiliQrLoginRequest = {}): Promise<BilibiliQrLoginSessionRecord> {
    const createdAt = nowIso();
    const accountId = request.accountId?.trim() || "main";
    const params = {
      appkey: BILIBILI_TV_APP_KEY,
      local_id: "0",
      ts: String(Math.floor(Date.now() / 1_000))
    };

    const response = await this.fetchImpl(BILIBILI_QR_CREATE_URL, {
      body: buildFormBody(params),
      headers: BILIBILI_DEFAULT_HEADERS,
      method: "POST"
    });

    if (!response.ok) {
      throw new Error(`bilibili QR login start failed with HTTP ${response.status}`);
    }

    const payload = (await response.json()) as BilibiliQrCreateResponse;
    const authCode = payload.data?.auth_code;
    const qrUrl = payload.data?.url;
    if (payload.code !== 0 || !authCode || !qrUrl) {
      throw new Error(`bilibili QR login start failed: ${describePayload(payload)}`);
    }

    const row: BilibiliQrSessionRow = {
      account_id: accountId,
      auth_code: authCode,
      created_at: createdAt,
      expires_at: addSeconds(createdAt, 180),
      id: `bilibili_qr_session_${randomUUID()}`,
      last_error: null,
      last_poll_at: null,
      qr_url: qrUrl,
      status: "pending",
      updated_at: createdAt
    };

    this.db
      .prepare(
        `
          INSERT INTO bilibili_qr_login_sessions (
            id, account_id, auth_code, qr_url, status, last_error, last_poll_at, expires_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `
      )
      .run(
        row.id,
        row.account_id,
        row.auth_code,
        row.qr_url,
        row.status,
        row.last_error,
        row.last_poll_at,
        row.expires_at,
        row.created_at,
        row.updated_at
      );

    return toQrSessionRecord(row);
  }

  getQrLoginSession(sessionId: string): BilibiliQrLoginSessionRecord | undefined {
    const row = this.readQrSessionRow(sessionId);
    return row ? toQrSessionRecord(row) : undefined;
  }

  listCredentials(): BilibiliAuthCredentialRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM bilibili_auth_credentials ORDER BY updated_at DESC")
      .all() as BilibiliAuthCredentialRow[];

    return rows.map((row) => toCredentialRecord(row));
  }

  getCookies(accountId = "main"): BilibiliCookieRecord[] | undefined {
    const row = this.db
      .prepare(
        `
          SELECT * FROM bilibili_auth_credentials
          WHERE account_id = ?
          ORDER BY updated_at DESC
          LIMIT 1
        `
      )
      .get(accountId.trim()) as BilibiliAuthCredentialRow | undefined;

    if (!row) {
      return undefined;
    }

    return parseJsonField<BilibiliCookieRecord[]>(row.cookie_json, "bilibili_auth_credentials.cookie_json");
  }

  async saveCookies(input: PersistCookiesInput): Promise<BilibiliAuthCredentialRecord> {
    const accountId = input.accountId.trim() || "main";
    const normalizedCookies = normalizeCookies(input.cookies);
    if (!cookiesAreComplete(normalizedCookies)) {
      throw new Error("bilibili auth cookies are incomplete and cannot be persisted");
    }

    const existing = this.db
      .prepare(
        `
          SELECT * FROM bilibili_auth_credentials
          WHERE account_id = ?
          ORDER BY updated_at DESC
          LIMIT 1
        `
      )
      .get(accountId) as BilibiliAuthCredentialRow | undefined;
    const now = nowIso();
    const row: BilibiliAuthCredentialRow = {
      access_token: input.accessToken ?? existing?.access_token ?? null,
      account_id: accountId,
      cookie_json: JSON.stringify(normalizedCookies),
      created_at: existing?.created_at ?? now,
      expires_at: input.expiresAt ?? existing?.expires_at ?? null,
      id: existing?.id ?? `bilibili_auth_credential_${accountId}`,
      source: input.source,
      updated_at: now
    };

    this.db
      .prepare(
        `
          INSERT INTO bilibili_auth_credentials (
            id, account_id, cookie_json, access_token, source, expires_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            cookie_json = excluded.cookie_json,
            access_token = excluded.access_token,
            source = excluded.source,
            expires_at = excluded.expires_at,
            updated_at = excluded.updated_at
        `
      )
      .run(
        row.id,
        row.account_id,
        row.cookie_json,
        row.access_token,
        row.source,
        row.expires_at,
        row.created_at,
        row.updated_at
      );

    return toCredentialRecord(row);
  }

  async finishQrLogin(
    request: FinishBilibiliQrLoginRequest
  ): Promise<{ credential?: BilibiliAuthCredentialRecord; session: BilibiliQrLoginSessionRecord }> {
    const waitSeconds = request.waitSeconds ?? 180;
    const deadline = Date.now() + waitSeconds * 1_000;
    const row = this.readQrSessionRow(request.sessionId);

    if (!row) {
      throw new Error(`unknown bilibili QR login session: ${request.sessionId}`);
    }

    let current = row;

    while (Date.now() <= deadline) {
      const payload = await this.pollQrSession(current.auth_code);
      const resolution = resolvePollStatus(payload);
      const updatedAt = nowIso();

      this.db
        .prepare(
          `
            UPDATE bilibili_qr_login_sessions
            SET status = ?, last_error = ?, last_poll_at = ?, updated_at = ?
            WHERE id = ?
          `
        )
        .run(
          resolution.status,
          resolution.lastError ?? null,
          updatedAt,
          updatedAt,
          current.id
        );

      current = {
        ...current,
        last_error: resolution.lastError ?? null,
        last_poll_at: updatedAt,
        status: resolution.status,
        updated_at: updatedAt
      };

      if (payload.code === 0) {
        const cookies = normalizeCookies(
          (payload.data?.cookie_info?.cookies ?? [])
            .filter((cookie): cookie is { name: string; value: string } => Boolean(cookie?.name && cookie?.value))
            .map((cookie) => ({
              name: cookie.name,
              value: cookie.value
            }))
        );
        const expiresAt =
          typeof payload.data?.token_info?.expires_in === "number"
            ? addSeconds(updatedAt, payload.data.token_info.expires_in)
            : undefined;
        const credential = await this.saveCookies({
          accessToken: payload.data?.token_info?.access_token,
          accountId: current.account_id,
          cookies,
          expiresAt,
          source: "qr_login"
        });
        return {
          credential,
          session: toQrSessionRecord(current)
        };
      }

      if (resolution.terminal) {
        return {
          session: toQrSessionRecord(current)
        };
      }

      await sleep(1_000);
    }

    return {
      session: toQrSessionRecord(current)
    };
  }

  private async pollQrSession(authCode: string): Promise<BilibiliQrPollResponse> {
    const params = {
      appkey: BILIBILI_TV_APP_KEY,
      auth_code: authCode,
      local_id: "0",
      ts: String(Math.floor(Date.now() / 1_000))
    };

    const response = await this.fetchImpl(BILIBILI_QR_POLL_URL, {
      body: buildFormBody(params),
      headers: BILIBILI_DEFAULT_HEADERS,
      method: "POST"
    });

    if (!response.ok) {
      throw new Error(`bilibili QR login poll failed with HTTP ${response.status}`);
    }

    return (await response.json()) as BilibiliQrPollResponse;
  }

  private readQrSessionRow(sessionId: string): BilibiliQrSessionRow | undefined {
    return this.db
      .prepare("SELECT * FROM bilibili_qr_login_sessions WHERE id = ?")
      .get(sessionId) as BilibiliQrSessionRow | undefined;
  }

  private initialize(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;

      CREATE TABLE IF NOT EXISTS bilibili_qr_login_sessions (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        auth_code TEXT NOT NULL,
        qr_url TEXT NOT NULL,
        status TEXT NOT NULL,
        last_error TEXT,
        last_poll_at TEXT,
        expires_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_bilibili_qr_login_sessions_account_id
        ON bilibili_qr_login_sessions(account_id, updated_at DESC);

      CREATE TABLE IF NOT EXISTS bilibili_auth_credentials (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        cookie_json TEXT NOT NULL,
        access_token TEXT,
        source TEXT NOT NULL,
        expires_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_bilibili_auth_credentials_account_id
        ON bilibili_auth_credentials(account_id);
    `);
  }
}
