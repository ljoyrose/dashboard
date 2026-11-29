# Caught after merge: one file per entry

Each file here is one bug that got past the tests once, and the `@regression` test that now stops it. One entry per
file means two pull requests never edit the same line, so they never conflict (GitHub ignores the TESTS.md union
merge). The older entries stay in the table in TESTS.md.

- Name: `YYYY-MM-DD-short-slug.md` (lower case, digits and hyphens), for example `2026-11-29-part-of-day-refused.md`.
- Content: exactly one table row, the same three cells as the TESTS.md table:

```
| 29 Nov 2026 | What went wrong, in plain words | "the start of the @regression test title" (tests/mocked/file.spec.js) |
```

- Quote the test title (at least 12 characters) when it is a browser test under `tests/mocked`, `tests/phone` or
  `tests/live`: the ci-guard checks that a test with that name exists. Name a node test under `cdhub-write/tests`
  without quotes.
- `tests/mocked/ci-guards.spec.js` fails when a `@regression` browser test has no entry here or in TESTS.md, when a quoted
  test no longer exists, or when a file here is misnamed or holds more or less than one row.
