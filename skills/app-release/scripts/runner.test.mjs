import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const entry = fileURLToPath(new URL("./release.mjs", import.meta.url));
test("doctor uses private profile paths and refuses public permissions or missing SDK", (t) => {
  const home = mkdtempSync(join(tmpdir(), "app-doctor-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const path = join(home, ".config/app-release/demo.json");
  const app = {
    repo: "~/repo",
    android: {
      id: "org.example.demo",
      javaHome: "~/jdk",
      sdk: "~/sdk",
      sdkPlatform: "android-35",
      buildTools: "35.0.0",
    },
  };
  for (const name of [
    "repo",
    ".config/app-release",
    "xcode/usr/bin",
    "jdk/bin",
    "sdk/platforms/android-35",
    "sdk/build-tools/35.0.0",
  ]) {
    mkdirSync(join(home, name), { recursive: true });
  }
  execFileSync("git", ["init", "--quiet", join(home, "repo")]);
  for (const name of [
    "xcode/usr/bin/xcodebuild",
    "jdk/bin/jarsigner",
    "sdk/build-tools/35.0.0/aapt2",
  ])
    writeFileSync(join(home, name), "");
  writeFileSync(
    join(home, "repo/package.json"),
    JSON.stringify({ scripts: { "android:bundle": "exit 1", "android:upload": "exit 1" } }),
  );
  writeFileSync(
    path,
    JSON.stringify({ schemaVersion: 1, apps: { demo: app }, developerDir: "~/xcode" }),
    { mode: 0o600 },
  );
  const doctor = () =>
    execFileSync(process.execPath, [entry, "doctor", "demo"], {
      env: { ...process.env, HOME: home },
      stdio: "pipe",
    });
  assert.throws(doctor, (e) => JSON.parse(e.stdout).checks[0].blocked.includes("android.jar"));
  writeFileSync(join(home, "sdk/platforms/android-35/android.jar"), "");
  assert.equal(JSON.parse(doctor()).blocked, false);
  chmodSync(path, 0o644);
  assert.throws(doctor, /owner-only/);
});
