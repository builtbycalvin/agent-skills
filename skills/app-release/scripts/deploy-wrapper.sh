#!/usr/bin/env bash
set -euo pipefail
# Run the reviewed wrapper in the job's private clone. Keep its build bump and
# local commit, but let the worker confirm processing and assign the exact group.
umask 077
readonly verifier="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/verify-wrapper.mjs"
xcodebuild() {
  command xcodebuild "$@" -authenticationKeyPath "$SIGN_PATH" \
    -authenticationKeyID "$SIGN_ID" -authenticationKeyIssuerID "$SIGN_ISSUER"
}
asc() {
  if [[ "$*" == "builds list --app $EXPECTED_APP --limit 1" ]]; then
    # The wrapper consumes just data[0].attributes.version as a lower bound.
    # Include Apple upload reservations even before a processed build exists.
    local observed
    observed="$(command asc --profile "$EXPECTED_PROFILE" builds next-build-number \
      --app "$EXPECTED_APP" --platform IOS --output json)" || return 1
    jq -ce --arg approved "$EXPECTED_BUILD" '
      (.nextBuildNumber | tonumber) as $next |
      select($next > 0 and $next <= ($approved | tonumber)) |
      {data:[{attributes:{version:(($next - 1) | tostring)}}]}
    ' <<< "$observed"
    return
  fi
  [[ $# == 6 && "$1 $2 $3 $4 $5" == "builds upload --app $EXPECTED_APP --ipa" ]] || return 1
  [[ "$6" == "$IPA_PATH" && "$NEW_BUILD_NUMBER" == "$EXPECTED_BUILD" ]] || return 1
  [[ "$(git rev-parse HEAD)" == "$EXPECTED_COMMIT" ]] || return 1
  ARCHIVE_INFO="$ARCHIVE_PATH/Info.plist" "$NODE_BIN" "$verifier" "$6" || return 1
  printf 'started\n' > "$SAVED_IPA.upload" || return 1
  command asc --profile "$EXPECTED_PROFILE" "$@" --wait || return 1
  printf 'confirmed\n' > "$SAVED_IPA.upload"
}
source scripts/ios.sh deploy --skip-group
