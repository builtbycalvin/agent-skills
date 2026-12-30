# Destination policy

Use each app's documented voice, glossary, supported locales and eligibility labels. Lead with the clearest benefit in ordinary language. Keep each point specific and brief. Avoid internal names, build numbers, jargon, generic maintenance claims and em dashes. Draft the source language first, then adapt naturally by locale, using Taiwan terminology for zh-Hant. Check every translation against the same facts, restrictions and platform. Show text by destination and locale, with character counts outside copyable text.

| Destination | Output |
| --- | --- |
| Web | Use the existing public changelog and announcement renderer where available. Distinguish publication from automatic presentation. Preserve stable IDs and links. |
| iOS and Android | Use the native catalog, resources, icons and validators for that client. Check version decoding, premium labels and shared ordering. |
| App Store | Follow the iOS archive contract. Include worthwhile fixes even when no in-app item qualifies. |
| Google Play | Write concise release notes per supported store language and target track. Verify current limits and locale mappings against the publishing tool or official documentation, count each localized body and revise over-limit copy without truncating. |
| Beta | Describe concrete flows, expected outcomes and where feedback matters for the exact build. Avoid marketing text. |

## Archive

Keep one reviewable record per app, platform and release in the product repository. Preserve documented paths and historical files. Use the configured iOS archive and validator for iOS. Default new web and Android records to `release-notes/web/<date>.md` and `release-notes/android/<version>.md`. For multiple apps insert the app key before the filename. Preserve an existing canonical changelog in place where it already serves this role. Avoid duplicate prose. Never overwrite another release with a colliding date or version.

For new Markdown records include app, platform, release ID, exact base and target hashes per destination, localized bodies, announcement references, and short evidence for included and excluded changes. Keep auxiliary iOS in-app evidence within the existing Evidence section or linked product catalog. Do not extend strict iOS front matter. Check IDs, ranges, required locales, platform coverage, rendered output and repository validators before returning. Keep drafts, raw diffs, screenshots, credentials, approval state and live store observations out of Git. Follow project Git authority for committing approved content and required app resources.
