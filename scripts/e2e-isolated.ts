/**
 * Runs the end-to-end acceptance flow against an ISOLATED database.
 *
 * Why this exists:
 * e2e-flow.ts drives the real HTTP API, which means it genuinely writes rows.
 * That is the point -- a mocked test would not prove the 12-step checklist.
 * But running it against the user's real database pollutes the workspace with
 * dozens of "E2E ..." knowledge cards / topics / assets that then show up in
 * the UI. Published assets are locked by design and cannot simply be deleted
 * afterwards, so post-hoc cleanup is not a reliable answer.
 *
 * Instead we boot a SECOND server on its own port with AI_LAB_DATA_DIR pointing
 * at a throwaway folder. The main database is never touched, and the whole
 * directory is removed when the run finishes (pass or fail).
 *
 * Usage:
 *   npm run test:e2e:isolated          # throwaway db, seeded, auto-cleaned
 *   npm run test:e2e                   # against whatever server is running
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const TMP_DATA = path.join(ROOT, ".caches", "e2e-data");
const PORT = process.env.E2E_PORT || "3210";
const BASE_URL = `http://127.0.0.1:${PORT}`;

function log(msg: string) {
  console.log(msg);
}

function waitForServer(url: string, timeoutMs = 60_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    const tick = async () => {
      try {
        const res = await fetch(`${url}/api/system`, { signal: AbortSignal.timeout(3000) });
        if (res.ok) return resolve(true);
      } catch {
        /* not up yet */
      }
      if (Date.now() > deadline) return resolve(false);
      setTimeout(tick, 700);
    };
    tick();
  });
}

async function main() {
  // 1. fresh throwaway data dir
  fs.rmSync(TMP_DATA, { recursive: true, force: true });
  fs.mkdirSync(TMP_DATA, { recursive: true });

  // NODE_ENV must be typed as a literal union, not the widened `string`
  // that an object literal would infer here.
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    AI_LAB_DATA_DIR: TMP_DATA,
    PORT,
    NODE_ENV: "production",
  };

  log(`[1/4] 准备隔离数据目录: ${TMP_DATA}`);

  // 2. migrate + seed into that dir
  for (const script of ["scripts/migrate.ts", "scripts/seed.ts"]) {
    const r = spawnSync("npx", ["tsx", script], { cwd: ROOT, env, shell: true, stdio: "pipe", encoding: "utf8" });
    if (r.status !== 0) {
      console.error(`  执行 ${script} 失败:\n${r.stderr || r.stdout}`);
      process.exit(1);
    }
  }
  log("[2/4] 迁移与种子数据完成");

  // 3. boot a second server on its own port
  let server: ChildProcess | undefined;

  const removeTmp = () => {
    // Windows keeps a handle on the SQLite files for a moment after the
    // process exits, so retry a few times instead of giving up immediately.
    for (let attempt = 0; attempt < 10; attempt++) {
      try {
        fs.rmSync(TMP_DATA, { recursive: true, force: true });
        return true;
      } catch {
        const until = Date.now() + 300;
        while (Date.now() < until) {
          /* brief busy wait; retry */
        }
      }
    }
    return !fs.existsSync(TMP_DATA);
  };

  const cleanup = async () => {
    if (server && !server.killed) {
      // `shell: true` means the child we spawned is a cmd.exe wrapper; killing
      // it alone leaves the real `next start` process holding the port and the
      // SQLite file. Kill the whole tree with taskkill /T on Windows.
      const pid = server.pid;
      if (pid && process.platform === "win32") {
        spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
      } else if (pid) {
        try {
          process.kill(-pid, "SIGTERM");
        } catch {
          server.kill();
        }
      }
      const exited = new Promise<void>((resolve) => {
        server!.once("exit", () => resolve());
        setTimeout(resolve, 4000);
      });
      await exited;
    }
    const ok = removeTmp();
    if (ok) log(`       已清理临时数据目录: ${TMP_DATA}`);
    else log(`       注意: 临时目录未能自动删除，可手动删除 ${TMP_DATA}`);
  };

  try {
    // shell:true gives us a process tree we can kill as a group in cleanup()
    const child = spawn("npx", ["next", "start", "-p", PORT], {
      cwd: ROOT,
      env,
      shell: true,
      stdio: "pipe",
    });
    server = child;
    child.stdout?.on("data", () => {});
    child.stderr?.on("data", () => {});

    const ready = await waitForServer(BASE_URL);
    if (!ready) {
      console.error(`  隔离服务未能在 ${BASE_URL} 启动。`);
      console.error("  提示: 需要先执行 npm run build（生产构建）。");
      await cleanup();
      process.exit(1);
    }
    log(`[3/4] 隔离服务已启动: ${BASE_URL}`);

    // 4. run the acceptance flow against it
    const r = spawnSync("npx", ["tsx", "tests/e2e-flow.ts"], {
      cwd: ROOT,
      env: { ...process.env, BASE_URL },
      shell: true,
      stdio: "inherit",
      encoding: "utf8",
    });

    log(`[4/4] 验收结束，退出码 ${r.status}`);
    await cleanup();
    process.exit(r.status ?? 1);
  } catch (err) {
    console.error("隔离验收运行失败:", err);
    await cleanup();
    process.exit(1);
  }
}

main();
