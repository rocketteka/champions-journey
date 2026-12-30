#!/usr/bin/env bash
# Local simulator only. A release build ignores the demo argument.
set -euo pipefail
cd "$(dirname "$0")/.."

skip_build=false
if [[ "${1:-}" == "--no-build" ]]; then
  skip_build=true
  shift
fi
journey_device="${1:-}"
if [[ -z "$journey_device" ]]; then
  journey_device="$(xcrun simctl list devices available -j | python3 -c 'import json,sys; ds=[d for group in json.load(sys.stdin)["devices"].values() for d in group if "iPhone" in d["name"]]; print(next((d["udid"] for d in ds if d["state"] == "Booted"), ds[0]["udid"] if ds else ""))')"
fi
if [[ -z "$journey_device" ]]; then
  echo "No iPhone simulator is installed. Create one in Xcode, or pass an iPad simulator UDID."
  exit 1
fi
if [[ "$skip_build" != true ]]; then
  if [[ ! -d node_modules ]]; then npm ci; fi
  npm run ios:prepare
  xcodebuild -project ios/RoboLab.xcodeproj -scheme JourneyDemo \
    -configuration Debug -sdk iphonesimulator \
    -destination "platform=iOS Simulator,id=$journey_device" \
    -derivedDataPath ios/build CODE_SIGNING_ALLOWED=NO build
fi
journey_app="$PWD/ios/build/Build/Products/Debug-iphonesimulator/RoboLab.app"
if [[ ! -d "$journey_app" ]]; then
  echo "Build is missing. Run this script without --no-build first."
  exit 1
fi
xcrun simctl boot "$journey_device" 2>/dev/null || true
xcrun simctl bootstatus "$journey_device" -b
xcrun simctl install "$journey_device" "$journey_app"
xcrun simctl terminate "$journey_device" kz.champions.journey 2>/dev/null || true
xcrun simctl launch "$journey_device" kz.champions.journey -journey-demo
open -a Simulator
