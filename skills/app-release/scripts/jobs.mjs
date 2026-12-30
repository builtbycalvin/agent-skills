import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const queueTimeout = 120_000;
const releaseScript = fileURLToPath(new URL("./release.mjs", import.meta.url));

function stateDirectory() {
  const directory = join(homedir(), ".local", "state", "app-release");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const info = lstatSync(directory);
  if (!info.isDirectory() || info.uid !== process.getuid() || info.mode & 0o077) {
    throw new Error("App release state directory must be owned by the current user and private");
  }
  return directory;
}

function jobDirectory(id) {
  if (typeof id !== "string" || !idPattern.test(id)) throw new Error("Invalid release job ID");
  return join(stateDirectory(), id);
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function putJson(path, value, publish) {
  const temp = join(dirname(path), `.${randomUUID()}`);
  writeFileSync(temp, JSON.stringify(value), { flag: "wx", mode: 0o600 });
  try {
    publish(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
}

function save(directory, receipt) {
  putJson(join(directory, "receipt.json"), receipt, renameSync);
}

// Only one writer can publish a claim, and readers see its full contents at once.
function claim(path, value) {
  try {
    putJson(path, value, linkSync);
    return true;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    return false;
  }
}

function decisionFor(directory) {
  try {
    return readJson(join(directory, "admission.json"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  }
}

function processExists(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code === "ESRCH") return false;
    if (error.code === "EPERM") return true;
    throw error;
  }
}

export async function readJob(id) {
  const directory = jobDirectory(id);
  const path = join(directory, "receipt.json");
  const receipt = readJson(path);
  if (receipt.status !== "queued" && receipt.status !== "running") return receipt;

  let decision = decisionFor(directory);
  if (!decision && Date.now() - Date.parse(receipt.createdAt) >= queueTimeout) {
    const timeout = {
      status: "interrupted",
      error: "Release worker did not start",
      updatedAt: new Date().toISOString(),
    };
    decision = claim(join(directory, "admission.json"), timeout) ? timeout : decisionFor(directory);
  }
  if (!decision) return receipt;
  if (decision.status !== "running") return { ...receipt, ...decision };
  if (processExists(decision.pid)) {
    return receipt.status === "running"
      ? receipt
      : { ...receipt, status: "running", updatedAt: decision.updatedAt };
  }

  // The worker may have finished between the first read and the PID check.
  const latest = readJson(path);
  if (latest.status !== "queued" && latest.status !== "running") return latest;
  return {
    ...latest,
    status: "interrupted",
    error: "Release worker exited before recording an outcome",
  };
}

function plistString(value) {
  return `<string>${value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</string>`;
}

function bootstrap(directory, id) {
  const home = homedir();
  const path = join(directory, "launch.plist");
  const command = [
    "/usr/bin/env",
    "-i",
    `HOME=${home}`,
    `PATH=${dirname(process.execPath)}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin`,
    process.execPath,
    releaseScript,
    "worker",
    id,
  ];
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>${plistString(`local.app-release.${id}`)}
  <key>ProgramArguments</key><array>${command.map(plistString).join("")}</array>
  <key>RunAtLoad</key><true/>
  <key>LaunchOnlyOnce</key><true/>
  <key>ProcessType</key><string>Standard</string>
  <key>Umask</key><integer>63</integer>
</dict>
</plist>
`;
  writeFileSync(path, plist, { flag: "wx", mode: 0o600 });
  execFileSync("/bin/launchctl", ["bootstrap", `gui/${process.getuid()}`, path], {
    env: { PATH: "/usr/bin:/bin" },
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 30_000,
  });
}

export async function startJob(request) {
  for (const field of ["key", "company", "app", "platform", "commit", "version", "build", "lane"]) {
    if (typeof request?.[field] !== "string" || !request[field].trim()) {
      throw new Error(`Release job request requires ${field}`);
    }
  }
  if (process.platform !== "darwin") throw new Error("Background release jobs require macOS");

  const state = stateDirectory();
  const key = createHash("sha256").update(request.key).digest("hex");
  const queue = join(state, `queue-${key}`);
  mkdirSync(queue, { recursive: true, mode: 0o700 });
  const id = randomUUID();
  const directory = join(state, id);
  mkdirSync(directory, { mode: 0o700 });
  const createdAt = new Date().toISOString();
  const receipt = { id, status: "queued", createdAt, updatedAt: createdAt, request };
  let admitted = false;
  try {
    save(directory, receipt);
    // Each generation has one immutable claim. Terminal generations remain
    // available so a competing starter can never replace the wrong claim.
    while (!admitted) {
      const latest = readdirSync(queue).reduce((max, entry) => {
        return /^\d+$/.test(entry) ? Math.max(max, Number(entry)) : max;
      }, 0);
      if (latest > 0) {
        const { id: previousId } = readJson(join(queue, String(latest)));
        const previous = await readJob(previousId);
        if (previous.status === "queued" || previous.status === "running") {
          throw Object.assign(
            new Error(`Release job ${previousId} is already active for this app and platform`),
            { jobId: previousId },
          );
        }
      }
      admitted = claim(join(queue, String(latest + 1)), { id });
    }
    try {
      bootstrap(directory, id);
    } catch (error) {
      const message = Buffer.isBuffer(error.stderr) && error.stderr.toString().trim();
      const failure = message
        ? `Could not launch release worker: ${message}`
        : "Could not launch release worker";
      if (
        claim(join(directory, "admission.json"), {
          status: "failed",
          error: failure,
          updatedAt: new Date().toISOString(),
        })
      ) {
        throw Object.assign(new Error(`Release job ${id}: ${failure}`), { jobId: id });
      }
    }
    return readJob(id);
  } finally {
    if (!admitted) rmSync(directory, { recursive: true, force: true });
  }
}

export async function work(id, execute) {
  const directory = jobDirectory(id);
  const receipt = readJson(join(directory, "receipt.json"));
  const updatedAt = new Date().toISOString();
  if (
    receipt.status !== "queued" ||
    !claim(join(directory, "admission.json"), { status: "running", pid: process.pid, updatedAt })
  ) {
    throw new Error(`Release job ${id} cannot start again`);
  }

  let current = { ...receipt, status: "running", updatedAt };
  save(directory, current);
  const update = (changes) => {
    current = { ...current, ...changes, updatedAt: new Date().toISOString() };
    save(directory, current);
  };
  const stage = (value) => {
    if (typeof value !== "string" || !value.trim())
      throw new Error("Release job stage requires a name");
    update({ stage: value });
  };
  try {
    const result = await execute(receipt.request, stage);
    update({ status: result?.blocked ? "blocked" : "succeeded", result });
    return result;
  } catch (error) {
    update({ status: "failed", error: error instanceof Error ? error.message : String(error) });
    throw error;
  }
}
