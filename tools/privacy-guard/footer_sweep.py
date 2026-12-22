#!/usr/bin/env python3
"""footer_sweep.py - remove the tool footer from existing issue/PR text that is otherwise "ref N[ commit ids]".

Sweeps: issue and PR descriptions (state=all), issue comments, PR review comments and PR review bodies.
A text is changed only when it is the ref form plus the footer (pr_text_guard.FOOTER_RE); it becomes the ref form.
Anything else is left as it is. Idempotent: a second run finds nothing to change.
Input: env GH_TOKEN, REPO (owner/name), DRY_RUN ("true" counts only), WRITE_DELAY (seconds between writes, default 1),
MAX_WRITES (0 = no limit). Output: counts only, never text.
"""
import json, os, sys, time, urllib.error, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pr_text_guard as pt  # noqa: E402

API = "https://api.github.com"


def stripped(body):
    """The text without the footer when it is exactly the ref form plus the footer; otherwise None."""
    if not body or not pt.FOOTER_RE.search(body.replace("\r\n", "\n")):
        return None
    if pt.BOT_BLOCK_RE.search(body):
        return None
    text = pt.author_text(body)
    return text if pt.COMMENT_RE.match(text) else None


class Api:
    def __init__(self, token, repo, dry, delay, max_writes):
        self.token, self.repo, self.dry, self.delay, self.max_writes = token, repo, dry, delay, max_writes
        self.writes = 0
        self.skipped = 0

    def call(self, method, path, data=None):
        url = path if path.startswith("http") else f"{API}/repos/{self.repo}/{path}"
        body = json.dumps(data).encode() if data is not None else None
        for attempt in range(6):
            req = urllib.request.Request(url, data=body, method=method, headers={
                "Authorization": f"Bearer {self.token}", "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json"})
            try:
                with urllib.request.urlopen(req, timeout=60) as r:
                    self.pace(r.headers)
                    return json.loads(r.read() or b"null")
            except urllib.error.HTTPError as e:
                text = e.read().decode("utf-8", "replace").lower() if e.fp else ""
                if e.code in (403, 429) and (e.headers.get("Retry-After") or e.headers.get("X-RateLimit-Remaining") == "0"
                                             or "rate limit" in text):
                    reset = int(e.headers.get("X-RateLimit-Reset") or 0)
                    wait = int(e.headers.get("Retry-After") or (reset - int(time.time()) if reset else 60))
                    print(f"rate limited: waiting {max(wait, 60)}s", flush=True)
                    time.sleep(min(max(wait, 60) + 1, 3700))
                    continue
                if e.code >= 500:
                    time.sleep(10 * (attempt + 1))
                    continue
                raise
            except urllib.error.URLError:
                time.sleep(10 * (attempt + 1))
                continue
        raise RuntimeError("gave up after repeated rate limits or server errors")

    def pace(self, headers):
        """Wait for the reset when the hourly allowance is nearly spent."""
        left, reset = headers.get("X-RateLimit-Remaining"), headers.get("X-RateLimit-Reset")
        if left is not None and reset is not None and int(left) < 5:
            wait = max(1, int(reset) - int(time.time()))
            print(f"rate allowance low: waiting {wait}s", flush=True)
            time.sleep(min(wait + 1, 3700))

    def pages(self, path):
        sep = "&" if "?" in path else "?"
        page = 1
        while True:
            items = self.call("GET", f"{path}{sep}per_page=100&page={page}")
            if not items:
                return
            yield from items
            if len(items) < 100:
                return
            page += 1

    def write(self, method, path, text):
        """True when written (or would be, in a dry run). A text the token may not edit (403/404/422) is skipped."""
        if self.max_writes and self.writes >= self.max_writes:
            return False
        if not self.dry:
            try:
                self.call(method, path, {"body": text})
            except urllib.error.HTTPError as e:
                if e.code in (403, 404, 422):
                    self.skipped += 1
                    return False
                raise
            time.sleep(self.delay)
        self.writes += 1
        return True


def sweep(api):
    counts = {}

    def bump(kind, key):
        counts.setdefault(kind, {"seen": 0, "changed": 0})[key] += 1

    prs = []
    for it in api.pages("issues?state=all"):
        kind = "pr_body" if "pull_request" in it else "issue_body"
        if kind == "pr_body":
            prs.append(it["number"])
        bump(kind, "seen")
        new = stripped(it.get("body"))
        if new is not None and api.write("PATCH", f"issues/{it['number']}", new):
            bump(kind, "changed")
    for c in api.pages("issues/comments"):
        bump("issue_comment", "seen")
        new = stripped(c.get("body"))
        if new is not None and api.write("PATCH", f"issues/comments/{c['id']}", new):
            bump("issue_comment", "changed")
    for c in api.pages("pulls/comments"):
        bump("review_comment", "seen")
        new = stripped(c.get("body"))
        if new is not None and api.write("PATCH", f"pulls/comments/{c['id']}", new):
            bump("review_comment", "changed")
    for n in prs:
        for r in api.pages(f"pulls/{n}/reviews"):
            bump("review_body", "seen")
            new = stripped(r.get("body"))
            if new is not None and api.write("PUT", f"pulls/{n}/reviews/{r['id']}", new):
                bump("review_body", "changed")
    return counts


def main():
    token, repo = os.environ.get("GH_TOKEN", ""), os.environ.get("REPO", "")
    if not token or not repo:
        print("GH_TOKEN and REPO are required")
        return 2
    dry = os.environ.get("DRY_RUN", "true").lower() != "false"
    api = Api(token, repo, dry, float(os.environ.get("WRITE_DELAY", "1")), int(os.environ.get("MAX_WRITES", "0")))
    counts = sweep(api)
    for kind, c in counts.items():
        print(f"{kind}: seen {c['seen']}, {'would change' if dry else 'changed'} {c['changed']}")
    if api.skipped:
        print(f"skipped (not editable with this token): {api.skipped}")
    if api.max_writes and api.writes >= api.max_writes:
        print(f"stopped at MAX_WRITES={api.max_writes}; run again to continue")
    return 0


if __name__ == "__main__":
    sys.exit(main())
