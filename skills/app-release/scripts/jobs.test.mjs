import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { lstatSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readJob, startJob, work } from "./jobs.mjs";

const request = {
  key: "sample:ios",
  company: "Sample",
  app: "Sample App",
  platform: "ios",
  commit: "c".repeat(40),
  version: "1.2.3",
  build: "45",
  lane: "testflight",
};

function fixture(t, launchError) {
  const home = mkdtempSync(join(tmpdir(), "app-release-jobs-"));
  const state = join(home, ".local", "state", "app-release");
  const originalHome = process.env.HOME;
  const originalExec = childProcess.execFileSync;
  const launches = [];
  process.env.HOME = home;
  childProcess.execFileSync = (command, args, options) => {
    launches.push({ command, args, env: options.env, plist: readFileSync(args[2], "utf8") });
    if (launchError) throw launchError;
  };
  syncBuiltinESMExports();
  t.after(() => {
    process.env.HOME = originalHome;
    childProcess.execFileSync = originalExec;
    syncBuiltinESMExports();
    rmSync(home, { recursive: true, force: true });
  });
  return { home, state, launches };
}

test(
  "launches a single private one-shot worker per active app and platform",
  { skip: process.platform !== "darwin" },
  async (t) => {
    const { home, state, launches } = fixture(t);
    const job = await startJob(request);
    assert.deepEqual(await readJob(job.id), job);
    assert.equal(job.status, "queued");
    const plistPath = join(state, job.id, "launch.plist");
    assert.equal(launches[0].command, "/bin/launchctl");
    assert.deepEqual(launches[0].args, ["bootstrap", `gui/${process.getuid()}`, plistPath]);
    assert.deepEqual(launches[0].env, { PATH: "/usr/bin:/bin" });
    assert.ok(
      launches[0].plist.includes(
        `<string>/usr/bin/env</string><string>-i</string><string>HOME=${home}</string>`,
      ),
    );
    assert.ok(launches[0].plist.includes("<key>LaunchOnlyOnce</key><true/>"));
    assert.ok(launches[0].plist.includes(`<string>worker</string><string>${job.id}</string>`));
    assert.equal(lstatSync(state).mode & 0o777, 0o700);
    assert.equal(lstatSync(plistPath).mode & 0o777, 0o600);
    const lint = childProcess.spawnSync("/usr/bin/plutil", ["-lint", "--", plistPath], {
      encoding: "utf8",
    });
    assert.equal(lint.status, 0, lint.stderr || lint.stdout);
    assert.equal(lstatSync(join(state, job.id, "receipt.json")).mode & 0o777, 0o600);

    await assert.rejects(startJob({ ...request, commit: "d".repeat(40) }), { jobId: job.id });
    assert.equal(launches.length, 1);
    await assert.rejects(readJob("../unexpected"), /Invalid release job ID/);

    const result = await work(job.id, async (storedRequest, stage) => {
      assert.deepEqual(storedRequest, request);
      stage("building");
      assert.equal((await readJob(job.id)).stage, "building");
      await assert.rejects(startJob(request), { jobId: job.id });
      await assert.rejects(work(job.id, assert.fail), /cannot start again/);
      return { uploaded: true };
    });
    assert.deepEqual((await readJob(job.id)).result, result);
    assert.equal((await readJob(job.id)).status, "succeeded");
    await assert.rejects(work(job.id, assert.fail), /cannot start again/);

    // Competing starters race for the same generation after a terminal job.
    const outcomes = await Promise.allSettled([startJob(request), startJob(request)]);
    const winner = outcomes.find((outcome) => outcome.status === "fulfilled").value;
    assert.notEqual(winner.id, job.id);
    assert.equal(outcomes.find((outcome) => outcome.status === "rejected").reason.jobId, winner.id);
    assert.equal(launches.length, 2);
  },
);

test(
  "records execution failures and prevents an interrupted queued worker from starting late",
  { skip: process.platform !== "darwin" },
  async (t) => {
    const { state } = fixture(t);
    const job = await startJob(request);
    await assert.rejects(
      work(job.id, async (_request, stage) => {
        stage("validating");
        throw new Error("Validation failed");
      }),
      /Validation failed/,
    );
    assert.equal((await readJob(job.id)).status, "failed");
    assert.equal((await readJob(job.id)).error, "Validation failed");

    const queued = await startJob(request);
    const path = join(state, queued.id, "receipt.json");
    writeFileSync(path, JSON.stringify({ ...queued, createdAt: new Date(0).toISOString() }));
    assert.equal((await readJob(queued.id)).status, "interrupted");
    const next = await startJob(request);
    assert.notEqual(next.id, queued.id);
    await assert.rejects(work(queued.id, assert.fail), /cannot start again/);
  },
);

test(
  "records a worker that exits while running as interrupted",
  { skip: process.platform !== "darwin" },
  async (t) => {
    const { launches } = fixture(t);
    const job = await startJob(request);
    assert.equal(launches.length, 1);
    const child = childProcess.spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "--eval",
        `import { work } from ${JSON.stringify(new URL("./jobs.mjs", import.meta.url).href)};
    await work(process.argv[1], async (_, stage) => { stage('building'); process.exit(9); });`,
        job.id,
      ],
      { env: { HOME: process.env.HOME } },
    );
    assert.equal(child.status, 9);
    const interrupted = await readJob(job.id);
    assert.equal(interrupted.status, "interrupted");
    assert.equal(interrupted.stage, "building");
    assert.notEqual((await startJob(request)).id, job.id);
  },
);

test(
  "records bootstrap failure and prevents a late invocation",
  { skip: process.platform !== "darwin" },
  async (t) => {
    fixture(
      t,
      Object.assign(new Error("launchctl error"), { stderr: Buffer.from("No GUI session") }),
    );
    let jobId;
    await assert.rejects(startJob(request), (error) => {
      jobId = error.jobId;
      assert.match(error.message, /No GUI session/);
      return true;
    });
    assert.equal((await readJob(jobId)).status, "failed");
    await assert.rejects(work(jobId, assert.fail), /cannot start again/);
  },
);

test(
  "blocked prerequisites do not look like a completed release",
  { skip: process.platform !== "darwin" },
  async (t) => {
    fixture(t);
    const job = await startJob(request);
    await work(job.id, () => ({ blocked: true }));
    assert.equal((await readJob(job.id)).status, "blocked");
  },
);
