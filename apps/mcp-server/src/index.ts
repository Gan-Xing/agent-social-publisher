import process from "node:process";

import {
  BrowserLoginService,
  createPublishingService
} from "../../../packages/core/src/index.js";
import {
  ProjectUpdatePublishingService,
  TextImagePublishingService
} from "../../../packages/connectors/src/index.js";
import {
  parsePlatformLoginRequest,
  parsePublishProjectUpdateRequest,
  parsePublishTextImageRequest,
  parseRenderTextImageCardRequest,
  toolInputSchemas
} from "../../../packages/schemas/src/index.js";

type JsonRpcId = number | string;

interface JsonRpcRequest {
  id?: JsonRpcId;
  jsonrpc: "2.0";
  method: string;
  params?: Record<string, unknown>;
}

const service = createPublishingService(process.cwd(), process.env);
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
    name: "approve_publish_job",
    description: "Approve and release a publish job that requires manual confirmation.",
    inputSchema: toolInputSchemas.approve_publish_job
  },
  {
    name: "get_publish_status",
    description: "Fetch the current status of a publish job.",
    inputSchema: toolInputSchemas.get_publish_status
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
      return toToolResult({ platforms: service.listPlatformCapabilities() });
    case "validate_publish_targets":
      return toToolResult({
        validation: service.validateDraftTargets(expectId(args?.draftId, "draftId"))
      });
    case "publish_now":
      return toToolResult({
        result: service.publishNow(expectId(args?.draftId, "draftId"))
      });
    case "approve_publish_job":
      return toToolResult({
        receipt: service.approveJob(expectId(args?.jobId, "jobId"))
      });
    case "get_publish_status":
      return toToolResult({
        job: service.getJob(expectId(args?.jobId, "jobId"))
      });
    case "get_publish_receipt":
      return toToolResult({
        receipt: service.getReceipt(expectId(args?.jobId, "jobId"))
      });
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
