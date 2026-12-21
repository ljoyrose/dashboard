#!/usr/bin/env python3
"""commit_text_guard.py - a pull request's branch name and new commit messages are public: technical text only.

Checks the branch name, and every non-merge commit in BASE_SHA..HEAD_SHA committed at or after CUTOFF
(earlier commits are already public and cannot be rewritten without a force-push, which is not allowed).
Rules: pr_text_guard.check_branch / check_commit. Findings name the commit and rule, never the matched text.

Input: env BASE_SHA, HEAD_SHA, BRANCH, PR_NUMBER, PR_AUTHOR; denylist as privacy_guard.py. Exit 0 clean, 1 findings, 2 setup error.
"""
import os, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import privacy_guard as pg  # noqa: E402
import pr_text_guard as pt  # noqa: E402

CUTOFF = "2026-12-21T02:00:00Z"


def commits(base, head):
    """Yield (sha, committer ISO date, message) for non-merge commits in base..head."""
    out = subprocess.run(["git", "log", "--no-merges", "--format=%H%x1f%cI%x1f%B%x1e", f"{base}..{head}"],
                         check=True, capture_output=True, text=True).stdout
    for rec in out.split("\x1e"):
        rec = rec.strip("\n")
        if rec:
            sha, date, msg = rec.split("\x1f", 2)
            yield sha, date, msg


def utc(iso):
    """Comparable UTC string from git's ISO date (with offset)."""
    from datetime import datetime, timezone
    return datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def check(base, head, branch, deny, allow, number=""):
    # The branch number is the PR number expected when the branch was made (it can race); words are what is ruled out.
    found = [(r, m) for r, m in pt.check_branch(branch, deny, allow)]
    for sha, date, msg in commits(base, head):
        if utc(date) < CUTOFF:
            continue
        found += [(r, f"{sha[:8]} {m}") for r, m in pt.check_commit(msg, deny, allow)]
    return found


def main():
    if os.environ.get("PR_AUTHOR", "") == "dependabot[bot]":
        print("Dependabot PR: skipped.")
        return 0
    found = check(os.environ["BASE_SHA"], os.environ["HEAD_SHA"], os.environ.get("BRANCH", ""),
                  pg.load_denylist(), pg.load_allow(), os.environ.get("PR_NUMBER", ""))
    for rule, msg in found:
        print(f"FAIL {rule}: {msg}")
    if found:
        print("Branch names and commit messages are public: technical text only. Reasons go in the PR ledger.")
        return 1
    print("Branch and commit messages: clean")
    return 0


if __name__ == "__main__":
    sys.exit(main())
