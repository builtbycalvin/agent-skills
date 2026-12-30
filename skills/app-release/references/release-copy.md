# Prepare release copy

Read [What's New](whats-new.md) and [the iOS archive rules](release-notes.md). Run the bundled tools from the app-release directory. Treat any project-specific writing guide as product guidance.

For TestFlight alone, use only the beta path when testing instructions are requested or useful. Pass the exact build and group. Skip optional copy if evidence is unavailable. Never require store notes, alter in-app content or block distribution on optional copy.

A valid notes check verifies the content and source relationship only. Independently match the requested build number and version to the archived app and the release tree. A later text-only commit or an equivalent merge tree cannot establish binary provenance. If historical copy landed separately after a merge, run the [history check](release-notes.md#verify-historical-copy-landed-after-a-merge) and report the source, merge and notes commits. Use the verified historical patch for a draft only. Keep the direct-parent and approved-copy requirements for delivery.

For a reused artifact, first prove the exact build source and release commit from the archive, release PR or matching build tag. Use that source for discovery and its verified source or release commit for the checker. Keep the synchronized checkout tip separate for Git reconciliation. Never redraft against newer unrelated changes. Stop if build provenance cannot be established.

1. Before any tracked changes, follow [repository.md](repository.md). Pass the clean source commit, app key, marketing version, target build, repository root, locale policy, archive directory and authorized effects to the copy workflow. Resolve the newest shipped ASC version and matching tag. An unshipped upload is insufficient. Skip the store gate only for a live-confirmed first version.
2. For updates run the following from the **app-release** directory before drafting and again after any revision. On resume use the verified release commit as described in repository.md.

```sh
node scripts/release-notes.mjs check --repo "$root" --app "$key" --version "$version" --source-commit "$sha"
```

3. Reuse a valid, approved archive only after confirming its base matches the shipped commit. For missing notes draft automatically. For conflicts inspect the cause and intervening diff, preserve user edits and repair or reapprove stale content. Never bypass an unsafe path or policy error. Require valid, approved notes before staging or submitting an update.
4. Evaluate iOS in-app eligibility separately even with valid store copy. For a new build preview meaningful changes before archiving. For a reused build never add unbundled content. Present changed copy, localized variants and visuals together for approval before writing tracked release state. Include only approved, repository-permitted paths in the exact release tree. If the release allowlist excludes app edits, defer them to a separate authorized change. A notes-only request stays text-only. Derive canonical metadata from the approved archive and retain delivery here.

Routine releases change only `whatsNew`. The promotional text guidance and staleness check are in [release-notes.md](release-notes.md). When policy is `suggest`, draft an optional suggestion and ask for copy approval before applying it. `preserve` leaves the text untouched but still inspected: on every App Store lane, report it when it names an older version, a removed feature, or an expired offer.
