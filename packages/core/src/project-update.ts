import type { PublishProjectUpdateRequest, RenderTextImageCardRequest } from "../../schemas/src/index.js";

function normalizeHashtag(value: string): string {
  const collapsed = value
    .trim()
    .replace(/^#+/, "")
    .replace(/\s+/g, "");

  return collapsed ? `#${collapsed}` : "";
}

export function composeProjectUpdateText(request: PublishProjectUpdateRequest): string {
  const lines = [request.title.trim(), request.summary.trim()];

  if (request.bullets.length > 0) {
    lines.push("", ...request.bullets.map((bullet) => `- ${bullet}`));
  }

  const hashtags = request.hashtags
    .map(normalizeHashtag)
    .filter(Boolean);

  if (hashtags.length > 0) {
    lines.push("", hashtags.join(" "));
  }

  return lines.join("\n");
}

export function buildProjectUpdateCardRequest(
  request: PublishProjectUpdateRequest
): RenderTextImageCardRequest {
  return {
    card: {
      ...request.card,
      bullets: request.card?.bullets ?? request.bullets,
      subtitle: request.card?.subtitle ?? request.summary,
      title: request.card?.title ?? request.title
    },
    text: composeProjectUpdateText(request),
    title: request.title
  };
}
