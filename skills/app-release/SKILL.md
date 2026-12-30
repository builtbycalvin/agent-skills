---
name: app-release
description: "Prepare, sign, upload or check iOS and Android builds, TestFlight, Google Play internal testing, App Store submissions and unattended Mac jobs. Write or review What's New, changelogs, in-app highlights, localized release notes and beta instructions for apps and web."
---

# App Release

Read the project's instructions and use only the workflows the request needs.
Run bundled scripts from this skill's directory with Node 22.20 or newer.

- For release copy alone, follow [What's New](references/whats-new.md). Drafting never authorizes delivery.
- For iOS, follow [iOS release](references/ios.md) including its repository, version and approval checks. Keep existing `.ios-release` configuration.
- For Android internal testing or a background run on a Mac, read [Mac setup and execution](references/mac.md). A Mac profile selects tools and targets. It grants no authority.
- For listing optimization, screenshots, previews or search creative, use `app-store`. Routine releases preserve those fields and assets.

For both platforms, resolve each destination, commit, version and build separately.
An upload alone never authorizes adding testers, changing tracks or submitting for review.
Run jobs serially when they share a checkout. Report each platform's verified result
and any remaining review, merge or rollout. Do not repeat a step performed by a project script.
