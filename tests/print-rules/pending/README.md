# Prints still being fixed

One `.txt` file per print file that does not yet meet the owner print rules (8 Dec 2026), holding its path, for example `cdhub/temps-report.js`.
`tests/print-rules/print-rules.test.js` skips a print listed here and checks every other one. The PR that fixes a print deletes its file here.
This README keeps the folder when the list is empty.
