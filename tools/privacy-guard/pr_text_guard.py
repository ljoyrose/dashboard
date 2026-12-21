#!/usr/bin/env python3
"""pr_text_guard.py - a pull request's title and description are public: technical text only.

The description is "Notes: see PR ledger row." with at most 3 technical lines above it. Reasons, review history
and decisions live in the private PR ledger, never on GitHub.

Checks (each FAIL names the field and a rule id, never the matched text):
  DENY, EMAIL, DRIVE, PHONE  as privacy_guard.py, on the title and the description
  MENTION  an @name (GitHub notifies that account)
  PEOPLE   words about people or decisions in the description (owner, approved, ruling, said, asked ...)
  LENGTH   more than 3 lines above the notes line
  NOTES    the last line is not the notes line

Input: env PR_TITLE, PR_BODY, PR_AUTHOR; denylist as privacy_guard.py (env PRIVACY_DENYLIST or PRIVACY_DENYLIST_FILE).
Dependabot's PRs cannot read the denylist and use their own description: skipped.
Exit 0 clean, 1 findings, 2 setup error (no denylist).
"""
import os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import privacy_guard as pg  # noqa: E402

NOTES_RE = re.compile(r"^Notes: see PR ledger row(?: #\d+)?\.?$")
MENTION_RE = re.compile(r"(?<![\w`/.@])@[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\b")
PEOPLE_RE = re.compile(r"(?i)\b(?:owner|owner's|approv\w*|ruling|rule[ds]? by|decided|decision|agreed|asked|"
                       r"said|says|wants|requested|coordinator|master|overseer|helper|session|steward|reviewer)\b")
MAX_LINES = 3


def check(title, body, deny, allow):
    """Return a list of (rule, message) findings for one PR title and description."""
    out = []
    pg.scan_text("pr-title", title, deny, allow, "", out)
    pg.scan_text("pr-description", body, deny, allow, "", out)
    if MENTION_RE.search(title):
        out.append(("MENTION", "pr-title: @name"))
    lines = [l.strip() for l in body.replace("\r\n", "\n").split("\n") if l.strip()]
    for n, line in enumerate(lines, 1):
        if MENTION_RE.search(line):
            out.append(("MENTION", f"pr-description:{n}: @name"))
        if PEOPLE_RE.search(line):
            out.append(("PEOPLE", f"pr-description:{n}: words about people or decisions"))
    if not lines or not NOTES_RE.match(lines[-1]):
        out.append(("NOTES", 'pr-description: the last line must be "Notes: see PR ledger row."'))
    if len(lines) - 1 > MAX_LINES:
        out.append(("LENGTH", f"pr-description: {len(lines) - 1} lines above the notes line (at most {MAX_LINES})"))
    return out


def main():
    author = os.environ.get("PR_AUTHOR", "")
    if author == "dependabot[bot]":
        print("Dependabot PR: skipped (no denylist, its own description).")
        return 0
    found = check(os.environ.get("PR_TITLE", ""), os.environ.get("PR_BODY", "") or "",
                  pg.load_denylist(), pg.load_allow())
    for rule, msg in found:
        print(f"FAIL {rule}: {msg}")
    if found:
        print("PR title and description are public: technical text only, ending with "
              '"Notes: see PR ledger row." Everything else goes in the private PR ledger.')
        return 1
    print("PR text: clean")
    return 0


if __name__ == "__main__":
    sys.exit(main())
