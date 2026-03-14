import path from "node:path";

export interface BilibiliCookieInput {
  name: string;
  value: string;
}

export interface BilibiliApiFilePayload {
  buffer: Buffer;
  mimeType: string;
  name: string;
}

export interface BilibiliApiPublishInput {
  cookies: readonly BilibiliCookieInput[];
  copyright?: 1 | 2;
  cover?: BilibiliApiFilePayload;
  dtime?: number;
  description: string;
  dynamic?: string;
  source?: string;
  subtitle?: {
    lan?: string;
    open?: boolean;
  };
  tags: readonly string[];
  tid: number;
  title: string;
  video: BilibiliApiFilePayload;
}

export interface BilibiliApiPublishResult {
  aid: number;
  bvid: string;
  coverUrl?: string;
  url: string;
}

type BilibiliCookieMap = Record<string, string>;

type BilibiliProbeLine = {
  os: string;
  probe_url: string;
  query: string;
};

type BilibiliProbeResponse = {
  lines?: BilibiliProbeLine[];
};

type BilibiliPreuploadResponse = {
  auth: string;
  biz_id: number;
  chunk_size: number;
  endpoint: string;
  upos_uri: string;
};

type BilibiliUploadInitResponse = {
  upload_id: string;
};

type BilibiliUploadMergeResponse = {
  OK?: number;
};

type BilibiliCoverUploadResponse = {
  data?: {
    url?: string;
  };
};

type BilibiliSubmitResponse = {
  code: number;
  data?: {
    aid?: number;
    bvid?: string;
  };
  message?: string;
};

const BILIBILI_DEFAULT_HEADERS = {
  connection: "keep-alive",
  referer: "https://www.bilibili.com/",
  "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/123.0.0.0 Safari/537.36"
} as const;

const REQUIRED_COOKIE_NAMES = ["SESSDATA", "bili_jct", "DedeUserID", "DedeUserID__ckMd5"] as const;

function describeResponseError(payload: unknown): string {
  try {
    return JSON.stringify(payload);
  } catch {
    return String(payload);
  }
}

function toBase64DataUrl(file: BilibiliApiFilePayload): string {
  return `data:${file.mimeType};base64,${file.buffer.toString("base64")}`;
}

function buildUposUploadUrl(preupload: BilibiliPreuploadResponse): string {
  return `https:${preupload.endpoint}/${preupload.upos_uri.replace(/^upos:\/\//, "")}`;
}

function buildVideoFilename(preupload: BilibiliPreuploadResponse): string {
  return path.basename(preupload.upos_uri).replace(/\.[^.]+$/, "");
}

function assertCookie(name: string, cookies: BilibiliCookieMap): string {
  const value = cookies[name];
  if (!value) {
    throw new Error(`missing required bilibili cookie: ${name}`);
  }

  return value;
}

function normalizeSubtitle(
  subtitle: BilibiliApiPublishInput["subtitle"] | undefined
): { lan: string; open: 0 | 1 } {
  if (!subtitle?.open) {
    return {
      lan: "",
      open: 0
    };
  }

  return {
    lan: subtitle.lan?.trim() || "zh-CN",
    open: 1
  };
}

async function parseJsonResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  if (!text) {
    return {} as T;
  }

  return JSON.parse(text) as T;
}

async function expectJsonOk<T>(response: Response, context: string): Promise<T> {
  if (!response.ok) {
    throw new Error(`${context} failed with HTTP ${response.status}`);
  }

  return parseJsonResponse<T>(response);
}

export function buildBilibiliCookieMap(cookies: readonly BilibiliCookieInput[]): BilibiliCookieMap {
  const next: BilibiliCookieMap = {};

  for (const cookie of cookies) {
    if (!cookie.name || !cookie.value) {
      continue;
    }

    next[cookie.name] = cookie.value;
  }

  return next;
}

export function buildBilibiliCookieHeader(cookies: BilibiliCookieMap): string {
  return Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
}

export function buildBilibiliPublicVideoUrl(bvid: string): string {
  return `https://www.bilibili.com/video/${bvid}`;
}

export function extractRequiredBilibiliCookies(
  cookies: readonly BilibiliCookieInput[]
): Array<BilibiliCookieInput> {
  const cookieMap = buildBilibiliCookieMap(cookies);

  return REQUIRED_COOKIE_NAMES.map((name) => ({
    name,
    value: assertCookie(name, cookieMap)
  }));
}

class BilibiliApiSession {
  private readonly cookieHeader: string;

  private readonly cookieMap: BilibiliCookieMap;

  constructor(cookies: readonly BilibiliCookieInput[]) {
    this.cookieMap = buildBilibiliCookieMap(cookies);
    this.cookieHeader = buildBilibiliCookieHeader(this.cookieMap);
    for (const name of REQUIRED_COOKIE_NAMES) {
      assertCookie(name, this.cookieMap);
    }
  }

  private async json<T>(url: string | URL, init: RequestInit, context: string): Promise<T> {
    const response = await fetch(url, {
      ...init,
      headers: {
        ...BILIBILI_DEFAULT_HEADERS,
        cookie: this.cookieHeader,
        ...(init.headers ?? {})
      }
    });

    return expectJsonOk<T>(response, context);
  }

  async verifyLogin(): Promise<void> {
    const payload = await this.json<{ code?: number; message?: string }>(
      "https://api.bilibili.com/x/web-interface/nav",
      {
        method: "GET"
      },
      "bilibili nav verification"
    );

    if (payload.code !== 0) {
      throw new Error(`bilibili cookie verification failed: ${describeResponseError(payload)}`);
    }
  }

  async resolveUploadLine(): Promise<BilibiliProbeLine> {
    const payload = await this.json<BilibiliProbeResponse>(
      "https://member.bilibili.com/preupload?r=probe",
      {
        method: "GET"
      },
      "bilibili preupload probe"
    );

    const line = payload.lines?.find((candidate) => candidate.os === "upos");
    if (!line) {
      throw new Error("bilibili did not return a supported upos upload line");
    }

    return line;
  }

  async uploadCover(cover: BilibiliApiFilePayload): Promise<string> {
    const form = new URLSearchParams();
    form.set("cover", toBase64DataUrl(cover));
    form.set("csrf", assertCookie("bili_jct", this.cookieMap));

    const payload = await this.json<BilibiliCoverUploadResponse>(
      "https://member.bilibili.com/x/vu/web/cover/up",
      {
        body: form,
        headers: {
          "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
          origin: "https://member.bilibili.com"
        },
        method: "POST"
      },
      "bilibili cover upload"
    );

    const url = payload.data?.url;
    if (!url) {
      throw new Error(`bilibili cover upload did not return a URL: ${describeResponseError(payload)}`);
    }

    return url.replace(/^http:/, "https:");
  }

  async uploadVideo(video: BilibiliApiFilePayload): Promise<{ filename: string }> {
    const line = await this.resolveUploadLine();
    const preuploadUrl = new URL("https://member.bilibili.com/preupload");
    const lineParams = new URLSearchParams(line.query);
    for (const [key, value] of lineParams.entries()) {
      preuploadUrl.searchParams.append(key, value);
    }

    preuploadUrl.searchParams.set("r", line.os);
    preuploadUrl.searchParams.set("profile", "ugcupos/bup");
    preuploadUrl.searchParams.set("ssl", "0");
    preuploadUrl.searchParams.set("version", "2.8.12");
    preuploadUrl.searchParams.set("build", "2081200");
    preuploadUrl.searchParams.set("name", video.name);
    preuploadUrl.searchParams.set("size", String(video.buffer.byteLength));

    const preupload = await this.json<BilibiliPreuploadResponse>(
      preuploadUrl,
      {
        method: "GET"
      },
      "bilibili preupload init"
    );

    const uploadUrl = buildUposUploadUrl(preupload);
    const uploadInit = await this.json<BilibiliUploadInitResponse>(
      `${uploadUrl}?uploads&output=json`,
      {
        headers: {
          "x-upos-auth": preupload.auth
        },
        method: "POST"
      },
      "bilibili upos upload init"
    );

    if (!uploadInit.upload_id) {
      throw new Error(`bilibili upload init did not return upload_id: ${describeResponseError(uploadInit)}`);
    }

    const chunkSize = preupload.chunk_size;
    const totalSize = video.buffer.byteLength;
    const chunks = Math.ceil(totalSize / chunkSize);
    const parts: Array<{ eTag: string; partNumber: number }> = [];

    for (let chunkIndex = 0; chunkIndex < chunks; chunkIndex += 1) {
      const start = chunkIndex * chunkSize;
      const end = Math.min(start + chunkSize, totalSize);
      const body = video.buffer.subarray(start, end);
      const params = new URLSearchParams({
        chunk: String(chunkIndex),
        chunks: String(chunks),
        end: String(end),
        partNumber: String(chunkIndex + 1),
        size: String(body.byteLength),
        start: String(start),
        total: String(totalSize),
        uploadId: uploadInit.upload_id
      });

      const response = await fetch(`${uploadUrl}?${params.toString()}`, {
        body: new Uint8Array(body),
        headers: {
          ...BILIBILI_DEFAULT_HEADERS,
          cookie: this.cookieHeader,
          "x-upos-auth": preupload.auth
        },
        method: "PUT"
      });

      if (!response.ok) {
        throw new Error(`bilibili chunk upload failed with HTTP ${response.status}`);
      }

      parts.push({
        eTag: "etag",
        partNumber: chunkIndex + 1
      });
    }

    const mergeParams = new URLSearchParams({
      biz_id: String(preupload.biz_id),
      name: video.name,
      output: "json",
      profile: "ugcupos/bup",
      uploadId: uploadInit.upload_id
    });

    const merged = await this.json<BilibiliUploadMergeResponse>(
      `${uploadUrl}?${mergeParams.toString()}`,
      {
        body: JSON.stringify({ parts }),
        headers: {
          "content-type": "application/json",
          "x-upos-auth": preupload.auth
        },
        method: "POST"
      },
      "bilibili upload finalize"
    );

    if (merged.OK !== 1) {
      throw new Error(`bilibili upload finalize failed: ${describeResponseError(merged)}`);
    }

    return {
      filename: buildVideoFilename(preupload)
    };
  }

  async submitVideo(input: {
    copyright?: 1 | 2;
    coverUrl?: string;
    dtime?: number;
    description: string;
    dynamic?: string;
    source?: string;
    subtitle?: {
      lan?: string;
      open?: boolean;
    };
    tags: readonly string[];
    tid: number;
    title: string;
    videoFilename: string;
  }): Promise<BilibiliApiPublishResult> {
    await fetch("https://member.bilibili.com/x/geetest/pre/add", {
      headers: {
        ...BILIBILI_DEFAULT_HEADERS,
        cookie: this.cookieHeader
      },
      method: "GET"
    }).catch(() => undefined);

    const payload = {
      copyright: input.copyright ?? 1,
      cover: input.coverUrl ?? "",
      desc: input.description,
      desc_format_id: 0,
      dtime: input.dtime,
      dynamic: input.dynamic ?? "",
      source: input.copyright === 2 ? input.source ?? "" : "",
      subtitle: {
        ...normalizeSubtitle(input.subtitle)
      },
      tag: input.tags.join(","),
      tid: input.tid,
      title: input.title,
      videos: [
        {
          desc: "",
          filename: input.videoFilename,
          title: input.title
        }
      ]
    };

    const csrf = assertCookie("bili_jct", this.cookieMap);
    const response = await this.json<BilibiliSubmitResponse>(
      `https://member.bilibili.com/x/vu/web/add?csrf=${encodeURIComponent(csrf)}`,
      {
        body: JSON.stringify(payload),
        headers: {
          "content-type": "application/json",
          origin: "https://member.bilibili.com",
          referer: "https://member.bilibili.com/platform/upload/video/frame"
        },
        method: "POST"
      },
      "bilibili submit"
    );

    const bvid = response.data?.bvid;
    const aid = response.data?.aid;
    if (response.code !== 0 || !bvid || !aid) {
      throw new Error(`bilibili submit failed: ${describeResponseError(response)}`);
    }

    return {
      aid,
      bvid,
      coverUrl: input.coverUrl,
      url: buildBilibiliPublicVideoUrl(bvid)
    };
  }
}

export async function publishVideoViaBilibiliApi(
  input: BilibiliApiPublishInput
): Promise<BilibiliApiPublishResult> {
  if (input.copyright === 2 && !input.source?.trim()) {
    throw new Error("bilibili转载投稿 requires a non-empty source");
  }

  if (input.source?.trim() && input.copyright !== 2) {
    throw new Error("bilibili source is only valid when copyright=2");
  }

  if (input.dtime !== undefined && (!Number.isInteger(input.dtime) || input.dtime <= 0)) {
    throw new Error("bilibili dtime must be a positive unix timestamp");
  }

  if (input.dtime !== undefined && input.dtime <= Math.floor(Date.now() / 1000) + 7_200) {
    throw new Error("bilibili dtime must be at least 2 hours in the future");
  }

  const session = new BilibiliApiSession(input.cookies);
  await session.verifyLogin();

  const coverUrl = input.cover ? await session.uploadCover(input.cover) : undefined;
  const uploadedVideo = await session.uploadVideo(input.video);

  return session.submitVideo({
    copyright: input.copyright,
    coverUrl,
    dtime: input.dtime,
    description: input.description,
    dynamic: input.dynamic,
    source: input.source,
    subtitle: input.subtitle,
    tags: input.tags,
    tid: input.tid,
    title: input.title,
    videoFilename: uploadedVideo.filename
  });
}
