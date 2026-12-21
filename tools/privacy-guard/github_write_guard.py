#!/usr/bin/env python3
"""github_write_guard.py - session hook (PreToolUse): stops non-technical text before it reaches GitHub.

Every Claude session that opens this repo loads .claude/settings.json, which runs this on each Bash call and each
GitHub MCP tool call. It reads the hook JSON on stdin and blocks (exit 2, reason on stderr) when text bound for
GitHub breaks the public-repo rules (pr_text_guard.py):
  gh api writes   PR title/description, comments, reviews, replies, issues (fields -f/-F/--field/--raw-field/--input)
  gh pr|issue     --title/--body/--body-file
  git commit      -m/--message/-F messages
  git push        branch names, and commit messages not yet on any remote
  curl            any non-GET call to api.github.com is blocked (use gh api with literal fields)
Text built at run time ($VAR, $(...), backticks, stdin) cannot be checked, so it is blocked. Anything that is not a
GitHub write passes untouched. The CI checks (PR text guard, commit text, comment guard) are the backstop for
writes that do not go through a session tool call.
Exit 0 allow, 2 block.
"""
import json, os, re, shlex, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

QUICK_RE = re.compile(r"\bgh\b|\bgit\b|api\.github\.com")
DYNAMIC_RE = re.compile(r"\$\(|`|\$\{?[A-Za-z_]")
TEXT_KEYS = ("title", "body", "message", "description", "subject", "commit_message", "commit_title")
CREATE_TITLE_RE = re.compile(r"^ref (?:\d+|pending)$")
PR_RE = re.compile(r"^/?repos/[^/]+/[^/]+/pulls/?(\d+)?/?$")
COMMENT_RE = re.compile(r"/(?:issues|pulls)/(?:\d+/(?:comments|reviews)|comments/\d+)|/reviews/\d+|/comments/\d+/replies")
ISSUE_RE = re.compile(r"^/?repos/[^/]+/[^/]+/issues/?(\d+)?/?$")
SEPARATORS = {";", "&&", "||", "|", "&", "\n", "(", ")"}


class Block(Exception):
    pass


def deny_allow():
    import privacy_guard as pg
    deny = []
    if os.environ.get("PRIVACY_DENYLIST") or os.environ.get("PRIVACY_DENYLIST_FILE"):
        try:
            deny = pg.load_denylist()
        except SystemExit:
            deny = []
    return deny, pg.load_allow()


def findings_to_block(found):
    if found:
        raise Block("; ".join(f"{r}: {m}" for r, m in found))


def check_pr(title, body, number, creating):
    """PR title and description: each exactly "ref <PR number>" ("ref pending" while creating)."""
    import pr_text_guard as pt
    deny, allow = deny_allow()
    out = []
    for field, text in (("title", title), ("description", pt.author_text(body) if body is not None else None)):
        if text is None:
            continue
        ok = CREATE_TITLE_RE.match(text.strip()) if creating else pt.TITLE_RE.match(text.strip())
        if not ok or (number and not creating and ok.group(1) != str(number)):
            out.append(("REF", f'PR {field} must be exactly "ref <PR number>" ("ref pending" when creating)'))
        pt.scan("pr-" + field, text, deny, allow, out)
    findings_to_block(out)


def check_comment(body, number=""):
    import pr_text_guard as pt
    deny, allow = deny_allow()
    findings_to_block(pt.check_comment(body, deny, allow, number))


def check_commit(msg):
    import pr_text_guard as pt
    deny, allow = deny_allow()
    findings_to_block(pt.check_commit(msg, deny, allow))


def check_branch(name):
    import pr_text_guard as pt
    deny, allow = deny_allow()
    findings_to_block(pt.check_branch(name, deny, allow))


def literal(value, what):
    if DYNAMIC_RE.search(value):
        raise Block(f"{what} is built at run time ($VAR, $(...) or backticks) and cannot be checked: write it literally")
    return value


def read_file(path, what):
    if path in ("-", "/dev/stdin"):
        raise Block(f"{what} read from stdin cannot be checked: write it literally")
    try:
        return open(os.path.expanduser(path), encoding="utf8").read()
    except OSError:
        raise Block(f"{what} file {path} cannot be read to check it")


HEREDOC_RE = re.compile(r"<<-?\s*(['\"]?)([A-Za-z_][A-Za-z0-9_]*)\1")


def strip_heredocs(cmd):
    """Drop here-document bodies (file text, not commands). A body fed to a GitHub write arrives as stdin
    (--input -, -F -), which is blocked on its own."""
    lines, out, i = cmd.split("\n"), [], 0
    while i < len(lines):
        out.append(lines[i])
        ends = [m.group(2) for m in HEREDOC_RE.finditer(lines[i])]
        i += 1
        for end in ends:
            while i < len(lines) and lines[i].strip() != end:
                i += 1
            i += 1
    return "\n".join(out)


def split_commands(cmd):
    cmd = strip_heredocs(cmd)
    lex = shlex.shlex(cmd, posix=True, punctuation_chars=";&|()\n")
    lex.whitespace = " \t\r"
    lex.whitespace_split = True
    cur, out = [], []
    for tok in lex:
        if tok in SEPARATORS or set(tok) <= set(";&|()\n"):
            if cur:
                out.append(cur)
            cur = []
        else:
            cur.append(tok)
    if cur:
        out.append(cur)
    return out


def strip_redirects(tokens):
    """Drop shell redirections (2>&1, >file, < file): they are not arguments."""
    out, skip = [], False
    for t in tokens:
        if skip:
            skip = False
            continue
        if re.match(r"^\d*[<>]", t):
            skip = bool(re.match(r"^\d*[<>]+$", t))
            continue
        out.append(t)
    return out


def strip_prefix(tokens):
    tokens = strip_redirects(tokens)
    while tokens and (re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", tokens[0]) or tokens[0] in ("sudo", "command", "exec", "env", "nohup")):
        tokens = tokens[1:]
    if tokens and tokens[0] == "timeout" and len(tokens) > 1:
        tokens = tokens[2:]
    return tokens


def gh_api(args):
    method, path, fields, explicit = None, None, {}, False
    i = 0
    while i < len(args):
        a = args[i]
        nxt = args[i + 1] if i + 1 < len(args) else ""
        if a in ("-X", "--method"):
            method, explicit, i = nxt.upper(), True, i + 2
            continue
        if a.startswith("--method="):
            method, explicit = a.split("=", 1)[1].upper(), True
        elif a in ("-f", "-F", "--field", "--raw-field"):
            k, _, v = nxt.partition("=")
            if a in ("-F", "--field") and v.startswith("@"):
                v = read_file(v[1:], k)
            fields[k.split("[")[0]] = v
            i += 2
            continue
        elif a == "--input":
            data = read_file(nxt, "--input")
            try:
                obj = json.loads(data)
                fields.update({k: v for k, v in obj.items() if isinstance(v, str)})
            except ValueError:
                raise Block("--input is not JSON and cannot be checked")
            i += 2
            continue
        elif a in ("-H", "--header", "-q", "--jq", "-t", "--template", "--cache", "--hostname", "-p", "--preview"):
            i += 2
            continue
        elif not a.startswith("-") and path is None:
            path = a
        i += 1
    if path is None:
        return
    if not explicit:
        method = "POST" if fields else "GET"
    if method == "GET":
        return
    if "graphql" in path:
        raise Block("GraphQL writes cannot be checked: use the REST endpoint with literal fields")
    if re.search(r"/branches/.+/rename$", path) and "new_name" in fields:
        check_branch(literal(fields["new_name"], "new branch name").replace("refs/heads/", ""))
    if re.search(r"/git/refs$", path) and fields.get("ref", "").startswith("refs/heads/"):
        check_branch(literal(fields["ref"], "branch name")[len("refs/heads/"):])
    text = {k: literal(v, k) for k, v in fields.items() if k in TEXT_KEYS}
    if not text:
        return
    m = PR_RE.match(path)
    if m:
        check_pr(text.get("title"), text.get("body"), m.group(1), creating=not m.group(1))
        return
    if COMMENT_RE.search(path):
        n = re.search(r"/(?:issues|pulls)/(\d+)/", path)
        check_comment(text.get("body", ""), n.group(1) if n else "")
        return
    for k, v in text.items():
        check_commit(v) if k in ("message", "commit_message", "commit_title") else check_comment(v)


def gh_porcelain(args):
    if not args or args[0] not in ("pr", "issue", "release"):
        return
    title = body = None
    i = 1
    while i < len(args):
        a, nxt = args[i], args[i + 1] if i + 1 < len(args) else ""
        if a in ("-t", "--title"):
            title, i = literal(nxt, "title"), i + 2
            continue
        if a in ("-b", "--body"):
            body, i = literal(nxt, "body"), i + 2
            continue
        if a in ("-F", "--body-file"):
            body, i = read_file(nxt, "body"), i + 2
            continue
        i += 1
    if args[0] == "pr" and len(args) > 1 and args[1] in ("create", "edit"):
        check_pr(title, body, None, creating=True)
    else:
        if title is not None:
            check_comment(title)
        if body is not None:
            check_comment(body)


def git(args):
    while args and args[0] in ("-C", "-c"):
        args = args[2:]
    if not args:
        return
    sub, rest = args[0], args[1:]
    if sub == "commit":
        msgs, i = [], 0
        while i < len(rest):
            a = rest[i]
            if a in ("-m", "--message"):
                msgs.append(literal(rest[i + 1] if i + 1 < len(rest) else "", "commit message"))
                i += 2
                continue
            if a.startswith("--message="):
                msgs.append(literal(a.split("=", 1)[1], "commit message"))
            elif a.startswith("-m") and len(a) > 2:
                msgs.append(literal(a[2:], "commit message"))
            elif a in ("-F", "--file"):
                msgs.append(read_file(rest[i + 1] if i + 1 < len(rest) else "-", "commit message"))
                i += 2
                continue
            i += 1
        if msgs:
            check_commit("\n\n".join(msgs))
    elif sub == "push":
        pos = [a for a in rest if not a.startswith("-")]
        refs = pos[1:] if len(pos) > 1 else []
        names = [r.split(":")[-1].replace("refs/heads/", "") for r in refs if r.split(":")[-1]]
        if not names:
            names = [subprocess.run(["git", "rev-parse", "--abbrev-ref", "HEAD"], capture_output=True, text=True).stdout.strip()]
        for n in names:
            if n and n != "HEAD":
                check_branch(n)
        log = subprocess.run(["git", "log", "HEAD", "--not", "--remotes", "--no-merges", "--format=%B%x1e"],
                             capture_output=True, text=True).stdout
        for msg in log.split("\x1e"):
            if msg.strip():
                check_commit(msg)


def check_bash(cmd):
    if not QUICK_RE.search(cmd):
        return
    try:
        commands = split_commands(cmd)
    except ValueError:
        if re.search(r"\bgh\s+(api|pr|issue)\b|\bgit\s+(commit|push)\b", cmd):
            raise Block("command could not be parsed to check its GitHub text (heredoc or unbalanced quotes): write the text literally")
        return
    for toks in commands:
        toks = strip_prefix(toks)
        if not toks:
            continue
        if toks[0] == "gh" and len(toks) > 1:
            gh_api(toks[2:]) if toks[1] == "api" else gh_porcelain(toks[1:])
        elif toks[0] == "git":
            git(toks[1:])
        elif toks[0] == "curl" and any("api.github.com" in t for t in toks):
            if any(t in ("-X", "--request", "-d", "--data", "--data-raw", "-F", "--form") for t in toks):
                raise Block("curl writes to api.github.com cannot be checked: use gh api with literal fields")


def check_mcp(name, inp):
    strings = {k: v for k, v in (inp or {}).items() if isinstance(v, str) and k in TEXT_KEYS + ("comment",)}
    if not strings:
        return
    if "comment" in name or "review" in name:
        for v in strings.values():
            check_comment(v)
    elif "pull_request" in name and ("title" in strings or "body" in strings):
        check_pr(strings.get("title"), strings.get("body"), inp.get("pullNumber"), creating="create" in name)
    else:
        for k, v in strings.items():
            check_commit(v) if "commit" in k or k == "message" else check_comment(v)


def main():
    try:
        data = json.load(sys.stdin)
    except ValueError:
        return 0
    name = data.get("tool_name", "")
    inp = data.get("tool_input") or {}
    try:
        if name == "Bash":
            check_bash(inp.get("command", ""))
        elif name.startswith("mcp__") and "github" in name:
            check_mcp(name, inp)
    except Block as e:
        print("BLOCKED (public repo: GitHub gets technical text only; reasons go in the PR ledger): " + str(e), file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
