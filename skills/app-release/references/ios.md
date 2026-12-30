# iOS release

Own the request from repository setup through exact remote readback. Infer the app and release intent from evidence. Ask only when a remaining choice changes the target, version, copy, or allowed effect.

Keep portable policy in tracked-candidate `.ios-release/config.json` and the machine's ASC profile binding in ignored `.ios-release/local.json`. Never store credentials, current versions or builds, readiness, approvals, observations, or standing release authority in either file.

Resolve required leaf skills before changing the repository or App Store Connect. Do not hardcode skill installation paths or install missing skills without separate authorization. Return `blocked` with the missing skill names and installation guidance. Use `asc-cli-usage` for current commands and flags. Check the relevant `--help` even when a leaf skill supplies an example; reconcile stale examples with current help. Return `blocked` if the required operation cannot be resolved. Request `--output json` when parsing command results.

## Classify authority

Choose the narrowest intent supported by the request.

| Request | Authorized result |
| --- | --- |
| configure, set up, initialize | Inspect and create or update release configuration. No release effect. |
| refresh, maintain, doctor | Reconcile configuration with read-only evidence. No release effect. |
| check, inspect, status, diagnose, ready | Read-only release inspection. |
| draft release notes | Return proposed copy only. No tracked changes or ASC write. |
| update release notes | After approval, create or revise the local archive and requested canonical metadata. No ASC write. |
| prepare, build, archive | Local version, build, archive, and export work stated by the request. No upload. |
| upload | Prepare an exact artifact when needed, then upload it. Do not distribute or submit. |
| release to internal TestFlight | Prepare and upload when needed, then distribute the exact build to the resolved internal group. |
| release to external TestFlight | Prepare and upload when needed, then complete beta review and distribute to the resolved external group. |
| stage for the App Store | Prepare and upload when needed, require approved release notes, stage the exact version and build, apply authorized metadata, and validate. Do not submit. |
| submit or release to the App Store | Prepare and upload when needed, require approved release notes, stage and validate the exact version and build, then create one review submission. |
| update listing metadata or ASO | Audit and change only the named fields. This is separate from a routine release unless explicitly combined. |

The bare word `release` uses `defaultIntent` only when the user explicitly configured it. Otherwise ask for internal TestFlight, external TestFlight, App Store staging, or App Review. Creating or pushing a Git tag, creating a GitHub release, changing testers or groups, and rewriting listing metadata are separate effects.

An exact imperative authorizes the effects in its row. State the exact effect plan before the first remote write. Do not ask for redundant confirmation when app, lane, version, copy, build provenance, and effects are already explicit or already approved during this run.

An explicit internal TestFlight release includes its required release branch, PR, and merge after review and required checks pass. Treat this as one workflow and carry its scope into `finish-pr`. Respect narrower repository rules and execution approvals. For other lanes, resolve Git authority from the request and repository policy. Ask only for missing authority, with the exact change ready for review.

## Configure a project

Read [configuration.md](configuration.md).

1. Resolve the Git root. Read repository instructions, canonical project files, generators, and release documentation before generated Xcode output.
2. From this skill's directory, run `node scripts/config.mjs init --repo <root>`. For V1, run migration in plan mode first. The helper creates the strict tracked and local split without overwriting existing files.
3. Discover shipping apps, bundle IDs, App Store IDs, source roots, Xcode containers and any project generator, schemes, release configurations, TestFlight groups, metadata paths, locales, tone, and existing note archives.
4. Propose the portable configuration. During initial setup, select a repository-visible archive location using this order: documented convention, one existing safe archive, `release-notes/ios/<app-key>` for a multi-app repository, then `release-notes` for a single app. Ask only if multiple valid locations remain.
5. Inspect `asc auth status --output json` without printing credential material. Never switch the active profile. Put only the chosen profile name in `local.json`, and pass it as the global `--profile <name>` on every app-scoped command.
6. Resolve app IDs through `asc-id-resolver`. Resolve groups only when setup or the selected lane needs them. Preserve configured identity and report a conflict when fresh evidence disagrees.
7. Run `node scripts/config.mjs doctor --repo <root> [--app <key>]`. Resolve evidence-backed missing values and present user choices for the rest.

Configuration is suitable to commit because it contains portable selectors and policy. `.ios-release/.gitignore` keeps `local.json`, backups, and future machine-local files ignored while exposing only `.gitignore` and `config.json`.

## Resolve the app and version

Resolve the app by explicit key, display name, or alias, then a unique `sourceRoot` containing the current path, then `defaultApp`, then the sole shipping app. Stop with evidence-backed candidates on ambiguity. Before any remote effect, verify that the named profile can read the configured app and that app ID, bundle ID, platform, and selected group match live ASC data.

Accept an explicit marketing version after checking repository and ASC conflicts. Otherwise recommend one version from current evidence:

- use the repository version when it is already ahead of the newest shipped version;
- recommend a patch for fixes and small maintenance work;
- recommend a minor version for a new user-visible capability;
- recommend a major version only when the user states a breaking or product-level reset.

Show the current shipped version, repository version, evidence category, and recommendation. Obtain confirmation before changing a marketing version. Version confirmation does not authorize an upload, distribution, staging, or submission that the request did not already authorize.

## Check the App Store path early

Run these read-only checks before building. They are cheap to read and expensive to discover at submission time.

- **App Store staging, submission, or readiness requests:** run every check and report blockers before building.
- **TestFlight, build, and upload lanes:** check what the available read-only evidence supports and report gaps in one short advisory note. Do not request App Privacy answers, screenshots, release-copy approval, or store-media decisions. Ask only when missing information blocks the requested operation.
- **Other requests**, such as release notes or diagnosis, follow their own row in the authority table.

The checks:

- **Pending version.** List the app's versions. App Store Connect creates a new version only after the current one is Ready for Distribution ([Create a new version](https://developer.apple.com/help/app-store-connect/update-your-app/create-a-new-version)). When a version is Waiting for Review or In Review, the new version cannot be staged until that one is approved, or until it is removed from review, which loses its queue position. Say this at planning time and let the user choose; never remove a version from review without explicit approval.
- **Privacy label drift.** Compare the app's `PrivacyInfo.xcprivacy` collected data types, linkage, tracking, and purposes with the App Privacy answers in App Store Connect. The answers are not readable through the API. On an App Store lane, ask for the current answers or a screenshot when unavailable. On a TestFlight, build, or upload lane, report the comparison as unverified and continue. Report each mismatch, especially data declared linked in the manifest but answered "not linked" in App Store Connect. The user edits the label on the website.
- **Prepared but unplaced media.** Look for new store assets in the repository's asset paths (screenshots, previews, header and search creative) that are not yet placed on the target version. Ask whether they ship with this version before submitting: a version in review rejects new placements, so adding them later means withdrawing the version and losing its queue position. A request for "copy" covers text fields only; it is not approval to upload media, and media is not something to skip silently.
- **Localization gaps.** For each configured locale, scan the app's string catalog for missing or untranslated entries, including plural and device variants. A string that falls back to the source language in a translated UI is a shipping defect, not a cosmetic note.

## Prepare release copy

Read [release-copy.md](release-copy.md) for release-copy requests, App Store staging or submission, and TestFlight runs where testing instructions are requested or useful. It loads the [What's New workflow](whats-new.md), which owns drafting, localization, promotional text, and the archive check. Setup, status, build-only, and upload-only requests do not initiate content edits.

- An App Store update requires valid, approved notes before staging or submission. Skip this only for a live-confirmed first version.
- TestFlight never requires store notes, alters in-app content, or waits for optional copy.
- Routine releases change only `whatsNew`. On every App Store lane, also read the live promotional text and report it as stale when it names an older version, a removed feature, or an expired offer.
- Description, keywords, subtitle, name, screenshots, and other listing fields require an explicit metadata or ASO intent. When requested, load `app-store` for evidence-backed recommendations and `asc-metadata-sync` for canonical validation and writes.

## Build and execute

Inspect repository release instructions, package scripts, wrappers and build phases before choosing a command. Prefer the repository's required workflow. List its actual effects before running it, including symbol uploads, commits, group assignments and submissions. A command named archive can upload symbols. For a no-upload trial, skip every command with upload effects, including post-archive hooks, unless a verified offline mode disables them. Report what could not be tested.

Keep a project-owned archive and its checks together. Do not rearchive, repeat hooks or redistribute after a wrapper completes those steps. Verify the resulting build and any required repository state independently. If a wrapper depends on the default profile, verify it honors a process-scoped ASC_PROFILE or uses the intended profile already. Never switch the machine default. If a required wrapper is absent, report the missing dependency instead of substituting a different deployment path.

For a generic export, check the repository's ExportOptions.plist and use local export. Reject a mismatched team or an upload destination before archiving. On Macs with only Command Line Tools selected, set DEVELOPER_DIR for the process to the verified full Xcode developer directory.

For lanes that can change tracked state, follow [repository.md](repository.md). Before archiving, verify App Store Connect access for the exact target and resolve the Git destination, permissions, and review workflow when a PR is required. State the app, version, build, source commit, release destination, PR target, and required checks. When a release PR is required, verify it through review and checks before upload. After App Store Connect readback, merge that verified PR.

For a reused artifact, first prove its exact build source and release commit from the archive, release PR, or matching build tag. Stop if build provenance cannot be established.

When `xcode.generator` is configured, run that generator from the synchronized commit before every build, archive, or export, then confirm the configured container exists. Treat the regenerated container as the canonical generator output, not as a tracked release-state path.

When `xcode.postArchive` is configured, run each hook in order after every successful archive and before export or upload. Run it from the repository root as `<hook> <absolute .xcarchive path>` and record its exit status. Never run hooks for a dry run, a failed archive, or a reused artifact this run did not archive. A hook does not widen the allowed effects. If a hook fails, stop before any upload and return `blocked`, or `partial` when an earlier repository or remote effect already happened. Report each hook's path and outcome in the final status.

Load only the leaf skills needed for changing mechanics:

| Need | Owning skill |
| --- | --- |
| ASC commands, flags, output, and authentication | `asc-cli-usage` |
| App, build, version, group, tester, or submission IDs | `asc-id-resolver` |
| Versioning, build, archive, export, validation, or upload | `asc-xcode-build` |
| Build processing and lookup | `asc-build-lifecycle` |
| TestFlight groups, beta review, notes, and distribution | `asc-testflight-orchestration` |
| App Store staging and submission | `asc-release-flow` |
| Canonical metadata validation and writes | `asc-metadata-sync` |
| Listing and ASO review when explicitly requested | `app-store` |
| Readiness blockers, stuck review, cancellation, or retry | `asc-submission-health` |
| Signing diagnosis or setup | `asc-signing-setup` |
| An explicitly requested canonical resumable workflow | `asc-workflow` |
| Review, checks, and verified merge of the release PR | `finish-pr` |

Do not copy their command recipes here and do not use `asc-workflow` by default. Preserve this skill's narrower effect boundary when a leaf supports broader operations.

Use the command's resource-specific selector after resolution: `--build-id` for builds, `--version-id` for versions, and `--id` for `apps view`. For app-scoped build-number lookup, pass the configured `--platform` and marketing version, then retain the returned build ID. Never rediscover an uploaded build through an unqualified latest query. After every remote write, read back the exact app, build, version, group, localization, or submission. A successful exit or dry run is not proof.

For signing fetch or sync push with `--device`, use `--create-missing` only when creating missing provisioning profiles is authorized. Route signing sync secrets through the signing skill's supported secret input; keep them out of release configuration.

If a write times out or returns malformed output, mark the effect `remote-unknown` and inspect live state before retrying. Never repeat an upload while that version and build outcome remains unknown. Continue from observed state and report `partial` when remote and repository outcomes differ.

Return `completed`, `partial`, `blocked`, or `configured`. Include exact versions, commits, the release PR and merge state when applicable, remote IDs, post-archive hook outcomes, readback, remaining uncertainty, and one safe next action. Never describe a partial release as successful or widen authority to repair an adjacent problem.
