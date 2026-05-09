#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

npm test

if ! xcrun --find safari-web-extension-converter >/dev/null 2>&1; then
  echo "safari-web-extension-converter is not available. Install/open Xcode and enable Safari developer tools."
  exit 0
fi

xcrun safari-web-extension-converter \
  --project-location "$ROOT_DIR" \
  --app-name "SafariRecentTabs" \
  --bundle-identifier "dev.dhruvshetty.SafariRecentTabs" \
  --macos-only \
  --no-prompt \
  --no-open \
  --force \
  "$ROOT_DIR/Extension"

echo "Generated SafariRecentTabs Xcode project. Open it in Xcode to build and enable the extension."
