# Release notes and metadata scope

Use one normalized `ReleaseNoteSet` per app and marketing version. The tracked Markdown archive is the reviewable source. Canonical ASC metadata and optional TestFlight copy are derived outputs.

## Contents

- [Archive format](#archive-format)
- [Drafting](#drafting)
- [Approval and gate](#approval-and-gate)
- [Metadata policy](#metadata-policy)

## Archive format

Write `<archiveDirectory>/<marketingVersion>.md` with JSON front matter between exact `---` lines:

```markdown
---
{
  "schemaVersion": 2,
  "app": "example",
  "marketingVersion": "2.4.0",
  "sourceCommit": "0123456789abcdef0123456789abcdef01234567",
  "sourceRange": "fedcba9876543210fedcba9876543210fedcba98..0123456789abcdef0123456789abcdef01234567",
  "sourceLocale": "en-US",
  "locales": ["en-US", "zh-Hant"]
}
---

## App Store What's New

### en-US

Find saved items faster with the new search and filters.

### zh-Hant

全新搜尋與篩選功能，讓你更快找到已儲存的項目。

## TestFlight What to Test

### en-US

Try searching a large saved-items list and changing filters.

## Evidence

Used: shipped tag ios/2.3.0, user-visible search and filter changes
Skipped: internal refactor, test-only changes
```

Front matter is identity, not mutable release state. Require one app key, marketing version, full 40-character `sourceCommit`, a range ending at that commit, and the exact configured locale list. Do not add build IDs, submission IDs, approval state, timestamps, or remote observations.

## Drafting

The inspected net code changes in the proved range establish what shipped. Use other sources for what they can add:

- **User-provided facts and approved product language** supply wording, audience and context. When one conflicts with the code, show the conflict and ask.
- **The newest successfully shipped ASC version**, mapped to a repository tag, sets the base of the range.
- **Changelogs, release artifacts, pull requests and plans** are leads. Confirm each claim in the net patch, or with the separate evidence described below, before using it.

Facts that code cannot show, such as a server rollout, need their own evidence.

Resolve the proved shipped tag once, then store its full commit ID as the `sourceRange` base. A tag or branch name is not immutable archived evidence.

If shipped ASC state and tags disagree, stop and present the candidates. Do not silently use the newest tag. Separate customer-visible changes from internal work. Never promise performance, security, compatibility, or behavior that the evidence does not prove.

Draft the source locale first, then present all locales together for approval. Lead with the strongest benefit in the opening sentence. Prefer concrete verbs, short paragraphs, and a small number of meaningful changes. Preserve product names and platform terminology. Localize meaning and tone rather than translating mechanically. Each App Store locale must be nonempty and no longer than 4,000 characters.

TestFlight What to Test is optional and task-oriented. Tell testers what to exercise and what feedback matters. It may share evidence with App Store copy but should not simply duplicate marketing prose.

Optional promotional text uses a `## Promotional Text` section with the same locale headings. When present, require every configured locale and enforce Apple's 170-character limit. Keep it absent when the configured policy is `preserve`.

### Promotional text

Promotional text sits above the description, holds up to 170 characters, and can change at any time without a new version. Apple recommends it for timely news, such as sales or upcoming features, and states that it does not affect search ranking ([Creating your product page](https://developer.apple.com/app-store/product-page/)). Write it for every visitor to the page, not only for owners of one device or users of one feature:

- Lead with the benefit most visitors get. Mention a device-specific or niche feature as a clause, not as the whole message, unless most of the audience can use it.
- Do not open with a version number. Shoppers do not compare versions, and the number dates the copy.
- Never add keywords; the field is not indexed.
- Keep it true for every build that can be live while the text is live. Text can outlive the release it was written for.

Staleness check: on every App Store lane, read the live `promotionalText` for every configured locale, even when policy is `preserve`. When it names an older marketing version, a feature that the release removes or renames, or an expired offer, report it as stale with the exact text and propose a replacement. Do not apply it without approval. `preserve` means do not rewrite silently; it never means do not inspect.

## Approval and gate

Use the tracked .ios-release/config.json app policy and write approved content to `<archiveDirectory>/<marketingVersion>.md`. For standalone tracked edits follow [repository reconciliation](repository.md). Run from the app-release directory before editing and after writing:

```sh
node scripts/release-notes.mjs check --repo "$root" --app "$key" --version "$version" --source-commit "$sha"
```

Verify the recorded base against the shipped commit separately. Reuse valid approved content. For missing notes draft from evidence. For conflicts preserve edits, resolve the reason and revalidate. Never overwrite an unsafe path. TestFlight-only drafts can stand alone without a store archive.

Copy approval is field-level and version-specific. An approved source-locale note authorizes localization drafting, not an ASC write. Approval of the complete locale set authorizes local canonical generation only unless the active request already authorizes metadata application.

For an update, App Store staging and submission require a valid archive matching app, version, source commit, source range, and locales. Missing notes require drafting and approval. Changed source commit, locale policy, or copy invalidates the gate. TestFlight does not use this gate.

On a fresh release, check against the archived `sourceCommit`. On resume after
the release-state commit is synchronized, the checker also accepts that exact
one-parent `releaseCommit` only when its parent is the archived source and its
committed note blob matches the archive. This preserves the immutable source
identity without making an already-pushed release impossible to resume.

The first App Store version has no What's New field. Skip the gate only after a live read proves there is no successfully shipped predecessor. A local empty history is insufficient.

## Metadata policy

| Field | Routine release behavior |
| --- | --- |
| `whatsNew` | Required for App Store updates and derived from the approved archive. |
| TestFlight What to Test | Optional, derived from the same evidence when useful. |
| `promotionalText` | Preserve by default, but always inspect it for staleness and report stale text. Draft an optional suggestion when policy is `suggest` or the text is stale; apply only after approval. |
| description, keywords, subtitle, name | Preserve unless the user explicitly requests listing or ASO work. |
| screenshots and previews | Preserve unless explicitly requested. |

Apply ASO principles to the customer decision, not as keyword stuffing. What’s New can improve clarity and conversion but is not an indexed keyword field. A broader listing change should run as an explicit metadata scope with an audit, per-field diff, canonical validation, dry run, approval, write, and exact readback.

## Verify historical copy landed after a merge

When the approved text was committed separately after a merge, compare the archive with the exact notes commit. Use the full source SHA from the note and the full SHA of the commit that saved the text.

```sh
node scripts/release-notes.mjs history --repo "$root" --app "$key" --version "$version" --source-commit "$source" --notes-commit "$notes"
```

This requires a two-parent merge whose second parent is the recorded source and whose tree exactly matches that source. The next commit must change only the note, and its contents must match the local archive. The usual locale, policy and range checks still apply.

A successful history check exits zero with `status: historical`, the three commits and `valid: false`. Use it to verify historical text or prepare a draft. Compare published text separately with App Store Connect. Only the normal `check` command can satisfy the release-note delivery gate.
