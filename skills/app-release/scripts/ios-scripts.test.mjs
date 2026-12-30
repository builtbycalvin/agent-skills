import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { git } from "./machine.mjs";
import { checkQuality } from "./ios-scripts.mjs";

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "wrapper-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("Quality and the last migration both need successful jobs for their own revisions", (t) => {
  const repo = fixture(t);
  git(repo, "init", "-q");
  mkdirSync(join(repo, "supabase/migrations"), { recursive: true });
  function commit(path) {
    writeFileSync(join(repo, path), "example");
    git(repo, "add", path);
    git(
      repo,
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.org",
      "commit",
      "-qm",
      "example",
    );
    return git(repo, "rev-parse", "HEAD");
  }
  const migration = commit("supabase/migrations/one.sql");
  const head = commit("app");
  let result = "skipped";
  function gh(command, action, ...args) {
    if (action === "list") {
      const headSha = args[args.indexOf("--commit") + 1];
      return [{ headSha, event: "push", conclusion: "success", databaseId: headSha }];
    }
    return {
      jobs: [
        args[0] === head
          ? { name: "result", conclusion: "success" }
          : { name: "deploy / deploy", conclusion: result },
      ],
    };
  }
  assert.throws(() => checkQuality(repo, head, gh), /deploy/);
  result = "success";
  assert.deepEqual(checkQuality(repo, head, gh), { quality: head, database: migration });
});

test("wrapper resolves the app path and refuses unverified or changed builds before forwarding", (t) => {
  const dir = fixture(t);
  mkdirSync(join(dir, "scripts"));
  const put = (path, text) => writeFileSync(join(dir, path), text, { mode: 0o700 });
  put("scripts/app.config.sh", "IPA_PATH=demo.ipa\nARCHIVE_PATH=archive\n");
  put(
    "scripts/ios.sh",
    `source "$(dirname "$0")/app.config.sh"
[[ "$*" == "deploy --skip-group" ]]
asc builds upload --app 42 --ipa "$IPA_PATH"
`,
  );
  put("git", "#!/bin/sh\necho revision\n");
  put("asc", '#!/bin/sh\necho "$*" >> calls\nexit "$STATUS"\n');
  const attempt = (build, verifier, status = "0") =>
    execFileSync(
      "bash",
      ["-c", 'source "$1"', "scripts/ios.sh", join(import.meta.dirname, "deploy-wrapper.sh")],
      {
        cwd: dir,
        stdio: "pipe",
        env: {
          PATH: dir + ":" + process.env.PATH,
          NODE_BIN: verifier,
          STATUS: status,
          EXPECTED_APP: "42",
          EXPECTED_PROFILE: "demo",
          EXPECTED_COMMIT: "revision",
          EXPECTED_BUILD: "2",
          NEW_BUILD_NUMBER: build,
          SAVED_IPA: "local.ipa",
        },
      },
    );
  assert.throws(() => attempt("3", "/usr/bin/true"));
  assert.throws(() => attempt("2", "/usr/bin/false"));
  assert.equal(existsSync(join(dir, "calls")), false);
  assert.throws(() => attempt("2", "/usr/bin/true", "1"));
  const marker = () => readFileSync(join(dir, "local.ipa.upload"), "utf8").trim();
  assert.equal(marker(), "started");
  attempt("2", "/usr/bin/true");
  assert.equal(marker(), "confirmed");
  assert.equal(
    readFileSync(join(dir, "calls"), "utf8"),
    "--profile demo builds upload --app 42 --ipa demo.ipa --wait\n".repeat(2),
  );
});

test("a reserved number raises the wrapper build floor and a stale approval stops it", (t) => {
  const dir = fixture(t);
  mkdirSync(join(dir, "scripts"));
  writeFileSync(join(dir, "scripts/ios.sh"), "asc builds list --app 42 --limit 1\n");
  writeFileSync(
    join(dir, "asc"),
    `#!/bin/sh
[ "$*" = "--profile demo builds next-build-number --app 42 --platform IOS --output json" ] || exit 1
echo '{"latestProcessedBuildNumber":"27","latestUploadBuildNumber":"28","nextBuildNumber":"29"}'
`,
    { mode: 0o700 },
  );
  const read = (approved) =>
    execFileSync(
      "bash",
      ["-c", 'source "$1"', "scripts/ios.sh", join(import.meta.dirname, "deploy-wrapper.sh")],
      {
        cwd: dir,
        stdio: "pipe",
        env: {
          PATH: dir + ":" + process.env.PATH,
          EXPECTED_APP: "42",
          EXPECTED_PROFILE: "demo",
          EXPECTED_BUILD: approved,
        },
      },
    );
  assert.equal(JSON.parse(read("29")).data[0].attributes.version, "28");
  assert.throws(() => read("28"));
});
