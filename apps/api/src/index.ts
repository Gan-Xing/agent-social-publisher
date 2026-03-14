import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import { timingSafeEqual } from "node:crypto";

import {
  AccountInventoryService,
  BilibiliAuthService,
  createPublishingService,
  IdeaEntryService,
  MediaAssetService,
  PreflightService
} from "../../../packages/core/src/index.js";
import { StoredDraftPublishingService } from "../../../packages/connectors/src/index.js";
import {
  ideaEntrySources,
  mediaAssetKinds,
  parseCreateIdeaEntryRequest,
  parseFinishBilibiliQrLoginRequest,
  parseListPublishJobsRequest,
  parseRecordAccountEvidenceRequest,
  parseStartBilibiliQrLoginRequest
} from "../../../packages/schemas/src/index.js";

process.loadEnvFile(resolve(process.cwd(), ".env"));

const host = (process.env.HOST ?? "0.0.0.0").trim() || "0.0.0.0";
const port = Number(process.env.PORT ?? "8787");
const basicAuthUsername = process.env.ASP_HTTP_BASIC_AUTH_USERNAME?.trim();
const basicAuthPassword = process.env.ASP_HTTP_BASIC_AUTH_PASSWORD ?? "";
const basicAuthEnabled = Boolean(basicAuthUsername && basicAuthPassword);
const storedDraftPublishingService = new StoredDraftPublishingService({
  cwd: process.cwd(),
  env: process.env
});
const accountInventoryService = new AccountInventoryService({
  cwd: process.cwd(),
  env: process.env
});
const preflightService = new PreflightService({
  cwd: process.cwd(),
  env: process.env
});
const mediaAssetService = new MediaAssetService({
  cwd: process.cwd(),
  databasePath: process.env.ASP_DATABASE_PATH
});
const ideaEntryService = new IdeaEntryService({
  cwd: process.cwd(),
  databasePath: process.env.ASP_DATABASE_PATH
});
const bilibiliAuthService = new BilibiliAuthService({
  cwd: process.cwd()
});
const service = createPublishingService(process.cwd(), process.env, {
  publishExecutor: storedDraftPublishingService
});
const workbenchDistRoot = resolve(process.cwd(), "apps/web/dist");

const staticMimeTypes: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml; charset=utf-8"
};

function sendJson(response: ServerResponse, statusCode: number, body: unknown): void {
  const payload = JSON.stringify(body, null, 2);
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8"
  });
  response.end(payload);
}

function sendError(response: ServerResponse, statusCode: number, message: string): void {
  sendJson(response, statusCode, {
    error: {
      message
    }
  });
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }

  if (chunks.length === 0) {
    return {};
  }

  const text = Buffer.concat(chunks).toString("utf8");
  return JSON.parse(text);
}

function extractJobId(pathname: string): string | null {
  const receiptMatch = /^\/jobs\/([^/]+)\/receipt$/.exec(pathname);
  if (receiptMatch) {
    return receiptMatch[1] ?? null;
  }

  const jobMatch = /^\/jobs\/([^/]+)$/.exec(pathname);
  return jobMatch?.[1] ?? null;
}

function extractMediaAssetId(pathname: string): string | null {
  return /^\/media\/([^/]+)$/.exec(pathname)?.[1] ?? null;
}

function extractIdeaId(pathname: string): string | null {
  return /^\/ideas\/([^/]+)$/.exec(pathname)?.[1] ?? null;
}

function secureEquals(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}

function requestAuthorized(request: IncomingMessage): boolean {
  if (!basicAuthEnabled || !basicAuthUsername) {
    return true;
  }

  const authorization = request.headers.authorization;
  if (typeof authorization !== "string" || !authorization.startsWith("Basic ")) {
    return false;
  }

  const encoded = authorization.slice("Basic ".length).trim();
  let decoded = "";
  try {
    decoded = Buffer.from(encoded, "base64").toString("utf8");
  } catch {
    return false;
  }

  const separatorIndex = decoded.indexOf(":");
  if (separatorIndex < 0) {
    return false;
  }

  const username = decoded.slice(0, separatorIndex);
  const password = decoded.slice(separatorIndex + 1);

  return secureEquals(username, basicAuthUsername) && secureEquals(password, basicAuthPassword);
}

function sendUnauthorized(response: ServerResponse): void {
  response.writeHead(401, {
    "content-type": "application/json; charset=utf-8",
    "www-authenticate": 'Basic realm="Agent Social Publisher", charset="UTF-8"'
  });
  response.end(
    JSON.stringify(
      {
        error: {
          message: "authentication required"
        }
      },
      null,
      2
    )
  );
}

function canServeWorkbench(): boolean {
  return existsSync(join(workbenchDistRoot, "index.html"));
}

function resolveWorkbenchAsset(pathname: string): string | null {
  const normalized = normalize(decodeURIComponent(pathname)).replace(/^(\.\.(\/|\\|$))+/, "");
  const candidate = normalized === "/" ? "index.html" : normalized.replace(/^\//, "");
  const absolutePath = resolve(workbenchDistRoot, candidate);
  return absolutePath.startsWith(workbenchDistRoot) ? absolutePath : null;
}

function tryServeWorkbench(request: IncomingMessage, response: ServerResponse, pathname: string): boolean {
  if (!canServeWorkbench()) {
    return false;
  }

  const method = request.method ?? "GET";
  if (method !== "GET" && method !== "HEAD") {
    return false;
  }

  const assetPath = resolveWorkbenchAsset(pathname);
  if (assetPath && existsSync(assetPath) && statSync(assetPath).isFile()) {
    response.writeHead(200, {
      "content-type": staticMimeTypes[extname(assetPath)] ?? "application/octet-stream"
    });
    if (method === "HEAD") {
      response.end();
      return true;
    }
    createReadStream(assetPath).pipe(response);
    return true;
  }

  if (pathname.includes(".")) {
    return false;
  }

  const indexPath = join(workbenchDistRoot, "index.html");
  response.writeHead(200, {
    "content-type": "text/html; charset=utf-8"
  });
  if (method === "HEAD") {
    response.end();
    return true;
  }
  createReadStream(indexPath).pipe(response);
  return true;
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "127.0.0.1"}`);
    const method = request.method ?? "GET";

    if (method === "GET" && url.pathname === "/healthz") {
      return sendJson(response, 200, { ok: true, service: "agent-social-publisher-api" });
    }

    if (!requestAuthorized(request)) {
      return sendUnauthorized(response);
    }

    if (method === "GET" && url.pathname === "/platforms") {
      return sendJson(response, 200, { platforms: await accountInventoryService.listPlatformInventory() });
    }

    if (method === "GET" && url.pathname === "/accounts") {
      return sendJson(response, 200, { accounts: await accountInventoryService.listAccounts() });
    }

    if (method === "GET" && url.pathname === "/readiness-plan") {
      return sendJson(response, 200, { plan: await accountInventoryService.listPlatformReadinessPlan() });
    }

    if (method === "GET" && url.pathname === "/preflight") {
      return sendJson(response, 200, { report: await preflightService.run() });
    }

    if (method === "GET" && url.pathname === "/account-evidence") {
      return sendJson(response, 200, { evidence: await accountInventoryService.listAccountEvidence() });
    }

    if (method === "GET" && url.pathname === "/media") {
      const limitParam = url.searchParams.get("limit");
      const kindParam = url.searchParams.get("kind");
      const dateParam = url.searchParams.get("date");
      if (kindParam && !mediaAssetKinds.includes(kindParam as (typeof mediaAssetKinds)[number])) {
        return sendError(response, 400, `kind must be one of: ${mediaAssetKinds.join(", ")}`);
      }

      const assets = mediaAssetService.listAssets({
        date: dateParam ?? undefined,
        kind: kindParam ? (kindParam as (typeof mediaAssetKinds)[number]) : undefined,
        limit: limitParam ? Number(limitParam) : undefined
      });
      return sendJson(response, 200, { assets });
    }

    if (method === "GET" && url.pathname === "/ideas") {
      const limitParam = url.searchParams.get("limit");
      const sourceParam = url.searchParams.get("source");
      const dateParam = url.searchParams.get("date");
      if (sourceParam && !ideaEntrySources.includes(sourceParam as (typeof ideaEntrySources)[number])) {
        return sendError(response, 400, `source must be one of: ${ideaEntrySources.join(", ")}`);
      }

      const ideas = ideaEntryService.listIdeas({
        date: dateParam ?? undefined,
        limit: limitParam ? Number(limitParam) : undefined,
        source: sourceParam ? (sourceParam as (typeof ideaEntrySources)[number]) : undefined
      });
      return sendJson(response, 200, { ideas });
    }

    if (method === "GET" && /^\/ideas\/[^/]+$/.test(url.pathname)) {
      const ideaId = extractIdeaId(url.pathname);
      if (!ideaId) {
        return sendError(response, 400, "ideaId is required");
      }

      return sendJson(response, 200, { idea: ideaEntryService.getIdea(ideaId) });
    }

    if (method === "GET" && /^\/media\/[^/]+$/.test(url.pathname)) {
      const assetId = extractMediaAssetId(url.pathname);
      if (!assetId) {
        return sendError(response, 400, "assetId is required");
      }

      return sendJson(response, 200, { asset: mediaAssetService.getAsset(assetId) });
    }

    if (method === "POST" && url.pathname === "/media/upload") {
      const filename = url.searchParams.get("filename") ?? request.headers["x-filename"];
      if (typeof filename !== "string" || !filename.trim()) {
        return sendError(response, 400, "filename is required in query or x-filename header");
      }

      const kindParam = url.searchParams.get("kind");
      if (kindParam && !mediaAssetKinds.includes(kindParam as (typeof mediaAssetKinds)[number])) {
        return sendError(response, 400, `kind must be one of: ${mediaAssetKinds.join(", ")}`);
      }

      const contentTypeHeader = request.headers["content-type"];
      const mimeType =
        typeof contentTypeHeader === "string"
          ? contentTypeHeader.split(";")[0]?.trim() || undefined
          : undefined;
      const asset = await mediaAssetService.ingestUpload({
        filename,
        kind: kindParam ? (kindParam as (typeof mediaAssetKinds)[number]) : undefined,
        mimeType,
        stream: request
      });
      return sendJson(response, 201, { asset });
    }

    if (method === "POST" && url.pathname === "/ideas") {
      const payload = await readJson(request);
      const idea = ideaEntryService.createIdea(parseCreateIdeaEntryRequest(payload));
      return sendJson(response, 201, { idea });
    }

    if (method === "POST" && url.pathname === "/auth/bilibili/qrcode/start") {
      const payload = await readJson(request);
      const session = await bilibiliAuthService.startQrLogin(parseStartBilibiliQrLoginRequest(payload));
      return sendJson(response, 201, { session });
    }

    if (method === "POST" && url.pathname === "/auth/bilibili/qrcode/finish") {
      const payload = await readJson(request);
      const result = await bilibiliAuthService.finishQrLogin(parseFinishBilibiliQrLoginRequest(payload));
      return sendJson(response, 200, result);
    }

    if (method === "GET" && /^\/auth\/bilibili\/qrcode\/[^/]+$/.test(url.pathname)) {
      const sessionId = /^\/auth\/bilibili\/qrcode\/([^/]+)$/.exec(url.pathname)?.[1];
      if (!sessionId) {
        return sendError(response, 400, "sessionId is required");
      }

      const session = bilibiliAuthService.getQrLoginSession(sessionId);
      if (!session) {
        return sendError(response, 404, "QR login session not found");
      }

      return sendJson(response, 200, { session });
    }

    if (method === "POST" && url.pathname === "/account-evidence") {
      const payload = await readJson(request);
      const evidence = await accountInventoryService.recordEvidence(parseRecordAccountEvidenceRequest(payload));
      return sendJson(response, 201, {
        accounts: await accountInventoryService.listAccounts(),
        evidence,
        platforms: await accountInventoryService.listPlatformInventory()
      });
    }

    if (method === "POST" && url.pathname === "/drafts") {
      const payload = await readJson(request);
      const draft = service.createDraft(payload);
      return sendJson(response, 201, { draft });
    }

    if (method === "POST" && url.pathname === "/jobs/validate") {
      const payload = (await readJson(request)) as { draftId?: string };
      if (!payload.draftId) {
        return sendError(response, 400, "draftId is required");
      }
      const validation = await service.validateDraftTargets(payload.draftId);
      return sendJson(response, 200, validation);
    }

    if (method === "GET" && url.pathname === "/jobs") {
      const jobs = await service.listPublishJobs(
        parseListPublishJobsRequest({
          limit: url.searchParams.get("limit") ? Number(url.searchParams.get("limit")) : undefined,
          status: url.searchParams.get("status") ?? undefined
        })
      );
      return sendJson(response, 200, { jobs });
    }

    if (method === "POST" && url.pathname === "/jobs/publish") {
      const payload = (await readJson(request)) as { draftId?: string };
      if (!payload.draftId) {
        return sendError(response, 400, "draftId is required");
      }
      const result = await service.publishNow(payload.draftId);
      return sendJson(response, 200, result);
    }

    if (method === "POST" && url.pathname === "/jobs/schedule") {
      const payload = (await readJson(request)) as { draftId?: string };
      if (!payload.draftId) {
        return sendError(response, 400, "draftId is required");
      }
      const result = await service.schedulePublish(payload.draftId);
      return sendJson(response, 200, result);
    }

    if (method === "POST" && /^\/jobs\/[^/]+\/approve$/.test(url.pathname)) {
      const jobId = /^\/jobs\/([^/]+)\/approve$/.exec(url.pathname)?.[1];
      if (!jobId) {
        return sendError(response, 400, "jobId is required");
      }
      const receipt = await service.approveJob(jobId);
      return sendJson(response, 200, { receipt });
    }

    if (method === "POST" && /^\/jobs\/[^/]+\/cancel$/.test(url.pathname)) {
      const jobId = /^\/jobs\/([^/]+)\/cancel$/.exec(url.pathname)?.[1];
      if (!jobId) {
        return sendError(response, 400, "jobId is required");
      }
      return sendJson(response, 200, {
        job: service.cancelJob(jobId)
      });
    }

    if (method === "POST" && /^\/jobs\/[^/]+\/run$/.test(url.pathname)) {
      const jobId = /^\/jobs\/([^/]+)\/run$/.exec(url.pathname)?.[1];
      if (!jobId) {
        return sendError(response, 400, "jobId is required");
      }
      const payload = (await readJson(request)) as { force?: boolean };
      const receipt = await service.runQueuedJob(jobId, {
        force: payload.force === true
      });
      return sendJson(response, 200, { receipt });
    }

    if (method === "POST" && /^\/jobs\/[^/]+\/retry$/.test(url.pathname)) {
      const jobId = /^\/jobs\/([^/]+)\/retry$/.exec(url.pathname)?.[1];
      if (!jobId) {
        return sendError(response, 400, "jobId is required");
      }
      const result = await service.retryJob(jobId);
      return sendJson(response, 200, result);
    }

    if (method === "GET" && /^\/jobs\/[^/]+\/receipt$/.test(url.pathname)) {
      const jobId = extractJobId(url.pathname);
      if (!jobId) {
        return sendError(response, 400, "jobId is required");
      }
      const receipt = await service.getReceipt(jobId);
      return sendJson(response, 200, { receipt });
    }

    if (method === "GET" && /^\/jobs\/[^/]+$/.test(url.pathname)) {
      const jobId = extractJobId(url.pathname);
      if (!jobId) {
        return sendError(response, 400, "jobId is required");
      }
      const job = service.getJob(jobId);
      return sendJson(response, 200, { job });
    }

    if (tryServeWorkbench(request, response, url.pathname)) {
      return;
    }

    return sendError(response, 404, `route not found: ${method} ${url.pathname}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    return sendError(response, 500, message);
  }
});

server.listen(port, host, () => {
  console.log(
    `agent-social-publisher API listening on http://${host}:${port} (basic auth ${basicAuthEnabled ? "enabled" : "disabled"})`
  );
});
