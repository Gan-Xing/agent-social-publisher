import path from "node:path";

function sanitizeSegment(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "default";
}

function buildTimestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

export interface RuntimePaths {
  outboxRoot: string;
  root: string;
}

export function resolveRuntimePaths(cwd = process.cwd()): RuntimePaths {
  const root = path.join(cwd, "runtime");
  return {
    outboxRoot: path.join(root, "outbox"),
    root
  };
}

export function createOutboxFilePath(
  prefix: string,
  extension: string,
  cwd = process.cwd()
): string {
  const runtimePaths = resolveRuntimePaths(cwd);
  const normalizedExtension = extension.startsWith(".") ? extension : `.${extension}`;
  return path.join(
    runtimePaths.outboxRoot,
    `${buildTimestamp()}-${sanitizeSegment(prefix)}${normalizedExtension}`
  );
}
