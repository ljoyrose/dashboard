#!/usr/bin/env python3
"""github_write_guard.py - session hook (PreToolUse): only code and a reference reach GitHub.

Every Claude session that opens this repo loads .claude/settings.json, which runs this on each Bash call and each
GitHub MCP tool call (hook JSON on stdin; exit 2 blocks, reason on stderr). Rules: pr_text_guard.py.

Fail closed: a command that touches GitHub must be written plainly, so it can be checked:
  - it starts with gh, git or curl (after env assignments, cd, and shell keywords like if/then/do/{/!/time);
    gh or git run through another program (bash -c, xargs, sh, a path, an alias) with a write verb is blocked;
  - every text it sends is literal (no $VAR, $(...), backticks or stdin) and readable now;
  - gh api writes: PR title/description "ref <N>"; comments, reviews, inline review comments, issues "ref <N>" (+ ids);
  - gh pr|issue|release text flags are checked; --fill is blocked;
  - git commit / merge / tag messages: one technical line; git push: new branch names and the commits being pushed;
  - curl or wget to the GitHub API is blocked (use gh api).
Any error while checking a command that mentions GitHub blocks it. Anything else passes untouched.
CI (PR text guard, comment guard) is the backstop for writes made outside a session tool call.
"""
import json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

TRIGGER_RE = re.compile(r"\bgh\b|\bgit\b|github\.com")
WRITE_WORD_RE = re.compile(r"\b(?:gh|git)\b[^\n;|&]*\b(?:api|pr|issue|release|commit|push|merge|tag|notes|gist|repo)\b")
TEXT_KEYS = {"title", "body", "message", "description", "subject", "commit_message", "commit_title", "name", "notes"}
CREATE_REF_RE = re.compile(r"^ref (?:\d+|pending)$")
PR_RE = re.compile(r"^repos/[^/]+/[^/]+/pulls/?(\d+)?/?$")
COMMENT_PATH_RE = re.compile(r"/(?:issues|pulls)/(?:\d+/(?:comments|reviews)(?:/\d+)?|comments/\d+)(?:/replies)?$"
                             r"|/reviews/\d+(?:/(?:events|dismissals))?$|/comments/\d+/replies$")
ISSUE_RE = re.compile(r"^repos/[^/]+/[^/]+/issues/?(\d+)?/?$")
SHELL_WORDS = {"if", "then", "else", "elif", "do", "while", "until", "{", "!", "time", "fi", "done", "}"}
WRAPPERS = {"sudo", "command", "exec", "env", "nohup", "nice", "stdbuf"}


class Block(Exception):
    pass


# ---------- shell reading ----------

def tokenize(cmd):
    """Split a shell command into simple commands of (text, dynamic) tokens. dynamic: built at run time
    ($VAR, $(...), backticks) outside single quotes. Quotes, escapes, line continuations, word-start comments and
    here-documents (bodies dropped: file text, not commands) are handled. Raises Block on what it cannot read."""
    cmds, cur, tok, dyn, has_tok = [], [], [], False, False
    heredocs, i, n = [], 0, len(cmd)

    def end_tok():
        nonlocal tok, dyn, has_tok
        if has_tok:
            cur.append(("".join(tok), dyn))
        tok, dyn, has_tok = [], False, False

    def end_cmd():
        nonlocal cur
        end_tok()
        if cur:
            cmds.append(cur)
        cur = []

    while i < n:
        c = cmd[i]
        if c == "\\" and i + 1 < n:
            if cmd[i + 1] == "\n":
                i += 2
                continue
            tok.append(cmd[i + 1]); has_tok = True; i += 2
            continue
        if c == "'":
            j = cmd.find("'", i + 1)
            if j < 0:
                raise Block("unbalanced single quote")
            tok.append(cmd[i + 1:j]); has_tok = True; i = j + 1
            continue
        if c == '"':
            i += 1
            has_tok = True
            while i < n and cmd[i] != '"':
                if cmd[i] == "\\" and i + 1 < n and cmd[i + 1] in '"\\$`\n':
                    if cmd[i + 1] != "\n":
                        tok.append(cmd[i + 1])
                    i += 2
                    continue
                if cmd[i] in "$`":
                    dyn = True
                tok.append(cmd[i]); i += 1
            if i >= n:
                raise Block("unbalanced double quote")
            i += 1
            continue
        if c in "$`":
            dyn = True
            if cmd.startswith("$(", i):
                depth, j = 0, i
                while j < n:
                    if cmd[j] == "(":
                        depth += 1
                    elif cmd[j] == ")":
                        depth -= 1
                        if depth == 0:
                            break
                    j += 1
                tok.append(cmd[i:j + 1]); has_tok = True; i = j + 1
                continue
            tok.append(c); has_tok = True; i += 1
            continue
        if c == "#" and not has_tok:
            j = cmd.find("\n", i)
            i = n if j < 0 else j
            continue
        if c == "<" and cmd.startswith("<<", i) and not cmd.startswith("<<<", i):
            m = re.match(r"<<-?\s*(['\"]?)([A-Za-z_][A-Za-z0-9_]*)\1", cmd[i:])
            if m:
                heredocs.append(m.group(2))
                end_tok()
                i += m.end()
                continue
        if c == "&" and tok and tok[-1].endswith(">"):
            tok.append(c); i += 1
            continue
        if c in " \t\r":
            end_tok(); i += 1
            continue
        if c == "\n":
            end_cmd(); i += 1
            for end in heredocs:
                while i < n:
                    j = cmd.find("\n", i)
                    line = cmd[i:] if j < 0 else cmd[i:j]
                    i = n if j < 0 else j + 1
                    if line.strip() == end:
                        break
            heredocs = []
            continue
        if c in ";|&()":
            end_cmd()
            i += 2 if cmd[i:i + 2] in ("&&", "||", ";;") else 1
            continue
        tok.append(c); has_tok = True; i += 1
    end_cmd()
    return cmds


def strip_redirects(tokens):
    out, skip = [], False
    for t, d in tokens:
        if skip:
            skip = False
            continue
        if re.match(r"^\d*(?:[<>]|&>)", t):
            skip = bool(re.match(r"^\d*(?:[<>]+|&>>?)&?$", t))
            continue
        out.append((t, d))
    return out


def base(t):
    return os.path.basename(t)


# ---------- rule calls ----------

def deny_allow():
    import privacy_guard as pg
    deny = []
    if os.environ.get("PRIVACY_DENYLIST") or os.environ.get("PRIVACY_DENYLIST_FILE"):
        try:
            deny = pg.load_denylist()
        except SystemExit:
            deny = []
    return deny, pg.load_allow()


def block_on(found):
    if found:
        raise Block("; ".join(f"{r}: {m}" for r, m in found))


def raw_text(body):
    """Only the session footer the tooling adds is ignored; any other block counts."""
    import pr_text_guard as pt
    return pt.FOOTER_RE.sub("", (body or "").replace("\r\n", "\n").strip()).strip()


def check_ref(field, text, number, creating):
    import pr_text_guard as pt
    deny, allow = deny_allow()
    out = []
    text = raw_text(text)
    ok = (CREATE_REF_RE if creating else pt.TITLE_RE).match(text)
    if not ok or (number and not creating and ok.group(1) != str(number)):
        out.append(("REF", f'{field} must be exactly "ref <number>"' + (' ("ref pending" when creating)' if creating else "")))
    pt.scan(field, text, deny, allow, out)
    block_on(out)


def check_comment(text, number=""):
    import pr_text_guard as pt
    deny, allow = deny_allow()
    text = raw_text(text)
    out = []
    if not pt.ref_ok(pt.COMMENT_RE, text, number):
        out.append(("COMMENT", 'comment must be "ref <number>" (commit ids may follow)'))
    pt.scan("comment", text, deny, allow, out)
    block_on(out)


def check_commit(msg):
    import pr_text_guard as pt
    deny, allow = deny_allow()
    block_on(pt.check_commit(msg, deny, allow))


def check_branch(name):
    import pr_text_guard as pt
    deny, allow = deny_allow()
    block_on(pt.check_branch(name, deny, allow))


def literal(tokval, what):
    t, d = tokval
    if d:
        raise Block(f"{what} is built at run time ($VAR, $(...) or backticks): write it literally")
    return t


def read_file(path, what, cwd, written):
    if path in ("-", "/dev/stdin"):
        raise Block(f"{what} from stdin cannot be checked: write it literally")
    if path in written:
        raise Block(f"{what} file {path} is written by the same command: write the text literally")
    p = os.path.join(cwd, os.path.expanduser(path))
    try:
        return open(p, encoding="utf8").read()
    except (OSError, UnicodeDecodeError):
        raise Block(f"{what} file {path} cannot be read to check it")


def split_opt(tokens):
    """--name=value -> --name value (values keep their dynamic flag)."""
    out = []
    for t, d in tokens:
        m = re.match(r"^(--[A-Za-z0-9-]+)=(.*)$", t, re.S)
        if m:
            out += [(m.group(1), False), (m.group(2), d)]
        else:
            out.append((t, d))
    return out


# ---------- gh ----------

def field_key(k):
    k = k.strip()
    last = re.findall(r"\[([^\]]*)\]", k)
    return (last[-1] if last and last[-1] else re.sub(r"\[.*", "", k))


def gh_api(args, cwd, written):
    method, path, fields, explicit = None, None, [], False
    args = split_opt(args)
    i = 0
    while i < len(args):
        a, d = args[i]
        nxt = args[i + 1] if i + 1 < len(args) else ("", False)
        if a in ("-X", "--method"):
            method, explicit = literal(nxt, "method").upper(), True
            i += 2
            continue
        m = re.match(r"^-([fF])(.+)$", a, re.S)
        if a in ("-f", "-F", "--field", "--raw-field") or m:
            kv = (m.group(2), d) if m else nxt
            raw = literal(kv, "field")
            k, _, v = raw.partition("=")
            typed = (m.group(1) == "F") if m else a in ("-F", "--field")
            if typed and v.startswith("@"):
                v = read_file(v[1:], k, cwd, written)
            fields.append((k, v))
            i += 1 if m else 2
            continue
        if a == "--input":
            data = read_file(literal(nxt, "--input"), "--input", cwd, written)
            try:
                obj = json.loads(data)
            except ValueError:
                raise Block("--input is not JSON and cannot be checked")
            def walk(o, key=""):
                if isinstance(o, dict):
                    for k2, v2 in o.items():
                        walk(v2, k2)
                elif isinstance(o, list):
                    for v2 in o:
                        walk(v2, key)
                elif isinstance(o, str):
                    fields.append((key, o))
            walk(obj)
            i += 2
            continue
        if a in ("-H", "--header", "-q", "--jq", "-t", "--template", "--cache", "--hostname", "-p", "--preview"):
            i += 2
            continue
        if not a.startswith("-") and path is None:
            path = literal((a, d), "API path") if not re.search(r"\$\{?[A-Za-z_]", a) else a
        i += 1
    if path is None:
        raise Block("gh api without a path")
    path = re.sub(r"^https?://[^/]+/", "", path).lstrip("/").split("?")[0]
    if not explicit:
        method = "POST" if fields else "GET"
    if method == "GET" and not fields:
        return
    if path == "graphql":
        if any(k == "query" and re.match(r"\s*(query\b|\{)", v) for k, v in fields) and len(fields) == 1:
            return
        raise Block("GraphQL writes cannot be checked: use the REST endpoint with literal fields")
    if re.search(r"/branches/.+/rename$", path):
        for k, v in fields:
            if k == "new_name":
                check_branch(v.replace("refs/heads/", ""))
    if re.search(r"/git/refs$", path):
        for k, v in fields:
            if k == "ref" and v.startswith("refs/heads/"):
                check_branch(v[len("refs/heads/"):])
    texts = [(field_key(k), v) for k, v in fields if field_key(k) in TEXT_KEYS]
    if not texts:
        return
    m = PR_RE.match(path)
    if m:
        for k, v in texts:
            if k in ("title", "body"):
                check_ref("PR " + k, v, m.group(1), creating=not m.group(1))
            else:
                check_comment(v)
        return
    m = ISSUE_RE.match(path)
    if m:
        for k, v in texts:
            check_ref("issue " + k, v, m.group(1), creating=not m.group(1))
        return
    if re.search(r"/pulls/\d+/merge$|/git/(?:commits|tags)$", path):
        for k, v in texts:
            if v:
                check_commit(v)
        return
    num = re.search(r"/(?:issues|pulls)/(\d+)/", path + "/")
    for k, v in texts:
        if COMMENT_PATH_RE.search(path) and not v and k == "body":
            continue
        check_comment(v, num.group(1) if num and COMMENT_PATH_RE.search(path) else "")


def gh_porcelain(args, cwd, written):
    args = split_opt(args)
    sub = args[0][0] if args else ""
    if sub not in ("pr", "issue", "release", "gist", "repo"):
        return
    verb = args[1][0] if len(args) > 1 else ""
    number = args[2][0] if len(args) > 2 and args[2][0].isdigit() else ""
    if verb in ("list", "view", "status", "checks", "diff", "checkout", "download"):
        return
    i = 2
    while i < len(args):
        a = args[i][0]
        nxt = args[i + 1] if i + 1 < len(args) else ("", False)
        if a == "--fill" or a.startswith("--fill"):
            raise Block("--fill copies commit text into the PR: give --title and --body \"ref <number>\"")
        if a in ("-t", "--title"):
            check_ref(f"{sub} title", literal(nxt, "title"), number, creating=verb == "create")
        elif a in ("-b", "--body", "-n", "--notes"):
            v = literal(nxt, "body")
            check_comment(v, number) if verb in ("comment", "review") else check_ref(f"{sub} body", v, number, creating=verb == "create")
        elif a in ("-F", "--body-file", "--notes-file"):
            v = read_file(literal(nxt, "body file"), "body", cwd, written)
            check_comment(v, number) if verb in ("comment", "review") else check_ref(f"{sub} body", v, number, creating=verb == "create")
        elif a in ("--subject", "-m"):
            check_commit(literal(nxt, "subject"))
        elif a in ("-d", "--description"):
            check_comment(literal(nxt, "description"))
        i += 1


# ---------- git ----------

def git_run(cwd, *a):
    return subprocess.run(["git", *a], cwd=cwd, capture_output=True, text=True)


def git(args, cwd, written):
    args = split_opt(args)
    while args and args[0][0].startswith("-"):
        a = args[0][0]
        if a == "-C" and len(args) > 1:
            cwd = os.path.join(cwd, literal(args[1], "-C dir"))
            args = args[2:]
        elif a in ("-c", "--git-dir", "--work-tree", "--namespace"):
            args = args[2:]
        else:
            args = args[1:]
    if not args:
        return
    sub, rest = args[0][0], args[1:]
    if sub in ("commit", "merge", "tag", "notes", "revert", "cherry-pick"):
        msgs, i, edit_ok = [], 0, False
        while i < len(rest):
            a = rest[i][0]
            nxt = rest[i + 1] if i + 1 < len(rest) else ("", False)
            if a in ("-m", "--message"):
                msgs.append(literal(nxt, "message")); i += 2
                continue
            if re.match(r"^-[a-zA-Z]*m$", a) and not a.startswith("--"):
                msgs.append(literal(nxt, "message")); i += 2
                continue
            if re.match(r"^-[a-zA-Z]*m.+", a) and not a.startswith("--"):
                msgs.append(literal((a[a.index("m") + 1:], rest[i][1]), "message")); i += 1
                continue
            if a in ("-F", "--file"):
                msgs.append(read_file(literal(nxt, "message file"), "message", cwd, written)); i += 2
                continue
            if a in ("--no-edit", "-C", "--reuse-message", "--continue", "--abort", "--quit", "--amend", "-l", "--list", "-d", "--delete"):
                edit_ok = True
            i += 1
        if msgs:
            check_commit("\n\n".join(msgs))  # git joins -m values into one message
        if sub == "tag":
            names = [t for t, _ in rest if not t.startswith("-")]
            if msgs and names:
                check_commit(names[0])
    elif sub == "push":
        opts_with_value = {"-o", "--push-option", "--repo", "--receive-pack", "--exec"}
        pos, i, delete = [], 0, False
        while i < len(rest):
            a, d = rest[i]
            if a in opts_with_value:
                i += 2
                continue
            if a in ("-d", "--delete"):
                delete = True
            if not a.startswith("-"):
                pos.append(literal((a, d), "push target"))
            i += 1
        if delete:
            return
        refs = pos[1:]
        if not refs:
            cur = git_run(cwd, "rev-parse", "--abbrev-ref", "HEAD").stdout.strip()
            refs = [cur] if cur and cur != "HEAD" else []
        for r in refs:
            r = r.lstrip("+")
            src, _, dst = r.partition(":")
            dst = dst or src
            if dst == "HEAD":
                dst = git_run(cwd, "rev-parse", "--abbrev-ref", "HEAD").stdout.strip()
            if src.startswith("refs/tags/") or dst.startswith("refs/tags/") or git_run(cwd, "show-ref", "--verify", "-q", f"refs/tags/{src}").returncode == 0:
                continue
            check_branch(dst.replace("refs/heads/", ""))
            log = git_run(cwd, "log", src or "HEAD", "--not", "--remotes", "--format=%B%x1e")
            if log.returncode != 0:
                raise Block(f"cannot read the commits for {src or 'HEAD'} to check them")
            for msg in log.stdout.split("\x1e"):
                if msg.strip():
                    check_commit(msg)


# ---------- dispatcher ----------

def check_bash(cmd):
    if not TRIGGER_RE.search(cmd):
        return
    cwd = os.getcwd()
    written = set()
    for toks in tokenize(cmd):
        for k, (t, _) in enumerate(toks):
            m = re.match(r"^\d*&?>>?(.+)$", t)
            if m and not m.group(1).startswith("&"):
                written.add(m.group(1))
            elif re.match(r"^\d*&?>>?$", t) and k + 1 < len(toks):
                written.add(toks[k + 1][0])
            if t in ("tee", "cp", "mv") and k + 1 < len(toks):
                written.update(x for x, _ in toks[k + 1:] if not x.startswith("-"))
        toks = strip_redirects(toks)
        while toks and (toks[0][0] in SHELL_WORDS or re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", toks[0][0])):
            toks = toks[1:]
        if toks and toks[0][0] in WRAPPERS:
            toks = toks[1:]
            while toks and (toks[0][0].startswith("-") or re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", toks[0][0])):
                toks = toks[1:]
        if toks and toks[0][0] == "timeout":
            toks = toks[1:]
            while toks and toks[0][0].startswith("-"):
                toks = toks[2:] if toks[0][0] in ("-s", "--signal", "-k", "--kill-after") else toks[1:]
            toks = toks[1:]
        if not toks:
            continue
        head = toks[0][0]
        if head == "cd" and len(toks) > 1:
            cwd = os.path.join(cwd, os.path.expanduser(toks[1][0]))
            continue
        if base(head) == "gh" and head != "gh" or base(head) == "git" and head != "git":
            raise Block("run gh and git by name, not by path")
        if head == "gh":
            if len(toks) > 1 and toks[1][0] == "api":
                gh_api(toks[2:], cwd, written)
            else:
                gh_porcelain(toks[1:], cwd, written)
        elif head == "git":
            git(toks[1:], cwd, written)
        elif head in ("curl", "wget", "http", "https") and any("api.github.com" in t or "uploads.github.com" in t for t, _ in toks):
            raise Block("calls to the GitHub API go through gh api with literal fields")
        else:
            joined = " ".join(t for t, _ in toks)
            if any(base(t) in ("gh", "git") for t, _ in toks[1:]) or WRITE_WORD_RE.search(joined):
                if WRITE_WORD_RE.search(joined):
                    raise Block("gh or git with a write verb run through another command (bash -c, xargs, sh ...): run it directly")
    return


def check_mcp(name, inp):
    def strings(o, key=""):
        if isinstance(o, dict):
            for k, v in o.items():
                yield from strings(v, k)
        elif isinstance(o, list):
            for v in o:
                yield from strings(v, key)
        elif isinstance(o, str):
            yield key, o
    for k, v in strings(inp or {}):
        if k in ("branch", "new_branch", "ref"):
            check_branch(v.replace("refs/heads/", ""))
        elif k in TEXT_KEYS or k == "comment":
            if "pull_request" in name and k in ("title", "body") and "comment" not in name and "review" not in name:
                check_ref("PR " + k, v, inp.get("pullNumber", ""), creating="create" in name)
            elif "commit" in k or (k == "message" and "commit" in name):
                check_commit(v)
            else:
                check_comment(v)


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
        print("BLOCKED (public repo: GitHub gets code and a reference number only; detail goes in the PR ledger): " + str(e), file=sys.stderr)
        return 2
    except Exception as e:  # fail closed: a command about GitHub that could not be checked does not run
        if name != "Bash" or TRIGGER_RE.search(inp.get("command", "")):
            print(f"BLOCKED (public repo guard could not check this command: {type(e).__name__}); write it plainly", file=sys.stderr)
            return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
