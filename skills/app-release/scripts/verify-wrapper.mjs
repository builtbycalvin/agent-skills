import { verifyIPA } from "./delivery.mjs";
import { execFileSync } from "node:child_process";
import { git, requireThat } from "./machine.mjs";
import { copyFileSync, constants, readFileSync } from "node:fs";

const env = process.env;
const ipa = process.argv[2];
verifyIPA(
  process.cwd(),
  {},
  ipa,
  { id: env.EXPECTED_ID },
  {
    build: env.EXPECTED_BUILD,
    version: env.EXPECTED_VERSION,
  },
);
const summary = execFileSync(
  "/usr/bin/plutil",
  ["-extract", "ApplicationProperties.Team", "raw", "-o", "-", env.ARCHIVE_INFO],
  { encoding: "utf8" },
);
if (summary.trim() !== env.EXPECTED_TEAM) throw new Error("Unexpected signing team");
copyFileSync(ipa, env.SAVED_IPA, constants.COPYFILE_EXCL);

const repo = process.cwd();
const project = env.EXPECTED_PROJECT + "/project.pbxproj";
for (const path of ["project.yml", project]) {
  const before = git(repo, "show", "HEAD:" + path);
  const expected = before.replace(
    /(CURRENT_PROJECT_VERSION\s*[:=]\s*)"?\d+"?/g,
    (_, prefix) => prefix + env.EXPECTED_BUILD,
  );
  requireThat(
    expected !== before && expected === readFileSync(path, "utf8").trim(),
    "Expected only the approved project build bump",
  );
}
git(repo, "add", "--", project, "project.yml");
requireThat(
  git(repo, "diff", "--cached", "--name-only").split("\n").sort().join("\n") ===
    [project, "project.yml"].sort().join("\n") &&
    !git(repo, "diff", "--name-only") &&
    !git(repo, "ls-files", "--others", "--exclude-standard"),
  "Unexpected project changes",
);
