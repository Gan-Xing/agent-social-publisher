import type {
  DraftPayload,
  IdeaEntryRecord,
  IdeaEntrySource,
  MediaAssetKind,
  MediaAssetRecord,
  PlatformInventoryRecord,
  PlatformReadinessPlanRecord,
  PublishJobOverview,
  PublishJobStatus,
  PublishReceipt,
  PublishValidationResult
} from "./types";

class ApiError extends Error {
  statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

async function readResponse<T>(response: Response): Promise<T> {
  const payload = (await response.json()) as { error?: { message?: string } };
  if (!response.ok) {
    throw new ApiError(payload.error?.message ?? "request failed", response.status);
  }

  return payload as T;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      "content-type": "application/json; charset=utf-8"
    }
  });
  return readResponse<T>(response);
}

export async function listMedia(kind?: MediaAssetKind): Promise<MediaAssetRecord[]> {
  const search = new URLSearchParams();
  if (kind) {
    search.set("kind", kind);
  }

  const suffix = search.size > 0 ? `?${search.toString()}` : "";
  const result = await requestJson<{ assets: MediaAssetRecord[] }>(`/media${suffix}`);
  return result.assets;
}

export async function listIdeas(): Promise<IdeaEntryRecord[]> {
  const result = await requestJson<{ ideas: IdeaEntryRecord[] }>("/ideas");
  return result.ideas;
}

export async function listPlatforms(): Promise<PlatformInventoryRecord[]> {
  const result = await requestJson<{ platforms: PlatformInventoryRecord[] }>("/platforms");
  return result.platforms;
}

export async function listReadinessPlan(): Promise<PlatformReadinessPlanRecord[]> {
  const result = await requestJson<{ plan: PlatformReadinessPlanRecord[] }>("/readiness-plan");
  return result.plan;
}

export async function listPublishJobs(status?: PublishJobStatus, limit = 20): Promise<PublishJobOverview[]> {
  const search = new URLSearchParams();
  search.set("limit", String(limit));
  if (status) {
    search.set("status", status);
  }

  const result = await requestJson<{ jobs: PublishJobOverview[] }>(`/jobs?${search.toString()}`);
  return result.jobs;
}

export async function createIdea(input: {
  linkedMediaAssetIds: string[];
  source: IdeaEntrySource;
  sourceDate: string;
  tags: string[];
  text: string;
  title?: string;
}): Promise<IdeaEntryRecord> {
  const result = await requestJson<{ idea: IdeaEntryRecord }>("/ideas", {
    body: JSON.stringify(input),
    method: "POST"
  });
  return result.idea;
}

export async function uploadMedia(
  file: File,
  kind: MediaAssetKind,
  onProgress?: (value: number) => void
): Promise<MediaAssetRecord> {
  return new Promise<MediaAssetRecord>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const url = `/media/upload?filename=${encodeURIComponent(file.name)}&kind=${encodeURIComponent(kind)}`;
    xhr.open("POST", url);
    xhr.setRequestHeader("content-type", file.type || "application/octet-stream");
    xhr.responseType = "json";

    xhr.upload.addEventListener("progress", (event) => {
      if (!onProgress || !event.lengthComputable) {
        return;
      }
      onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
    });

    xhr.addEventListener("load", () => {
      const response = xhr.response as { asset?: MediaAssetRecord; error?: { message?: string } } | null;
      if (xhr.status >= 200 && xhr.status < 300 && response?.asset) {
        resolve(response.asset);
        return;
      }

      reject(new ApiError(response?.error?.message ?? "upload failed", xhr.status || 500));
    });

    xhr.addEventListener("error", () => {
      reject(new ApiError("network error during upload", 0));
    });

    xhr.send(file);
  });
}

export async function createDraft(payload: DraftPayload): Promise<{ draftId: string }> {
  const result = await requestJson<{ draft: { id: string } }>("/drafts", {
    body: JSON.stringify(payload),
    method: "POST"
  });
  return {
    draftId: result.draft.id
  };
}

export async function validateDraft(draftId: string): Promise<PublishValidationResult> {
  return requestJson<PublishValidationResult>("/jobs/validate", {
    body: JSON.stringify({ draftId }),
    method: "POST"
  });
}

export async function publishDraft(draftId: string): Promise<PublishReceipt> {
  const result = await requestJson<{ receipt: PublishReceipt }>("/jobs/publish", {
    body: JSON.stringify({ draftId }),
    method: "POST"
  });
  return result.receipt;
}
