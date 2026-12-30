# Release jobs on a Mac

Use the worker for a prepared, reviewed, clean source commit. The agent still handles version selection, source synchronization, required tests, simulator checks, review, release notes, repository policy and any follow-up merge. A release that requires archiving staged changes before committing must follow [repository reconciliation](repository.md) and its project runbook in the foreground. Never archive it again through this worker.

Use a trusted checkout that will stay unchanged for the duration. Run as the logged-in owner. The Mac must remain awake and logged in. Grant local access during setup and prove the actual keychain and signing path while locked before relying on unattended runs. A one-shot launchd job runs independently after the terminal exits. It does not survive logout or reboot.

## Install and restore

Use Node 22.20+, full Xcode, Git, the project's build dependencies and a recent ASC CLI supporting build-scoped TestFlight group lookup. Check local help before delivery. The worker starts with HOME and PATH, including Homebrew. It does not load shell startup files or inherited tokens. Install required tools on that path.

Keep one owner-only file at `~/.config/app-release/<profile>.json` with mode 600. Back up that file in a private password manager. Use absolute paths or paths starting with `~/`. Keep all keys, tokens and passwords outside it. Here is an example.

```json
{
  "schemaVersion": 1,
  "ascProfile": "example",
  "teamId": "EXAMPLETEAM",
  "signing": "~/.config/example/ios-signing.json",
  "developerDir": "/Applications/Xcode.app/Contents/Developer",
  "apps": {
    "demo": {
      "repo": "~/Projects/demo",
      "ios": {
        "id": "org.example.demo",
        "appId": "123456789",
        "driver": "xcode",
        "symbols": {
          "project": "12345",
          "host": "https://us.posthog.com",
          "dotenv": "~/.config/example/symbols.env",
          "hook": "scripts/upload-symbols.sh"
        }
      },
      "android": {
        "id": "org.example.demo",
        "javaHome": "/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home",
        "sdk": "~/Library/Android/sdk",
        "sdkPlatform": "android-35",
        "buildTools": "35.0.0",
        "helper": "~/.config/example/release-helper",
        "gradle": "apps/android/app/build.gradle.kts",
        "bundle": "apps/android/app/build/outputs/bundle/release/app-release.aab"
      }
    }
  }
}
```

Omit unused platforms. For iOS, restore the Apple team key file and a JSON file at the signing path containing `keyId`, `issuerId` and the absolute `keyPath`. Both files need mode 600. Re-enroll the named ASC profile on this Mac. Check that the app key, bundle, App Store ID and group agree with the tracked configuration and live service. Restore the ignored profile binding as described in [configuration](configuration.md).

- `xcode` runs the configured XcodeGen project generator if present, ASC archive, ordered postArchive hooks, and export. The runner snapshots the repository root ExportOptions.plist if present. It checks for a local App Store export and rejects a conflicting team before archiving. Without a plist it generates local export options for the configured team. Keep all required hooks in the repository. A configured symbols hook receives POSTHOG_CLI_DOTENV_FILE. Its file must contain just POSTHOG_CLI_PROJECT_ID, POSTHOG_CLI_HOST and POSTHOG_CLI_API_KEY, mode 600. The hook must verify the intended project and fail on upload errors.
- `package` delegates generation, signing, all symbol uploads and export to `bun run ios:archive -- --version VERSION --build BUILD`. It must use the configured signing and symbol locations itself and emit JSON with commit, tree, ipa and dsyms on stdout. A `git:` dotenv path is relative to the common Git directory. Omit symbols only if the app has no such requirement.
- `ios-scripts` supports the reviewed `scripts/ios.sh deploy --skip-group` contract below. Set `scripts` to the shared checkout path and `scriptsCommit` to its reviewed full Git SHA in the private iOS profile. Check both repositories before changing the pin.
- `manual` disables unattended iOS execution for a repository with a dedicated deploy procedure.

The Android adapter requires a reviewed Bun project with literal Kotlin applicationId, versionName and versionCode, an `android:bundle` script and an `android:upload --bundle PATH --notes TEXT` script restricted to Play internal testing. The project module apps/android/upload.ts must export packageName and readBundle(path) with versionCode. The uploader must check the certificate and duplicate codes, commit the edit and read back the track, reporting “Version code N is rolled out to internal testing.” or “version code N is a draft release”. A draft needs manual rollout. Preserve the AAB with its R8 mapping. Signing, Play credentials and any required symbol uploads belong to the project scripts. Enroll the optional owner-only helper with mode 700. Use the normal project workflow for other contracts.

## Project wrapper with a build bump

Use only with the reviewed Bash 4+ wrapper, tracked XcodeGen project and no symbol hooks. The wrapper must honor the selected ASC profile, use a local App Store export and support skipping group assignment. Install the repository-pinned XcodeGen, jq and GitHub CLI. Authenticate gh for the private repository. Configure a local Git identity. Confirm the release configuration builds and follow project checks before queueing.

Use the existing marketing version and the next build above both the project and Apple. Run this read-only background check first.

```sh
node scripts/release.mjs start example demo ios check "$sha" "$version" "$build"
```

The check verifies the app, internal group, clean main revision against GitHub, successful Quality result and successful database deployment at the latest first-parent change to supabase/migrations. It never starts the wrapper. Use the internal command below only when authorized to upload, distribute and make a local release commit.

The worker runs the wrapper in a private clone of main. It checks the exported IPA and both tracked build-number changes before upload, then verifies processing and handles group assignment once. The original checkout remains unchanged. Reconcile the local commit from the receipt's checkout using the project release process. Nothing pushes automatically. On interruption inspect `artifacts/release.ipa.upload` in the job directory. A started upload has an uncertain outcome. A confirmed upload can still need a local commit or group assignment. Always verify Apple before retrying.

## Check and run

Run these commands from the installed skill directory. Doctor checks file prerequisites only. Probe runs the same check in the background, with no signing or remote changes. A blocked result lists the first missing prerequisite per target. Recheck after fixing it.

```sh
node scripts/release.mjs doctor example
node scripts/release.mjs probe example
node scripts/release.mjs status "$job"
```

Only start a job after resolving exact app, version, build, source, destination and approval. Verify any Apple automatic distribution rules before uploading. Upload makes no explicit group assignment, but existing all-build groups may receive the build. Use internal only for the single verified internal group. Play internal commits a release, so a request to upload a file alone is insufficient. Never infer permission to publish publicly.

```sh
node scripts/release.mjs start example demo ios upload "$sha" "$version" "$build"
node scripts/release.mjs start example demo ios internal "$sha" "$version" "$build"
node scripts/release.mjs start example demo android internal "$sha" "$version" "$code" "$approvedNotes"
```

Choose one command per target. Return the job ID. Read status until terminal when connected. A queued job proves nothing about delivery. Any agent can resume inspection with the ID. Look for receipts under ~/.local/state/app-release/<id>/receipt.json if the session was lost. Never put secrets in arguments or notes. Job files and artifacts stay local.

After a failure, interruption or uncertain result, first check the exact app, build, symbol upload, track and group on the service. Resume only missing work using the project runbook or [iOS workflow](ios.md). Never repeat an upload based on an absent receipt. Do not run a concurrent Play check during an edit. The worker refuses overlapping jobs per platform and app ID, but cannot prevent independent external commands.
