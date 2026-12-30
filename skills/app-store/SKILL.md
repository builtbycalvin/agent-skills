---
name: app-store
description: "Improve Apple App Store product pages. Diagnose impressions, product page views, downloads, and conversion by source or territory, propose and measure ASO changes, or run a weekly listing monitor. Configure, capture, compose, validate, review, and stage App Store screenshots, app preview videos, product page headers, and search creative. Use app-release for routine release copy, builds, TestFlight, and app version submission."
---

# App Store

Read the repository instructions and choose the workflow that matches the requested outcome.

| Request | Read |
| --- | --- |
| Analyze the listing funnel, propose metadata or creative changes, measure results, or set up weekly monitoring | [Listing workflow](references/listing.md) |
| Configure an asset pipeline, capture or produce media, validate a bundle, or apply approved App Store asset changes | [Asset workflow](references/assets.md) |
| Improve the listing and produce creative | Start with [listing evidence](references/listing.md#diagnose) when available, then use the [asset workflow](references/assets.md) for the requested deliverables. |

Use installed `asc-*` skills for App Store Connect commands and resource discovery. The listing workflow routes keyword research to `asc-aso-audit` and approved listing-field changes to `asc-metadata-sync`. Use `app-release` for routine release copy, builds, TestFlight, and app version submission.

Run the local helpers from the `app-store` skill directory, using absolute paths for project inputs. Existing apps keep asset configuration in `.app-store-assets/` and linked release identity in `.ios-release/`. The listing monitor keeps its existing state directory at `~/.local/state/app-store-listing/<appId>`.

Resolve the target app and profile before account-scoped work. Analytics request creation, metadata edits, asset uploads, placement changes, review submissions, and publishing each require scope in the current request. For combined asset and release work, hand the frozen bundle, exact remote diff, intended version, and authorized stages to `app-release`.
