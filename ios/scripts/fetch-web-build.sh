#!/usr/bin/env bash
# Copy the production web build into the Xcode resource folder.
# Run `npm run build` in beast/web first. The copied dist is gitignored.
set -euo pipefail

IOS_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="$(cd "$IOS_DIR/.." && pwd)"
DIST="$ROOT/web/dist"
TARGET="$IOS_DIR/BeastApp/Resources/web"

if [ ! -f "$DIST/index.html" ]; then
  echo "missing $DIST/index.html — run 'npm run build' in $ROOT/web first" >&2
  exit 1
fi

rm -rf "$TARGET"
mkdir -p "$TARGET"
cp -R "$DIST/." "$TARGET/"
echo "copied $DIST -> $TARGET"
