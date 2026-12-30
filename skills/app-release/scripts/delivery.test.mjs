import test from "node:test";
import assert from "node:assert/strict";
import { validateRequest, verifyBuild, membership } from "./delivery.mjs";

const r = { platform: "ios", commit: "a".repeat(40), lane: "upload", version: "1.3", build: "54" };
test("limits remote jobs to explicit lanes and an exact source", () => {
  validateRequest(r);
  for (const change of [
    { platform: "android" },
    { commit: "main" },
    { lane: "submit" },
    { build: "0" },
  ]) {
    assert.throws(() => validateRequest({ ...r, ...change }));
  }
  const play = { ...r, platform: "android", lane: "internal" };
  assert.throws(() => validateRequest(play));
  validateRequest({ ...play, notes: "Try the new filters." });
});

test("requires a processed, unexpired build for the selected version", () => {
  const data = {
    id: "42",
    attributes: { processingState: "VALID", version: "54", expired: false },
  };
  const included = [
    { type: "preReleaseVersions", attributes: { version: "1.3", platform: "IOS" } },
  ];
  assert.equal(verifyBuild({ data, included }, r), "42");
  assert.throws(() => verifyBuild({ data, included: [] }, r));
  assert.throws(() => verifyBuild({ data, included }, { ...r, build: "55" }));
  data.attributes.processingState = "PROCESSING";
  assert.throws(() => verifyBuild({ data, included }, r));
});

test("only complete build-scoped membership distinguishes missing from already assigned", () => {
  const body = { complete: true, appId: "1", buildId: "2", groups: [] };
  const check = (changes) => membership({ ...body, ...changes }, "1", "2", "3");
  assert.equal(check(), false);
  assert.equal(
    check({ groups: [{ id: "3", type: "internal", membership: "explicit-and-all-builds" }] }),
    true,
  );
  assert.throws(() => check({ complete: false }));
  assert.throws(() => check({ buildId: "4" }));
  assert.throws(() => check({ appId: "5" }));
});

import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deliver } from "./delivery.mjs";

test("a project archive is uploaded only after the archived tree and exported IPA match", (t) => {
  const repo = mkdtempSync(join(tmpdir(), "ios-job-"));
  const original = childProcess.execFileSync;
  t.after(() => {
    childProcess.execFileSync = original;
    syncBuiltinESMExports();
    rmSync(repo, { recursive: true, force: true });
  });
  const id = "org.example.demo";
  const job = { ...r, repo, key: "ios/" + id };
  const target = {
    repo,
    config: { id, driver: "package" },
    ios: { appId: "42", xcode: {} },
    env: {},
  };
  let tree = "wrong";
  let build = "53";
  let uploads = 0;
  childProcess.execFileSync = (cmd, args) => {
    if (cmd === "/usr/bin/git")
      return args.includes("status") ? "" : args.includes("HEAD") ? r.commit : "approved";
    if (cmd === "bun") return JSON.stringify({ tree, commit: r.commit, ipa: "Demo.ipa" });
    if (cmd === "/usr/bin/unzip")
      return args[0] === "-Z1"
        ? "Payload/Demo.app/Info.plist\nPayload/Demo.app/Lib.app/Info.plist"
        : Buffer.from("plist");
    if (cmd === "/usr/bin/plutil")
      return JSON.stringify({
        CFBundleIdentifier: id,
        CFBundleVersion: build,
        CFBundleShortVersionString: r.version,
      });
    assert.equal(cmd, "asc");
    assert.deepEqual(args.slice(0, 2), ["--profile", "example"]);
    switch (args.slice(2, 4).join(" ")) {
      case "apps view":
        return JSON.stringify({ data: { id: "42", attributes: { bundleId: id } } });
      case "builds next-build-number":
        return '{"nextBuildNumber":54}';
      case "builds upload":
        uploads++;
        return "{}";
      case "builds info":
        return JSON.stringify({
          data: { id: "receipt", attributes: { version: build, processingState: "VALID" } },
          included: [
            { type: "preReleaseVersions", attributes: { version: r.version, platform: "IOS" } },
          ],
        });
      default:
        assert.fail("Unexpected store action");
    }
  };
  syncBuiltinESMExports();
  const attempt = (n) =>
    deliver(job, target, { ascProfile: "example" }, join(repo, String(n)), () => {});
  assert.throws(() => attempt(1), /Archive source/);
  tree = "approved";
  assert.throws(() => attempt(2), /IPA identity/);
  assert.equal(uploads, 0);
  build = r.build;
  assert.equal(attempt(3).buildId, "receipt");
  assert.equal(uploads, 1);
});
