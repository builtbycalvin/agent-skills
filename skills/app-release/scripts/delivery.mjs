import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, copyFileSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { checkWrapper } from "./ios-scripts.mjs";
import { clean, git, requireThat } from "./machine.mjs";

function run(repo, env, command, args, input) {
  try {
    return execFileSync(command, args, {
      cwd: repo,
      env: { ...process.env, ...env },
      input,
      stdio: ["pipe", "pipe", "pipe"],
      encoding: "utf8",
      timeout: 3600000,
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (e) {
    // Tool output may contain signing data. Persist only the failing operation.
    throw new Error(command + " failed (" + (e.code || e.signal || e.status) + ")");
  }
}

function decode(value) {
  try {
    return JSON.parse(value);
  } catch {
    throw new Error("Unexpected tool response. Verify the remote state before retrying.");
  }
}

export function validateRequest(r) {
  requireThat(
    /^[a-f0-9]{40}$/.test(r.commit) &&
      /^\d+(\.\d+){1,2}$/.test(r.version) &&
      /^[1-9]\d*$/.test(r.build),
    "Supply the full Git SHA, marketing version and numeric build",
  );
  if (r.platform === "ios") {
    requireThat(
      ["upload", "internal", "check"].includes(r.lane) && r.notes === undefined,
      "Expected upload, internal or check with no notes",
    );
  } else {
    requireThat(
      r.platform === "android" && r.lane === "internal" && r.notes?.trim() && r.notes.length <= 500,
      "Android requires internal and approved release notes up to 500 characters",
    );
  }
}

export function verifyBuild(body, r) {
  requireThat(
    body.data?.id &&
      body.data.attributes?.processingState === "VALID" &&
      body.data.attributes.version === r.build &&
      !body.data.attributes.expired &&
      body.included?.some(
        (v) =>
          v.type === "preReleaseVersions" &&
          v.attributes.version === r.version &&
          v.attributes.platform === "IOS",
      ),
    "Exact valid iOS build not confirmed",
  );
  return body.data.id;
}

export function membership(body, appId, buildId, group) {
  requireThat(
    body.complete === true &&
      body.appId === appId &&
      body.buildId === buildId &&
      Array.isArray(body.groups),
    "Incomplete or mismatched TestFlight membership",
  );
  return body.groups.some((g) => g.id === group && g.type === "internal");
}

function android(r, { repo, config, env }, dir, stage) {
  const gradle = readFileSync(join(repo, config.gradle), "utf8");
  const setting = (key) =>
    gradle.match(new RegExp("^\\s*" + key + '\\s*=\\s*"?([\\w.]+)"?\\s*$', "m"))?.[1];
  requireThat(
    setting("applicationId") === config.id &&
      setting("versionName") === r.version &&
      setting("versionCode") === r.build,
    "Check Android applicationId, versionName and versionCode",
  );
  stage("sign Android bundle");
  run(repo, env, "bun", ["run", "android:bundle"]);
  const bundle = join(dir, "release.aab");
  copyFileSync(join(repo, config.bundle), bundle);
  stage("verify signed version code");
  const inspect = `
    import { readBundle, packageName } from './apps/android/upload.ts';
    const { versionCode } = await readBundle(process.argv[1]);
    console.log(JSON.stringify({ versionCode, packageName }));
  `;
  const signed = decode(
    run(repo, env, process.execPath, [
      "--import",
      "tsx",
      "--input-type=module",
      "-e",
      inspect,
      bundle,
    ]),
  );
  requireThat(
    signed.packageName === config.id && String(signed.versionCode) === r.build,
    "Signed Android identity mismatch",
  );
  clean(repo, r.commit);
  stage("upload and verify Play internal track");
  const output = run(repo, env, "bun", [
    "run",
    "android:upload",
    "--bundle",
    bundle,
    "--notes",
    r.notes,
  ]);
  const draft = output.includes("version code " + r.build + " is a draft release");
  requireThat(
    draft || output.includes("Version code " + r.build + " is rolled out to internal testing."),
    "Unconfirmed Play result. Read the internal track before retrying",
  );
  return { bundle, blocked: draft, track: "internal", rollout: draft ? "draft" : "completed" };
}

export function localExportFlags(repo, dir, teamId) {
  const source = join(repo, "ExportOptions.plist");
  const stat = lstatSync(source, { throwIfNoEntry: false });
  if (!stat) return ["--team-id", teamId];
  requireThat(stat.isFile(), "Expected regular ExportOptions.plist");
  const snapshot = join(dir, "ExportOptions.plist");
  copyFileSync(source, snapshot);
  const options = decode(
    run(repo, {}, "/usr/bin/plutil", ["-convert", "json", "-o", "-", snapshot]),
  );
  requireThat(
    (options.destination ?? "export") === "export" &&
      (!options.teamID || options.teamID === teamId) &&
      ["app-store-connect", "app-store"].includes(options.method),
    "ExportOptions.plist must export locally for the selected App Store team",
  );
  return ["--export-options", snapshot];
}

export function deliver(r, target, profile, dir, stage) {
  validateRequest(r);
  const { repo, config, ios, signing, env } = target;
  requireThat(
    r.repo === repo && r.key === r.platform + "/" + config.id,
    "Target changed since queueing",
  );
  clean(repo, r.commit);
  mkdirSync(dir, { mode: 0o700 });
  if (r.platform === "android") return android(r, target, dir, stage);

  const wrapper = config.driver === "ios-scripts";
  requireThat(wrapper || r.lane !== "check", "Check requires ios-scripts");
  const { symbolFile, ...base } = env;
  const asc = (...args) =>
    run(repo, base, "asc", ["--profile", profile.ascProfile, ...args, "--output", "json"]);
  const api = (...args) => decode(asc(...args));
  const app = ["--app", ios.appId];
  stage("verify Apple app and build number");
  const live = api("apps", "view", "--id", ios.appId).data;
  requireThat(
    live.id === ios.appId && live.attributes.bundleId === config.id,
    "Unexpected Apple app",
  );
  const next = api("builds", "next-build-number", ...app, "--platform", "IOS").nextBuildNumber;
  requireThat(
    Number(r.build) >= Number(next),
    "Build number already observed. Reconcile Apple uploads first",
  );
  let group;
  if (r.lane === "internal" || r.lane === "check") {
    const groups = ios.testflight?.internalGroups;
    requireThat(groups?.length === 1, "Expected a single configured internal group");
    group = groups[0].id;
    requireThat(
      api("testflight", "groups", "list", ...app, "--internal").data.some((g) => g.id === group),
      "Internal group not found for this app",
    );
  }

  let ipa = join(dir, "release.ipa");
  const x = ios.xcode;
  const hooks = x.postArchive ?? [];
  let checkout, releaseCommit, checks;
  if (wrapper) {
    stage("verify project wrapper, Quality and database deployment");
    localExportFlags(repo, dir, profile.teamId);
    checks = checkWrapper(r, target, next, group, (cmd, args) => run(repo, base, cmd, args));
    if (r.lane === "check") return { ...checks, group, next, readOnly: true };
    checkout = join(dir, "main");
    git(
      repo,
      "clone",
      "--quiet",
      "--local",
      "--no-hardlinks",
      "--single-branch",
      "--branch",
      "main",
      repo,
      checkout,
    );
    clean(checkout, r.commit);
    for (const identity of ["GIT_AUTHOR_IDENT", "GIT_COMMITTER_IDENT"])
      git(checkout, "var", identity);
    clean(target.scripts, config.scriptsCommit);
    stage("project build, verified IPA upload and local build commit");
    try {
      run(
        checkout,
        {
          ...base,
          IOS_SCRIPTS_DIR: target.scripts,
          NODE_BIN: process.execPath,
          EXPECTED_PROFILE: profile.ascProfile,
          EXPECTED_APP: ios.appId,
          EXPECTED_ID: config.id,
          EXPECTED_BUILD: r.build,
          EXPECTED_VERSION: r.version,
          EXPECTED_TEAM: profile.teamId,
          EXPECTED_COMMIT: r.commit,
          EXPECTED_PROJECT: x.project,
          SAVED_IPA: ipa,
          SIGN_PATH: signing.keyPath,
          SIGN_ID: signing.keyId,
          SIGN_ISSUER: signing.issuerId,
        },
        "bash",
        ["-c", 'source "$1"', "scripts/ios.sh", join(import.meta.dirname, "deploy-wrapper.sh")],
      );
    } catch (error) {
      const marker = ipa + ".upload";
      if (!lstatSync(marker, { throwIfNoEntry: false }))
        throw new Error("Wrapper stopped before upload. Inspect " + checkout);
      throw new Error(
        readFileSync(marker, "utf8").trim() === "confirmed"
          ? "Upload confirmed. Check local commit in " +
            checkout +
            " and internal group before retrying"
          : "Upload outcome unknown. Reconcile the exact build with Apple before retrying",
      );
    }
    stage("verify local commit after upload");
    releaseCommit = git(checkout, "rev-parse", "HEAD");
    clean(checkout, releaseCommit);
    requireThat(
      git(checkout, "rev-parse", "HEAD^") === r.commit,
      "Check uploaded build and wrapper commit before retrying",
    );
  } else if (config.driver === "package") {
    requireThat(!hooks.length, "Package archive must own all post-archive checks");
    stage("project archive, symbols and export");
    const archive = decode(
      run(repo, base, "bun", [
        "run",
        "ios:archive",
        "--",
        "--version",
        r.version,
        "--build",
        r.build,
      ]),
    );
    requireThat(
      archive.commit === r.commit &&
        archive.tree === git(repo, "rev-parse", "HEAD^{tree}") &&
        archive.ipa &&
        (!config.symbols || archive.dsyms > 0),
      "Archive source or symbol count not confirmed",
    );
    ipa = archive.ipa;
  } else {
    const exportFlags = localExportFlags(repo, dir, profile.teamId);
    stage("generate project and sign archive");
    if (x.generator) run(repo, base, "xcodegen", ["generate", "--spec", x.generator.spec]);
    clean(repo, r.commit);
    const archive = join(dir, "release.xcarchive");
    const flags = [
      "-allowProvisioningUpdates",
      "-authenticationKeyPath",
      signing.keyPath,
      "-authenticationKeyID",
      signing.keyId,
      "-authenticationKeyIssuerID",
      signing.issuerId,
    ].map((value) => "--xcodebuild-flag=" + value);
    asc(
      "xcode",
      "archive",
      x.project ? "--project" : "--workspace",
      x.project || x.workspace,
      "--scheme",
      x.scheme,
      "--configuration",
      x.configuration,
      "--destination",
      "generic/platform=iOS",
      "--archive-path",
      archive,
      ...flags,
    );
    const props = decode(
      run(repo, base, "/usr/bin/plutil", [
        "-extract",
        "ApplicationProperties",
        "json",
        "-o",
        "-",
        join(archive, "Info.plist"),
      ]),
    );
    requireThat(
      props.CFBundleIdentifier === config.id &&
        props.CFBundleVersion === r.build &&
        props.CFBundleShortVersionString === r.version &&
        props.Team === profile.teamId,
      "Unexpected archive identity",
    );
    for (const hook of hooks) {
      stage("postArchive " + hook);
      const hookEnv =
        hook === config.symbols?.hook ? { ...base, POSTHOG_CLI_DOTENV_FILE: symbolFile } : base;
      run(repo, hookEnv, join(repo, hook), [archive]);
    }
    stage("export signed IPA");
    asc("xcode", "export", "--archive-path", archive, "--ipa-path", ipa, ...exportFlags, ...flags);
  }
  if (!wrapper) {
    stage("verify IPA identity");
    verifyIPA(repo, base, ipa, config, r);
    clean(repo, r.commit);
    stage("upload and wait for Apple processing");
    asc("builds", "upload", ...app, "--ipa", ipa, "--wait");
  }
  stage("verify Apple processing");
  const buildId = verifyBuild(
    api(
      "builds",
      "info",
      ...app,
      "--platform",
      "IOS",
      "--version",
      r.version,
      "--build-number",
      r.build,
      "--include",
      "preReleaseVersion",
    ),
    r,
  );
  if (group) {
    stage("verify internal TestFlight membership for " + buildId);
    const member = () =>
      membership(
        api("testflight", "groups", "list", "--build-id", buildId, "--internal"),
        ios.appId,
        buildId,
        group,
      );
    if (!member()) asc("builds", "add-groups", "--build-id", buildId, "--group", group);
    requireThat(member(), "Internal group membership unconfirmed");
  }
  return {
    ipa,
    buildId,
    group,
    hooks,
    symbols: config.symbols?.project,
    ...(wrapper && { checkout, releaseCommit, ...checks }),
  };
}

export function verifyIPA(repo, base, ipa, config, r) {
  const entries = run(repo, base, "/usr/bin/unzip", ["-Z1", ipa])
    .split("\n")
    .filter((path) => /^Payload\/[^/]+\.app\/Info\.plist$/.test(path));
  requireThat(entries.length === 1, "Expected exactly one app in IPA");
  const plist = execFileSync("/usr/bin/unzip", ["-p", ipa, entries[0]], { stdio: "pipe" });
  const info = decode(
    run(repo, base, "/usr/bin/plutil", ["-convert", "json", "-o", "-", "-"], plist),
  );
  requireThat(
    info.CFBundleIdentifier === config.id &&
      info.CFBundleVersion === r.build &&
      info.CFBundleShortVersionString === r.version,
    "Unexpected IPA identity",
  );
}
