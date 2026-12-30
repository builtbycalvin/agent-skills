import { execFileSync } from "node:child_process";
import { realpathSync, existsSync, lstatSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { assertPrivateBinding } from "./config.mjs";
import { parseUniqueJson } from "./strict-json.mjs";
import { parsePortableConfig } from "./portable-config.mjs";

export function requireThat(ok, message) {
  if (!ok) throw new Error(message);
}

export function file(value) {
  requireThat(
    typeof value === "string" && (value.startsWith("/") || value.startsWith("~/")),
    "Expected absolute or ~/ path",
  );
  return value.startsWith("~/") ? resolve(homedir(), value.slice(2)) : resolve(value);
}

export function json(path) {
  try {
    return parseUniqueJson(readFileSync(path, "utf8"));
  } catch {
    throw new Error("Missing, invalid or duplicate-key JSON: " + path);
  }
}

export function ownerFile(path, mode = 0o600) {
  const s = lstatSync(path, { throwIfNoEntry: false });
  requireThat(
    s?.isFile() && s.uid === process.getuid() && (s.mode & 0o777) === mode,
    "Expected owner-only regular file (" + mode.toString(8) + "): " + path,
  );
}

export function profile(company) {
  requireThat(/^[a-z0-9][a-z0-9_-]*$/i.test(company ?? ""), "Invalid profile name");
  const path = join(homedir(), ".config/app-release", company + ".json");
  ownerFile(path);
  const p = json(path);
  requireThat(
    p.schemaVersion === 1 && Object.keys(p.apps ?? {}).length,
    "Expected v1 machine profile with apps",
  );
  return p;
}

export function git(repo, ...args) {
  return execFileSync("/usr/bin/git", ["-C", repo, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

export function clean(repo, commit) {
  requireThat(
    git(repo, "rev-parse", "HEAD") === commit &&
      !git(repo, "status", "--porcelain", "--untracked-files=all"),
    "Expected the exact clean release commit",
  );
}

export function target(p, app, platform) {
  requireThat(
    Object.hasOwn(p.apps, app) && ["ios", "android"].includes(platform),
    "Unknown app or platform",
  );
  const entry = p.apps[app];
  const repo = realpathSync(file(entry.repo));
  const config = entry[platform];
  requireThat(
    config && typeof config.id === "string" && /^[\w.-]+$/.test(config.id),
    "Missing target identity",
  );
  requireThat(git(repo, "rev-parse", "--show-toplevel") === repo, "Expected repository root");
  const needed = (path) => requireThat(existsSync(path), "Missing " + path);
  const env = { DEVELOPER_DIR: file(p.developerDir) };
  needed(join(env.DEVELOPER_DIR, "usr/bin/xcodebuild"));
  if (platform === "android") {
    env.JAVA_HOME = file(config.javaHome);
    env.ANDROID_HOME = file(config.sdk);
    needed(join(env.JAVA_HOME, "bin/jarsigner"));
    needed(join(env.ANDROID_HOME, "platforms", config.sdkPlatform, "android.jar"));
    needed(join(env.ANDROID_HOME, "build-tools", config.buildTools, "aapt2"));
    if (config.helper) ownerFile(file(config.helper), 0o700);
    const scripts = json(join(repo, "package.json")).scripts;
    requireThat(
      scripts?.["android:bundle"] && scripts["android:upload"],
      "Missing Android package scripts",
    );
    return { repo, config, env };
  }
  const portable = json(join(repo, ".ios-release/config.json"));
  const { errors, missing } = parsePortableConfig(portable, repo);
  requireThat(
    !errors.length && !missing.length,
    "Resolve .ios-release/config.json with config.mjs doctor",
  );
  const ios = portable.apps[app];
  requireThat(
    ios?.bundleId === config.id && ios.appId === config.appId,
    "Apple app identity mismatch",
  );
  const localPath = join(repo, ".ios-release/local.json");
  assertPrivateBinding(localPath);
  const local = json(localPath);
  requireThat(
    p.ascProfile && local.apps?.[app]?.ascProfile === p.ascProfile,
    "ASC profile mismatch",
  );
  requireThat(
    ["xcode", "package", "ios-scripts"].includes(config.driver),
    "Use repository deployment instructions. Background driver disabled",
  );
  const path = file(p.signing);
  ownerFile(path);
  const signing = json(path);
  requireThat(
    signing.keyId && signing.issuerId && signing.keyPath?.startsWith("/"),
    "Invalid signing configuration",
  );
  ownerFile(signing.keyPath);
  if (config.driver === "ios-scripts") {
    const scripts = realpathSync(file(config.scripts));
    for (const path of [
      "scripts/ios.sh",
      "scripts/app.config.sh",
      "ExportOptions.plist",
      "project.yml",
    ])
      needed(join(repo, path));
    needed(join(scripts, "lib/deploy.sh"));
    requireThat(
      /^[a-f0-9]{40}$/.test(config.scriptsCommit) &&
        !config.symbols &&
        !ios.xcode.postArchive?.length,
      "Expected pinned ios-scripts and no external hooks",
    );
    clean(scripts, config.scriptsCommit);
    return { repo, config, ios, signing, env, scripts };
  }
  if (config.driver === "package") {
    requireThat(
      json(join(repo, "package.json")).scripts?.["ios:archive"],
      "Missing ios:archive command",
    );
  }
  if (config.symbols) {
    const { project, dotenv, hook } = config.symbols;
    const location = dotenv.startsWith("git:")
      ? resolve(
          git(repo, "rev-parse", "--path-format=absolute", "--git-common-dir"),
          dotenv.slice(4),
        )
      : file(dotenv);
    ownerFile(location);
    const lines = readFileSync(location, "utf8").trim().split(/\r?\n/);
    requireThat(
      lines.length === 3 &&
        lines.includes("POSTHOG_CLI_PROJECT_ID=" + project) &&
        lines.includes("POSTHOG_CLI_HOST=" + config.symbols.host) &&
        lines.some((line) => /^POSTHOG_CLI_API_KEY=\S+$/.test(line)),
      "Check symbol project, host and API key file",
    );
    if (config.driver === "xcode") {
      requireThat(ios.xcode.postArchive?.includes(hook), "Missing configured symbol hook");
      env.symbolFile = location;
    }
  }
  return { repo, config, ios, signing, env };
}
