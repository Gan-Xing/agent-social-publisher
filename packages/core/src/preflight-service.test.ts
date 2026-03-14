import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { PreflightService } from "./preflight-service.js";
import { SqlitePublishingService } from "./sqlite-publishing-service.js";
import { AccountInventoryService } from "./account-inventory-service.js";

function createVideoDraftPayload() {
  return {
    approvalPolicy: "auto" as const,
    media: [
      {
        kind: "video" as const,
        localPath: "/tmp/tiktok-proof.mp4",
        mimeType: "video/mp4"
      }
    ],
    tags: ["preflight"],
    targets: [
      {
        accountId: "main",
        mode: "video" as const,
        platform: "tiktok" as const
      }
    ],
    text: "preflight queue probe",
    title: "Preflight Queue Probe"
  };
}

test("PreflightService summarizes runtime readiness, queue pressure, and active login sessions", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "agent-social-publisher-preflight-"));

  try {
    mkdirSync(path.join(root, "runtime", "browsers", "profiles", "tiktok", "tiktok-main"), { recursive: true });
    mkdirSync(path.join(root, "runtime", "browser-login", "tiktok", "tiktok-main", "pids"), {
      recursive: true
    });
    writeFileSync(
      path.join(root, "runtime", "browser-login", "tiktok", "tiktok-main", "status.env"),
      [
        "STATUS_PLATFORM=tiktok",
        "STATUS_PROFILE_ID=tiktok-main",
        "STATUS_DISPLAY=:99",
        "STATUS_NOVNC_URL=http://127.0.0.1:6101/vnc.html",
        "STATUS_ENTRY_URL=https://www.tiktok.com/tiktokstudio/upload?from=upload"
      ].join("\n")
    );
    writeFileSync(
      path.join(root, "runtime", "browser-login", "tiktok", "tiktok-main", "pids", "websockify.pid"),
      `${process.pid}\n`
    );

    const publishService = new SqlitePublishingService({ cwd: root });
    const draft = publishService.createDraft(createVideoDraftPayload());
    await publishService.schedulePublish(draft.id);

    const failedPublishService = new SqlitePublishingService({
      cwd: root,
      publishExecutor: {
        async publishDraft() {
          return {
            results: [
              {
                error: "connector timeout",
                platform: "x" as const,
                status: "failed" as const
              }
            ],
            status: "failed" as const
          };
        }
      }
    });
    const failedDraft = failedPublishService.createDraft({
      approvalPolicy: "auto" as const,
      media: [
        {
          kind: "image" as const,
          localPath: "/tmp/x-proof.png",
          mimeType: "image/png"
        }
      ],
      tags: ["preflight"],
      targets: [
        {
          accountId: "main",
          mode: "text_image" as const,
          platform: "x" as const
        }
      ],
      text: "preflight failed job probe",
      title: "Preflight Failed Probe"
    });
    await failedPublishService.publishNow(failedDraft.id);

    const inventory = new AccountInventoryService({ cwd: root });
    await inventory.recordEvidence({
      accountId: "main",
      evidenceType: "login_verified",
      mode: "video",
      observedAt: "2026-03-13T18:30:00.000Z",
      platform: "tiktok"
    });

    const service = new PreflightService({
      cwd: root,
      env: {
        ...process.env,
        ASP_BROWSER_EXECUTABLE_PATH: process.execPath,
        ASP_NOVNC_LOCAL_URL: "http://127.0.0.1:6080/vnc_lite.html?autoconnect=1&resize=remote&path=websockify",
        ASP_VNC_DISPLAY: ":1"
      },
      runCommand(command, args) {
        if (command !== "systemctl") {
          return { status: 1, stderr: "unsupported", stdout: "" };
        }

        const commandLine = args.join(" ");
        if (commandLine === "--user --version") {
          return { status: 0, stderr: "", stdout: "systemd 255" };
        }

        if (commandLine === "--user is-enabled com.ganxing.agent-social-publisher-worker.timer") {
          return { status: 0, stderr: "", stdout: "enabled" };
        }

        if (commandLine === "--user is-active com.ganxing.agent-social-publisher-worker.timer") {
          return { status: 1, stderr: "", stdout: "inactive" };
        }

        if (commandLine === "--user is-enabled com.ganxing.agent-social-publisher-worker.service") {
          return { status: 1, stderr: "", stdout: "disabled" };
        }

        if (commandLine === "--user is-active com.ganxing.agent-social-publisher-worker.service") {
          return { status: 1, stderr: "", stdout: "inactive" };
        }

        if (commandLine === "--user is-enabled com.ganxing.agent-social-publisher-vnc.service") {
          return { status: 0, stderr: "", stdout: "enabled" };
        }

        if (commandLine === "--user is-active com.ganxing.agent-social-publisher-vnc.service") {
          return { status: 0, stderr: "", stdout: "active" };
        }

        if (commandLine === "--user is-enabled com.ganxing.agent-social-publisher-novnc.service") {
          return { status: 0, stderr: "", stdout: "enabled" };
        }

        if (commandLine === "--user is-active com.ganxing.agent-social-publisher-novnc.service") {
          return { status: 0, stderr: "", stdout: "active" };
        }

        return { status: 1, stderr: "unexpected command", stdout: "" };
      }
    });

    const report = await service.run();
    const desktopBrowserCheck = report.checks.find((check) => check.key === "desktop-browser");
    const desktopSurfaceCheck = report.checks.find((check) => check.key === "desktop-surface");
    const failedJobsCheck = report.checks.find((check) => check.key === "failed-jobs");
    const workerCheck = report.checks.find((check) => check.key === "worker-timer");
    const readinessCheck = report.checks.find((check) => check.key === "readiness-evidence");

    assert.equal(report.desktop.browserExecutableExists, true);
    assert.equal(report.desktop.vncServiceActive, true);
    assert.equal(report.desktop.novncServiceActive, true);
    assert.equal(report.queue.totalCount, 2);
    assert.equal(report.queue.queuedCount, 1);
    assert.equal(report.queue.dueQueuedCount, 1);
    assert.equal(report.queue.failedCount, 1);
    assert.equal(report.recentFailedJobs.length, 1);
    assert.equal(report.recentFailedJobs[0]?.canRetry, true);
    assert.equal(report.worker.timerInstalled, true);
    assert.equal(report.worker.timerActive, false);
    assert.equal(report.activeLoginSessions.length, 1);
    assert.equal(report.activeLoginSessions[0]?.state, "active");
    assert.equal(report.summary.accountStatusCounts.authenticated, 1);
    assert.equal(report.summary.platformSupportStateCounts.authenticated, 1);
    assert.equal(desktopBrowserCheck?.status, "ok");
    assert.equal(desktopSurfaceCheck?.status, "ok");
    assert.equal(failedJobsCheck?.status, "warn");
    assert.equal(workerCheck?.status, "error");
    assert.equal(readinessCheck?.status, "warn");
    assert.match(report.nextActions.join("\n"), /Enable the worker timer/);
    assert.match(report.nextActions.join("\n"), /Review retryable failed jobs/);
    assert.match(report.nextActions.join("\n"), /Run a deliberate live-proof publish/);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});
