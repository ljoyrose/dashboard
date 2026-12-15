#!/usr/bin/env bash
# Installs the test browser's system libraries on a GitHub runner, without letting a third-party apt source fail the job.
# 27 Nov 2026: packages.microsoft.com answered 403 ("no longer signed"), so `playwright install-deps` exited 100. That failed
# the publish gate for #818 (it was merged but not published) and skipped a live check. That source is not needed
# for the browser's libraries, so it is removed first, and the install is tried twice.
# 8 Dec 2026: a slow apt mirror (30 s waits per package) took 13-15 minutes over optional fonts and cut off three live
# checks. In deps mode apt now gets DEPS_LIMIT seconds (default 240). If apt fails or runs out of time, every library
# the cached browser links to is checked: all present means carry on with a warning; any missing means fail loudly.
#   bash tools/ci-local/browser-deps.sh deps      system libraries only (browser restored from the cache)
#   bash tools/ci-local/browser-deps.sh install   browser and system libraries (first time, or after a version change)
set -u
mode="${1:-deps}"
for f in /etc/apt/sources.list.d/*; do
  [ -f "$f" ] || continue
  if grep -q 'packages\.microsoft\.com' "$f" 2>/dev/null; then echo "Removing third-party apt source $f (not needed for the browser)"; sudo rm -f "$f"; fi
done
if [ "$mode" = install ]; then cmd=(npx playwright install --with-deps chromium); else cmd=(timeout "${DEPS_LIMIT:-240}" npx playwright install-deps chromium); fi
for attempt in 1 2; do
  "${cmd[@]}" && exit 0
  rc=$?
  echo "::warning::${cmd[*]} failed (attempt $attempt of 2, exit $rc)"
  [ "$rc" = 124 ] && { echo "::warning::apt ran out of time (slow mirror); not trying again."; break; }
  [ "$attempt" = 1 ] && sleep 20
done
if [ "$mode" = deps ]; then
  # Every browser binary in the cache, and every shared library each one needs. "not found" means the browser cannot start.
  dir="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}"
  bins=$(find "$dir" -type f \( -name chrome -o -name headless_shell -o -name chrome-headless-shell \) -perm -u+x 2>/dev/null)
  if [ -z "$bins" ]; then echo "::error::No cached browser under $dir to check, and apt did not finish."; exit 1; fi
  missing=$(for b in $bins; do ldd "$b" 2>/dev/null | grep 'not found'; done | sort -u)
  if [ -z "$missing" ]; then
    echo "::warning::apt did not finish, but every library the cached browser needs is already installed; carrying on."
    exit 0
  fi
  echo "::error::The browser is missing system libraries and apt could not install them:"; echo "$missing"
  exit 1
fi
echo "::error::Could not install the browser's system libraries after 2 attempts (see the apt errors above)."
exit 1
