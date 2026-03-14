import { useEffect, useMemo, useState } from "react";

import {
  createDraft,
  createIdea,
  listIdeas,
  listMedia,
  listPlatforms,
  listPublishJobs,
  listReadinessPlan,
  publishDraft,
  uploadMedia,
  validateDraft
} from "./api";
import type {
  ApprovalPolicy,
  DraftPayload,
  IdeaEntryRecord,
  IdeaEntrySource,
  MediaAssetKind,
  MediaAssetRecord,
  PlatformId,
  PlatformInventoryRecord,
  PlatformReadinessPlanRecord,
  PublishJobOverview,
  PublishJobStatus,
  PublishReceipt,
  PublishValidationResult
} from "./types";

type ComposerState = {
  approvalPolicy: ApprovalPolicy;
  bilibiliCopyright: "1" | "2";
  bilibiliDynamic: string;
  bilibiliNativeScheduledFor: string;
  bilibiliSource: string;
  bilibiliSubtitleLan: string;
  bilibiliSubtitleOpen: boolean;
  bilibiliTid: string;
  operatorNote: string;
  selectedPlatforms: PlatformId[];
  tagsText: string;
  text: string;
  title: string;
};

type IdeaFormState = {
  linkSelectedMedia: boolean;
  source: IdeaEntrySource;
  sourceDate: string;
  tagsText: string;
  text: string;
  title: string;
};

type PreviewState = {
  draftId: string;
  payloadSignature: string;
  payloadSnapshot: DraftPayload;
  validation: PublishValidationResult;
};

const initialComposerState: ComposerState = {
  approvalPolicy: "manual",
  bilibiliCopyright: "1",
  bilibiliDynamic: "",
  bilibiliNativeScheduledFor: "",
  bilibiliSource: "",
  bilibiliSubtitleLan: "",
  bilibiliSubtitleOpen: false,
  bilibiliTid: "231",
  operatorNote: "",
  selectedPlatforms: [],
  tagsText: "",
  text: "",
  title: ""
};

function todayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}

function formatDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds)) {
    return "--";
  }
  const rounded = Math.round(seconds);
  const minutes = Math.floor(rounded / 60);
  const remaining = rounded % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
}

function normalizeTags(input: string): string[] {
  return input
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

function platformLabel(platform: PlatformId): string {
  const labels: Record<PlatformId, string> = {
    baijiahao: "Baijiahao",
    bilibili: "Bilibili",
    douyin: "Douyin",
    tiktok: "TikTok",
    wechat_channels: "WeChat Channels",
    wechat_official_account: "WeChat OA",
    weibo: "Weibo",
    x: "X",
    xiaohongshu: "Xiaohongshu",
    xueqiu: "Xueqiu"
  };
  return labels[platform];
}

function formatDateTime(value?: string): string {
  if (!value) {
    return "--";
  }

  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) {
    return value;
  }

  return date.toLocaleString("en-US", {
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    month: "short"
  });
}

export function App() {
  const [mediaAssets, setMediaAssets] = useState<MediaAssetRecord[]>([]);
  const [ideas, setIdeas] = useState<IdeaEntryRecord[]>([]);
  const [platforms, setPlatforms] = useState<PlatformInventoryRecord[]>([]);
  const [readinessPlan, setReadinessPlan] = useState<PlatformReadinessPlanRecord[]>([]);
  const [publishJobs, setPublishJobs] = useState<PublishJobOverview[]>([]);
  const [activeMediaId, setActiveMediaId] = useState<string>();
  const [activeIdeaId, setActiveIdeaId] = useState<string>();
  const [selectedCoverAssetId, setSelectedCoverAssetId] = useState<string>("");
  const [mediaKindFilter, setMediaKindFilter] = useState<MediaAssetKind | "all">("all");
  const [jobStatusFilter, setJobStatusFilter] = useState<PublishJobStatus | "all">("all");
  const [jobPlatformFilter, setJobPlatformFilter] = useState<PlatformId | "all">("all");
  const [jobSearch, setJobSearch] = useState("");
  const [composer, setComposer] = useState<ComposerState>(initialComposerState);
  const [ideaForm, setIdeaForm] = useState<IdeaFormState>({
    linkSelectedMedia: true,
    source: "manual",
    sourceDate: todayUtcDate(),
    tagsText: "",
    text: "",
    title: ""
  });
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadKind, setUploadKind] = useState<MediaAssetKind>("video");
  const [uploadProgress, setUploadProgress] = useState<number>();
  const [loading, setLoading] = useState(true);
  const [refreshToken, setRefreshToken] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string>();
  const [successMessage, setSuccessMessage] = useState<string>();
  const [previewState, setPreviewState] = useState<PreviewState>();
  const [publishReceipt, setPublishReceipt] = useState<PublishReceipt>();
  const [previewRunning, setPreviewRunning] = useState(false);
  const [publishRunning, setPublishRunning] = useState(false);
  const [dispatchMode, setDispatchMode] = useState<"text_image" | "video">("text_image");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setErrorMessage(undefined);
      try {
        const [fetchedMedia, fetchedIdeas, fetchedPlatforms, fetchedPlan, fetchedJobs] = await Promise.all([
          listMedia(mediaKindFilter === "all" ? undefined : mediaKindFilter),
          listIdeas(),
          listPlatforms(),
          listReadinessPlan(),
          listPublishJobs(jobStatusFilter === "all" ? undefined : jobStatusFilter, 18)
        ]);

        if (cancelled) {
          return;
        }

        setMediaAssets(fetchedMedia);
        setIdeas(fetchedIdeas);
        setPlatforms(fetchedPlatforms);
        setReadinessPlan(fetchedPlan);
        setPublishJobs(fetchedJobs);
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(error instanceof Error ? error.message : "failed to load workbench data");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [jobStatusFilter, mediaKindFilter, refreshToken]);

  const activeMedia = useMemo(
    () => mediaAssets.find((asset) => asset.id === activeMediaId),
    [activeMediaId, mediaAssets]
  );
  const activeIdea = useMemo(() => ideas.find((idea) => idea.id === activeIdeaId), [activeIdeaId, ideas]);
  const coverAssets = useMemo(
    () => mediaAssets.filter((asset) => asset.kind === "image"),
    [mediaAssets]
  );
  const selectedCoverAsset = useMemo(
    () => coverAssets.find((asset) => asset.id === selectedCoverAssetId),
    [coverAssets, selectedCoverAssetId]
  );
  const mode = dispatchMode;

  useEffect(() => {
    if (activeMedia?.kind === "video") {
      setDispatchMode("video");
      return;
    }

    if (activeMedia?.kind === "image") {
      setDispatchMode("text_image");
    }
  }, [activeMedia]);

  useEffect(() => {
    if (mode !== "video") {
      setSelectedCoverAssetId("");
    }
  }, [mode]);

  const availablePlans = useMemo(
    () => readinessPlan.filter((plan) => plan.mode === mode),
    [mode, readinessPlan]
  );

  const previewPayload = useMemo<DraftPayload | undefined>(() => {
    if (activeMedia && activeMedia.kind !== "video" && activeMedia.kind !== "image") {
      return undefined;
    }

    if (mode === "video" && activeMedia?.kind !== "video") {
      return undefined;
    }

    if (mode === "text_image" && activeMedia?.kind === "video") {
      return undefined;
    }

    const draftMedia =
      activeMedia &&
      (activeMedia.kind === "video" || activeMedia.kind === "image") &&
      (mode === "video" ? activeMedia.kind === "video" : activeMedia.kind === "image")
        ? [
            {
              kind: activeMedia.kind,
              localPath: activeMedia.storedPath,
              coverImagePath: mode === "video" ? selectedCoverAsset?.storedPath : undefined,
              mimeType: activeMedia.mimeType,
              durationSec: activeMedia.durationSec
            }
          ]
        : [];
    const tags = normalizeTags(composer.tagsText);
    const selectedPlanRecords = availablePlans.filter((plan) => composer.selectedPlatforms.includes(plan.platform));
    if (selectedPlanRecords.length === 0) {
      return undefined;
    }

    const payload: DraftPayload = {
      approvalPolicy: composer.approvalPolicy,
      media: draftMedia,
      operatorNote: composer.operatorNote.trim() || undefined,
      tags,
      targets: selectedPlanRecords.map((plan) => ({
        accountId: plan.recommendedAccountId,
        mode,
        platform: plan.platform
      })),
      text: composer.text.trim(),
      title: composer.title.trim() || undefined
    };

    if (selectedPlanRecords.some((plan) => plan.platform === "bilibili") && mode === "video") {
      payload.platformOptions = {
        bilibili: {
          copyright: Number(composer.bilibiliCopyright) as 1 | 2,
          dynamic: composer.bilibiliDynamic.trim() || undefined,
          nativeScheduledFor: composer.bilibiliNativeScheduledFor || undefined,
          source: composer.bilibiliSource.trim() || undefined,
          subtitleLan: composer.bilibiliSubtitleLan.trim() || undefined,
          subtitleOpen: composer.bilibiliSubtitleOpen,
          tid: Number.isFinite(Number(composer.bilibiliTid)) ? Number(composer.bilibiliTid) : undefined
        }
      };
    }

    return payload;
  }, [activeMedia, availablePlans, composer, mode, selectedCoverAsset]);

  const previewSignature = previewPayload ? JSON.stringify(previewPayload) : undefined;
  const previewIsFresh = Boolean(previewState && previewSignature && previewState.payloadSignature === previewSignature);
  const filteredPublishJobs = useMemo(() => {
    const normalizedSearch = jobSearch.trim().toLowerCase();
    return publishJobs.filter((overview) => {
      if (jobPlatformFilter !== "all" && !overview.draft.targetPlatforms.includes(jobPlatformFilter)) {
        return false;
      }

      if (!normalizedSearch) {
        return true;
      }

      const haystacks = [
        overview.job.id,
        overview.draft.title ?? "",
        overview.draft.textPreview,
        overview.receipt?.primaryUrl ?? "",
        overview.job.lastError ?? "",
        ...overview.draft.targetPlatforms
      ];

      return haystacks.some((value) => value.toLowerCase().includes(normalizedSearch));
    });
  }, [jobPlatformFilter, jobSearch, publishJobs]);

  async function refreshWorkbench(message?: string) {
    setRefreshToken((value) => value + 1);
    if (message) {
      setSuccessMessage(message);
    }
  }

  async function handleUploadSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!uploadFile) {
      setErrorMessage("select a media file first");
      return;
    }

    setErrorMessage(undefined);
    setSuccessMessage(undefined);
    setUploadProgress(0);

    try {
      const asset = await uploadMedia(uploadFile, uploadKind, setUploadProgress);
      setActiveMediaId(asset.id);
      setUploadFile(null);
      setPreviewState(undefined);
      await refreshWorkbench(`uploaded ${asset.originalFilename}`);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "upload failed");
    } finally {
      setUploadProgress(undefined);
    }
  }

  async function handleIdeaSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(undefined);
    setSuccessMessage(undefined);

    try {
      const idea = await createIdea({
        linkedMediaAssetIds: ideaForm.linkSelectedMedia && activeMedia ? [activeMedia.id] : [],
        source: ideaForm.source,
        sourceDate: ideaForm.sourceDate,
        tags: normalizeTags(ideaForm.tagsText),
        text: ideaForm.text,
        title: ideaForm.title.trim() || undefined
      });
      setActiveIdeaId(idea.id);
      setIdeaForm((current) => ({
        ...current,
        tagsText: "",
        text: "",
        title: ""
      }));
      await refreshWorkbench(`saved idea for ${idea.sourceDate}`);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "failed to save idea");
    }
  }

  function applyIdeaToComposer(idea: IdeaEntryRecord) {
    setActiveIdeaId(idea.id);
    setComposer((current) => ({
      ...current,
      tagsText: idea.tags.join(", "),
      text: idea.text,
      title: idea.title ?? ""
    }));
    setPreviewState(undefined);
    setPublishReceipt(undefined);
    setSuccessMessage(`applied idea ${idea.id} to compose`);
  }

  function togglePlatform(platform: PlatformId) {
    setComposer((current) => {
      const exists = current.selectedPlatforms.includes(platform);
      return {
        ...current,
        selectedPlatforms: exists
          ? current.selectedPlatforms.filter((candidate) => candidate !== platform)
          : [...current.selectedPlatforms, platform]
      };
    });
    setPreviewState(undefined);
    setPublishReceipt(undefined);
  }

  async function handleRunPreview() {
    if (!previewPayload || !previewSignature) {
      setErrorMessage("select at least one ready platform and complete the compose fields");
      return;
    }

    setPreviewRunning(true);
    setErrorMessage(undefined);
    setSuccessMessage(undefined);
    setPublishReceipt(undefined);

    try {
      const { draftId } = await createDraft(previewPayload);
      const validation = await validateDraft(draftId);
      setPreviewState({
        draftId,
        payloadSignature: previewSignature,
        payloadSnapshot: previewPayload,
        validation
      });
      setSuccessMessage(validation.ok ? `validated draft ${draftId}` : `draft ${draftId} needs fixes`);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "preview failed");
    } finally {
      setPreviewRunning(false);
    }
  }

  async function handlePublishNow() {
    if (!previewState || !previewIsFresh || !previewState.validation.ok) {
      setErrorMessage("run preview again before publishing");
      return;
    }

    setPublishRunning(true);
    setErrorMessage(undefined);
    setSuccessMessage(undefined);

    try {
      const receipt = await publishDraft(previewState.draftId);
      setPublishReceipt(receipt);
      setSuccessMessage(`publish job ${receipt.jobId} submitted with status ${receipt.status}`);
      await refreshWorkbench();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "publish failed");
    } finally {
      setPublishRunning(false);
    }
  }

  return (
    <div className="workbench-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Operator Workbench</p>
          <h1>Agent Social Publisher</h1>
          <p className="subtitle">
            Upload heavyweight media, capture daily ideas, preview dispatch parameters, then publish from one
            surface.
          </p>
        </div>
        <div className="topbar-stats">
          <div className="metric-block">
            <span>Media</span>
            <strong>{mediaAssets.length}</strong>
          </div>
          <div className="metric-block">
            <span>Ideas</span>
            <strong>{ideas.length}</strong>
          </div>
          <div className="metric-block">
            <span>Ready Modes</span>
            <strong>{platforms.reduce((total, item) => total + item.readyModes.length, 0)}</strong>
          </div>
        </div>
      </header>

      {errorMessage ? <div className="banner error">{errorMessage}</div> : null}
      {successMessage ? <div className="banner success">{successMessage}</div> : null}

      <main className="workbench-grid">
        <section className="panel source-panel">
          <div className="panel-header">
            <div>
              <p className="panel-kicker">Intake</p>
              <h2>Assets + Ideas</h2>
            </div>
            <button className="ghost-button" onClick={() => void refreshWorkbench()}>
              Refresh
            </button>
          </div>

          <form className="stack-form" onSubmit={handleUploadSubmit}>
            <div className="field-group">
              <label htmlFor="uploadFile">Large media upload</label>
              <input
                id="uploadFile"
                type="file"
                onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)}
              />
            </div>
            <div className="field-row">
              <div className="field-group">
                <label htmlFor="uploadKind">Kind</label>
                <select
                  id="uploadKind"
                  value={uploadKind}
                  onChange={(event) => setUploadKind(event.target.value as MediaAssetKind)}
                >
                  <option value="video">Video</option>
                  <option value="image">Image</option>
                  <option value="audio">Audio</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="field-group">
                <label>Progress</label>
                <div className="progress-card">
                  <strong>{uploadProgress ?? 0}%</strong>
                  <span>{uploadFile ? uploadFile.name : "waiting for file"}</span>
                </div>
              </div>
            </div>
            <button className="primary-button" type="submit">
              Upload to runtime store
            </button>
          </form>

          <form className="stack-form accent-form" onSubmit={handleIdeaSubmit}>
            <div className="field-row">
              <div className="field-group">
                <label htmlFor="ideaDate">Idea date</label>
                <input
                  id="ideaDate"
                  type="date"
                  value={ideaForm.sourceDate}
                  onChange={(event) =>
                    setIdeaForm((current) => ({
                      ...current,
                      sourceDate: event.target.value
                    }))
                  }
                />
              </div>
              <div className="field-group">
                <label htmlFor="ideaSource">Source</label>
                <select
                  id="ideaSource"
                  value={ideaForm.source}
                  onChange={(event) =>
                    setIdeaForm((current) => ({
                      ...current,
                      source: event.target.value as IdeaEntrySource
                    }))
                  }
                >
                  <option value="manual">Manual</option>
                  <option value="telegram">Telegram</option>
                  <option value="agent">Agent</option>
                </select>
              </div>
            </div>
            <div className="field-group">
              <label htmlFor="ideaTitle">Idea title</label>
              <input
                id="ideaTitle"
                type="text"
                value={ideaForm.title}
                onChange={(event) =>
                  setIdeaForm((current) => ({
                    ...current,
                    title: event.target.value
                  }))
                }
                placeholder="Optional hook for this day"
              />
            </div>
            <div className="field-group">
              <label htmlFor="ideaText">Idea body</label>
              <textarea
                id="ideaText"
                rows={5}
                value={ideaForm.text}
                onChange={(event) =>
                  setIdeaForm((current) => ({
                    ...current,
                    text: event.target.value
                  }))
                }
                placeholder="What should be published later?"
              />
            </div>
            <div className="field-group">
              <label htmlFor="ideaTags">Tags</label>
              <input
                id="ideaTags"
                type="text"
                value={ideaForm.tagsText}
                onChange={(event) =>
                  setIdeaForm((current) => ({
                    ...current,
                    tagsText: event.target.value
                  }))
                }
                placeholder="comma, separated, tags"
              />
            </div>
            <label className="toggle-row">
              <input
                checked={ideaForm.linkSelectedMedia}
                type="checkbox"
                onChange={(event) =>
                  setIdeaForm((current) => ({
                    ...current,
                    linkSelectedMedia: event.target.checked
                  }))
                }
              />
              <span>Link the currently active media asset</span>
            </label>
            <button className="secondary-button" type="submit">
              Save idea entry
            </button>
          </form>
        </section>

        <section className="panel library-panel">
          <div className="panel-header">
            <div>
              <p className="panel-kicker">Library</p>
              <h2>Media + daily ideas</h2>
            </div>
            <div className="inline-filter">
              <label htmlFor="mediaFilter">Filter</label>
              <select
                id="mediaFilter"
                value={mediaKindFilter}
                onChange={(event) => setMediaKindFilter(event.target.value as MediaAssetKind | "all")}
              >
                <option value="all">All assets</option>
                <option value="video">Video</option>
                <option value="image">Image</option>
                <option value="audio">Audio</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          {loading ? <div className="empty-state">Loading workbench data...</div> : null}

          <div className="library-columns">
            <div className="subpanel">
              <div className="subpanel-header">
                <h3>Media assets</h3>
                <span>{mediaAssets.length}</span>
              </div>
              <div className="record-list">
                {mediaAssets.map((asset) => (
                  <button
                    key={asset.id}
                    className={`record-card ${asset.id === activeMediaId ? "active" : ""}`}
                    onClick={() => {
                      setActiveMediaId(asset.id);
                      setPreviewState(undefined);
                      setPublishReceipt(undefined);
                    }}
                  >
                    <div className="record-topline">
                      <span className="chip neutral">{asset.kind}</span>
                      <span>{formatBytes(asset.sizeBytes)}</span>
                    </div>
                    <strong>{asset.originalFilename}</strong>
                    <div className="record-meta">
                      <span>{formatDuration(asset.durationSec)}</span>
                      <span>{asset.width && asset.height ? `${asset.width}x${asset.height}` : asset.mimeType}</span>
                    </div>
                    <code>{asset.id}</code>
                  </button>
                ))}
                {mediaAssets.length === 0 ? <div className="empty-state">No assets yet.</div> : null}
              </div>
            </div>

            <div className="subpanel">
              <div className="subpanel-header">
                <h3>Idea entries</h3>
                <span>{ideas.length}</span>
              </div>
              <div className="record-list">
                {ideas.map((idea) => (
                  <div key={idea.id} className={`record-card static ${idea.id === activeIdeaId ? "active" : ""}`}>
                    <div className="record-topline">
                      <span className="chip outline">{idea.source}</span>
                      <span>{idea.sourceDate}</span>
                    </div>
                    <strong>{idea.title || idea.text.slice(0, 48) || "Untitled idea"}</strong>
                    <p>{idea.text.slice(0, 120)}</p>
                    <div className="record-meta">
                      <span>{idea.tags.length} tags</span>
                      <span>{idea.linkedMediaAssetIds.length} linked assets</span>
                    </div>
                    <div className="card-actions">
                      <button
                        className="ghost-button small"
                        onClick={() => {
                          setActiveIdeaId(idea.id);
                          setSuccessMessage(`inspecting idea ${idea.id}`);
                        }}
                      >
                        Inspect
                      </button>
                      <button className="ghost-button small strong" onClick={() => applyIdeaToComposer(idea)}>
                        Apply to compose
                      </button>
                    </div>
                  </div>
                ))}
                {ideas.length === 0 ? <div className="empty-state">No idea entries yet.</div> : null}
              </div>
            </div>
          </div>
        </section>

        <section className="panel compose-panel">
          <div className="panel-header">
            <div>
              <p className="panel-kicker">Dispatch</p>
              <h2>Preview before sending</h2>
            </div>
            <span className={`chip ${mode === "video" ? "accent" : "neutral"}`}>{mode}</span>
          </div>

          <div className="selection-strip">
            <div className="selection-card">
              <span>Active media</span>
              <strong>{activeMedia ? activeMedia.originalFilename : "None selected"}</strong>
            </div>
            <div className="selection-card">
              <span>Active idea</span>
              <strong>{activeIdea ? activeIdea.title || activeIdea.id : "None selected"}</strong>
            </div>
          </div>

          {mode === "video" ? (
            <div className="selection-strip">
              <div className="selection-card">
                <span>Video asset</span>
                <strong>{activeMedia?.kind === "video" ? activeMedia.originalFilename : "Select a video asset first"}</strong>
              </div>
              <div className="selection-card">
                <span>Cover image</span>
                <strong>{selectedCoverAsset ? selectedCoverAsset.originalFilename : "No cover selected yet"}</strong>
              </div>
            </div>
          ) : null}

          <div className="mode-switch-card">
            <div className="subpanel-header">
              <h3>Dispatch mode</h3>
              <span>{mode === "video" ? "video platforms unlocked" : "text-image platforms unlocked"}</span>
            </div>
            <div className="mode-switch-row">
              <button
                className={`mode-button ${mode === "text_image" ? "active" : ""}`}
                onClick={() => {
                  setDispatchMode("text_image");
                  setPreviewState(undefined);
                }}
                type="button"
              >
                Text + Image
              </button>
              <button
                className={`mode-button ${mode === "video" ? "active" : ""}`}
                onClick={() => {
                  setDispatchMode("video");
                  setPreviewState(undefined);
                }}
                type="button"
              >
                Video
              </button>
            </div>
            <p className="mode-hint">
              {mode === "video"
                ? "Bilibili, TikTok and other video targets only appear in video mode. Select a video asset to make preview and publish valid."
                : "Current dispatch is in text-image mode. Video-only platforms such as Bilibili stay hidden until you switch modes or select a video asset."}
            </p>
          </div>

          <div className="field-group">
            <label htmlFor="composeTitle">Title</label>
            <input
              id="composeTitle"
              type="text"
              value={composer.title}
              onChange={(event) => {
                setComposer((current) => ({ ...current, title: event.target.value }));
                setPreviewState(undefined);
              }}
              placeholder="Headline or video title"
            />
          </div>
          <div className="field-group">
            <label htmlFor="composeText">Body</label>
            <textarea
              id="composeText"
              rows={6}
              value={composer.text}
              onChange={(event) => {
                setComposer((current) => ({ ...current, text: event.target.value }));
                setPreviewState(undefined);
              }}
              placeholder="Text, script, or caption base"
            />
          </div>
          <div className="field-group">
            <label htmlFor="composeTags">Tags</label>
            <input
              id="composeTags"
              type="text"
              value={composer.tagsText}
              onChange={(event) => {
                setComposer((current) => ({ ...current, tagsText: event.target.value }));
                setPreviewState(undefined);
              }}
              placeholder="comma, separated, tags"
            />
          </div>
          <div className="field-row">
            <div className="field-group">
              <label htmlFor="approvalPolicy">Approval policy</label>
              <select
                id="approvalPolicy"
                value={composer.approvalPolicy}
                onChange={(event) => {
                  setComposer((current) => ({
                    ...current,
                    approvalPolicy: event.target.value as ApprovalPolicy
                  }));
                  setPreviewState(undefined);
                }}
              >
                <option value="manual">Manual</option>
                <option value="auto">Auto</option>
              </select>
            </div>
            <div className="field-group">
              <label htmlFor="operatorNote">Operator note</label>
              <input
                id="operatorNote"
                type="text"
                value={composer.operatorNote}
                onChange={(event) => {
                  setComposer((current) => ({
                    ...current,
                    operatorNote: event.target.value
                  }));
                  setPreviewState(undefined);
                }}
                placeholder="Why this dispatch exists"
              />
            </div>
          </div>

          <div className="platform-matrix">
            {availablePlans.map((plan) => {
              const selectable = plan.currentState === "ready";
              const selected = composer.selectedPlatforms.includes(plan.platform);
              return (
                <label
                  key={`${plan.platform}:${plan.mode}`}
                  className={`platform-card ${selected ? "selected" : ""} ${selectable ? "" : "disabled"}`}
                >
                  <input
                    checked={selected}
                    disabled={!selectable}
                    type="checkbox"
                    onChange={() => togglePlatform(plan.platform)}
                  />
                  <div>
                    <div className="platform-heading">
                      <strong>{platformLabel(plan.platform)}</strong>
                      <span className={`chip ${plan.currentState}`}>{plan.currentState}</span>
                    </div>
                    <p>{plan.actionSummary}</p>
                    <code>{plan.recommendedAccountId ?? "no account"}</code>
                  </div>
                </label>
              );
            })}
          </div>

          {availablePlans.length === 0 ? (
            <div className="empty-state">
              No platform plan for this mode yet. Switch the dispatch mode or finish platform readiness first.
            </div>
          ) : null}

            {mode === "video" && activeMedia?.kind !== "video" ? (
            <div className="banner error">
              Video mode is active, but no video asset is selected yet. This is why preview and publish stay disabled.
            </div>
          ) : null}

          {mode === "text_image" && activeMedia?.kind === "video" ? (
            <div className="banner error">
              A video asset is currently selected, so text-image dispatch cannot be previewed. Switch to video mode or choose an image/no media.
            </div>
          ) : null}

          {mode === "video" ? (
            <div className="platform-options-block">
              <div className="subpanel-header">
                <h3>Video cover</h3>
                <span>{coverAssets.length} image assets available</span>
              </div>
              <div className="field-group">
                <label htmlFor="coverAsset">Cover image asset</label>
                <select
                  id="coverAsset"
                  value={selectedCoverAssetId}
                  onChange={(event) => {
                    setSelectedCoverAssetId(event.target.value);
                    setPreviewState(undefined);
                  }}
                >
                  <option value="">No cover selected</option>
                  {coverAssets.map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.originalFilename}
                    </option>
                  ))}
                </select>
              </div>
              <p className="mode-hint">
                For Bilibili video, selecting a real image cover here is the practical path. The current draft preview
                will carry it as `media[0].coverImagePath`.
              </p>
            </div>
          ) : null}

          {mode === "video" &&
          composer.selectedPlatforms.includes("bilibili") &&
          !selectedCoverAsset &&
          activeMedia?.kind === "video" ? (
            <div className="banner error">
              Bilibili is selected, but no cover image asset is attached yet. Add an image cover before publishing for a
              more reliable video submission.
            </div>
          ) : null}

          {composer.selectedPlatforms.includes("bilibili") && mode === "video" ? (
            <div className="platform-options-block">
              <div className="subpanel-header">
                <h3>Bilibili API options</h3>
                <span>platformOptions.bilibili</span>
              </div>
              <div className="field-row triple">
                <div className="field-group">
                  <label htmlFor="biliTid">tid</label>
                  <input
                    id="biliTid"
                    type="number"
                    value={composer.bilibiliTid}
                    onChange={(event) =>
                      setComposer((current) => ({ ...current, bilibiliTid: event.target.value }))
                    }
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="biliCopyright">copyright</label>
                  <select
                    id="biliCopyright"
                    value={composer.bilibiliCopyright}
                    onChange={(event) =>
                      setComposer((current) => ({
                        ...current,
                        bilibiliCopyright: event.target.value as "1" | "2"
                      }))
                    }
                  >
                    <option value="1">1 - self-made</option>
                    <option value="2">2 - reprint</option>
                  </select>
                </div>
                <div className="field-group">
                  <label htmlFor="biliSubtitleOpen">subtitleOpen</label>
                  <label className="toggle-row compact">
                    <input
                      id="biliSubtitleOpen"
                      checked={composer.bilibiliSubtitleOpen}
                      type="checkbox"
                      onChange={(event) =>
                        setComposer((current) => ({
                          ...current,
                          bilibiliSubtitleOpen: event.target.checked
                        }))
                      }
                    />
                    <span>Enable subtitle switch</span>
                  </label>
                </div>
              </div>
              <div className="field-row">
                <div className="field-group">
                  <label htmlFor="biliSource">source</label>
                  <input
                    id="biliSource"
                    type="text"
                    value={composer.bilibiliSource}
                    onChange={(event) =>
                      setComposer((current) => ({ ...current, bilibiliSource: event.target.value }))
                    }
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="biliSubtitleLan">subtitleLan</label>
                  <input
                    id="biliSubtitleLan"
                    type="text"
                    value={composer.bilibiliSubtitleLan}
                    onChange={(event) =>
                      setComposer((current) => ({ ...current, bilibiliSubtitleLan: event.target.value }))
                    }
                    placeholder="zh-CN"
                  />
                </div>
              </div>
              <div className="field-group">
                <label htmlFor="biliDynamic">dynamic</label>
                <textarea
                  id="biliDynamic"
                  rows={3}
                  value={composer.bilibiliDynamic}
                  onChange={(event) =>
                    setComposer((current) => ({ ...current, bilibiliDynamic: event.target.value }))
                  }
                  placeholder="Bilibili dynamic text"
                />
              </div>
              <div className="field-group">
                <label htmlFor="biliNativeScheduledFor">nativeScheduledFor</label>
                <input
                  id="biliNativeScheduledFor"
                  type="datetime-local"
                  value={composer.bilibiliNativeScheduledFor}
                  onChange={(event) =>
                    setComposer((current) => ({
                      ...current,
                      bilibiliNativeScheduledFor: event.target.value
                    }))
                  }
                />
              </div>
            </div>
          ) : null}

          <div className="action-row">
            <button className="secondary-button" disabled={previewRunning} onClick={() => void handleRunPreview()}>
              {previewRunning ? "Running preview..." : "Create server draft preview"}
            </button>
            <button
              className="primary-button"
              disabled={!previewIsFresh || !previewState?.validation.ok || publishRunning}
              onClick={() => void handlePublishNow()}
            >
              {publishRunning ? "Publishing..." : "Publish now"}
            </button>
          </div>

          <div className="preview-grid">
            <div className="preview-card">
              <div className="subpanel-header">
                <h3>Dispatch payload</h3>
                <span>{previewPayload ? "live" : "incomplete"}</span>
              </div>
              <pre>{JSON.stringify(previewPayload, null, 2)}</pre>
            </div>
            <div className="preview-card">
              <div className="subpanel-header">
                <h3>Validation + receipt</h3>
                <span>{previewState?.validation.ok ? "ok" : "pending"}</span>
              </div>
              <pre>
                {JSON.stringify(
                  {
                    previewFresh: previewIsFresh,
                    publishReceipt,
                    validation: previewState?.validation
                  },
                  null,
                  2
                )}
              </pre>
            </div>
          </div>
        </section>

        <section className="panel history-panel">
          <div className="panel-header">
            <div>
              <p className="panel-kicker">History</p>
              <h2>Published records + queue history</h2>
            </div>
          </div>

          <div className="history-toolbar">
            <div className="inline-filter">
              <label htmlFor="jobStatusFilter">Status</label>
              <select
                id="jobStatusFilter"
                value={jobStatusFilter}
                onChange={(event) => setJobStatusFilter(event.target.value as PublishJobStatus | "all")}
              >
                <option value="all">All jobs</option>
                <option value="published">Published</option>
                <option value="queued">Queued</option>
                <option value="failed">Failed</option>
                <option value="partial_failure">Partial failure</option>
                <option value="awaiting_approval">Awaiting approval</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div className="inline-filter">
              <label htmlFor="jobPlatformFilter">Platform</label>
              <select
                id="jobPlatformFilter"
                value={jobPlatformFilter}
                onChange={(event) => setJobPlatformFilter(event.target.value as PlatformId | "all")}
              >
                <option value="all">All platforms</option>
                <option value="x">X</option>
                <option value="bilibili">Bilibili</option>
                <option value="tiktok">TikTok</option>
                <option value="douyin">Douyin</option>
                <option value="xiaohongshu">Xiaohongshu</option>
                <option value="weibo">Weibo</option>
                <option value="baijiahao">Baijiahao</option>
                <option value="wechat_official_account">WeChat OA</option>
                <option value="wechat_channels">WeChat Channels</option>
                <option value="xueqiu">Xueqiu</option>
              </select>
            </div>
            <div className="field-group history-search">
              <label htmlFor="jobSearch">Search</label>
              <input
                id="jobSearch"
                type="text"
                value={jobSearch}
                onChange={(event) => setJobSearch(event.target.value)}
                placeholder="job id, title, platform, error"
              />
            </div>
          </div>

          <div className="history-grid">
            {filteredPublishJobs.map((overview) => (
              <article key={overview.job.id} className="history-card">
                <div className="record-topline">
                  <span className={`chip ${overview.job.status}`}>{overview.job.status}</span>
                  <span>{formatDateTime(overview.job.createdAt)}</span>
                </div>
                <strong>{overview.draft.title || overview.draft.textPreview || overview.job.id}</strong>
                <p>{overview.draft.textPreview || "No preview text"}</p>
                <div className="history-tags">
                  {overview.draft.targetPlatforms.map((platform) => (
                    <span key={`${overview.job.id}:${platform}`} className="chip outline">
                      {platformLabel(platform)}
                    </span>
                  ))}
                </div>
                <div className="history-meta">
                  <span>Mode: {overview.draft.targetModes.join(", ") || "--"}</span>
                  <span>Approval: {overview.draft.approvalPolicy}</span>
                  <span>Attempts: {overview.job.attemptCount}</span>
                </div>
                <div className="history-meta">
                  <span>Receipt: {overview.receipt?.status ?? "--"}</span>
                  <span>Published: {overview.receipt?.publishedCount ?? 0}</span>
                  <span>Failed: {overview.receipt?.failedCount ?? 0}</span>
                </div>
                {overview.receipt ? (
                  <div className="history-results">
                    <div className="history-results-header">Result snapshot</div>
                    <div className="history-results-row">
                      <span>Primary URL</span>
                      <strong>{overview.receipt.primaryUrl ? "available" : "missing"}</strong>
                    </div>
                    <div className="history-results-row">
                      <span>Queued / skipped</span>
                      <strong>
                        {overview.receipt.queuedCount} / {overview.receipt.skippedCount}
                      </strong>
                    </div>
                  </div>
                ) : null}
                {overview.receipt?.primaryUrl ? (
                  <a className="history-link" href={overview.receipt.primaryUrl} rel="noreferrer" target="_blank">
                    Open published URL
                  </a>
                ) : null}
                {overview.job.lastError ? <div className="history-error">{overview.job.lastError}</div> : null}
                <div className="history-footer">
                  <code>{overview.job.id}</code>
                  <span>{overview.nextAction ?? (overview.receipt ? "inspect_receipt" : "none")}</span>
                </div>
              </article>
            ))}
            {filteredPublishJobs.length === 0 ? (
              <div className="empty-state">No publish history for this filter yet.</div>
            ) : null}
          </div>
        </section>
      </main>
    </div>
  );
}
