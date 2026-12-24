# Prepare release copy

Automatically load the paired `whats-new` skill for release-copy requests and App Store staging or submission. Resolve the real directory of the `ios-release` skill, then its sibling `../whats-new`. Verify its SKILL.md, references/release-notes.md and scripts/{discover,release-notes}.mjs exist before edits. Treat a same-name project skill only as product guidance. Block if the pair is incompatible. Read its SKILL.md and follow it directly in the current session, including its references/release-notes.md. Do not ask the user to invoke it. Install both siblings together via `npx skills add builtbycalvin/agent-skills -g --skill whats-new ios-release -a codex claude-code` if separately authorized, otherwise report the missing dependency.

For TestFlight alone, use only the beta path when testing instructions are requested or useful. Pass the exact build and group. Skip optional copy if evidence is unavailable. Never require store notes, alter in-app content or block distribution on optional copy.

For a reused artifact, first prove the exact build source and release commit from the archive, release PR or matching build tag. Use that source for discovery and its verified source or release commit for the checker. Keep the synchronized checkout tip separate for Git reconciliation. Never redraft against newer unrelated changes. Stop if build provenance cannot be established.

1. Before any tracked changes, follow [repository.md](repository.md). Pass the clean source commit, app key, marketing version, target build, repository root, locale policy, archive directory and authorized effects to `whats-new`. Resolve the newest shipped ASC version and matching tag. An unshipped upload is insufficient. Skip the store gate only for a live-confirmed first version.
2. For updates run the following from the resolved **whats-new** directory before drafting and again after any revision. On resume use the verified release commit as described in repository.md.

```sh
node scripts/release-notes.mjs check --repo "$root" --app "$key" --version "$version" --source-commit "$sha"
```

3. Reuse a valid, approved archive only after confirming its base matches the shipped commit. For missing notes draft automatically. For conflicts inspect the cause and intervening diff, preserve user edits and repair or reapprove stale content. Never bypass an unsafe path or policy error. Require valid, approved notes before staging or submitting an update.
4. Evaluate iOS in-app eligibility separately even with valid store copy. For a new build preview meaningful changes before archiving. For a reused build never add unbundled content. Present changed copy, localized variants and visuals together for approval before writing tracked release state. Include only approved, repository-permitted paths in the exact release tree. If the release allowlist excludes app edits, defer them to a separate authorized change. A notes-only request stays text-only. Derive canonical metadata from the approved archive and retain delivery here.

Routine releases change only `whatsNew`. The promotional text guidance and staleness check are in the `whats-new` release-notes reference. When policy is `suggest`, draft an optional suggestion and ask for copy approval before applying it. `preserve` leaves the text untouched but still inspected: on every App Store lane, report it when it names an older version, a removed feature, or an expired offer.
