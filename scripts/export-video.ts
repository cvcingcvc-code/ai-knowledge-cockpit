/**
 * Deterministic 60fps 1080x1350 (4:5) video exporter for AI Knowledge Cockpit.
 *
 * Usage:
 *   npm run export:video -- --run 1 --seconds 15 --fps 60 --out data-dev/exports/run-1.mp4
 *
 * Rules:
 *   - All browser binaries must live on non-C drive via PLAYWRIGHT_BROWSERS_PATH.
 *   - Renders real recorded events from SQLite only; never injects fake numbers.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { chromium } from "playwright";

function parseArg(name: string, fallback: string): string {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return fallback;
}

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

async function waitForServer(url: string, timeoutMs = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* waiting */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for Next server at ${url}`);
}

async function main() {
  const runId = Number(parseArg("run", "1"));
  const seconds = Math.max(2, Number(parseArg("seconds", "15")));
  const fps = Math.max(15, Number(parseArg("fps", "60")));
  const watermark = parseArg("watermark", "@kiYuanly");
  const port = Number(parseArg("port", "3099"));
  const keepFrames = hasFlag("keep-frames");
  const dataDir = process.env.AI_LAB_DATA_DIR || path.join(process.cwd(), "data");
  const outPath = path.resolve(
    parseArg("out", path.join(dataDir, "exports", `run-${runId}.mp4`))
  );
  const framesDir = path.join(path.dirname(outPath), `frames-run-${runId}`);
  const ffmpegBin = process.env.FFMPEG_PATH || "ffmpeg";
  const ffprobeBin = process.env.FFPROBE_PATH || "ffprobe";

  if (!Number.isInteger(runId) || runId <= 0) {
    throw new Error("请提供有效的 --run <id>");
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.rmSync(framesDir, { recursive: true, force: true });
  fs.mkdirSync(framesDir, { recursive: true });

  const totalFrames = Math.round(seconds * fps);
  console.log(
    `[export-video] run=#${runId} | 1080x1350 @ ${fps}fps x ${seconds}s = ${totalFrames} frames -> ${outPath}`
  );

  // Start isolated Next production server
  const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  const serverProc = spawn(process.execPath, [nextBin, "start", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: process.cwd(),
    env: { ...process.env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  serverProc.stderr?.on("data", (d) => process.stderr.write(`[next:err] ${d}`));

  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await waitForServer(`${baseUrl}/api/telemetry/runs?stats=1`, 30_000);
    console.log(`[export-video] Next server ready at ${baseUrl}`);

    let browser;
    const execPath = process.env.PLAYWRIGHT_EXECUTABLE_PATH?.trim();
    if (execPath) {
      browser = await chromium.launch({ headless: true, executablePath: execPath });
    } else {
      try {
        browser = await chromium.launch({ headless: true });
      } catch {
        try {
          browser = await chromium.launch({ headless: true, channel: "chrome" });
        } catch {
          browser = await chromium.launch({ headless: true, channel: "msedge" });
        }
      }
    }
    const page = await browser.newPage({
      viewport: { width: 1080, height: 1350 },
      deviceScaleFactor: 1,
    });
    page.on("pageerror", (err) => console.error("[pageerror]", err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") console.error("[console.error]", msg.text());
    });

    const url = `${baseUrl}/telemetry?replay=${runId}&export=1&frame=0&fps=${fps}&seconds=${seconds}&watermark=${encodeURIComponent(
      watermark
    )}`;
    await page.goto(url, { waitUntil: "domcontentloaded" });
    try {
      await page.waitForFunction(() => window.__COCKPIT_READY__ === true && window.__FRAME_READY__ === true, {
        timeout: 20_000,
      });
    } catch (e) {
      const diag = await page.evaluate(() => ({
        cockpitReady: window.__COCKPIT_READY__,
        frameReady: window.__FRAME_READY__,
        hasSetFrame: typeof window.__SET_FRAME__,
        url: window.location.href,
        text: document.body.innerText.slice(0, 200),
      }));
      console.error("[export-video] Diagnostic:", JSON.stringify(diag));
      throw e;
    }

    // Pixel-reproducibility check on frame 120 (or mid-frame)
    const checkFrame = Math.min(120, Math.floor(totalFrames / 2));
    await page.evaluate((f) => window.__SET_FRAME__?.(f), checkFrame);
    await page.waitForFunction(() => window.__FRAME_READY__ === true, { timeout: 10_000 });
    const shotA = await page.screenshot({ type: "png" });
    await page.evaluate((f) => window.__SET_FRAME__?.(f), checkFrame);
    await page.waitForFunction(() => window.__FRAME_READY__ === true, { timeout: 10_000 });
    const shotB = await page.screenshot({ type: "png" });
    const hashA = crypto.createHash("sha256").update(shotA).digest("hex");
    const hashB = crypto.createHash("sha256").update(shotB).digest("hex");
    if (hashA !== hashB) {
      throw new Error(`Determinism check FAILED on frame ${checkFrame}: ${hashA} !== ${hashB}`);
    }
    console.log(`[export-video] Determinism check PASSED (frame ${checkFrame} sha256=${hashA.slice(0, 12)})`);

    // Capture all frames deterministically
    const tCap = Date.now();
    for (let f = 0; f < totalFrames; f++) {
      await page.evaluate((n) => window.__SET_FRAME__?.(n), f);
      await page.waitForFunction(() => window.__FRAME_READY__ === true, { timeout: 10_000 });
      const file = path.join(framesDir, `${String(f).padStart(5, "0")}.png`);
      await page.screenshot({ path: file, type: "png" });
      if ((f + 1) % 150 === 0 || f === totalFrames - 1) {
        console.log(`[export-video] captured ${f + 1}/${totalFrames} frames`);
      }
    }
    console.log(`[export-video] Frame capture done in ${((Date.now() - tCap) / 1000).toFixed(1)}s`);

    await browser.close();

    // Encode MP4 via FFmpeg
    const ff = spawnSync(
      ffmpegBin,
      [
        "-y",
        "-framerate",
        String(fps),
        "-i",
        path.join(framesDir, "%05d.png"),
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        "18",
        "-movflags",
        "+faststart",
        outPath,
      ],
      { stdio: "inherit" }
    );
    if (ff.status !== 0) {
      throw new Error(`FFmpeg exited with code ${ff.status}`);
    }

    // Verify with ffprobe
    const probe = spawnSync(
      ffprobeBin,
      [
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_streams",
        "-show_format",
        outPath,
      ],
      { encoding: "utf8" }
    );
    if (probe.status === 0 && probe.stdout) {
      const info = JSON.parse(probe.stdout);
      const vs = (info.streams ?? []).find((s: { codec_type: string }) => s.codec_type === "video");
      console.log(
        `[export-video] VERIFIED MP4: ${vs?.width}x${vs?.height} @ ${vs?.r_frame_rate} fps, duration=${Number(
          info.format?.duration || 0
        ).toFixed(2)}s, size=${(Number(info.format?.size || 0) / 1024 / 1024).toFixed(2)} MB`
      );
    }

    if (!keepFrames) {
      fs.rmSync(framesDir, { recursive: true, force: true });
    }
  } finally {
    serverProc.kill();
  }
}

main().catch((err) => {
  console.error("[export-video] FAILED:", err);
  process.exit(1);
});
