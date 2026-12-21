"""Tests for pr_text_guard.py. Fake terms only (built at run time so this file passes the privacy guard)."""
import os, re, sys, unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pr_text_guard as g  # noqa: E402

T1 = "ZEBRA" + "QUILL"
DENY = [re.compile(r"(?<![A-Za-z0-9])" + re.escape(T1) + r"(?![A-Za-z0-9])", re.I)]
ALLOW = {"path": [], "drive": [], "email": []}
NOTES = "Notes: see PR ledger row."
AT = "@"


def rules(title, body):
    return sorted({r for r, _ in g.check(title, body, DENY, ALLOW)})


class PrTextGuard(unittest.TestCase):
    def test_clean_notes_only(self):
        self.assertEqual(rules("Round: one band flag per slot", NOTES), [])

    def test_clean_with_three_technical_lines(self):
        body = "Adds a slot filter.\nSkips readings typed over 24 h late.\nOne regression spec.\n" + NOTES
        self.assertEqual(rules("Round: breach filter", body), [])

    def test_notes_line_with_row_number(self):
        self.assertEqual(rules("Fix", "Notes: see PR ledger row #1060"), [])

    def test_missing_notes_line(self):
        self.assertIn("NOTES", rules("Fix", "Adds a filter."))
        self.assertIn("NOTES", rules("Fix", ""))

    def test_too_long(self):
        self.assertIn("LENGTH", rules("Fix", "a\nb\nc\nd\n" + NOTES))

    def test_mention(self):
        self.assertIn("MENTION", rules("Fix", "Tagged " + AT + "regression\n" + NOTES))
        self.assertIn("MENTION", rules("Fix " + AT + "live", NOTES))

    def test_code_span_and_email_are_not_mentions(self):
        self.assertNotIn("MENTION", rules("Fix", "Spec title has `" + AT + "regression`.\n" + NOTES))

    def test_people_words(self):
        for line in ("The owner wants this.", "Approved 21 Dec.", "Per the ruling.", "Coordinator review fixes."):
            self.assertIn("PEOPLE", rules("Fix", line + "\n" + NOTES), line)

    def test_people_words_allowed_in_title(self):
        self.assertEqual(rules("Save script: an owner edit judges a reading again", NOTES), [])

    def test_denylist_title_and_body(self):
        self.assertIn("DENY", rules("Fix for " + T1, NOTES))
        self.assertIn("DENY", rules("Fix", T1 + " card\n" + NOTES))

    def test_dependabot_skipped(self):
        os.environ.update(PR_AUTHOR="dependabot[bot]", PR_TITLE="Bump x", PR_BODY="long text " + AT + "someone")
        try:
            self.assertEqual(g.main(), 0)
        finally:
            for k in ("PR_AUTHOR", "PR_TITLE", "PR_BODY"):
                os.environ.pop(k, None)


if __name__ == "__main__":
    unittest.main()
