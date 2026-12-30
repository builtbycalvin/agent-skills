#!/usr/bin/env node
import { homedir } from "node:os";
import { join } from "node:path";
import { readJob, startJob, work } from "./jobs.mjs";
import { profile, target, clean, requireThat } from "./machine.mjs";
import { deliver, validateRequest } from "./delivery.mjs";

function inspect(company) {
  const p = profile(company);
  const checks = [];
  for (const [app, entry] of Object.entries(p.apps)) {
    for (const platform of ["ios", "android"]) {
      if (!entry[platform]) continue;
      try {
        target(p, app, platform);
        checks.push({ app, platform, localFiles: "present" });
      } catch (error) {
        checks.push({ app, platform, blocked: error.message });
      }
    }
  }
  requireThat(checks.length, "No targets configured");
  return {
    company,
    checks,
    blocked: checks.some((c) => c.blocked),
    scope: "Local files only. No signing or remote access tested.",
  };
}

async function main([command, name, ...args]) {
  if (command === "status" && !args.length) return readJob(name);
  if (command === "worker" && !args.length) {
    return work(name, (request, stage) => {
      if (request.lane === "doctor") return inspect(request.company);
      stage("check local configuration");
      const p = profile(request.company);
      const t = target(p, request.app, request.platform);
      return deliver(
        request,
        t,
        p,
        join(homedir(), ".local/state/app-release", name, "artifacts"),
        stage,
      );
    });
  }
  if (command === "doctor" && !args.length) {
    const report = inspect(name);
    if (report.blocked) process.exitCode = 1;
    return report;
  }
  if (command === "probe" && !args.length) {
    profile(name);
    return startJob({
      key: "doctor/" + name,
      company: name,
      app: "doctor",
      platform: "mac",
      commit: "none",
      version: "none",
      build: "none",
      lane: "doctor",
    });
  }
  if (command === "start" && [6, 7].includes(args.length)) {
    const [app, platform, lane, commit, version, build, notes] = args;
    const input = { company: name, app, platform, lane, commit, version, build, notes };
    validateRequest(input);
    const { repo, config } = target(profile(name), app, platform);
    clean(repo, commit);
    return startJob({ ...input, repo, key: platform + "/" + config.id });
  }
  throw new Error(
    "Use doctor PROFILE | probe PROFILE | status ID | start PROFILE APP PLATFORM LANE SHA VERSION BUILD [NOTES]",
  );
}

try {
  console.log(JSON.stringify(await main(process.argv.slice(2)), null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
