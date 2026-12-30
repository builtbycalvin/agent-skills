import { readFileSync } from "node:fs";
import { join } from "node:path";
import { clean, git, requireThat } from "./machine.mjs";

// Quality only calls Database Deploy when the migration tree changes.
export function checkQuality(repo, commit, gh) {
  const migration = git(
    repo,
    "log",
    "-1",
    "--first-parent",
    "--format=%H",
    commit,
    "--",
    "supabase/migrations",
  );
  requireThat(migration, "No migration revision found");
  function check(sha, job) {
    const runs = gh(
      "run",
      "list",
      "--workflow",
      "quality.yml",
      "--branch",
      "main",
      "--commit",
      sha,
      "--limit",
      "10",
      "--json",
      "databaseId,headSha,event,conclusion",
    );
    const run = runs.find(
      (r) => r.headSha === sha && ["push", "workflow_dispatch"].includes(r.event),
    );
    requireThat(run?.conclusion === "success", "Quality must pass on " + sha);
    const { jobs } = gh("run", "view", String(run.databaseId), "--json", "jobs");
    requireThat(
      jobs.some((j) => j.name === job && j.conclusion === "success"),
      job + " not confirmed on " + sha,
    );
    return run.databaseId;
  }
  return { quality: check(commit, "result"), database: check(migration, "deploy / deploy") };
}

export function checkWrapper(r, target, next, group, run) {
  const { repo, config, ios, scripts } = target;
  requireThat(
    ["internal", "check"].includes(r.lane) && group,
    "Use internal or check for ios-scripts",
  );
  requireThat(
    git(repo, "branch", "--show-current") === "main" &&
      git(repo, "rev-parse", "origin/main") === r.commit,
    "Expected current main",
  );
  clean(scripts, config.scriptsCommit);
  const yml = readFileSync(join(repo, "project.yml"), "utf8");
  const values = (key) =>
    [...yml.matchAll(new RegExp("^\\s*" + key + ':\\s*"?([\\d.]+)"?\\s*$', "gm"))].map((m) => m[1]);
  const versions = values("MARKETING_VERSION");
  const builds = values("CURRENT_PROJECT_VERSION");
  requireThat(
    versions.length &&
      versions.every((v) => v === r.version) &&
      builds.length &&
      builds.every((v) => v === builds[0]) &&
      Math.max(Number(next), Number(builds[0]) + 1) === Number(r.build),
    "Unexpected wrapper version or next build",
  );
  const pinned = readFileSync(join(repo, "scripts/bootstrap-xcodegen.sh"), "utf8").match(
    /^readonly VERSION="([\d.]+)"/m,
  )?.[1];
  requireThat(
    pinned && run("xcodegen", ["--version"]).trim() === "Version: " + pinned,
    "Install the pinned XcodeGen version",
  );
  run("jq", ["--version"]);
  const settings = run("bash", [
    "-ec",
    '((BASH_VERSINFO[0] >= 4)); source scripts/app.config.sh; printf "%s\\n" "$APP_ID" "$BUNDLE_ID" "$BETA_GROUP_ID" "$SCHEME"',
  ]);
  requireThat(
    settings.trim() === [ios.appId, config.id, group, ios.xcode.scheme].join("\n"),
    "Wrapper destination mismatch",
  );
  const gh = (...args) => JSON.parse(run("gh", args));
  requireThat(
    gh("api", "repos/{owner}/{repo}/commits/main", "--jq", "{sha: .sha}").sha === r.commit,
    "Remote main changed",
  );
  return checkQuality(repo, r.commit, gh);
}
