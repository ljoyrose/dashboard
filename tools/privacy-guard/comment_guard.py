#!/usr/bin/env python3
"""comment_guard.py - PR and issue comments, reviews and review replies are public: "ref <number>" (plus commit ids) only.

Rules: pr_text_guard.check_comment. Comments from TECHNICAL_BOTS (fixed technical output) are skipped.
Writes "replace=<text>" to $GITHUB_OUTPUT when the comment must change on GitHub:
  - it breaks the rules: replaced with "ref <number>" (exit 1, so the run shows red);
  - it only carries a tool-added block (session footer): replaced with the text without it (exit 0).
The replaced text stays in GitHub's edit history until GitHub purges it; this guard limits, not prevents, exposure.
The session hook (github_write_guard.py) is what stops the text being sent at all.

Input: env COMMENT_BODY, COMMENT_AUTHOR, NUMBER (the issue or PR number); denylist as privacy_guard.py.
Issues: env ISSUE_TITLE is also set; title and description must both be exactly "ref <number>".
Exit 0 clean, 1 findings, 2 setup error.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import privacy_guard as pg  # noqa: E402
import pr_text_guard as pt  # noqa: E402


def replacement(text):
    out = os.environ.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a", encoding="utf8") as f:
            f.write(f"replace={text}\n")
    print(f"Replace with: {text}")


def main():
    author = os.environ.get("COMMENT_AUTHOR", "")
    body = os.environ.get("COMMENT_BODY", "") or ""
    number = os.environ.get("NUMBER", "")
    issue = "ISSUE_TITLE" in os.environ
    if author in pt.TECHNICAL_BOTS or (not issue and not body.strip()):
        print("Comment: skipped (technical bot or empty).")
        return 0
    try:
        deny = pg.load_denylist()
    except SystemExit:
        deny = []  # no denylist here: the reference format is still enforced
    if issue:
        found = pt.check(os.environ["ISSUE_TITLE"], body, deny, pg.load_allow(), number)
    else:
        found = pt.check_comment(body, deny, pg.load_allow(), number)
    for rule, msg in found:
        print(f"FAIL {rule}: {msg}")
    if found:
        replacement(f"ref {number}" if number else "ref")
        return 1
    clean = pt.author_text(body)
    if clean != body.strip():
        replacement(clean)
    print("Comment: clean")
    return 0


if __name__ == "__main__":
    sys.exit(main())
