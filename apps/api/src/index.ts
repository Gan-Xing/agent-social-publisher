import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import { createPublishingService } from "../../../packages/core/src/index.js";

const port = Number(process.env.PORT ?? "8787");
const service = createPublishingService(process.cwd(), process.env);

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

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "127.0.0.1"}`);
    const method = request.method ?? "GET";

    if (method === "GET" && url.pathname === "/healthz") {
      return sendJson(response, 200, { ok: true, service: "agent-social-publisher-api" });
    }

    if (method === "GET" && url.pathname === "/platforms") {
      return sendJson(response, 200, { platforms: service.listPlatformCapabilities() });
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
      const validation = service.validateDraftTargets(payload.draftId);
      return sendJson(response, 200, validation);
    }

    if (method === "POST" && url.pathname === "/jobs/publish") {
      const payload = (await readJson(request)) as { draftId?: string };
      if (!payload.draftId) {
        return sendError(response, 400, "draftId is required");
      }
      const result = service.publishNow(payload.draftId);
      return sendJson(response, 200, result);
    }

    if (method === "POST" && /^\/jobs\/[^/]+\/approve$/.test(url.pathname)) {
      const jobId = /^\/jobs\/([^/]+)\/approve$/.exec(url.pathname)?.[1];
      if (!jobId) {
        return sendError(response, 400, "jobId is required");
      }
      const receipt = service.approveJob(jobId);
      return sendJson(response, 200, { receipt });
    }

    if (method === "GET" && /^\/jobs\/[^/]+\/receipt$/.test(url.pathname)) {
      const jobId = extractJobId(url.pathname);
      if (!jobId) {
        return sendError(response, 400, "jobId is required");
      }
      const receipt = service.getReceipt(jobId);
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

    return sendError(response, 404, `route not found: ${method} ${url.pathname}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    return sendError(response, 500, message);
  }
});

server.listen(port, () => {
  console.log(`agent-social-publisher API listening on http://127.0.0.1:${port}`);
});
