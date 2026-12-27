# Agent skills

Reusable coding-agent workflows by [Calvin](https://github.com/builtbycalvin).

## Design Council

[design-council](skills/design-council/SKILL.md) runs only when you ask.
Use `$design-council` in Codex or `/design-council` in Claude Code.

```text
$design-council Review this checkout screen in chat. Keep the layout.
$design-council Make the drawer follow my drag and settle smoothly.
```

Impeccable handles design and implementation by default. The council
uses [Hallmark](https://github.com/Nutlope/hallmark) for new marketing
and landing pages and [No Slop UI](https://github.com/LeoStehlik/no-slop-ui)
for UI reviews. To redesign an existing page with Hallmark, name it
explicitly. Emil Kowalski’s skills cover interaction and motion. Intent
covers product strategy, journeys and information architecture.

The council checks only the skill needed for the task. If it’s missing,
it offers to install it and continues with a fallback unless you required
that provider. Installation needs your approval.

It starts with project context, approved screens and provider evidence.
It draws on real products only when a substantial new direction is still
open. When in scope, it checks the rendered design against one user task
and flags generic choices. It learns preferences only when you ask,
using `learn-taste` when available.

Install just Design Council. The providers are available separately.

```sh
npx skills@latest add builtbycalvin/agent-skills -g --skill design-council -a codex claude-code
```

## Finish PR

[finish-pr](skills/finish-pr/SKILL.md) takes the current change or a named PR
through independent review, fixes, PR creation, CI and review monitoring, and
confirmed merge. It resumes from existing evidence and reuses an existing PR.

It uses the user's or repository's configured workflows. It explicitly loads
installed pstack, Compound Engineering, or project-local skills for the phases
they cover. Neither skill pack is required. Uncovered phases use the host's
review and forge tools. Missing required capabilities block the affected phase.

```text
$finish-pr review this change, open and babysit the PR, then merge.
$finish-pr finish PR #123, but stop before merging.
```

An explicit `finish-pr` request authorizes its normal workflow through merge.
Once green, it merges without asking for approval again. This authority includes
existing automatic build, release, and deployment jobs triggered by the merge.
Narrower instructions and repository protections still apply. Automatic skill
selection does not add authority. A queued merge is not a completed merge.

## What's New

[whats-new](skills/whats-new/SKILL.md) checks actual Git diffs and platform availability
before preparing localized web, iOS, Android, store and beta announcements.
It preserves product-specific presentation and owns the iOS archive validator.
Use `$whats-new` in Codex or `/whats-new` in Claude Code. Install both skills
together for iOS so the validator can import the shared configuration parser.

```sh
npx skills add builtbycalvin/agent-skills -g --skill whats-new ios-release -a codex claude-code
```

Move project-specific instructions into `docs/whats-new.md` before retiring
same-name local skills and their aliases. Keep existing archives in place.

## iOS Release

[ios-release](skills/ios-release/SKILL.md) configures, inspects, prepares, and
releases iOS apps through one entry point. It keeps portable policy in tracked
`.ios-release/config.json`, keeps the ASC profile binding in ignored
`.ios-release/local.json`, resolves the app and version, and automatically uses
`whats-new` for App Store and optional TestFlight copy.

It never stores credentials or standing release authority. Exact release
requests authorize their stated TestFlight or App Store lane. An explicit
internal TestFlight release also authorizes its release PR. When a release
changes tracked state, the skill commits the exact archived tree on a release
branch. It uses `finish-pr` to verify the PR before upload and merge it after
App Store Connect readback.
Git tags, tag pushes, and GitHub releases remain separate effects.

## App Store Assets

[app-store-assets](skills/app-store-assets/SKILL.md) configures and coordinates
app-agnostic screenshots, app preview videos, product page headers, and search
creative assets. It reuses installed ASC skills for capture, validation, upload,
and placement mechanics. Portable asset policy stays separate from ignored
machine bindings and run state. A local bundle helper detects changes after review.
Device framing uses real Apple bezels from one machine-wide store, resolved by
device key and never committed.

The skill includes offline `init` and `doctor` commands for consistent repository
setup and validation. Run them from the skill directory with `--repo` pointing to
the app repository. See the [configuration contract](skills/app-store-assets/references/configuration.md).

```text
$app-store-assets configure this repository for App Store asset production.
$app-store-assets prepare a local screenshot and header bundle for review.
```

Routine `ios-release` runs preserve assets. Asset upload, assignment, review, and
publication require their stated scope. The skill documents browser/manual
fallbacks and does not claim that an upload proves storefront publication.

## App Store Listing

[app-store-listing](skills/app-store-listing/SKILL.md) diagnoses a product page
from App Store Connect analytics. It turns the standard Discovery and Engagement
and Downloads reports into funnel snapshots by source and territory, compares
them with a volume floor and a significance test, and maps each weak stage to the
listing fields that drive it. Proposals go to their owners: `whats-new` for
release copy, `app-store-assets` for media, and the ASC skills for keywords and
field writes.

The `monitor` command is app-agnostic. Schedule one weekly task per app with
that app's ID, profile, and analytics request; it exits 0 when quiet and 3 when
it has findings. It never writes to App Store Connect.

```text
$app-store-listing why did conversion drop last week?
$app-store-listing propose subtitle and screenshot changes from the funnel.
```

## Prerequisites

All skills require an agent with skill support.

`finish-pr` requires authenticated forge access and an independent review
capability. pstack and Compound Engineering are optional integrations.

The iOS skills require these tools:

- Node.js 22.20.0 or newer and npm for `npx` and the local helpers.
- App Store Connect CLI 5.x and the current
  [ASC skill pack](https://github.com/rorkai/app-store-connect-cli-skills).
- Xcode and the signing setup required by the target app for local builds.
- Authenticated GitHub CLI when repository synchronization requires GitHub access.

## Install

Install all skills from this repository:

```bash
npx skills@latest add builtbycalvin/agent-skills -g
```

## Use

Configure an iOS app repository for releases:

```text
$ios-release configure this repository for releases.
```

Release the configured app to an exact destination:

```text
$ios-release release this app to the internal TestFlight group.
```

`ios-release` recommends a marketing version when one is not supplied and asks
for confirmation before changing it. App Store staging and submission require
approved release notes for updates; TestFlight does not. It uses installed ASC
skills for current CLI mechanics and does not persist credentials or release
authority.

## Update

Update installed skills:

```bash
npx skills@latest update
```

## License

MIT licensed. See [LICENSE](LICENSE).
