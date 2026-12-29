# Dashboard

A single-page, read-only surface over Google shared drives, served by GitHub Pages. Everything is read from Drive live, with the viewer's own Google sign-in. Nothing is baked into this repo.

## What it does

- **Browse** — shared drives, plus look-only scans of My Drive and a personal Drive, with a Read first pin at the top.
- **Bin** — a tick list of files already marked for deletion. Only a name starting `ZZ_DELETE_` with a matching ledger row can be moved; anything marked `RR_` is never touched. Moving a file to the bin is the only write, it is never automatic, and a shared-drive bin is never emptied.
- **Changes** — recent activity: last 24 hours, last 7 days, totals.
- **Hubs** — separate read-only pages at `/cdhub/`, `/money/` and `/studio/`.

Every panel shows where it read from and when (UK time), and whether the read is pending, failed, empty or capped.

## Sign-in and permissions

Google sign-in, Drive **read-only** scope. The full `drive` scope is requested only when a bin action is used. One sign-in is shared across every page and tab; signing out of one signs out all.

Only the short-lived access token is held (one `localStorage` key), until it expires or you sign out. No refresh token and no secret is stored.

## Data

No data, figures, names or credentials live in this repo. Pages read CSV and JSON from Drive at load time, found by folder and exact title; a missing or duplicate file is reported as an error rather than falling back to an old copy.

The OAuth client ID in `index.html` is public by design and only works from the authorised GitHub Pages origin.

## This repo is public

Everything pushed here — every commit, branch, commit message and Actions log — is readable by anyone, permanently. A force-push does not undo that. A privacy guard runs on every push and pull request, and locally through git hooks, to stop private material landing.

Install the hooks once:

    git config core.hooksPath .githooks

Run it by hand before pushing:

    python3 tools/privacy-guard/privacy_guard.py --staged

On a failure, do not push — fix the line first. The guard's configuration and block list are held outside this repo.

## Conventions

- An excluded-drive list in `config.js` is never queried, listed, searched or binned.
- Every page uses `auth.js` (`DashAuth`). Never add a second token store.
- Every page except home carries a **Dashboard** button, top right.
- Lexend only, light and dark modes, one 12px radius, no solid colour fills.
- Wording: minimal and direct. Short labels, bullets over paragraphs.
