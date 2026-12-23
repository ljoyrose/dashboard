#!/bin/sh
# Writes <dir>/build.json: {"sha":"<7-char commit id>","at":"<commit time, UTC ISO>"} for the commit being published.
# Commit id: CF_PAGES_COMMIT_SHA (Cloudflare Pages), else GITHUB_SHA (GitHub Actions), else git HEAD.
set -eu
dir=${1:?usage: stamp.sh <site dir>}
sha=${CF_PAGES_COMMIT_SHA:-${GITHUB_SHA:-$(git rev-parse HEAD)}}
at=$(TZ=UTC git log -1 --date=format-local:%Y-%m-%dT%H:%M:%SZ --format=%cd "$sha" 2>/dev/null || true)
short=$(printf '%s' "$sha" | cut -c1-7)
case "$short" in *[!0-9a-f]*|'') echo "Not a commit id: $sha" >&2; exit 1 ;; esac
printf '{"sha":"%s","at":"%s"}\n' "$short" "$at" > "$dir/build.json"
echo "Stamped $dir/build.json: $short $at"
