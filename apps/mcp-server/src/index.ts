import process from "node:process";

import {
  AccountInventoryService,
  BilibiliAuthService,
  BrowserLoginService,
  createPublishingService,
  PreflightService
} from "../../../packages/core/src/index.js";
import {
  ProjectUpdatePublishingService,
  StoredDraftPublishingService,
  TextImagePublishingService
} from "../../../packages/connectors/src/index.js";
import {
  parseListPublishJobsRequest,
  parsePlatformLoginRequest,
  parsePublishProjectUpdateRequest,
  parsePublishTextImageRequest,
  parseRecordAccountEvidenceRequest,
  parseFinishBilibiliQrLoginRequest,
  parseRenderTextImageCardRequest,
  parseStartBilibiliQrLoginRequest,
  toolInputSchemas
} from "../../../packages/schemas/src/index.js";

type JsonRpcId = number | string;

interface JsonRpcRequest {
  id?: JsonRpcId;
  jsonrpc: "2.0";
  method: string;
  params?: Record<string, unknown>;
}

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
const bilibiliAuthService = new BilibiliAuthService({
  cwd: process.cwd()
});
const service = createPublishingService(process.cwd(), process.env, {
  publishExecutor: storedDraftPublishingService
});
const browserLoginService = new BrowserLoginService(process.cwd());
const projectUpdatePublishingService = new ProjectUpdatePublishingService(process.cwd());
const textImagePublishingService = new TextImagePublishingService(process.cwd());

const tools = [
  {
    name: "open_platform_login_page",
    description:
      "Open the server-side browser login page for a platform account and return the remote desktop reconnect details.",
    inputSchema: toolInputSchemas.open_platform_login_page
  },
  {
    name: "render_text_image_card",
    description:
      "Render a reusable social card image for text-image publishing. If no card fields are provided, a card is auto-generated from the text.",
    inputSchema: toolInputSchemas.render_text_image_card
  },
  {
    name: "publish_text_image_post",
    description:
      "Publish a real text-image post through the platform connector. If no images are provided, a card image is generated automatically.",
    inputSchema: toolInputSchemas.publish_text_image_post
  },
  {
    name: "publish_project_update_to_x",
    description:
      "Compose a project-update post, render a matching image card, and publish the text-image post to X in one step.",
    inputSchema: toolInputSchemas.publish_project_update_to_x
  },
  {
    name: "create_draft",
    description: "Create a draft for multi-platform text-image or video publishing.",
    inputSchema: toolInputSchemas.create_draft
  },
  {
    name: "list_platform_capabilities",
    description: "List supported publishing platforms and their content-mode capabilities.",
    inputSchema: toolInputSchemas.list_platform_capabilities
  },
  {
    name: "list_accounts",
    description: "List persisted accounts and discovered browser-profile inventory for the server.",
    inputSchema: toolInputSchemas.list_accounts
  },
  {
    name: "list_platform_readiness_plan",
    description:
      "List the next readiness step for each platform and content mode, including whether it needs login bootstrap, login verification, or live proof.",
    inputSchema: toolInputSchemas.list_platform_readiness_plan
  },
  {
    name: "list_publish_jobs",
    description: "List recent publish jobs with queue-facing action hints, receipt summaries, and due-state information.",
    inputSchema: toolInputSchemas.list_publish_jobs
  },
  {
    name: "run_preflight_check",
    description: "Run a readiness preflight over the runtime store, worker status, login sessions, and account-aware inventory.",
    inputSchema: toolInputSchemas.run_preflight_check
  },
  {
    name: "list_account_evidence",
    description: "List persisted runtime evidence for managed accounts, such as login verification or live publish proof.",
    inputSchema: toolInputSchemas.list_account_evidence
  },
  {
    name: "start_bilibili_qr_login",
    description:
      "Start a Bilibili QR-login session, returning a QR URL and session id so the operator can scan it from the Bilibili mobile app.",
    inputSchema: toolInputSchemas.start_bilibili_qr_login
  },
  {
    name: "finish_bilibili_qr_login",
    description:
      "Poll a previously started Bilibili QR-login session until it is confirmed, then persist the resulting cookies for API-based Bilibili publishing.",
    inputSchema: toolInputSchemas.finish_bilibili_qr_login
  },
  {
    name: "record_account_evidence",
    description: "Persist explicit runtime evidence for an account and refresh account-aware readiness reporting.",
    inputSchema: toolInputSchemas.record_account_evidence
  },
  {
    name: "validate_publish_targets",
    description: "Validate whether a stored draft can be published to its requested targets.",
    inputSchema: toolInputSchemas.validate_publish_targets
  },
  {
    name: "publish_now",
    description: "Create a publish job immediately for a stored draft.",
    inputSchema: toolInputSchemas.publish_now
  },
  {
    name: "schedule_publish",
    description: "Queue a stored draft for worker-based execution instead of publishing it immediately.",
    inputSchema: toolInputSchemas.schedule_publish
  },
  {
    name: "approve_publish_job",
    description: "Approve and release a publish job that requires manual confirmation.",
    inputSchema: toolInputSchemas.approve_publish_job
  },
  {
    name: "cancel_publish_job",
    description: "Cancel a publish job before execution so it no longer blocks the queue.",
    inputSchema: toolInputSchemas.cancel_publish_job
  },
  {
    name: "run_publish_job",
    description: "Execute a queued publish job when it is due, or force it to run immediately.",
    inputSchema: toolInputSchemas.run_publish_job
  },
  {
    name: "get_publish_status",
    description: "Fetch the current status of a publish job.",
    inputSchema: toolInputSchemas.get_publish_status
  },
  {
    name: "retry_publish_job",
    description: "Create a new retry job from a safely retryable failed publish job.",
    inputSchema: toolInputSchemas.retry_publish_job
  },
  {
    name: "get_publish_receipt",
    description: "Fetch the normalized publish receipt for a completed job.",
    inputSchema: toolInputSchemas.get_publish_receipt
  }
] as const;

function writeMessage(message: object): void {
  const json = JSON.stringify(message);
  const header = `Content-Length: ${Buffer.byteLength(json, "utf8")}\r\n\r\n`;
  process.stdout.write(header);
  process.stdout.write(json);
}

function respond(id: JsonRpcId, result: unknown): void {
  writeMessage({
    id,
    jsonrpc: "2.0",
    result
  });
}

function respondError(id: JsonRpcId | undefined, code: number, message: string): void {
  writeMessage({
    id: id ?? null,
    jsonrpc: "2.0",
    error: {
      code,
      message
    }
  });
}

function toToolResult(payload: unknown): { content: Array<{ text: string; type: "text" }>; structuredContent: unknown } {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(payload, null, 2)
      }
    ],
    structuredContent: payload
  };
}

function expectId(value: unknown, fieldName: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${fieldName} is required`);
  }
  return value;
}

function callTool(name: string, args: Record<string, unknown> | undefined): unknown {
  switch (name) {
    case "open_platform_login_page":
      return browserLoginService
        .openPlatformLoginPage(parsePlatformLoginRequest(args ?? {}))
        .then((session) => toToolResult({ session }));
    case "render_text_image_card":
      return textImagePublishingService
        .renderCard(parseRenderTextImageCardRequest(args ?? {}))
        .then((result) => toToolResult({ result }));
    case "publish_text_image_post":
      return textImagePublishingService
        .publish(parsePublishTextImageRequest(args ?? {}))
        .then((result) => toToolResult({ result }));
    case "publish_project_update_to_x":
      return projectUpdatePublishingService
        .publishToX(parsePublishProjectUpdateRequest(args ?? {}))
        .then((result) => toToolResult({ result }));
    case "create_draft":
      return toToolResult({ draft: service.createDraft(args ?? {}) });
    case "list_platform_capabilities":
      return accountInventoryService.listPlatformInventory().then((platforms) => toToolResult({ platforms }));
    case "list_accounts":
      return accountInventoryService.listAccounts().then((accounts) => toToolResult({ accounts }));
    case "list_platform_readiness_plan":
      return accountInventoryService.listPlatformReadinessPlan().then((plan) => toToolResult({ plan }));
    case "list_publish_jobs":
      return service
        .listPublishJobs(parseListPublishJobsRequest(args ?? {}))
        .then((jobs) => toToolResult({ jobs }));
    case "run_preflight_check":
      return preflightService.run().then((report) => toToolResult({ report }));
    case "list_account_evidence":
      return accountInventoryService.listAccountEvidence().then((evidence) => toToolResult({ evidence }));
    case "start_bilibili_qr_login":
      return bilibiliAuthService
        .startQrLogin(parseStartBilibiliQrLoginRequest(args ?? {}))
        .then((session) => toToolResult({ session }));
    case "finish_bilibili_qr_login":
      return bilibiliAuthService
        .finishQrLogin(parseFinishBilibiliQrLoginRequest(args ?? {}))
        .then((result) => toToolResult(result));
    case "record_account_evidence":
      return accountInventoryService
        .recordEvidence(parseRecordAccountEvidenceRequest(args ?? {}))
        .then(async (evidence) =>
          toToolResult({
            accounts: await accountInventoryService.listAccounts(),
            evidence,
            platforms: await accountInventoryService.listPlatformInventory()
          })
        );
    case "validate_publish_targets":
      return service
        .validateDraftTargets(expectId(args?.draftId, "draftId"))
        .then((validation) => toToolResult({ validation }));
    case "publish_now":
      return service.publishNow(expectId(args?.draftId, "draftId")).then((result) => toToolResult({ result }));
    case "schedule_publish":
      return service.schedulePublish(expectId(args?.draftId, "draftId")).then((result) => toToolResult({ result }));
    case "approve_publish_job":
      return service.approveJob(expectId(args?.jobId, "jobId")).then((receipt) => toToolResult({ receipt }));
    case "cancel_publish_job":
      return toToolResult({
        job: service.cancelJob(expectId(args?.jobId, "jobId"))
      });
    case "run_publish_job":
      return service
        .runQueuedJob(expectId(args?.jobId, "jobId"), {
          force: args?.force === true
        })
        .then((receipt) => toToolResult({ receipt }));
    case "get_publish_status":
      return toToolResult({
        job: service.getJob(expectId(args?.jobId, "jobId"))
      });
    case "retry_publish_job":
      return service.retryJob(expectId(args?.jobId, "jobId")).then((result) => toToolResult({ result }));
    case "get_publish_receipt":
      return service.getReceipt(expectId(args?.jobId, "jobId")).then((receipt) => toToolResult({ receipt }));
    default:
      throw new Error(`unknown tool: ${name}`);
  }
}

function handleRequest(request: JsonRpcRequest): void {
  try {
    switch (request.method) {
      case "initialize":
        if (request.id === undefined) {
          return;
        }
        return respond(request.id, {
          capabilities: {
            tools: {}
          },
          protocolVersion: "2024-11-05",
          serverInfo: {
            name: "agent-social-publisher-mcp",
            version: "0.1.0"
          }
        });
      case "notifications/initialized":
        return;
      case "tools/list":
        if (request.id === undefined) {
          return;
        }
        return respond(request.id, { tools });
      case "tools/call":
        if (request.id === undefined) {
          return;
        }
        Promise.resolve(
          callTool(String(request.params?.name ?? ""), request.params?.arguments as Record<string, unknown> | undefined)
        )
          .then((result) => respond(request.id as JsonRpcId, result))
          .catch((error) => {
            const message = error instanceof Error ? error.message : "unknown error";
            respondError(request.id, -32000, message);
          });
        return;
      default:
        if (request.id === undefined) {
          return;
        }
        return respondError(request.id, -32601, `method not found: ${request.method}`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    respondError(request.id, -32000, message);
  }
}

let buffer = Buffer.alloc(0);

function consumeBuffer(): void {
  while (true) {
    const headerEnd = buffer.indexOf("\r\n\r\n");
    if (headerEnd === -1) {
      return;
    }

    const headerText = buffer.subarray(0, headerEnd).toString("utf8");
    const contentLengthMatch = /Content-Length:\s*(\d+)/i.exec(headerText);
    if (!contentLengthMatch) {
      buffer = Buffer.alloc(0);
      return;
    }

    const contentLength = Number(contentLengthMatch[1]);
    const bodyStart = headerEnd + 4;
    const bodyEnd = bodyStart + contentLength;
    if (buffer.length < bodyEnd) {
      return;
    }

    const bodyText = buffer.subarray(bodyStart, bodyEnd).toString("utf8");
    buffer = buffer.subarray(bodyEnd);

    try {
      handleRequest(JSON.parse(bodyText) as JsonRpcRequest);
    } catch (error) {
      const message = error instanceof Error ? error.message : "invalid JSON-RPC message";
      respondError(undefined, -32700, message);
    }
  }
}

process.stdin.on("data", (chunk: Buffer | string) => {
  buffer = Buffer.concat([buffer, typeof chunk === "string" ? Buffer.from(chunk) : chunk]);
  consumeBuffer();
});

process.stdin.on("end", () => {
  process.exit(0);
});
