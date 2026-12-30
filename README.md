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

## App Release

[app-release](skills/app-release/SKILL.md) handles iOS releases, Android internal
testing, beta instructions and release notes for apps and the web. It checks
the shipped source, preserves existing archives and can run a prepared build
on a logged-in Mac after the agent disconnects. See [Mac setup and recovery](skills/app-release/references/mac.md).

## App Store

[app-store](skills/app-store/SKILL.md) handles listing analytics, conversion,
screenshots, previews and creative uploads. The weekly monitor keeps its
existing state. Update any scheduled command to use `app-store/scripts/listing.mjs`.

## Migrating

Install both skills together. Update agent instructions that name `ios-release`
or `whats-new` to use `app-release`. Replace `app-store-assets` and
`app-store-listing` invocations with `app-store`. Retire the old installations
after checking local edits and scheduled tasks. Keep existing project configuration,
`docs/whats-new.md`, archives and asset directories in place.

```sh
npx skills add builtbycalvin/agent-skills -g --skill app-release app-store -a codex claude-code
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
$app-release configure this repository for releases.
```

Release the configured app to an exact destination:

```text
$app-release release this app to the internal TestFlight group.
```

`app-release` recommends a marketing version when one is not supplied and asks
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
