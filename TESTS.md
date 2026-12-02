# TESTS: how we know the dashboard still works

*For the owner. Plain English. Last updated 15 Oct 2026 (Job 6b).*

## The short version

- A robot opens each dashboard page in a real browser and clicks around.
- It checks the page loads, the buttons and links work, and nothing is broken.
- **It never signs in to your real Google. It never reads your real Drive.** Both are pretend.
- It runs by itself on GitHub every time a change is saved, and every Monday morning.
- **Green tick = good. Red cross = something needs a look.**
- **A change cannot be merged into `main` unless the tick is green** (once you switch that on: see "Make the tick compulsory").
- If the Monday run is red, **GitHub opens one Issue and emails you.** It closes itself when things are green again.

You do not need to do anything day to day. This page just explains what the robot checks.

## What "green" means

Green means all of these are true on all three pages:

1. The page opens (no "page not found").
2. The page shows the right first screen (a sign-in button, nothing private).
3. After a pretend sign-in, the page shows its sections.
4. Every menu link goes where it should.
5. The sample spreadsheets (CSV files) are read and shown correctly.
6. The browser shows **no unexpected errors** in its hidden error log.
7. The page never tries to contact any address we did not plan for.
8. Only the shared sign-in is saved (one key, this browser, every tab). Sign-out clears it in every tab.
9. On a phone-sized screen, each page opens, the menu works and nothing scrolls sideways.
10. The column names the pages expect in your Drive files are still the ones on our list.
11. Dark mode still works, and accessibility and the smallest text size have not got worse.

If any of these breaks, the tick turns red and says which page.

## What is checked, page by page

| Page | Address | Checks |
|---|---|---|
| Main dashboard | `/dashboard/` | 46 |
| CD Hub | `/dashboard/cdhub/` | 51 |
| Money Hub | `/dashboard/money/` | 41 |
| Reading CSV files | both readers | 17 |
| Safety checks | the whole repo | 4 |
| Bin safety (`RR_` archives never taken) | `#/bin` | 10 |
| Never empty the bin | all three pages | 2 |
| PC-Personal and Drive check (rename, then bin) | `#/personal`, `#/usb` | 14 |
| Clean-up safety (keepers, folders, resume) | `#/bin`, `#/personal`, `#/usb`, `#/changes` | 13 |
| Header contract (column names) | list of expected columns | 12 |
| Hub data contracts (Food, Marketplace, Studio: names, types, red/green) | `tests/contract/*.contract.spec.js`, run by `tests/mocked/hub-contracts.spec.js` | 47 |
| Dark mode, accessibility, smallest text | all three pages | 18 |
| Phone-sized screen (390 × 844) | all three pages | 3 |
| Learning loop and alarm wiring (the safety net checks itself) | this file, `.github`, `tests/` | 10 |
| Factory house look (dark frame, bottom tabs, 1px lines, one radius, fixed counts, hover rule, contrast light/dark/warm/cool, empty states, one calm find bar, phone) | `/dashboard/factory/` | 24 |
| Studio (example data, real data, accounts, groups, bottom tabs, Kits, find bar, Review write-back and Undo, new brief, Add tool, gaps, Done, set-up ticks, Tools warnings, clients, results, spec, brand kit, books, feedback, phone, dark, text size, board, Board/List, Look menu, frame, one-row find bar, one line rule, numbers, no solid fills, pill sizes, weights, dark tour, greys follow the background, calm cards, Me summary, who ring, consistency, brand website, no empty counts, brand mark, list bars, comments, library forms, prices and VAT, ownership, protection, save as kit, team role) | `/dashboard/studio/` | 66 |
| Studio plain words and calmer screens (no "Spec lock", "Bricks" or "Engine" on any page; How Studio works fold; Open in Infinity only for an https Infinity card link; two taps from a tab; phone tab bar) | `/dashboard/studio/` | 7 |
| Studio Owned tools (read only after sign-in, with the sign-in token; rows come only from the Owned Tools tab; empty and no-access states; sheet id only in `config.js`; no tool data in the repo) | `/dashboard/studio/#/tools` | 7 |
| House look on every hub (one set of rules from `tokens.css` + `house.css`: 12px radius, 1px lines and 3px bars, Lexend 400/600 at 13px+, no coloured words, one control line (meaning buttons rest on their own colour line), 36/44px buttons, 30 x 22 counts, ringed date pills, deep frame, 12px card padding and gaps, no solid fills, the hover rule, tabs exempt; every view, desktop warm light, phone cool dark and Look › Dark) | all seven hubs | 22 |

The rows above are the main areas. Smaller checks sit in the same run and are included in the total.

That is 668 checks that must pass (mocked + phone, 31 Oct 2026, Studio plain words and Studio Owned tools; before that house look on every hub, CD Hub In whelp fixture test and Bloodline empty states).

**Main dashboard**
- Opens and shows a sign-in button until you sign in. The home screen also shows Key projects & docs (MOVE, Money Hub, CD Hub and the other sections).
- Every menu tab works. The menu is a bar at the bottom (Home, Drive, Bin, Changes, More); Read first, PC-Personal, Drive check and the other hubs open from More. Home starts with "Needs you: N", three big tiles and the one most urgent thing (`tests/mocked/hub-v2-main.spec.js`).
- Links straight to a section work, like `#/changes/24h`, `#/bin` and `#/personal`.
- The Back button works.
- Keyboard focus survives a late redraw (1 Dec 2026): a read landing after the view is drawn (on the Bin, the bin-guard lookup and others) redraws it; the button, fold heading or fold chevron the person had tabbed to is focused again, so the next Enter still works. (`tests/mocked/home-focus-redraw.spec.js` @regression; `tests/mocked/job34b-home-gaps.spec.js`; the fold and house-sweep checks find each control again rather than holding one found before a redraw)
- Drive lists the shared drives, opens a folder and has an "Up one level" link.
- The Bin lists other `ZZ_` names under Rename needed. Only a ticked `ZZ_DELETE_` file with a ledger row can be moved, and only after you confirm. An `RR_` file is never listed as movable.
- Nothing permanently deletes a shared-drive bin. There is no button for that, and no page calls Drive to empty one.
- The Dropbox line shows counts only.
- The Money tile shows each entity on its own, never added together.
- The Money tile links open `/money/`, a single entity, and a single to-do.
- Sign-in problems show a clear message (permission refused, window closed, window blocked).

**Studio plain words** (`tests/mocked/studio-plain-words.spec.js`, same invented data)
- No page shows "Spec lock", "Brick(s)" or "Engine" in its text or in what a screen reader says; it reads "Agree the brief", "Parts" and "Studio helper". Code ids stay.
- Me has a closed "How Studio works" fold with 3 lines; one tap opens it.
- "Open in Infinity" shows only when an item has an https startinfinity.com card link, and opens in a new tab.
- Every page is two taps or fewer from a bottom tab. At phone width no tab scrolls sideways and the last button clears the tab bar.

**Studio** (`tests/mocked/studio.spec.js`, data in `tests/fixtures/studio/state.js`)
- No `studio-state.json` on Drive: the example banner shows, example brands show, every write button is off, and nothing is written.
- The real state: TEST stamp, engine On with its last run, budget pill, and Me lists Review, Gates and Tasks. TEST items show only with the TEST switch.
- Every tab opens its own view and lights its tab. A brand chip filters Assets, the address carries it and a reload keeps it.
- Approve writes one `approve` request into the requests folder and shows "✓ HH:MM · applies by HH:MM"; Undo trashes the file. Redo sends its note. A gate verdict and a new idea each write one file.
- Accounts: owner and client stay apart. Account chips filter (hidden with one account); requests carry `accountId`; an idea cannot mix two accounts. The example shows one owner and one client.
- Tools: a meter at 85% shows its warning and the Tools tab counts it.
- Groups: Group chips sit at the top of the find bar and filter (hidden with one group). Brand cards show their group.
- Kits: playbooks in outcome columns, packs, kits with their needs, styles (frameworks, voices, looks), formats.
- Asset rows show framework, format and variant chips, and a Master link on a variant.
- New brief: group filters brands; More holds playbook, kit, style, formats, language, length, variant and sources; Send writes them all. A variant needs a purpose.
- Add tool writes one `tool` request. Gaps list what no owned tool can do. A tool we do not own has no meter.
- Done on a Task writes `done` with the credits used. A set-up tick writes `check` and shows at once.
- A `javascript:` link becomes a dead link, and a double tap on Approve writes only one file.
- An engine that last ran over an hour ago shows a red pill. A failed refresh keeps the page and says "Offline".
- Five bottom tabs (Me, Decide, Do, Line, Kits); every older page opens under its tab with a sub-row of links.
- Books: part progress and Add part (writes `part` with the next order). Feedback: stars and reasons go with Approve. A suggestion is accepted with one `suggestion` request.
- Search and sort everywhere: Decide and Do have the find bar; Tools, Kits and Brands have a search box; Tools sorts by name, most used or resets soon; new sorts (due date, priority, name, results) and Where, Series and Kit filters.
- Board: Line has a column per stage that scrolls inside itself, details open on the right, and the page does not scroll on a desktop; Decide keeps Gates and Review as columns. Board/List is kept per page across a reload; the phone starts on List; a phone board opens details under the card with no sideways scroll. The Look menu changes the page, is stored in `dash-look`, and survives a reload (Mode Dark gives a dark page).
- Find bar is one row (Search · Filter · Sort): every filter group sits in the Filter panel, active filters show as removable chips, the Filter button counts them, Esc/Done/outside click close it and focus returns, Search keeps focus while typing; on the phone the panel is a sheet above the tabs. Every control type hovers with its 1px edge turning ink (selected the same) and nothing moves.
- Steps are words ("Step N: Name"), counts wear one ring (needs-you counts rose), no solid colour fills, two pill sizes (24 / 36 / 44 px), one 12px radius, two font weights (400, 600), empty columns shrink, titles stop at two lines. Phone header has one More menu. Dark mode tour (device and Look › Dark, warm and cool): text 4.5:1, rings 3:1. No warm grey on Cool clear.
- 390px: no sideways scroll on any tab, Kits section, or open form. Dark mode: dark page, every word at least 4.5:1. No text under 13px.

**CD Hub**
- Opens, asks for sign-in, then reads the sample `BLD-*` tables.
- Dated hiding in the save script's read (the owner 15 Nov 2026, Q3): optional visibility columns row_id, role_code, from_date, to_date and source. A row_id row hides one record (field *) or one cell (sent blank), and can never show more; a dated row counts only from .. to, both days included; an unreadable date keeps a hide in force and a show out; role_code names the role when audience_id is blank; the person's and the role's hides both apply. With no new columns the read is unchanged. (`cdhub-write/tests/read-role.test.js`)
- All ten sections open (Live feed, Outstanding, Table map, Today, The round, Dogs, Areas, Litters, Vet link, Buyers).
- Dogs, cabins, litters and weights from the sample files join up correctly.
- BFFs / Fren. : a dog card and its kennel print card show the dogs it likes to sleep with and the dogs it does not mix with, from dated BLD-subject_link rows read both ways (an ended link does not show); the words come from link_kind.* rule rows. No link file: nothing shows and the page still loads. (`tests/mocked/cdhub-dog-card-room.spec.js`, `tests/mocked/cdhub-litter-print-card.spec.js`, `cdhub/staff/lib/test/links.test.mjs`)
- Edit, archive and delete with a code (Lisa 15 Nov 2026, Q1/Q2): OFF until RECORD_EDIT_ON, listed in the status. Who may is BLD-permission rows (person beats role, ended rows do not count), else owner edits and archives and nobody deletes. Every edit writes one change-log row with old and new values, unless the rule row edit.log is no or the person may edit_unlogged; edit.reason_required asks for a reason; with no change-log file nothing changes. Archive sets the end date and keeps the row; delete is refused while the row is inside its kept period (the owner's retention row for the section, else the fallback years) and otherwise logs the row's last values first, then removes it. The change log can never be removed this way. (`cdhub-write/tests/area-link.test.js`)
- Save speed, one-row edits and timing (27 Nov 2026): a one-row edit on a Sheet (e.g. link_end) reads the whole tab once, not three times; before writing it checks the row count, header, target row and its neighbours, and refuses with CHANGED_DURING_WRITE if any changed; after writing it reads back the target row only and puts the old values back if it does not match. Every action answered before the table save (link_end, link_add, read, dog_photo, file_add and the rest) is timed under table `action:<name>` and listed in `?status=1` lastSaveTimings, numbers only. Script-only: no @live test is possible. (`cdhub-write/tests/save-speed-row-edit.test.js`)
- Save script, check_log reads once per save (28 Nov 2026): while one table save runs, a list it only reads (check settings, check types, the dog-room list, the small lookup lists) is opened once and reused; a list written during the save is read fresh afterwards; outside a save nothing is remembered. A Present one-row save opened check settings 4 times and check types twice, now once each. Every step of a check_log save is timed (site_type_settings, site_lookups, site_rooms, validate_settings, approvals_queue, form, dup_ids, write) in `?status=1`. Script-only: no @live test is possible. (`cdhub-write/tests/checklog-save-reads.test.js` @regression)
- Present once a day (28 Nov 2026): a Present tap in the round is noted on the phone only; ONE add_session row for the whole site (no room, every dog seen, not here as exceptions) goes 2 minutes after the last tap, when the round page is left, when the page is hidden, or when it opens with taps still noted. Eight taps make one row; dogs already sent today are not written again; Correct writes one row with corrects_id that carries the corrected row's dogs; a refused row puts the buttons back. A script that answers the one-row save with "Unknown action" keeps it (never Not saved) and the line says "Present saves after the next script update". (`tests/mocked/cdhub-dog-card-1112.spec.js` @regression)
- Temps first (28 Nov 2026): a temperature reading never waits behind other saves. In the CD Hub one-at-a-time line a new area_reading save goes ahead of every waiting non-temperature save (behind other temperatures), and Send now / the outbox in the hub and on staff pages (bld-save.js, both copies) send kept temperature readings first, each group oldest first; a script with no list save still gets them one by one, temperatures first. (`cdhub-write/tests/client.test.js` @regression; `tests/mocked/cdhub-never-lose.spec.js` @live)
- Kept saves go when the page is shown again (27 Nov 2026): a phone that locks or backgrounds the page stops its timers, so kept entries waited for the next timer after reopening. Staff pages (bld-save.js, both copies) and the CD Hub outbox now send kept entries at once on visibilitychange to visible and on pageshow; an entry already in flight is not sent twice. (`cdhub-write/tests/client.test.js` @regression; `tests/mocked/staff-temps-speed.spec.js` @live)
- Kept saves are handed to the browser as the page is hidden (27 Nov 2026; HOLD until the save-script publish with the in-lock request-id re-check and 24 h window): on visibilitychange to hidden and on pagehide, staff pages (bld-save.js, both copies) and the CD Hub outbox send each small kept entry with fetch keepalive, plain text, the same request id and the code held now; photos and anything over the 64 KB keepalive limit wait for the next normal send; nothing leaves the box until a normal send is answered, and a later DUPLICATE counts as saved. (`cdhub-write/tests/client.test.js` @regression; `tests/mocked/staff-temps-speed.spec.js` @live)
- Big job log (29 Nov 2026): Google Drive exports a Google Sheet as CSV only up to 10 MB (about 50,000 rows of the job log). A Sheet that is too big to export is read through the Sheets API in blocks of 10,000 rows straight into rows. The job log and the room temperatures no longer keep or store their CSV text (an unchanged one reuses the rows on screen), and if one of them cannot be read at all the hub still opens with a plain line and Try again. (`tests/mocked/cdhub-big-log.spec.js` @regression @live)
- Slow saves say so (29 Nov 2026): while a CD Hub save is on its way the line says "Saving… (can take up to a minute)" (also the staff Jobs line), never Not saved; an answer that the entry is already in the records (DUPLICATE) shows as "Saved (already in the records)". (`tests/mocked/cdhub-dog-card-1112.spec.js` @regression @live)
- Add a dog document (29 Nov 2026): the dog card's Documents list has Add a document: the type comes from the owner's BLD-doc_type rows, then the shared offer (Take photo / Choose photo or PDF / Skip); the file joins the dog (subjects) with the one link role document and its type in the link's source (doc_type:<code>), so it lists under that type; with no link_kind.document row in force the card says adding is not switched on yet. What may be chosen, its size and who may add come from the Settings rows file.types, file.max_bytes and link_kind.document.who_may (never fixed in code); any number of documents per type; an iPhone HEIC this browser cannot draw is kept as it is (image/heic; Drive shows it). Any other type allowed in file.types (Word, Excel) is kept as it is (kind upload) and the button reads Choose photo or file; Take photo stays a photo. (`tests/mocked/cdhub-dog-documents.spec.js` @regression @live)
- Staff outbox size cap (29 Nov 2026): on staff pages (bld-save.js, both copies) an entry over 60,000 characters (a photo or PDF) is not kept in the phone's outbox, like the CD Hub; with no answer it says it was not saved instead of claiming it is kept, and an entry that the phone could not store (storage full) is not claimed as kept either. (`cdhub-write/tests/client.test.js` @regression; `tests/mocked/staff-done-photo.spec.js` @regression @live)
- Proof when a dog leaves for good (29 Nov 2026): on the staff Moves screen, after Take this dog out saves as Sold, Gone to family or Died, the shared offer asks for the sale contract, transfer paper or vet's note (Take photo / Choose photo or PDF); the leaving row waits for the owner, so the file joins the dog (subjects) as evidence. Off-site asks for nothing. (`tests/mocked/cdhub-round.spec.js` @regression @live)
- Staff outbox line over the page (1 Dec 2026): the staff pages' outbox line (#outbox, lib/outbox-line.js) is fixed just above the bottom tabs (safe-area inset, aria-live polite, not printed); the screen keeps room to scroll past it, and a sticky bottom action (Where: All the rest unmoved) sits above the tabs and the line (--bottom-cover). With scroll anchoring off (as Safari) the screen stays within 2px while a temperature save is on its way and after. (`tests/mocked/staff-outbox-overlay.spec.js` @live)
- Outbox line over the page (1 Dec 2026): the hub's outbox line (#hub-outbox, "N not sent yet. Kept on this phone") is fixed just above the bottom tabs (safe-area inset, under neither the top bar nor the tabs, aria-live polite, not printed), so a save on its way never pushes the page down; with scroll anchoring off (as Safari) a dog card stays within 2px on screen while the line shows and after it hides. (`tests/mocked/cdhub-outbox-overlay.spec.js` @live)
- Saved under a staff code, said on the top line (30 Nov 2026): when the hub was signed in with an owner Google account, that hour has ended, and a save goes with a staff code instead, the outbox line says "Saved as <name> (staff code): your Google sign-in has ended. Sign in again to save as yourself." A staff member's own (non-owner) Google account does not trigger it. (`tests/mocked/cdhub-never-lose.spec.js` @regression @live)
- Staff pages keep a save the script could not check the Google sign-in for (guard, 1 Dec 2026): a GOOGLE_UNREACHABLE answer is kept and sent again with the same request id; no code or sign-in is asked for and it is never listed as Not saved. Already true when written; guards the #999 rule on the staff side. (`cdhub-write/tests/client.test.js`)
- A signed-in owner's save never goes under the staff code by accident (1 Dec 2026; script part waits for publish): a Google check that fails (busy, 429 or 5xx) is GOOGLE_UNREACHABLE and is not remembered, even when a code was sent, so the hub keeps the save and sends it again. When Google answers "not an owner" and the code is used, the answer carries `saved_via: 'code'` and the hub's top line says "Saved as <name> (staff code): your Google sign-in was not accepted as the owner". Live: the owner's readings at 16:29, 16:43 and 10:34 went under the staff code with nothing shown. (`cdhub-write/tests/owner-google.test.js`, `tests/mocked/cdhub-never-lose.spec.js` @regression @live)
- A filter on a table is named on ?status=1 (1 Dec 2026, waits for publish): each table a save opens is checked once per request for a filter (`store_noteFilter_`, one call); tables with one are kept in the script cache and listed as `sheetWarnings` (table name only), and drop off once the filter is taken off. Nothing in the sheet is changed. Live: a filter hiding nearly every row of the job log went with 27 s reads and 27 s writes. (`cdhub-write/tests/check-log-fast-append.test.js` @regression)
- Save and read timings kept apart on ?status=1 (1 Dec 2026, waits for publish): reads (`read`, `inspect_photo`, `code_check`) go in `lastReadTimings`, saves stay in `lastSaveTimings`, ten each, so a run of reads never pushes the saves out. Live: ten reads at 07:44 left no save timing to check. (`cdhub-write/tests/file-lookup-cache.test.js` @regression)
- List save timings name their tables and time the append (1 Dec 2026, waits for publish): an `add_many` timing keeps `table: 'add_many'` and adds `item_tables` (the tables its items went to) and `write` (the one append of the staged rows). Live: a 25.6 s list save showed neither. (`cdhub-write/tests/faster-saves.test.js` @regression)
- Inside-step save timings (1 Dec 2026, waits for publish): every save also reports `in_find_file` and `in_open_sheet` (totals that sit inside `read_tail`, `lookups_rules` and the rest, never added to them), `files_searched` (folder searches: the remembered id was missing or the table does not exist) and `sheets_opened`. Live: the first save after a quiet evening took 25.6 s (13.0 s read_tail, 8.1 s lookups_rules) and nothing said which part. (`cdhub-write/tests/file-lookup-cache.test.js` @regression)
- Tests that counted from the real today (2 Dec 2026, test-only): the Temperatures history tests pin the page clock to a day in 2026 (all their readings and year chips are 2026, so from 1 Jan 2027 they would fail), and the Dogs filter-row test pins it too (its test pup, born 2026-01-20, would count as an adult from 20 Jan 2027). Found by running the browser suite with the page and test clocks moved to 2 Mar 2027 and compared with 15 Mar 2027. (`tests/mocked/history-area-sheet.spec.js`, `tests/mocked/cdhub.spec.js`)
- A read reaching past the newest rows keeps them (1 Dec 2026, waits for publish): when a from-date read's newest 3,000 rows do not reach back far enough (the staff Temperatures year view), `store_completeTail_` reads only the rows above them instead of the whole sheet again; the same rows come back. Harness, 6,040 rows: 235,090 cells before, 157,066 now. (`cdhub-write/tests/recent-read.test.js` @regression)
- A reading or job save reads only the last rows (1 Dec 2026, waits for publish; trade-off approved): rows are appended in taken_at order, so when the first of the last 200 rows is older than the 30-minute window no whole column is read; new ids are then 12 characters instead of being checked against every old id. A repeat typed out of order above the last rows is now saved (worst case one duplicate, never a loss); a busy half hour, a late slot, a small table or a CSV still read as before. Harness, 31,000 rows: 67,344 cells and 11 calls before, 5,344 and 9 now. Live: one reading save took 32 s, 23 s reading. (`cdhub-write/tests/fast-save.test.js`, `check-log-fast-append.test.js` @regression)
- A save's lookups are remembered until their file changes (1 Dec 2026, waits for publish): each lookup's small set (ids, or id to one column) is kept in the script cache for 6 hours under the file's last change time, so a big list (the dogs, too big for the whole-records cache) is not read in full on every save; a changed file is read again at once. Live: a whole-site save spent 7.4 s on lookups. (`cdhub-write/tests/faster-saves.test.js` @regression)
- A remembered lookup set never refuses an id it has not seen (1 Dec 2026, waits for publish): Drive can report a sheet's change up to half an hour late, so a set is used only when it holds every id the save sends; one it lacks reads the file itself before anything is refused, and a write by the script to a table stops its remembered sets being used. (`cdhub-write/tests/faster-saves.test.js` @regression)
- The check settings tables are remembered between saves (1 Dec 2026, waits for publish): check types, check settings and check fields come through the small-list cache for up to 10 minutes under the file's change time, and any write by the script to one of them clears it at once; a hand edit in the sheet can take up to 10 minutes to apply. Live: site_type and form took 1.5-3 s and 0.7-2 s per save. (`cdhub-write/tests/checklog-save-reads.test.js` @regression)
- A photo proof save reads the files list once and is timed by step (1 Dec 2026, waits for publish): file_add uses its one read of BLD-files for the append (it read the whole list twice), the file rules come through the small-list cache (they were read 3 times), and the save's timing shows sign_in, lock_wait, work, files_read, drive_create and write (dog card saves get sign_in, lock_wait and work). (`cdhub-write/tests/files.test.js` @regression)
- A read's timing names the list and each step (1 Dec 2026, waits for publish): `lastReadTimings` entries carry `read_table` (the list key), `read_path` (tail, tail_then_above or full), `rows_read`, and sign_in / policy / read_recent / read_full / filter times; no data or names. Live: one read took 177.8 s with no way to tell which list or step. (`cdhub-write/tests/recent-read.test.js` @regression)
- Import never holds today up (1 Dec 2026): Daily records Import saves go in their own lane (`SINK_BULK`, by request id; nothing extra is sent to the script), which sends only while the temperature and other lanes have nothing waiting or sending. A tap for today goes at once even while an imported day is saving; the next imported day waits for it. Before, a large import (about 20-70 s a day live) kept today's taps waiting. (`tests/mocked/cdhub-job-calendar.spec.js` @regression @live)
- "May or may not have saved" is kept, never refused (1 Dec 2026): a save the script answers UNEXPECTED stays in the outbox marked not confirmed (`checkFirst`), on the hub and the staff pages; before it goes again it is looked up in the records (`BLDKeptCheck`) whatever its age: found = it leaves as saved, nothing sent; missing = sent once with the same request id. Before, it was listed as Not saved and typed again. (`tests/mocked/cdhub-never-lose.spec.js`, `cdhub-write/tests/client.test.js` @regression @live)
- Old kept entries checked by themselves (30 Nov 2026): on the hub's automatic sends (at most every 10 minutes), a temperature or daily check kept over 5 hours is looked up in the records (`BLDKeptCheck`) and never sent; found = it leaves the outbox as saved; not found or could not check = it stays for Send, which checks again first. (`tests/mocked/cdhub-never-lose.spec.js` @regression @live)
- Rooms saved, counted (30 Nov 2026): the round's top line says "Temperatures saved: N of M rooms this morning · K of M this afternoon" (`roundSavedText`), counting readings and Empty marks the records confirmed; one still waiting on the phone is not counted. Each room's own line keeps its tick. (`tests/mocked/cdhub-dog-card-1112.spec.js` @regression @live)
- All present, no moves (30 Nov 2026): one button at the top of the round marks every dog in every room present (dogs already saved today or marked not here are left alone) and sends the day's one presence row (add_session) at once; a second tap sends nothing. Per-room and per-dog taps stay for exceptions. (`tests/mocked/cdhub-dog-card-1112.spec.js` @regression @live)
- Two save lanes (30 Nov 2026): on the hub, temperature readings and everything else (Present rows, jobs, moves) wait in separate lanes (`SINK_LANES`); each sends one request at a time and never waits for the other, and a list save never mixes the two. (`tests/mocked/cdhub-never-lose.spec.js` @regression @live)
- Round list saves the phone outlasts (30 Nov 2026): the hub sends waiting saves as lists of at most 6 (`SINK_MANY_MAX`), and waits 150 s plus 12 s per row in the list (`sinkWaitMs`), so a slow live script (about 8 s a row) answers before the phone gives up; before, a list of 20 took about 3 minutes, the phone stopped at 2½ and kept saved readings as "not confirmed". (`tests/mocked/cdhub-never-lose.spec.js` @regression @live)
- One allowed-console list per test (29 Nov 2026): a spec that pushes to `allowedConsole` gives each test its own list (`test.use({ allowedConsole: async ({}, use) => use([...]) })`); a shared array grew test by test and the next test in the worker crashed. Guarded in `tests/mocked/ci-guards.spec.js` @regression.
- Links and files read whole (29 Nov 2026): a save-script read of BLD-links or BLD-files returns every row (up to READ_MAX_JOIN_ROWS, 50,000), not the last 3,000, because a photo, document or placement link is joined to its file by id; other lists keep the 3,000 cap. The staff print page says "Some photos may be missing" if a photo list ever comes back cut short. Live once the save script is published. (`cdhub-write/tests/read-cap-join-lists.test.js` @regression)
- Items proof file kinds and size from Settings (29 Nov 2026): the Items Choose input accepts the kinds in the owner row file.types (with their file endings) and says "Choose photo or file" when non-picture kinds are allowed; a file over file.max_bytes, or a kind not allowed, is refused before sending; a PDF, HEIC or allowed document is sent as it is. No row: photos and PDFs as before. (`tests/mocked/cdhub-items-clickthrough.spec.js` @regression @live)
- Proof file kinds and size from Settings (29 Nov 2026): every proof offer that uses the shared helper (staff Jobs, Report, Earlier diary page, Temps, Moves; hub Round, Jobs, vaccination, medicine, Compliance, Breed Better) reads the owner rows file.types and file.max_bytes for the whole page, so a kind allowed there (e.g. Word) is offered and a file over the limit is refused on the phone. No row: photos and PDFs as before. A spot that passes its own rules (dog documents) keeps them. (`tests/mocked/staff-done-photo.spec.js`, `tests/mocked/cdhub-dog-card-1112.spec.js` @regression @live; `fileRules` unit test)
- Proof when an item is archived (29 Nov 2026): the Archive form on Items takes optional proof (Take photo / Choose photo or PDF); after the archive row saves, the file is stored and joined to that requirement row as evidence; the item is archived either way. (`tests/mocked/cdhub-items-clickthrough.spec.js` @regression @live)
- Item photos (1 Dec 2026): each Items row (and the item card) shows the item's main photo as a small thumbnail (the chosen main, else the latest gallery photo), or "Add photo" with none; the thumbnail opens the dog card gallery for that item (`galleryHtml` with table items): newest first, each dated, Take / Choose photo, Make main and Remove (ends the link only). Adding a photo sends file_add, then link_add gallery, then link_add main when the item has none. (`tests/mocked/cdhub-item-gallery.spec.js` @regression @live)
- Item photos on paper (1 Dec 2026): the Items report and the yearly print (a daily item check grid, the Items and PAT history list) show each item's main photo (chosen main, else the latest gallery photo) as a small thumbnail beside its row, loaded with the CD Hub sign-in by the shared `staff/lib/photo-load.js` before the print opens; no photo leaves the cell empty; the CSV has no photo column. (`tests/mocked/cdhub-item-print-photo.spec.js` @live)
- Item photo crop and centring (1 Dec 2026): item photos are never shown as a corner: the row and card thumbnail is a fixed 48px square (object-fit cover, centred; the house button rule no longer pads it), the item gallery letterboxes the whole photo (contain, centred). Edit (gallery ✎ and the card's Edit photo) opens the dog card's crop and edit step (`photoEdit` with table items); Save sends an edited copy (file_add, then link_add gallery and main) and the original keeps its gallery link. Adding an item photo opens the crop step at once, with Skip (the whole photo, uncropped). Printed item reports use the edited copy (the main link), centred. (`tests/mocked/cdhub-item-gallery.spec.js`, `tests/mocked/cdhub-item-print-photo.spec.js` @live)
- Medicines export logic (1 Dec 2026, no screen yet): `cdhub/meds-export.js` picks doses by London date range (inclusive, across the clock changes) and dogs, labels each given, imported, removed, amended or not given (a Remove or Amend row names the dose it replaces; columns added later are read only when present), lists proof files from evidence links, gives quick ranges, a formula-safe CSV with a BOM, a store-only ZIP that `unzip -t` accepts (0-byte and non-ASCII names), safe file names and about.txt. (`cdhub-write/tests/meds-export.test.js` @regression)
- Medicines import logic (1 Dec 2026, no screen yet): `cdhub/meds-import.js` reads a CSV (quotes, line breaks, BOM, ; or ,), maps common column names, reads UK day-first and ISO dates (a month-first date is flagged, never swapped), finds the dog by microchip then exact stored name, marks each row new, on file (MedRows.doseKey, counted so a second dose the same day stays new), problem or out of range with plain reasons, and turns ticked rows into dispense add saves with a request id each, never corrects_id. (`cdhub-write/tests/meds-import.test.js` @regression)
- Medicines given_by on import (2 Dec 2026, save script): a dispense add keeps the given_by it was sent only when the owner imports (source "import: ..."); a staff import and every other save are stamped with who saves; saved_by (an optional last column) always records the saver, and a header without it still saves. The import sends the file's given_by. (`cdhub-write/tests/dispense.test.js` @regression; `cdhub-write/tests/meds-import.test.js`)
- Medicines import panel (2 Dec 2026): owner only (hidden on a staff device), Import beside the register's Download CSV; a CSV is previewed (matched and unmatched columns, the file's span as From / To, counts, one line a row); rows already on file start unticked ("Tick to add it anyway"); a problem row is fixed in place (type the dose, pick the date or the dog); Import sends each ticked row as a new dispense add (source "import: <file>", the file's given_by, a request id each, never corrects_id or end_reason), keeps the file once and links it to each dose through the photo outbox; a PDF says it is not read yet. (`tests/mocked/cdhub-meds-import.spec.js` @live @regression)
- Proof spots on Items (29 Nov 2026): every Items file spot (item photo on add/edit, the Photo button, a test's evidence or certificate) offers Take photo (camera) and Choose photo or PDF (gallery and files, no capture); the file last chosen is sent and its source says which; the Photo button asks for a file first. (`tests/mocked/cdhub-items-clickthrough.spec.js` @regression @live)
- Proof on the dog card (29 Nov 2026): after Add vaccination and after a medicine given is saved, the card offers Take photo and Choose photo or PDF (the shared offer), joined to that vaccination or dispense row as evidence; a medicine row gets an id (dsp-…) when the file has an id column, so the label or vet's note can be joined. (`tests/mocked/cdhub-dog-card-1112.spec.js` @regression @live)
- Proof on staff pages (29 Nov 2026): the shared photo offer (BLDEvidencePhoto: staff Jobs Done, the CD Hub Done today and round, Temps) offers Take photo and Choose photo or PDF (no capture; a PDF is kept as it is, kind upload) and shows Take photo for an earlier record too (a photo of the diary page); a problem found (Concern) and a sent Report are offered it as well. (`tests/mocked/staff-done-photo.spec.js` @regression @live)
- One file store, file_add (14 Nov 2026): behind TABLE_ON_files; who may add is the owner rule row file.who_may (roles and/or person:<code id>; blank = owner only; the owner always may); a photo or upload is stored in the FILES_FOLDER_ID folder under a neutral name with one BLD-files row (sha256; set_on = London day, created_at UTC, set_by = the code's public id); the bytes must match the claimed type; links are https only; the same bytes are not stored twice; a link needs no folder; allowed types and the size limit come from owner rows file.types / file.max_bytes (none set = refused). (`cdhub-write/tests/files.test.js`)
- Save practice run (15 Nov 2026, "get all saving on"): for every write path in the save inventory, with only that path's switch on, one invented save lands only in the files it should, every other file is unchanged, a staff read with no visibility rows gets nothing, and a wrong or missing code is refused with nothing written; the owner-page code register and the staff table (still refused) are checked too. The new `?status=1` status lists every switch by name, applies no waiting room move and writes nothing; `adminCountQueued` counts waiting rows and writes nothing. One test records that a waiting dog-left row is applied by a plain status read (not fixed yet). The inventory table in `cdhub-write/AA_SAVE-INVENTORY_*` must match the code. (`cdhub-write/tests/practice-run.test.js`)
- BLD schema v2 tables, written down only (15 Nov 2026): parties, products, lots, stock movements, courses, doses, prescriptions, product dose bands, certificate kinds and certificates are known to the save script but refused whatever their switch says; the checks are ready for when one is moved in: names and kind keys in the plain lower-case form, an end date never before the start, a dose's lot must be of the same product, a course step within the course, owner-only adds except stock movements and doses (owner and staff). (`cdhub-write/tests/schema-v2.test.js`)
- Print dates : kennel and litter print cards show dates as `2 Mar 2026` (one format everywhere), never DD/MM/YY; DOB is checked on the kennel card. (`tests/mocked/cdhub-litter-print-card.spec.js`)
- Dog photos, main + gallery : the dog card's main photo is the `main` link row in force (the old photo cell only as fallback); **Photos (n)** lists open gallery links newest first (photos, uploaded files, links with safe addresses only). Ended photos stay in the sheet and are not listed on the card . Pictures load only when their list is opened; the kennel print card uses the main link. Words from link_kind.<role> rule rows. No files or link tables: nothing changes. (`tests/mocked/cdhub-dog-gallery.spec.js`, `tests/mocked/cdhub-litter-print-card.spec.js`, `cdhub/staff/lib/test/photos.test.mjs`)
- New row ids (Lisa 15 Nov 2026, Q4): every row the save script adds gets its table prefix and 8 random letters (e.g. `rdg-7k2q9xbm`), never a date or a name; a new dog's id no longer comes from its name; existing ids are kept. 5,000 ids in a row are all different. (`cdhub-write/tests/dogcard.test.js`, `sink.test.js`, `v3.test.js`)
- Add in place on the dog card (Lisa 15 Nov 2026): tapping **no weight** opens the weight section with Add weight inside the card (no panel at the top, no reload, no jump); the save ticks there and the new weight shows at once; each weighing shows its change from the one before; **no chip recorded** opens Edit at the microchip box. (`tests/mocked/cdhub-dog-card-add-in-place.spec.js`, `tests/mocked/cdhub-dog-card-1112.spec.js`, `tests/mocked/job34-cdhub-views.spec.js`)
- Correct a weight : a pencil on each weight row opens the same Add weight form, filled in. Saving adds a new row with corrects_id and leaves the old row as it was; the list shows the new date, kg and BCS. A second correction of the same row is refused. With no corrects_id column, nothing is written. (`tests/mocked/cdhub-dog-card-1112.spec.js`, `cdhub-write/tests/dogcard.test.js`)
- Dog card photo : the photo is a button. Enter or a tap opens Take and Upload; those are not shown until then. There is one Edit, by the name. Escape closes the menu. (`tests/mocked/cdhub-dog-photos.spec.js`, `tests/mocked/cdhub-dog-photo-take.spec.js`, `tests/phone/cdhub-dog-photo-crop.spec.js`)
- A dog or pup with no room has Place on its card; the cabin picker lists cabins with space (a pup with its dam counts once, against the dam's '+ pups' row) and Off-site for a dog in a cabin; a move is one occupancy or occupancy_out row through the save script and the card shows "moved ✓". (`tests/mocked/cdhub-dog-card-room.spec.js`)
- The weighings panel shows date, weight, change and BCS only; the sheet's source column is not shown. (`tests/mocked/job34-cdhub-views.spec.js`)
- Litter print cards look like kennel cards (band in the dam's size colour, Born, Sire, Pups, Room, one large code, 1, 2 or 4 per A4) and list only litters still on site; room cards show the footer line. No print-out shows an address: no printed text holds the site address, and the print page margin is 0 so the browser cannot add its own header or footer. (`tests/mocked/cdhub-litter-print-card.spec.js`)
- Print any item (20 Nov 2026, `tests/mocked/cdhub-print-item-card.spec.js`): **Item cards** prints one card per item (a correction row is the same item, showing its latest values) in the dog card layout. Each value prints under its label; the name has none, and an empty value prints nothing. The fields come from the owner's dated `print.fields.item(.<kind_key>)` rows (newest in force wins; one item type can differ), and labels from `print.label.<column>` rows. A choice ticked on the page is used at once and can be saved as a new dated rule row. An existing tag is reused, and an item without one gets one saved first. In print: two per A4, a QR of 60 mm or more, the photo fills the square, and the picker never prints.
- Dog card v4 (the owner's approved 15 Nov design, re-confirmed 20 Nov 2026; `tests/mocked/cdhub-print-dog-card-v4.spec.js`): 2 per A4, cards about 194 x 138 mm with a dashed cut line between. The name is large with no label; Sex and Date of birth are labelled; the Size tile top lines up with the photo top; the QR prints 62 mm of black squares, its bottom lines up with the photo bottom and its white border stays clear of the tile; the microchip is labelled under the photo. No tag code, room or access text; Chrome's PDF has 2 cards a page.
- QR on add (20 Nov 2026, `cdhub-write/tests/qr-on-add.test.js`): adding a dog, an item or a thermometer writes one qr_tag row in the same save when the owner's `qr.on_add.<kind>` row says yes. It writes none when the row says no, when there is no row, or when `TABLE_ON_qr_tag` is off. A newer effective_from wins, a row not yet started or already ended changes nothing, one item type can differ, a correction row keeps the first row's code, and an existing tag is kept. The save script and the browser helper agree. The back-fill dry run prints counts only, writes nothing, and adds 0 the second time.
- Lisa's room and dog cards (18 Nov 2026). Room card: name, a colour line, Access / Room size / Mum + pups (S/M/L), then Small, Medium, Large each with a dog per place and `= n` in the size colour, a dashed "No large dogs" at 0, the code, and the footer (owner row `room_card.footer`, else "Unsure? Don't Move. Ask."). Limits come from the area_capacity rows in force for the room's access today (the latest access row by from_date); no rows says "No limits set" instead of numbers. Dog card, two per A4 with a cut line: name, Sex with its sign, Date of birth, photo framed in the size colour, "Size: Medium" block (owner size_label rows), one large code, microchip in threes. Codes are saved to BLD-qr_tag before any card is drawn. (`tests/mocked/cdhub-core-rooms-dogs.spec.js`, `tests/mocked/cdhub-size-midpoint.spec.js`, `tests/mocked/staff-setup-qr.spec.js`)
- Printed QR codes open the staff pages on the host serving this site (`cdhub/staff/`). A configured https address ending in `/` wins over that host, and an owner `qr.base_url` rule row in force (https, ending `/`) wins over both. Dog, room and set-up codes alike; no address is printed on the card. (`tests/mocked/print-qr-base.spec.js`)
- Show help (Lisa 18 Nov 2026, demo de-clutter): help and explanation lines carry class `help` and are hidden, not deleted, until the person turns on Show help (off by default). On the staff page the switch is on This phone (`role=switch`, kept on that phone with the Look); on the hub it is the Look menu's Help row. One class on the page, `.show-help`; data and empty-state lines are never `help`. (`tests/mocked/show-help.spec.js`, `tests/mocked/show-help-hub.spec.js`)
- Scans (Lisa 18 Nov 2026): a room scan shows "Here now", the dogs in the room, each opening that dog's jobs; Move dogs stays below. Jobs list daily first, then less often (a group by its most frequent job), as needed last, A-Z within, from the owner's every_days. (`tests/mocked/staff-jobs.spec.js`)
- Print card size (18 Nov 2026, `tests/mocked/cdhub-print-size-word.spec.js`): the kennel card shows the size word only (Small, Medium, Large), never a kg range, in the size colour from the `size_colour.*` rows. Size comes from the one helper the CD Hub dog page also uses (`BLDCapacity.sizeForDog`): an owner size override, else the latest weight, else the middle of a typed kg range, against the dated `size_from_kg.*` rows. Checked: 9.9 kg small, 10 kg medium, 24.9 kg medium, 25 kg large and 25.1 kg large (25 kg and above is large: live row and Lisa 20 Nov 2026); no weight and nothing typed prints no size; a newer `effective_from` beats an older row and a row not yet started changes nothing.
- Print pick list (22 Nov 2026, `tests/mocked/cdhub-print-pick.spec.js`): after Room, Dog, Litter or Thermometer cards, one tick box per card, all ticked to start, with Select all and Unselect all (shared helper `cdhub/staff/lib/pick-list.js`). Only ticked cards draw, print and can get a new code saved; nothing ticked prints nothing and says so; the list never prints. `?sign=<area id>` ticks only that room.
- An Areas room card shows today's temperature in The round's words (one line per thermometer when a room has two or more), an out-of-range reading as a ring, the limit from the band rows, and a Temperature history link; a room with no thermometer has no line.
- A dog card shows the weight change (↑ 0.3 · 12/01/26), the last medication date, DNA as clear / carrier / affected pills, and litters as dam with the last one; the litters line opens Litters for that dam. The card header shows DOB (DD/MM/YY) and the colour (no 'Colour' word), the room icon stays small on a phone, and the status chips sit inside Filter so the first dog shows on a phone. Size comes only from the latest weight using Lisa's `size_from_kg.medium` / `size_from_kg.large` rows (each needs a source; a future row is not in force); each row starts its size, so 25 kg and above is large (Lisa 20 Nov 2026: small under 10, medium 10 to under 25, large 25 and above); no rows or no weight means no size. The size words are the owner's `size_label.*` rows (newest in force), else Small / Medium / Large. The photo has a 3px frame in the size colour (small orange, medium green, large blue unless Lisa's `size_colour.*` rows say otherwise), the size word sits beside the weight, and the room check uses the same size. Vaccinations show the count, the last date and the next due date written on the card (marked when it has passed). (`tests/mocked/cdhub-dog-card-summary.spec.js`)
- A dog card shows the picture in the subject `photo` cell when that cell holds a Drive file id or a Drive file URL, and the paw when the cell is empty or the picture will not load. The photo is a button: Take opens the camera (the phone's camera app; on a laptop the page's own camera view) and Upload opens the library or files; both accept images. Before save the picture can be cropped, rotated and made lighter or darker or given more or less contrast, and the sheet shows the saved size (always 800 x 800 within 350,000 characters) (`tests/mocked/cdhub-dog-photo-take.spec.js`, `tests/phone/cdhub-dog-photo-crop.spec.js`). A successful upload sends that dog's id to the save script and the card keeps the new file id. A failed upload says so on the card and leaves the card as it was. (`tests/mocked/cdhub-dog-photos.spec.js`)
- Dog card, 12 Nov 2026: the photo opens a square crop step (drag, pinch, Rotate 90°, Use photo, Cancel) and always sends an 800x800 JPEG of 350,000 base64 characters or less; Cancel sends nothing; a HEIC picture says to try a screenshot. (`tests/mocked/cdhub-dog-photo-crop.spec.js`, `tests/phone/cdhub-dog-photo-crop.spec.js`)
- Dog card, 12 Nov 2026: a small weight graph on the card and a labelled one in the weighings panel; Add weight saves as action `weighing` and every size mark follows the new weight; vaccine codes read as words; Add vaccination; on any vaccination the owner may Archive (hidden, kept, listed under Archived) or Delete forever (asks first, cannot be undone; owner only in the save script, `cdhub-write/tests/dogcard.test.js`) (the owner 17 Nov 2026); no role badge or code letters; the microchip is a plain line; Edit details sends only the changed fields as `dog_details`; the licence counts are one bar; Place on the Today lists saves a move through the save script; a saved reading shows at once in the Round count and Kept readings; Empty marks a cabin slot `room_empty`; the staff page's saved address and code are reused. (`tests/mocked/cdhub-dog-card-1112.spec.js`)
- Dog card, 12 Nov 2026: the Breed Better section has the logo, verdict, score bar against the target and the four must-pass checks, and opens the dog's Breed Better page. (`tests/mocked/cdhub-dog-card-bb-section.spec.js`)
- There is no Vet link page and no Animana patient id on screen (the owner, 12 Nov 2026: not relevant); an old #/vet address falls back to the Map.
- Dated limits: room limits and size cut-offs are read as at the day being checked (from_date / to_date, to_date included, blank = open), with the weight on or before that day, so a later rule never makes an old placement look wrong.
- Dog card layout A : weight, medications and chip show on the card; health findings, vaccinations, DNA, litters, Moxiclear Rx and job history sit behind More, closed by default (`tests/mocked/cdhub-dog-card-summary.spec.js`).
- Dog card Documents (Lisa, 17 Nov 2026): under More, a dog's documents are the files linked from the dog (BLD-links to BLD-files), labelled by the BLD-doc_type row whose code is the link's role, newest first, each opening in Drive. Photos (main, gallery), ended links, future links and other dogs' files are not listed; no documents says so. (`cdhub-write/tests/docs-view.test.js`, `tests/mocked/cdhub-dog-documents.spec.js`)
- SOPs : every SOP has a way to record it and a Print records link. A check whose SOP column matches, or whose type name is the known one for that SOP, keeps the job form. An SOP with no such check, including a licence or notice that is only looked at, has Checked today (one whole-site row; the check type is added the first time). Print records prints this month from Yearly print for that SOP's records (the check log and the tables Yearly print already covers). A SOP Yearly print does not cover uses the Checks register. (`tests/mocked/cdhub-sop-records.spec.js`)
- Print on A4 (13 Nov 2026), checked on Chrome's own PDF on desktop and phone: The round prints as a two-column round sheet (no bars, menus or buttons; blank am/pm min/max boxes; 16 cabins on 3 pages); Dogs prints two whole cards a row with each photo filling its square box; dog cards print Full A4 (one a page), 2 per A4 (two on a portrait sheet, one above the other with a cut line: Lisa's design, 18 Nov 2026) and 4 per A4 with nothing clipped, the QR at least 66, 55 and 35 mm, and the status line off the paper; room cards two a sheet, each whole, QR at least 50 mm. A device in dark mode or Look > Dark prints dark text on a white page and goes back to dark after. (`tests/mocked/cdhub-print-a4.spec.js`, `tests/phone/cdhub-print-a4.spec.js`; `CDHUB_PRINT_PDF=<folder>` keeps the PDFs.)
- A dog's room is its occupancy row with the latest moved_in, even when an older row comes later in the file. A move row with a blank classification keeps the dog's licence label from its latest labelled row, so the dog stays on site (`tests/mocked/cdhub-compliance-urgent.spec.js`).
- Staff room lists (Where, moves, checks) run by each area's group_sort, then its code in natural order (3B.4/5 before 3B.9/10); no list in code (`cdhub/staff/lib/test/room-order.test.mjs`).
- Where is everyone? offers only sleeping rooms (rooms with room-limit rows in force today, read from BLD-area_capacity), labelled by code only; Off-site is its own button, beside Save move (`tests/mocked/staff-where-rooms.spec.js`).
- Two files with the same name are refused, not guessed.
- Missing files are reported, not hidden.
- Saving stays switched off.
- Sign out forgets everything.
- Temperatures today keeps Morning, Evening, Rooms and Outside today as rows. The next outdoor days sit in one sideways strip (weekday, min–max, Cold / OK / Hot, rain none / light / wet, and Windy only from 40 km/h). Today is named Today. Outside uses the phrase only. The hub page does not scroll sideways. The history page is titled Temperatures. The round is the first tab: indoor tiles, then a short °C table in kennel walk order, then Outside. It does not show Source or the reading kind. Year chips run 2026, 2025, 2024, with 2026 open. Archive is its own page. (`tests/mocked/cdhub.spec.js`, `tests/mocked/history-area-sheet.spec.js`)

**CD Hub click-crawl, The Round and the hover rule** (13 Nov 2026; invented 27-animal set in `tests/fixtures/cdhub-27`, written by its `make.js`: Dog A01..A20, Pup P01..P07, Room 1..8; the clock is pinned to 10 Mar 2026)
- Click-crawl (`tests/mocked/cdhub-crawl.spec.js`, engine `tests/support/click-crawl.js`): on a desktop and on a 360px phone it taps every visible, enabled control on every hub screen (the screens come from the bottom bar and the More list), on the Temperatures page and on the staff page, breadth first, and into the panels a tap opens. Each tap is filed as LOOP (round to the same screen, or one item followed for 2 to 4 taps comes back), DEAD (nothing changed, nothing said), ERROR (browser error), ESCAPE (an address that is not ours), WORDING (empty heading, "undefined", a raw key, a bare code, a doubled word, no name, sideways scroll) or fine. It must find none, and must have visited at least 95% of the controls it could reach; it prints the number. Calendar days are sampled (the first two and the last of each kind) and counted apart.
- The screens the owner hid (Assocs, Table map, Litters, Vet link) are never walked. Their old addresses open Main once PR 472 lands; until then they are noted as switched off. The answer is the same before and after.
- The click map (`docs/cdhub/CLICK-MAP.md`: screen, control, where it goes, what happens) is written by `node tools/cdhub-click-map/make.js` from the crawl's own results.
- The Round (`tests/mocked/cdhub-round.spec.js`): every button on the staff temperature round and on scan and move, with the save script pretend. Each save is tried with the script answering OK, out of reach, and refusing. A card ticks only after the reply is OK; a failed save says so, keeps what was typed and can be pressed again without saving twice.
- Hover (`tests/mocked/cdhub-hover.spec.js`): one of every kind of control on every hub screen is hovered and pressed, and what the browser draws is read: the house pale grey fill, no line, 12px corners. One known exception is parked for the owner (Main's Next card, shared by every hub).
- Small controls (`tests/mocked/cdhub-taps.spec.js`): an (i) says its words when tapped; Clear filters is off until there is something to clear; headings still fold after Skip to content; Compliance and The round do not scroll sideways at 360px; a switched-off screen is not offered.
- What the crawl cannot judge: a form with a required box is only pressed empty (the filled save paths are in The Round spec and the dog-card tests); a list row with no hand cursor is not treated as a control.

**Money Hub**
- Opens, then needs a sign-in.
- Only the owner's account gets in. Any other account is turned away and **no figures are read**.
- All six sections open (Now, Money, Dates, To-do, Accountant, Control).
- "← Dashboard" goes back to the main dashboard.
- Sample ledgers show the right cash, overdue items, dates and to-dos.
- A missing, doubled or wrongly-shaped file shows as an error. It never quietly uses an old one.

**Bin safety**
- A folder with an `RR_` item anywhere inside is **left alone**, with a note saying why.
- A `ZZ_DELETE_` folder is binned only when every item inside is junk or itself marked (exact prefix plus a ledger row). Anything else, including an ordinary file, is left alone and the note says why.
- A file inside an `RR_` folder is **left alone**.
- A zero-byte file is **UNSURE** and is never ticked or binned. An odd prefix spelling (different case, spaces or hyphens) is listed under Rename needed and is never binned.
- The bin button shows a dry-run count and asks you to confirm. Trash only. Before anything is binned, the page reads it again and skips it if it changed, is already in the bin, or (on My Drive) is owned by someone else.
- A name containing `RR_`, a `ZZ_DELETE_` file with no ledger row, and a retired `ZZ_SUPERSEDED_` name cannot be ticked.
- A name that merely contains `ZZ_DELETE_` in the middle is not listed.
- If the delete ledger or a pending slip cannot be read, nothing is binned.
- Move selected acts only on ticked rows that are on screen. On a list of 52 with 50 shown, Select all moves 50. Show all, then Select all, can reach all 52.
- A personal `ZZ_DELETE_DRIVE_` file is binned only when it is ticked and has a ledger row. `RR_` in the name is left out.
- A money rollback file is labelled "Held: money rollback (E02), do not touch until FIX 6 is confirmed" and is not ticked or binned, even with a ledger row and Select all. The two filename patterns are held anywhere. Files in 0.1 - Index or the CHECK-LOG 4 - Ops folder are held by those folder ids only. A ledger-backed `ZZ_DELETE_` file in another folder named 4 - Ops, or in a differently id'd folder named 0.1 - Index, is still binned.

**Never empty the bin**
- Each page is opened (main dashboard, CD Hub, Money Hub, and their sections).
- The check fails if any request permanently deletes a bin (a DELETE to a trash address).
- The check fails if a page's source contains the old empty-bin wording.
- The same wording is also searched for in the page files themselves, without opening a browser.

**PC-Personal and Drive check (these rename and bin real files, so they matter most)**
- Every write goes to a pretend Drive or a pretend plugged-in drive that only exists in memory. Nothing real can be renamed or binned.
- PC-Personal "Rename selected": with nothing ticked, nothing happens. It asks for the extra permission, then asks you to confirm. Cancel changes nothing. Confirm renames **only** the ticked files that match a live kept copy in a shared drive, adds `ZZ_DELETE_DRIVE_`, and never touches the shared copy, a file with no match, a zero-byte file, or a name containing `RR_`. A shared copy does not count when its name is a `ZZ_` variant, when a `ZZ_` or `AA_HOLD_` folder sits above it, when it is a shortcut or a Google file with no checksum, or when it is on an excluded drive (matched by id or by the drive's name).
- PC-Personal "Move selected": finds files starting `ZZ_DELETE_DRIVE_`, and moves only the ticked ones that have a ledger row (never deletes). A folder is included only when every item inside is verified or junk. A name containing `RR_` cannot be ticked. A file owned by someone else is skipped.
- If a shared drive cannot be read, the scan finishes, says that drive was not used as proof, and Continue reads just that drive again.
- Drive check uses the same kept-copy rules. It ignores tiny and system files, counts zero-byte files as UNSURE, lists odd prefix spellings, and renames only the ticked matches (`ZZ_DELETE_LOCAL_`). A name containing `RR_` cannot be ticked. Deletes nothing. If the shared-drive read was incomplete, the "only on this drive" line says so, and Continue tries the missed drives again.

**Header contract**
- The file `tests/contract/expected-headers.json` lists the **column names** (names only, no figures) each Drive file should have.
- The robot checks that the sample files, the page code and that list all agree, and that the pages still read the columns they read before. A column renamed in the page or in the samples turns the tick red.
- This is how a renamed column gets noticed even though the pretend Drive can never rename one. To check your **real** files, see "Check your real column names".

**Food Hub card notes** (`tests/mocked/food.spec.js`, `tests/mocked/job34-food-states.spec.js`, invented rows)
- A note typed on a card is written in column H when the card is marked done: answer, note, time, and whoever is signed in.
- Save note with no answer appends one row on the Comments tab: at, key, title, text, by.
- An empty note writes nothing. Save note stays off until there is text.
- A missing Comments tab shows the usual missing-tab notice and the page stays up.

**Hub data contracts (Food, Marketplace, Studio)**
- `tests/contract/expected-headers.json` also lists the RR_FOOD tabs and the Marketplace Open work tab and RR_LISTINGS.csv. `tests/contract/expected-state.json` lists the field names and types inside `studio-state.json` and the Marketplace wake file.
- Each hub has invented sample data. If an engine drops, renames or adds a column or field, puts the wrong kind of value in it, or writes an empty file, the robot names the kind of change: MISSING, RENAMED, EXTRA, WRONG_TYPE or EMPTY.
- The checks run each page's own reading code on the samples. `CONTRACT_PROVE_RED=1` flips every failure case, so you can see each one go red.
- Product ideas (card detail and request file): `tests/contract/marketplace-ideas.contract.spec.js`, field lists in `tests/contract/expected-ideas.json`, rules in `marketplace/ideas.js`. See `docs/marketplace-ideas/CONTRACT.md`.
- Rebuild the lists after a deliberate change: `node tests/contract/make-expected.js`, then read the diff.

**Reading CSV files**
- Commas inside quotes, quotes inside quotes, line breaks inside quotes.
- Windows line endings, a blank last line, short rows, empty files.
- A hidden marker at the start of a file (a "BOM"), including in front of the "CURRENT: 3 rows held" line.
- The first line the Money files carry ("CURRENT: 3 rows held"), and a warning when the count is wrong.

**Safety checks**
- No passwords, keys or tokens in the files.
- The sample CSVs are invented (only `example.test` email addresses).
- The pages only load Google sign-in and Google Fonts by themselves.

## What is pretend and what is real

| Thing | In the tests |
|---|---|
| Google sign-in | **Pretend.** A stand-in answers "signed in" instantly. No Google window opens. |
| Google Drive | **Pretend.** A small fake Drive lives in memory and answers the same questions. |
| Spreadsheets (CSV) | **Invented samples** in `tests/fixtures/`. Fake names, fake figures. |
| Your Google account | **Never used.** No password or key is needed. |
| The web pages themselves | **Real.** The actual files in this repo, served on the test machine. |
| The browser | **Real.** A genuine Chrome-type browser. |
| Google Fonts (the look) | Answered empty, so the tests need no internet. |

Because Drive is pretend, a green tick does **not** prove your real Drive folders are in order. It proves the pages behave correctly when Drive gives them the right kind of answer.

## When does it run?

- **On every pull request**, and again each time a change is pushed to it (a newer push cancels the older run).
- **On every push to main**, as the gate of "Publish site (after tests)": nothing is published unless it passes.
- **Every night about 03:17 UTC**, unless main has had no new commit for 26 hours.
- **Whenever you press the button:** GitHub > the **Actions** tab > **Dashboard tests** > **Run workflow**.

**Shards (27 Nov 2026):** the suite runs as 8 parallel jobs in two lanes, each with a 30-minute limit (the slowest took 13.7 minutes on 27 Nov; a ci-guard keeps the limit at least twice the slowest measured shard): "Browser tests crawl 1/4" to "4/4" run only `tests/mocked/cdhub-crawl.spec.js` (about half the suite's test time), and "Browser tests rest 1/4" to "4/4" run everything else, desktop and phone (Playwright `--shard`; the lane is `PW_LANE`, read in `playwright.config.js`; unset runs everything, as on your computer). Plain shards did not help: the crawl spec sorts first, so shard 1 took 28-36 minutes whatever the count. One last job merges the results and is the only one called "Browser tests (pretend Google and Drive)", the check branch protection requires; it is red unless every shard passed. The publish gate in `pages.yml` runs the same 8. Every test runs in exactly one shard. A ci-guard keeps both lanes complete (no shard missing) and at least 3 shards.

Each run writes a short table at the top of its page in the Actions tab: one line per page, with passed and failed counts.

There is also a small **optional** check of the three live web addresses. It opens them signed out and confirms they are up. It runs **a minute or so after every publish to the live site** (so a bad merge is noticed in minutes), on Mondays, and on the button. It never blocks anything, because GitHub Pages can have a slow day. It also checks that **what is live is exactly the file that was merged** (compared byte for byte, waiting up to 90 seconds for GitHub Pages to finish). It has run after the last two publishes and passed.

### Live feature check after deploy

- **What runs:** every test with `@live` in its name (about 50: one for every save the script accepts, listed in `tests/live/save-coverage.js`, plus print cards, registers, QR routing and the never-lose checks). Project `live-features` in `playwright.config.js`, only defined when `LIVE_FEATURES=1`.
- **Where:** `.github/workflows/live-after-deploy.yml`, right after the live-smoke step on `main`. The page files (HTML, JS, CSS) come from the **live site**; Google sign-in, Drive and the save script stay **pretend** (`tests/support/test.js`), so it uses invented data, no credentials, and touches no real record. A test that loads nothing from the live site fails.
- **What red means:** the deployed site does not do what the merged tests expect. It opens or updates the one `live-site-red` Issue ("cdhub: live feature check failed", with the merged commit and the failed test names). Green closes it. It never blocks a merge.
- **Which commit:** the job checks out the commit the publish run deployed (`workflow_run.head_sha`), not main HEAD, and names it in the Issue. A hand-started run checks out the branch it was started on.
- **On your computer:** `LIVE_FEATURES=1 npx playwright test --project=live-features`. `LIVE_URL` points it elsewhere; if the site moves to the root, also set `SITE_BASE=/`.
- **New feature?** Put `@live` in the title of the test that covers it, if that test opens pages by relative address.
- **New save?** A new table or action in the save script fails the ci-guard "every save the script accepts has a named @live test" until `tests/live/save-coverage.js` names its `@live` test (or says why there is none, and who owns that).

**Syntax check (27 Nov 2026):** a fast job in `lint.yml` ("Syntax check (fast)", about a minute) parses every `.js`, `.mjs` and `.gs` file and every inline `<script>` in the `.html` pages (`tools/syntax-check/check.mjs`), then loads every Playwright spec without running it (`npx playwright test --list`). A broken merge (a doubled test, an unclosed function) shows here with the file and line, long before the browser shards finish. Locally: `node tools/syntax-check/check.mjs`. Not a required check.

Every Tuesday a separate **"teeth check"** breaks things on purpose in a throw-away copy (a wrong link, a lost safety rule, a renamed column, a page too wide for a phone, and so on) and makes sure the tests go red each time. If one slips through, it turns red and opens an Issue. It cannot block a merge.

## How to run it on your own computer (optional)

You need **Node.js** (the free program that runs the tests) version 22.

1. Open a terminal in the `dashboard` folder.
2. Install the tools. Do this once:
   ```
   npm ci
   npx playwright install chromium
   ```
3. Run the tests:
   ```
   npm test
   ```
4. Read the pretty report:
   ```
   npm run report
   ```
5. To watch the browser work, use `npm run test:headed`.
6. To also check the live site, use `npm run test:live`.

It takes about 90 seconds.

## If something goes red

1. Open the failed run in the Actions tab.
2. Read the table at the top. It names the page.
3. Download **playwright-report** at the bottom. It has a screenshot and a replay of each failure.
4. Send the link to your builder. It is not urgent unless it is the Money Hub or the Bin.

**The Issue rule (one short paragraph).** When the Monday run (or any scheduled or hand-started run on `main`) goes red, the robot opens **one** GitHub Issue named "Dashboard tests are red: " plus the failing page, and GitHub emails you. If it is still red next time, it updates that same Issue (no second one). When a run on `main` is green again, it closes the Issue by itself. The branch-protection watch ("Branch protection needs a look") also has its own single Issue. The live-site check has its own single Issue ("Live site check is red") and the teeth check has its own ("Teeth check failed"), so a Pages hiccup never hides a real test failure. To prove the alarm really works, press **Actions > Alarm fire drill > Run workflow** once: it opens, re-uses and closes a clearly-labelled TEST issue (expect about 3 emails headed "FIRE DRILL", all safe to ignore). Nothing here uses Slack, webhooks or any new secret.

## Make the tick compulsory (branch protection)

This is what turns the tests from "advice" into "protection". It needs your admin rights on GitHub, so it is one thing for you to click (the robot that built this was not allowed to change repository settings). **Status: it is ON (checked 16 Oct 2026 against GitHub itself).** If you ever need to redo it, the steps are below. A weekly "protection watch" re-checks it every Monday and opens one Issue if it is ever switched off.

1. GitHub > the **dashboard** repository > **Settings** (top row).
2. Left side: **Branches**. Click **Add branch protection rule** (or **Add classic branch protection rule**).
3. **Branch name pattern:** type `main`.
4. Tick **Require a pull request before merging**. Leave "Required approvals" at **0** (you are the only person, so you could not approve your own).
5. Tick **Require status checks to pass before merging**. In the search box type `Browser tests` and pick **Browser tests (pretend Google and Drive)**. (It only appears in the list because it has run recently. If you cannot find it, open the Actions tab, run "Dashboard tests" once, then try again.) Then type `Privacy guard` and also pick **Privacy guard (public repo)** (the check that blocks private material; this repo is public). **Status of this second check: not yet added (waits for the owner's settings visit, after the PRIVACY_DENYLIST secret is saved).** Until it is added, the weekly protection watch reports it.
6. Tick **Do not allow bypassing the above settings** (this makes it apply to you too).
7. Leave **Allow force pushes** and **Allow deletions** **unticked**.
8. Click **Create** (or **Save changes**).

What changes for you: nothing can go straight into `main`; every change comes as a pull request, and the green **Merge** button only lights up when the tests are green. A red tick means "fix it first". If you ever need to bypass it in an emergency, untick step 6 for a moment.

Do not rename the job "Browser tests (pretend Google and Drive)" in `tests.yml`, or "Privacy guard (public repo)" in `privacy-guard.yml`. If it is renamed, merges stick on "Expected, waiting for status" and the rule must be edited to the new name.

## Publishing waits for the tests

**The problem it fixes:** GitHub Pages publishes every merge to `main` straight away, at the same time as the tests run, and it publishes the whole repo (`docs/`, zips, `TESTS.md`, test fixtures, gate rules), so they can all be read on the web.

**What was built** (finishing the Job 6d branch): a workflow called "Publish site (after tests)". On every merge to `main` it runs the same tests as the required check first. It publishes only if they all pass, and it publishes only `index.html`, `auth.js`, `config.js`, `toolkit.js`, `tokens.css`, `cdhub/` and `money/`. Tests check this, including deliberate breaks that prove they would catch a publish that skips the tests or includes too much. A test also fails if a page refers to a file that would not be published.

**the owner: one click, once.** GitHub > **dashboard** > **Settings** > **Pages** > **Build and deployment** > **Source** = **GitHub Actions**. Then press **Actions > Publish site (after tests) > Run workflow** once. Until you click, the workflow does nothing harmful: its summary says "Waiting for the owner's one click", and the old branch publishing carries on.

**To undo it:** Settings > Pages > Source > **Deploy from a branch** > `main` > `/ (root)` > Save.

**Also needs one click:** GitHub Issues are switched off on this repo (checked 18 Oct 2026), so the alarm can't open an Issue. Settings > General > Features > tick **Issues**. The Monday protection watch reports it until then.

## Check your real column names (optional, on your computer only)

The pretend Drive cannot tell us if a column was renamed in your real files. This little script can, without any sign-in:

1. In Google Drive, download the files to check (for example the Money index files and the `BLD-app-tables` files) into one folder on your computer.
2. In a terminal in the `dashboard` folder: `node tests/contract/check-real-headers.js /path/to/that/folder`
3. It prints `ok` or `PROBLEM` per file and names any missing or renamed column. It reads only the top of each file, prints column names only, never values, and sends nothing anywhere.
4. Food, Marketplace and Studio too: download each RR_FOOD tab as CSV (`RR_FOOD - Orders.csv` and so on), the Open work tab (`… - Marketplace.csv`), `RR_LISTINGS.csv`, `MKT-WAKE-WEBAPP.json` and `studio-state.json` into the same folder. Add `--counts` to print counts only. `--dry-run` tries it on the invented samples.

GitHub does not run this one, on purpose: it would need a Google key stored in GitHub, and none is stored.

## Decisions you have made

**PC-Personal leaves `RR_` names alone (decided 17 Oct 2026).** A personal file whose name contains `RR_` is not renamed and is not binned, even when it is an exact copy of a shared-drive file and even when its id is in the delete ledger. The same rule applies on the Bin page and on Drive check. A test pins this, so a later change has to be discussed first.

## Known gaps in looks and reading (not new, now written down)

- **Colour contrast** (text hard to read against its background) is flagged by the accessibility check in some places: main dashboard 7 spots, CD Hub up to 8.
- **Small text:** the CD Hub has text as small as 10.5 px; the other two pages start at 13 px.
- **Heading order** on the main dashboard and CD Hub skips a level.
The check only fails if these get **worse**. When one is fixed, the number in `tests/mocked/look-and-access.spec.js` is lowered so it can never creep back.

## Caught after merge (and how to add to it)

Each line is a bug that got past the tests once, and the test that now stops it. These tests have `@regression` in their name, and every run's summary counts them.

**New entries go in `tests/caught/`, one file each** (29 Nov 2026; see `tests/caught/README.md`), not in this table: two pull requests adding a row here always conflicted. The rows below are the older entries; the ci-guards read both.

| Date | What went wrong | Test that now guards it |
|---|---|---|
| 8 Oct 2026 | CD Hub: the Litters page crashed, and occupancy was read from the wrong column (commit `2242bac`) | "joined tables work: cabins show their dogs, litters show dam and sire…" (covers Litters and occupancy; the Animana record choice is **not** yet covered) |
| 15 Oct 2026 | (found by the teeth check, not a live bug) a hidden marker in front of the "CURRENT" line made the row-count warning disappear; and the rules that stop a `ZZ_` folder holding an `RR_` item being binned had no test | "a BOM in front of the…" (the "CURRENT: n rows held" line test), and the two Bin safety tests |
| 17 Oct 2026 | A bulk move could still change rows hidden past Showing 50 of 52 | "Select all on a list of 52 with 50 shown" |
| 17 Oct 2026 | Signing in on one page asked again on Money and again on the way back | "one sign-in is shared, and an expired token does ask again" |
| 18 Oct 2026 | (found in review) CD Hub did not clean quote marks and let any link through, so a table cell could run code in the signed-in page | "CD Hub cleans quote marks and refuses javascript: links from the tables" |
| 18 Oct 2026 | (found in review) Signing out while on the Bin and signing back in broke the Bin (the Dropbox slot was forgotten) | "signing out on the Bin and back in draws the Bin with no errors" |
| 18 Oct 2026 | (found in review) The 5-minute refresh silently unticked everything you had ticked | "the 5-minute refresh keeps your ticks and waits while you have any" |
| 18 Oct 2026 | Live Bin said "The delete ledger could not be read" because the ledger now starts with a "COUNT: n rows" note line above the header | "a ledger that starts with a COUNT note line above the header is still read" |
| 18 Oct 2026 | A Google "too many requests" (429) answer failed the read straight away instead of trying again | "home: two 429 answers in a row are retried and the page still reads normally" |
| 18 Oct 2026 | Every Money reread downloaded every file again (27 Drive calls each time), even when nothing had changed | "Reread with nothing changed downloads no file at all, and stays inside the Drive call budget" |
| 18 Oct 2026 | The teeth check showed the "RR_ item inside a ZZ_ folder" guard could be removed without any test noticing (a second, wider check hid it) | "an RR_ item deep inside a ZZ_DELETE_ folder keeps the whole folder out of the bin, even with Select all" |
| 18 Oct 2026 | Same for the "ZZ_ item inside an RR_ folder" guard | "a ZZ_DELETE_ item anywhere below an RR_ folder is left alone, even with a ledger row" |
| 18 Oct 2026 | Changing screen left keyboard focus on the old menu item, so screen readers did not say where you were | "home: clicking a menu item puts focus on the screen title" |
| 18 Oct 2026 | The Map led with links and counts, so what needed the owner today was spread over several cards | "shows at most 5 rows, overdue (red) first, each row a link, and the tab title carries the count" |
| 18 Oct 2026 | Money only said "runs dry on X" in words, so a forecast dip was easy to miss | "a forecast that goes below zero marks the runs-dry date in red" |
| 20 Oct 2026 | Factory: a send named "Links · …" for the app "LJR7 Links" was filed under "Factory", so Lisa could not find it in Do | "a send named Links · P5 sits under its app Sample Links…" |
| 20 Oct 2026 | Factory: the selected tab and chip showed a double line (a focus ring around the tab, an inner shadow inside the chip). House look, 28 Oct: a selected chip is the 1px line drawn inside, the tab only widens its bar, focus is a 2px ring | "after clicking a tab and a chip: selected chips wear the 1px inside line, the tab only its wider bar; focus is 2px" |
| 18 Oct 2026 | Phone install needs a kept copy of the site, and it must never hold Drive data or the sign-in | "after signing in and reading, the kept copy holds only the page files" |
| 18 Oct 2026 | There was no way to find a file, to-do or dog without opening each page and scrolling | "home: / opens search; it finds Drive file names per shared drive and Money to-dos, each a link" |
| 19 Oct 2026 | the owner still signed in twice: the sign-in lived in one tab only, so Money in a new tab or window, or the installed app, asked again | "sign in on home, open Money Hub and CD Hub: each opens in a new tab already signed in, no prompt" |
| 19 Oct 2026 | CD Hub Today: "0 of 23 cabins with a temperature" did nothing when clicked (a button with no action) | "CD Hub Today: the temperature tile opens The round, where temperatures are entered" |
| 19 Oct 2026 | Hard rule 14: the Bin (and Drive, Changes, search) listed Karen - SHARED | "is in config, never queried and never shown on Map, Drive, Bin, Changes, PC-Personal or search" |
| 25 Oct 2026 | Main dashboard: the selected menu pill had lost its colour fill and showed an odd left edge, and the "You are here" title showed a square focus box after each screen change | "the selected view under More has one clean edge and the pale grey selected fill; the "You are here" title has no box" (renamed 2 Nov 2026: the tab picks drop the fill) |
| 25 Oct 2026 | Marketplace V2: the bottom tab bar covered the last button on long pages (the page's bottom space was lost to the `.wrap` rule) | "the last button on a long page can always be scrolled clear of the bottom tab bar @regression" |
| 29 Oct 2026 | Marketplace: the public pages (hub and privacy policy) showed a personal email address (sign-in hint, Gmail link, contact) | "public pages hold no email address: no "@" address, no login_hint, no authuser (Stage 0A, D1 = B) @regression" |
| 29 Oct 2026 | Marketplace: the same check on what the page actually shows (text and links), signed out, on every tab and on the privacy page | "signed out, signed in on every tab, and the privacy page: no email address in the shown text or any link @regression" |
| 30 Oct 2026 | Phone install: Factory, Food and Marketplace were not on the service worker list, so they did not open offline | "@regression every published hub page is on the service worker list" (tests/mocked/pwa-and-keys.spec.js) |
| 30 Oct 2026 | Money Hub on a phone: sideways-scrolling tables could not be reached by keyboard (axe scrollable-region-focusable; CI fonts made the table overflow) | "@regression Money Hub 390px: every sideways-scroll box can be reached by keyboard" (tests/mocked/job35-money-scroll.spec.js) |
| 12 Nov 2026 | (found by the Breed Better property tests, JOB BB-FIN.1) an answer no rule knew was scored 0, or made a must-pass check Fail, through the missing-record setting | "Breed Better calculator tests pass" (tests/mocked/breed-better-calculator.spec.js), which runs the node tests '@regression an unmatched gate answer is Unverified, never Fail' and '@regression an unmatched points answer with when_missing zero is held' in tests/breed-better/score.property.test.js |
| 12 Nov 2026 | (same) points with decimals drifted (0.1 + 0.2 + 0.3 showed 0.6000000000000001), and 100% of 0.6 points needed 1 point | "Breed Better calculator tests pass" (node test '@regression tenths add up to tidy totals') |
| 12 Nov 2026 | (same) the Breed Better page kept old scores when a table was read again with the same number of rows | "Breed Better calculator tests pass" (node test '@regression the hub view re-scores when a row value changes') |
| 12 Nov 2026 | (found in review, JOB BB-FIN.1) a must-pass check set to skip would drop out when its record was missing, so an animal could Pass without it (no live row did this) | "Breed Better calculator tests pass" (node test '@regression a must-pass check set to skip is refused') |
| 30 Oct 2026 | CD Hub on a phone: sideways-scrolling tables and the table map could not be reached by keyboard (axe scrollable-region-focusable) | "@regression CD Hub 390px: every sideways-scroll box can be reached by keyboard" (tests/mocked/job35-cdhub-scroll.spec.js) |
| 3 Nov 2026 | Search dialog (390px screenshot, Dashboard): "Type at least 2 letters." still showed after typing "invoice" (it changed only when the search ran), and Close wore the browser's own button style | "the hint follows every key: shown under 2 letters, gone from the 2nd letter on…" and "${scheme}: Close is a house button: 1px line, 12px corners, Lexend 14px/600, no fill; hover and keyboard focus a 1px line inside @regression" (tests/mocked/house-rose-broken.spec.js) |
| 5 Nov 2026 | Home Apps tile header opened Factory Rooms (`factory/`) instead of Main, and the Food ✓ XML tick opened unfiltered orders | "Apps tile header opens Factory Main, and" |
| 5 Nov 2026 | Main hub tiles: only the name was a link, so a tap on the rest of the square did nothing | "the whole hub tile opens the hub; numbers and the Food tick keep their own pages @regression" |
| 5 Nov 2026 | CD Hub boot said it was reading tables from Drive and waited on each file in turn | "boot stays friendly and present files are read together @regression" |
| 5 Nov 2026 | CD Hub Temperatures today showed "Saving off." again, and Temperature history did not open (a bare data-skip blocked the link) | "Temperatures today: no saving-off notice, and Temperature history opens history.html @regression" (tests/mocked/cdhub.spec.js) |
| 6 Nov 2026 | Temperatures showed "Source:" and the reading kind, including the word actual, on history and on Outside today when the phrase was empty | "Outside today does not show the reading kind when the phrase is empty @regression" and "year chips run current first, and a day detail does not show Source or the reading kind @regression" |
| 8 Nov 2026 | Food Reorder due listed customers who had already reordered (the page could not tell customers apart; the owner) | "reorder due with engine v1.15.3 keys: a customer who ordered again…" |
| 8 Nov 2026 | Dashboard Food tile showed "✓ XML" and nothing waiting while paid order #5400 waited for its Send tap (the owner) | "Food tile: an order waiting for its Send tap…" |
| 11 Nov 2026 | CD Hub: a medicine ask such as "identify the medicine given in February" opened Outstanding, and the same button opened Outstanding again. The round also stopped if a cabin already had its flap set | "Identify the medicine given in February opens that dog’s February record, and a second click does not return to Outstanding @regression" and "date, saving, flap, move, temperatures and history each finish or explain @regression" (tests/mocked/cdhub-round-paths.spec.js) |
| 13 Nov 2026 | Staff page: the owner's Sensor CSV button stopped at its title (an error: "thermos is not defined"), so no sensor file could be imported. Found by the click-crawl | "Sensor CSV opens for an owner: room picker and file box; a sensor file is read and saved one day at a time @regression" (tests/mocked/staff-temperature.spec.js) |
| 12 Nov 2026 | The Board's not-set-up screen could only scan a QR, and Staff checks did not say who to ask | "a typed set-up code follows the QR: a good one opens the staff code, a bad one is refused @regression" and "a typed private set-up code follows the QR: a good code is kept, a refused code is not @regression" (tests/mocked/staff-setup-qr.spec.js) |
| 12 Nov 2026 | CD Hub could sit on Getting things ready with no way on, and a failed record read did not say what went wrong | "boot hangs about 15s then shows Retry @regression" and "a failed Drive read shows the message @regression" (tests/mocked/cdhub.spec.js) |
| 13 Nov 2026 | CD Hub: tapping a February medicine item kept returning to the same view. With two or more dogs in the list nothing was opened, and the rows of the list could not be tapped (the owner, 12 Nov) | "February medicine for two dogs: tapping a row opens that dog’s medicines, it does not leave the view as it was @regression" (tests/mocked/cdhub-round-paths.spec.js) |
| 12 Nov 2026 | Marketplace: a refund card showed only a raw ISO sale date in red, with no site, order link, amount or refund date, and had no "Item not received" reason | "refund card says the site, order (linked), UK sale date…" and "an old refund card with no platform, url or options does not break…" |
| 13 Nov 2026 | CD Hub chip and occupancy saves wrote to retired file ids. A missing folder file still saved, instead of stopping | "saveChip and saveArea write the folder file and refuse when it is missing @regression" (tests/mocked/cdhub-listed-saves.spec.js) |
| 13 Nov 2026 | CD Hub dog card refused a room move and a photo unless this browser had already been set up, and Breed Better Open on a check returned to the dog list | "staff code River saves a room and a photo from empty storage @regression", "an invalid staff code is refused and nothing is saved @regression" and "dog card, Breed Better, Open on Fit to Breed lands on add/edit, and Back returns to that dog @regression" |
| 13 Nov 2026 | CD Hub kept an accepted staff code for the tab only, so a phone asked again after the tab or the Home Screen app was closed | "an accepted staff code is kept on this device and not asked again in a new tab @regression" (tests/mocked/cdhub-staff-code-save.spec.js) |
| 15 Nov 2026 | CD Hub dog card said "could not reach the save script": the save address was held in memory only, and an empty first read was never tried again | "save address: an empty first read is tried again, and the found address is kept for the next visit @regression" (tests/mocked/cdhub-staff-code-save.spec.js) |
| 15 Nov 2026 | CD Hub Find only found dogs and litters; a view, area or SOP name found nothing, so the owner could not jump to anything by name | "CD Hub Find: a view name goes there; an …" |
| 15 Nov 2026 | CD Hub: each page ended in a "Next: X →" button that guessed where you wanted to go, so reaching a section's other views took several taps | "chips at the top of a section reach each" |
| 15 Nov 2026 | CD Hub Back left the app or landed at the top of the list instead of where you were, and detail pages had no visible way back | "into a record and back: the phone Back and" |
| 15 Nov 2026 | Caught after merge (PR 522 live retest, 13 Nov): The round's "Saving on this device" panel said off with an empty code box although the kept code saved fine (it never read the kept code); and the manifest was fetched without the Cloudflare sign-in cookie, so Android could only make a shortcut | "after a code is accepted, The round panel says on and masks the code @regression", "closing and reopening the browser keeps saving on: the panel says on and a save asks for no code @regression" (persistent browser profile; tests/mocked/cdhub-staff-code-save.spec.js) and the manifest check in tests/mocked/pwa-and-keys.spec.js |
| 27 Nov 2026 | No photo option after Done on Outstanding or after a Jobs-row tick on the CD Hub | "Done on Outstanding offers a photo under the done note; a chosen one is linked to the saved row @regression" (tests/mocked/cdhub-work-actions.spec.js), "a Jobs row tick for dogs offers a photo; a chosen one is linked to each saved dog row @regression" (tests/mocked/cdhub-jobs.spec.js) |
| 23 Nov 2026 | No way to add a photo to a job marked done | "a Done saves the record first, then a chosen photo is kept and linked to it as evidence @regression" (tests/mocked/staff-done-photo.spec.js) |
| 22 Nov 2026 | Live staff Scan and move: a dog moved to a new room still showed its old room until a full page reload (a long wait) | "a saved move shows the dog in its new room and out of the old one, with no read of the lists @regression" (tests/mocked/cdhub-round.spec.js) |
| 22 Nov 2026 | the owner, live staff Jobs: a multi-dog job (Health check: all dogs) showed its ticks but no button to save them, so the card stayed Due | "a whole-site dog job: the Done N dogs button by the ticks saves the ticked dogs and the card says N of M dogs @regression" (tests/mocked/staff-jobs.spec.js) |
| 22 Nov 2026 | the owner, live staff Jobs: "Bedding washed" (As needed) saved but showed no tick, so a second Yes was refused as a repeat with only a red line | "an as-needed job done today stays on the site list with its tick when the screen opens again @regression", "an as-needed job refused as a repeat shows the tick, not only a red line @regression" (tests/mocked/staff-jobs.spec.js) |
| 16 Nov 2026 | the owner 15 Nov: Assocs, Table map, Litters, Vet and Enquiries were still on the live menus after she asked for them hidden (PR 472 never landed) | "with no rows, Assocs, Table map, Litters, Vet and Enquiries are off every menu and their addresses open Main @regression" (tests/mocked/cdhub-hidden-views.spec.js) |
| 16 Nov 2026 | Live check (Chrome, 390px): the Records chip row scrolled sideways, hiding The round, SOPs and Temps | "phone: every Records chip is on screen at the top, no sideways scroll @regression" (tests/mocked/cdhub-chips-wrap.spec.js) |
| 20 Nov 2026 | Print job (the owner 15 Nov): an item (e.g. a fire extinguisher) had no card on the print page, and QR codes were made only when Print was pressed | "default fields, each under its label; the name has no label; one card per item; the existing tag is reused @regression" (tests/mocked/cdhub-print-item-card.spec.js) |
| 20 Nov 2026 | the owner 20 Nov: the printed dog card did not match her approved 15 Nov v4 design (Size tile and QR not lined up with the photo, tag text printed, labels missing) | "dog card v4, 2 per A4: photo, Size tile and 62 mm QR line up as approved; labels; no tag text @regression" (tests/mocked/cdhub-print-dog-card-v4.spec.js) |
| 13 Nov 2026 | CD Hub print on A4: The round printed bars, menus and buttons and split cabins across 6 pages; Dogs split cards; kennel cards printed a blank first page, clipped the QR at 4 per A4 and wasted a third of the sheet at 2 per A4; a device in dark mode printed pale text | "the round prints as a two-column round sheet", "the Dogs page prints two whole cards a row", "kennel cards print whole, nothing clipped", "room cards print two a sheet, each whole, QR at least 50 mm (the owner 18 Nov 2026)" and "the round sheet and kennel cards print dark text" (tests/mocked/cdhub-print-a4.spec.js) |
| 18 Nov 2026 | the owner 15 Nov: the print kennel card showed the typed size cell with its kg range ("Medium" over "17–22 kg") instead of the size worked out from weight; it also ignored an owner size override | "kennel cards: size word only, colour from size_colour rows, no kg anywhere; no weight and no size prints none @regression" (tests/mocked/cdhub-print-size-word.spec.js) |
| 29 Nov 2026 | the owner, live phone: 62 kept temperature readings "not confirmed (over 5 hours)"; the script remembers a request id for 6 hours at most and refuses a repeat reading only within 30 minutes, so Send could save some twice | "Send on readings not confirmed: each is looked up in the records first; one already saved is not sent again, the missing one is @regression @live" (tests/mocked/cdhub-never-lose.spec.js), plus the staff outbox and kept-check unit tests in cdhub-write/tests/client.test.js |
| 29 Nov 2026 | the owner, live CD Hub daily records Import: a file of more than a month crashed the page (the preview drew every row and each row rebuilt a month calendar); nothing said how many rows a per-dog job would add to the daily records | "Import: a large daily records file shows a short preview and says how many rows it adds (one per dog for a per-dog job) @regression @live" (tests/mocked/cdhub-job-calendar.spec.js) |
| 29 Nov 2026 | the owner, live: missed temperature readings needed filling in, with no way to list which slots were missing in the Import readings format | "Report: Download missing slots gives every needed slot with no reading, in the Import readings format, which imports once filled in @regression @live" (tests/mocked/history-calm.spec.js) |
| 29 Nov 2026 | the owner, live CD Hub daily records Import: every row was its own whole-site save (17-37 s each); a list save (add_many) turned every item into a plain add, so a per-dog job could not go in a list | add_many with add_site items: a per-dog job writes a row per dog, a round job one session row, a bad item alone is refused, a resend writes nothing twice (cdhub-write/tests/check-settings.test.js) |
| 20 Nov 2026 | Caught after merge (click-crawl, JOB CDH-HT.1): Sign out pressed while the hub was still reading left an error card ("Sign in again") or a blank page where the sign-in card should be; the unfinished read carried on after Sign out | "Sign out while the hub is still reading: the sign-in card stays and nothing is read back in @regression" (tests/mocked/cdhub-taps.spec.js) |
| 29 Nov 2026 | the owner, live staff Temps import: a large file crashed Chrome (the preview drew one table row per line: 60,000 lines = ~480,000 page elements); an old slot already filled was not seen (only the last two days were read); every row was its own 17-37 s save | "a large readings file: a short preview, an old filled slot is found, rows go 25 at a time with progress @regression @live", "a large sensor file (50,000 lines): one row per day, a short preview, saved 25 days at a time @regression", "a 12-month sensor file at one sample a minute reads on a phone-sized screen; time and memory measured @regression" (tests/mocked/staff-temps-import-large.spec.js), plus the submitMany list-save unit test in cdhub-write/tests/client.test.js |
| 20 Nov 2026 | Caught after merge (click-crawl in CI, JOB CDH-HT.1): on a 360px phone The round scrolled sideways (32px) because the "add a dog…" list grew as wide as its longest dog or litter name | "The round at 360px: a long name in the "add a dog" list does not make the page scroll sideways @regression" (tests/mocked/cdhub-round-360.spec.js) |
| 22 Nov 2026 | Caught after merge (main red 21 Nov 09:00 UTC): the food growth tiles put the red ring on a 0 when orders were down on the 30 days before or under MIN_ORDERS_MONTH, against the house rule that a 0 has no ring | "growth tiles: a 0 never shows the red ring, even when down on the 30 days before or under the aim (22 Nov 2026) @regression" (tests/mocked/food.spec.js) |
| 21 Nov 2026 | Caught after merge (area prints, overseer check): a room's "Print sign" in CD Hub opened the print page with no room picked, so staff had to press Room cards and find it again | "sign mode (?sign=<area id>): only that room card, its saved code reused; a missing code is made once (owner only; staff and a second open write nothing); an unknown room says so @regression" (tests/mocked/staff-setup-qr.spec.js) and the link check in tests/mocked/cdhub-dog-card-summary.spec.js |
| 22 Nov 2026 | Caught after merge (the owner, live print page, Mac Chrome): no photo on any dog card; the print page loaded photos from drive.google.com/thumbnail, which needs Google's cookies, and Chrome blocks them on other sites | "signed in to CD Hub: the photo comes from the Drive thumbnail link, asked for with the sign-in, never the cookie address @regression" (tests/mocked/cdhub-print-photo-signin.spec.js) |
| 27 Nov 2026 | Caught after merge (live print page, owner mode): the Google access token expired mid-visit, so Thermometer cards showed "Enter your staff code." and sent nothing useful | "owner sign-in runs out mid-visit: thermometer cards say the sign-in ran out, send nothing, and work after a renewal @regression" (tests/mocked/print-signin-expired.spec.js) |
| 22 Nov 2026 | github.io (where the printed QR codes point) stopped updating on 20 Nov 22:47: the publish gate's 35-minute limit cut off every run once the suite ran past it, so #715 to #765 never went live there | "the publish gate has at least as long as the required check to run the suite @regression" (tests/mocked/ci-guards.spec.js) |
| 25 Nov 2026 | the owner, live SOPs: a due check (annual microchip audit, 27 dogs) listed what was expected and gave no way to record it as done | "Mark all saves each ticked dog, and a litter check saves litter_id @regression" (tests/mocked/cdhub-jobs.spec.js) |
| 25 Nov 2026 | the owner, live SOPs: Sign-Off, Licence Display and the other SOPs with no linked check had no way to record them, and no SOP had Print records | "an SOP with no linked check still records Checked today and prints @regression" (tests/mocked/cdhub-sop-records.spec.js) |
| 25 Nov 2026 | the owner, live SOPs: Feeding and Health Check had a check in the sheet but the SOP column was blank, so the SOPs tab showed no record control | "a check whose SOP name was left blank still shows its record control @regression" (tests/mocked/cdhub-sop-records.spec.js) |
| 25 Nov 2026 | Daily records Import: a row 7 days or older was refused even though the page already sends confirm_unusual=yes. The whole-site save rebuilt the fields and dropped that flag | cdhub-write/tests/site-import-age.test.js (refused without the flag, saved when confirm_unusual is yes) |
| 25 Nov 2026 | Daily records: done days were grey buttons, so the green / orange / red / blue key did not show on the calendar | "daily records: done, part done and missed look different (not by colour alone), the key matches, and the cross reads in light and dark @regression" (tests/mocked/cdhub-job-calendar.spec.js) |
| 25 Nov 2026 | A save the records refused (no code, or a field error such as a date over 7 days) was sent again every minute and each failure added another notice | "a validation failure with no code is not retried; one job is one notice, with Clear all and Show what is wrong @regression" (tests/mocked/cdhub-never-lose.spec.js) |
| 25 Nov 2026 | Editing a dog photo saved the new file, then the link was refused because the phone said subjects and the script only opened BLD-subject.csv. Each refusal asked to be entered again, so the same save was tried over and over | "a photo link the script cannot find is listed once and is not sent again @regression" (tests/mocked/cdhub-never-lose.spec.js) and the subjects check in cdhub-write/tests/links.test.js |
| 25 Nov 2026 | Ending a photo link that was already ended stayed in the outbox and was sent again | "a link the script says has already ended is not kept and is not listed as Not saved @regression" (tests/mocked/cdhub-never-lose.spec.js) |
| 25 Nov 2026 | #582's merge left the published staff copy of bld-save.js on a 5-hour outbox while the client copy was 23 hours | "the two bld-save.js copies are the same file @regression" (tests/mocked/bld-save-copies.spec.js; the write-path suite runs the same check in cdhub-write/tests/bld-save-copies.test.js) |
| 25 Nov 2026 | Water bowls washed only showed the original check type, so ticks saved on the later copy were missing from the calendar | "copied water bowls ticks show on the calendar and new saves use the original @regression" (tests/mocked/cdhub-job-calendar.spec.js) |
| 25 Nov 2026 | Present wrote a new row on every later round the same day, including a thermometer round | "Present already saved today is not written again on a later round @regression" (tests/mocked/cdhub-dog-card-1112.spec.js) |
| 25 Nov 2026 | Lisa 25 Nov: a dog's medications opened with the oldest at the top (31 Aug 2020 above 13 Aug 2026) | "dog card medications list the newest first, and the same date keeps its order @regression" (tests/mocked/cdhub-dog-meds-order.spec.js) |
| 25 Nov 2026 | The round left 16 not sent yet because each Present tap read every column of the job log (about 5,000 rows) while holding the lock, and Send now sent them one at a time | "Send now sends the kept round taps as one list, not one at a time @regression" (tests/mocked/cdhub-never-lose.spec.js). The save itself is checked in cdhub-write/tests/check-log-fast-append.test.js |
| 25 Nov 2026 | Exercise and play yearly grid left January to October blank and ignored round rows | "exercise rows on another type and round rows still fill the year grid @regression" (tests/mocked/cdhub-yearly-print.spec.js) |
| 25 Nov 2026 | The exercise grid listed litter puppies such as "Dog C x Dog D 2026 - Black male 1" | "a litter puppy is left off the exercise grid @regression" (tests/mocked/cdhub-yearly-print.spec.js) |
| 25 Nov 2026 | Every yearly print page said "Kennel not recorded" | "the yearly print header uses the kennel name and never says Kennel not recorded @regression" (tests/mocked/cdhub-yearly-print.spec.js) |
| 25 Nov 2026 | Room temperatures in the yearly print were a long list, so one month became many pages | "room temperatures print as one daily min and max sheet a month @regression" (tests/mocked/cdhub-yearly-print.spec.js) |
| 25 Nov 2026 | Empty medicine months printed as blank pages, and optional fields said "not recorded" | "an empty medicines month says no records and optional fields stay blank @regression" (tests/mocked/cdhub-yearly-print.spec.js) |
| 25 Nov 2026 | SOP Print records printed the SOP list straight away and froze the page | "SOP Print records opens the print view and does not print the list @regression" (tests/mocked/cdhub-sop-records.spec.js) |
| 25 Nov 2026 | The Compliance Jobs table had no way to record a job, and an SOP record had no day | "a Jobs row tick saves like a Board tap, and a dog job opens the chooser @regression" (tests/mocked/cdhub-jobs.spec.js) |
| 25 Nov 2026 | A SOP link opened the previous site copy as a full page load of index.html with a hash. The tab ran out of memory | "an old-host SOP address stays on this site and opens that SOP @regression" (tests/mocked/route-crawl.spec.js) |
| 25 Nov 2026 | The yearly print page wrote errors to the console | "the yearly print page loads with no console errors @regression" (tests/mocked/cdhub-yearly-print.spec.js) |
| 25 Nov 2026 | Yearly print started a new page for every type even when the page was not full | "types flow onto the next page only when the page is full @regression" (tests/mocked/cdhub-yearly-print.spec.js) |
| 25 Nov 2026 | a room card printed a blank size | "room card prints the area size @regression" (tests/mocked/cdhub-print-room-size.spec.js) |
| 25 Nov 2026 | A vet day button lost the done, part and missed look, and past days counted today's subject list | "vet day button keeps done, part and missed; counts use that day @regression" (tests/mocked/cdhub-job-days.spec.js) |
| 25 Nov 2026 | Health check painted every September day missed because a June paper row started its clock, and Exercise showed vet dots | "September before the daily run is not tracked, and a vet dot is only on Health @regression" (cdhub-write/tests/job-calendar.test.js) |
| 25 Nov 2026 | Exercise and play for January listed the dogs and painted no marks, and each yearly page printed as two sheets | "a month with exercise records paints marks in the yearly grid @regression" (tests/mocked/cdhub-yearly-print.spec.js) |
| 25 Nov 2026 | The medicines register showed a last column of dog card, and a blank name said not recorded | "the medicines register does not show where it was recorded, and a blank name is the default name @regression" (tests/mocked/cdhub-meds-register.spec.js) |
| 25 Nov 2026 | Exercise showed part done 27 of 34 because litter puppies were in the count, and the day panel showed a backfill note | "exercise counts the adult dogs only and hides a backfill note @regression" (tests/mocked/cdhub-job-calendar.spec.js) |
| 25 Nov 2026 | Parasite control recorded on the check log was missing from the medicines register and the dog card | "a parasite dose joins the medicines register once, and a vet procedure drug does not @regression" (tests/mocked/cdhub-meds-register.spec.js) and "a parasite dose is on the dog card medications, once, newest first @regression" (tests/mocked/cdhub-dog-card-summary.spec.js) |
| 25 Nov 2026 | Whole-site code with Full A4 drew the one site code three times, three across the page | "whole-site code on Full A4 is one card, and a second click stays one card @regression" (tests/mocked/cdhub-print-site-card.spec.js) |
| 25 Nov 2026 | A code run kept its progress line after another card type was opened | "switching card type stops the previous code run @regression" (tests/mocked/cdhub-print-run.spec.js) |
| 25 Nov 2026 | One thermometer code was drawn once for every finished pass, so the print held seven of each | "one card per ticked item for every kind and layout @regression" (tests/mocked/cdhub-print-count.spec.js) |
| 25 Nov 2026 | A dog card can list several external video clips. The main clip stays first and the rest follow newest first. Print shows one QR for that main clip only | "dog card lists every clip: main first, then newest, with Show all past five @regression" (tests/mocked/cdhub-dog-videos.spec.js) and "printed dog card: one QR for the main clip, none when there is no video @regression" (tests/mocked/cdhub-print-dog-video.spec.js) |
| 25 Nov 2026 | A dog card name wrapped one letter at a time and the card collapsed when the photo was empty | "dog cards keep a whole word, a square photo and a size badge at every layout @regression" (tests/mocked/cdhub-print-dog-fit.spec.js) |
| 25 Nov 2026 | Item cards said 0 cards ready when the item list was empty or refused | "an empty item list warns, and item rows print a card @regression" (tests/mocked/cdhub-print-dog-fit.spec.js) |
| 25 Nov 2026 | A photo frame was wider than it was tall, and the chosen print type did not stay marked | "the chosen card type stays pressed, and photo frames stay square @regression" (tests/mocked/cdhub-print-dog-fit.spec.js) |
| 25 Nov 2026 | Full A4 printed a three-column grid and left the card fields off the page | "each layout prints that many cards a page, and the fields are on the page @regression" (tests/mocked/cdhub-print-pages.spec.js) |
| 25 Nov 2026 | Room card size icons printed grey, and the square metres were missing when the live row omitted them | "room card dog icons stay coloured and the room size prints from the device copy @regression" (tests/mocked/cdhub-print-room-colour.spec.js) |
| 27 Nov 2026 | Save script: an approved temperature correction left the old reading in BLD-area_reading; owner rule: the correct reading is saved and the old one deleted (a copy goes to the approvals log first) | the save-script unit tests in cdhub-write/tests/sink.test.js: an approved correction deletes only its own original (other rows byte-identical), an original now in another kennel is kept, and a failed save deletes nothing |
| 27 Nov 2026 | Temperatures: a corrected reading was shown beside or instead of the correction (history kept the later save in the slot without reading corrects_id; the staff year view dropped the correction and kept the old reading); owner rule: the correction replaces the original | "a corrected temperature replaces the original on the page and the print; the original is not shown @regression" (tests/mocked/history-calm.spec.js) and the year-report unit test in cdhub/staff/modules/temperature/test/year-report.test.mjs |
| 27 Nov 2026 | Temperatures: a needed slot with no reading was marked missed (MISS, a cross, an orange frame, "missed: N") on the print and the history page; owner ruling: nothing is marked, the slot is blank until missed readings are imported | "audit: each day matches its rows; a slot with no reading is blank, never marked missed" (tests/mocked/history-calm.spec.js) |
| 27 Nov 2026 | Checks register header printed "not recorded" for the kennel when the name was set as the Settings row kennel.name (it read only the tenant row) | "the header names the kennel from the Settings row kennel.name, as Medicines does @regression" (tests/mocked/cdhub-checks-register.spec.js) |
| 27 Nov 2026 | The Round: no way to keep a photo with a saved reading or an Empty mark | "a saved reading offers a photo; a chosen photo is kept and linked to the reading @regression" (tests/mocked/cdhub-round-photo.spec.js) |
| 27 Nov 2026 | Temperature report: a reading entered on a later day was not marked, and outside-limit lines did not say who entered them | "Print / PDF: outside-limit lines say who took the reading; a save that arrives days later is never marked late @regression" (tests/mocked/history-calm.spec.js) |
| 27 Nov 2026 | (found in review) the "every @regression test is listed" guard only matched titles ending in @regression, so the three rows above (titles ending "@regression @live") were never required | "every @regression test is listed in "Caught after merge"" (tests/mocked/ci-guards.spec.js, now matches @regression anywhere in the closing tag list) |
| 27 Nov 2026 | Live check after deploy (issue #847): it checked out main HEAD, newer than the deployed commit after a cancelled publish, so @live tests failed against older pages; an apt 403 in install-deps then skipped the live-smoke step, so the issue could not close | "the live check after deploy tests the deployed commit, reports it, and an apt outage cannot skip the checks @regression" (tests/mocked/ci-guards.spec.js) |
| 26 Nov 2026 | Dog card name column collapsed and the chip number ran into the next card | "dog card name stays wide, the chip stays inside the card, and the birth date stays one line @regression" (tests/mocked/cdhub-print-dog-card-box.spec.js) |
| 27 Nov 2026 | Every dog card showed an empty photo box with no reason when the photo records could not be read | "when the photo records cannot be read, the page says so instead of blank photos @regression @live" (tests/mocked/cdhub-print-dog-card-box.spec.js) |
| 27 Nov 2026 | A dog card photo that failed to load left a blank box with no count on screen | "a photo that does not load is counted on screen @regression" (tests/mocked/cdhub-print-dog-card-box.spec.js) |
| 26 Nov 2026 | Dog cards printed with no photo | "dog card photo is a loaded square in every layout and in print @regression" (tests/mocked/cdhub-print-dog-card-box.spec.js) |
| 26 Nov 2026 | Printed QR codes opened the print page or a missing staff page instead of the staff page on this site | "every print QR uses the staff rule or the staff page @regression @live" (tests/mocked/cdhub-print-dog-card-box.spec.js) |
| 27 Nov 2026 | Medicines register: a staff-job dose recorded from paper, with several days at once or by import did not say so; saved times are not used, because a save can reach the sheet hours after the dose | "a dose typed from paper or imported says how it was recorded; a late save is never marked late @regression" and "a dose recorded from paper says so in the downloaded CSV @live" (tests/mocked/cdhub-meds-register.spec.js) |
| 29 Nov 2026 | A saved room reading could not be corrected from any page (no page sent the save script's correct action) | "owner Correct on a saved reading sends corrects_id and shows it waiting for approval (script before the publish) @regression @live", "owner Correct saved direct shows Corrected and replaces the reading in place (script after the publish) @regression @live", "without an owner sign-in the saved line has no Correct button @regression" and "an approved correction replaces its original in the Round day view @regression" (tests/mocked/cdhub-temp-correct.spec.js) |
| 29 Nov 2026 | After importing more than a month, the job log Sheet grew past what Google Drive will export as CSV and the CD Hub stopped loading; one unreadable log also stopped every page | "job records that cannot be read at all do not stop the hub: it opens and says so plainly @regression" and "a job log too big for Drive's CSV export (50,000 rows) is read in blocks through the Sheets API and the hub opens @regression @live" (tests/mocked/cdhub-big-log.spec.js) |
| 27 Nov 2026 | The publish gate for #818 failed before any test ran: `playwright install-deps` exited 100 because a third-party apt source (packages.microsoft.com) answered 403, so a merged fix was not published | "no workflow installs the browser libraries without the apt-403 guard (third-party source removed, two tries) @regression" (tests/mocked/ci-guards.spec.js; tools/ci-local/browser-deps.sh) |
| 28 Nov 2026 | Live CD Hub round: every Present tap sent the room's whole list again (8 taps = 8 rows, about 25 s each), holding temperature readings behind it; kept taps arrived about 22 h late | "Present once a day: eight taps in a round make ONE row for the whole site, sent when the round is left; a later round writes nothing @regression @live" (tests/mocked/cdhub-dog-card-1112.spec.js) |
| 28 Nov 2026 | A script that does not know the one-row Present save would have refused it as Not saved | "Present on a script that does not know the one-row save yet is kept, never refused, and the line says it saves after the next script update @regression" (tests/mocked/cdhub-dog-card-1112.spec.js) |
| 29 Nov 2026 | Health check: all dogs and Exercise and play: all dogs on the staff Jobs page started every dog unticked, so Yes said "Tick a dog." and nothing saved; a saved whole-site session row never showed the tick | "Health check all dogs: one tap = one line for every dog on site; the tick shows Done @regression @live" and "Exercise all dogs: one tap = one line for every dog on site; the tick shows Done @regression @live" (tests/mocked/staff-jobs.spec.js) |
| 29 Nov 2026 | Save audit: the hub's Present Correct sent corrects_id as a check_log field, which the script refused INVALID (one row per dog) or dropped (session row, so the old row still counted); owner temperature corrections waited for approval. Owner decision: an OWNER correction saves at once (check_log and area_reading; a temp correction then deletes its original after a logged copy, as #852 does on approval); staff still cannot correct; a row is corrected once. Script property OWNER_CORRECT_DIRECT = false restores approval | node tests in cdhub-write/tests/check-settings.test.js: owner Present Correct, one row per dog; owner Present Correct on a session row; a staff code cannot correct a job row; and cdhub-write/tests/sink.test.js: owner temp correction (29 Nov 2026) and the three owner direct correction delete safeguards (own original only, other kennel, failed save) @regression |
| 29 Nov 2026 | Staff Where: a merge left a second list draw with no move hook, so it replaced the first and a move made on Where was not kept when Where opened again | "Where shows each dog once, and a move there is kept when Where opens again @regression @live" (tests/mocked/staff-where-find.spec.js) |
| 29 Nov 2026 | Live save audit: job saves took 9-16 s and the line did not say a save was on its way, so the owner re-tapped and got "same entry" refusals shown as Not saved | "a slow save says it is saving and can take up to a minute, never Not saved; an already-saved answer shows as saved @regression @live" (tests/mocked/cdhub-dog-card-1112.spec.js) |
| 29 Nov 2026 | The save script refused owner-setting keys with a role in capitals (nav.home.OWNER.*, nav.tab.OWNER.*, nav.first.OWNER.*), so Arrange Main, the Settings tabs and First page could not save | the save-script unit test in cdhub-write/tests/breeding.test.js: keys with a role in capitals (nav.home.OWNER.<card>, nav.tab.OWNER.*, nav.first.OWNER.*) save; a capital first letter, a space or a symbol is still refused |
| 29 Nov 2026 | Owner request: a dog marked not here had no reason; the owner wanted each dog's own reason or one reason for all, in the day's one Present row | "Present not here with reasons: each dog its own reason or one for all, in the same one row; All present marks a room in one tap @regression" (tests/mocked/cdhub-dog-card-1112.spec.js) |

**Recipe when a bug is fixed:**
1. Write a test that **fails** on the broken page and **passes** on the fixed one.
2. Put `@regression` at the end of its name.
3. Add a row to the table above (date, what went wrong, test name).
4. Tick "Bug fix? Regression test added?" in the pull request. If the pull request is called a fix and changes nothing under `tests/`, the robot adds a yellow warning (it never blocks).

## What is not covered (honest list)

- The real Google consent screen.
- Real Drive speed, limits and permissions.
- Whether the numbers in your real files are right. That is the job of the Control page in the Money Hub.
- Your real column names in CI (use the local script above).
- Phone sizes beyond one Pixel-sized screen, and only a short list of checks on it.
- A real USB stick or real renaming on a disk (the Drive check is tested against a pretend plugged-in drive).

## Settings file and Google retries

All ids and addresses (the public sign-in id, the Drive folder and file ids, the Google addresses) are written once, in `config.js`. The three pages and the tests read them from there. A test fails if the sign-in id is copied anywhere else.

`toolkit.js` holds the shared Google reader. When Google says "too many requests" (429 or a rate-limit 403) or has a hiccup (5xx), a read tries again by itself: up to 4 tries, about 1, 2 and 4 seconds apart, plus a little random extra. A plain refusal (no access, folder not found) is not retried, and a change to Drive (the Bin buttons) is never retried. If all 4 tries fail, each page says: "Google is busy right now (too many requests). The dashboard tried 4 times. Wait a minute, then try again." Tests: `tests/mocked/google-retries.spec.js`.

## Money reads only what changed

Money keeps a copy of each file **in memory only** (never in the browser's storage), with the "last changed" time Drive gave for it. On Reread, and on the 10-minute timed reread, it still asks Drive for the folder listings, but it downloads a file again only if its "last changed" time is different. Sign-out forgets the copy. A test caps the Drive calls: a first read of the sample drive may use at most 40 (today 27), and a reread with nothing changed at most 8 (today 6) with no downloads. Tests: `tests/mocked/money-cache.spec.js`.

## Money chart and worked-out deadlines

Each entity page draws its `FORECAST.csv` as a line, with a dashed £0 line, the start point and, if the forecast goes below zero, a red dot labelled "Runs dry". The same facts are in the chart's spoken label and in a note under it. The Dates page and each entity page also list **deadlines worked out from the usual UK rules**: Self Assessment (31 January and 31 July) for personal entities; Companies House accounts (9 months), Corporation Tax payment (9 months and 1 day) and CT600 (12 months) for companies with a `year_end`; VAT (1 month and 7 days after each quarter) where `vat_quarter_end` is set. Every row says **check with accountant**; it is not tax advice. A date already in MON-DATES for the same entity (within 5 days) is not repeated. Tests: `tests/mocked/money-forecast-deadlines.spec.js`.

## One sign-in for every tab, and the Dashboard button

- One sign-in covers home, Money Hub and CD Hub in every tab, window and the installed app (one key, `ljr-dash-auth`, in this browser).
- Only the short-lived access token and its expiry. No refresh token, no secret. Expired = not reused.
- Sign out in one tab = signed out in all. Sign in in one tab = the others pick it up.
- Money Hub and CD Hub links on home open in a new tab.
- Every page except home has a **Dashboard** button, top right. Opened from the dashboard: it brings that tab back and closes itself. Otherwise it goes home.
- Home links the MOVE workbook once (the tile).
- Tests: `tests/mocked/one-sign-in-tabs.spec.js`.

## Every click works

- `tests/mocked/every-click.spec.js` opens every screen of home (11), Money Hub (8) and CD Hub (10) with pretend data.
- Every visible button, tile and link: has a label; internal links answer 200; outside links are https and open a new tab.
- Each one is clicked on a fresh copy of the screen. It must go somewhere, open a tab, change the page or ask a question. A dead click fails.
- Not clicked: Sign out and the skip link (own tests). Outside links are checked, not opened.
- Temperature history on CD Hub Today is a real page link. The crawl follows it. That page's spreadsheet export is answered with an empty CSV so the click stays inside the pretend network.
- A link that opens a new tab (like "Sample task ready now" on the Map, which opens Money Hub) waits for that tab to open, however long it takes under four workers. It used to give it 700ms and sometimes called it a dead click.

## The house look, once

- The agreed rules (the owner, 28 Oct 2026) are written once: the numbers and colours in `tokens.css` (including Look › Dark), the shared parts in `house.css` (buttons, pills, counts, date pills, the hover rule, bottom tabs, bars, cards, the phone Filter button). Every hub loads `tokens.css`, then `house.css`, then its own layout.
- `tests/mocked/house-look.spec.js` holds every hub to the same rules by computed style, on every view. `HOUSE_AUDIT=<file>` runs every combination (light and dark, warm and cool, 1280 and 390, Look › Dark) and writes each deviation to that file instead of failing.
- Type (the owner, 2 Nov 2026): one font (Lexend), weights 400 / 500 / 600, and only three sizes, as tokens in `tokens.css`: 18px headings, card titles, big numbers and the hub name; 15px body; 14px everything else (labels, tabs, counts, pills, tables, menus). Every ringed number is 14px in one box (30 x 24 on the page, 24 x 24 on a bottom tab), ring only. `tests/mocked/fonts.spec.js` reads every word on all 8 pages at 1280 and 390, on a few views and the open More and Look menus.
- Text contrast (the owner, 3 Nov 2026): every word holds 4.5:1 or better on what it actually sits on, not just the white card. The `--ljr-N-text` tokens aim for 4.6:1 on paper, canvas and soft in both looks. `tests/mocked/house-text-contrast.spec.js` reads every visible word on all 8 pages, every view, at 1280 and 390, in all four looks; the background is the first solid colour up through the parents. Disabled controls and aria-hidden text are skipped. `CONTRAST_AUDIT=<file>` lists findings instead of failing; `CONTRAST_MIN=4.6` raises the bar for a look-around (never lower than 4.5).
- One line, inside (the owner, 3 Nov 2026): every line is 1px and drawn inside the element; hover, focus, press and selected recolour that line or draw a 1px line inside (offset -1px). Keyboard focus is a 1px ink line inside; typing boxes on focus change only their border colour. `tests/mocked/house-lines.spec.js` keyboard-focuses every control and hovers one of each kind on all 8 pages, every view, at 1280 and 390: the box must not move, the outline must be 1px or less at offset 0 or below, and no box-shadow may appear. Skip links are exempt (they are meant to appear on focus). `LINES_AUDIT=<file>` lists findings instead of failing.
- Checks that read a value after a hover use one shared helper, `tests/support/settle.js`, which waits for the colour-bar transition to finish instead of a fixed pause.

## Phone install and keyboard keys

`manifest.webmanifest`, the icon in `icons/` and `sw.js` let you add the dashboard to your phone's home screen. It opens full screen. The service worker keeps **only the site's own page files**, so the pages open fast and still open offline (they then say a read failed, because nothing from Drive is kept). It never touches Google addresses, never keeps a request that carries a sign-in, and keeps no Drive data or token. A test signs in, reads, and then checks every kept file is a page file. The rest of the suite runs with service workers switched off, so every test starts clean.

Keyboard keys on all three pages (from `toolkit.js`): `g` then `m` Map, `d` Drive, `b` Bin, `c` Changes, `f` Money Hub, `h` CD Hub; `r` read again; `/` search; `?` shows the list. Keys do nothing while you type in a box. Tests: `tests/mocked/pwa-and-keys.spec.js`.

## Search

Press `/` (or the Search button) on any page. One box, results grouped by where they came from, each group in its colour:
- **Home:** Drive file names in each shared drive (one read-only name search per shared drive, at most 12 drives, never My Drive), plus the Money to-dos and dates the page has already read.
- **Money Hub:** to-dos, dates and accountant questions already read (no extra Drive calls).
- **CD Hub:** dogs (name, chip, id) and litters already read. Picking a dog opens Dogs filtered to it.

A quote in the words is escaped before it reaches Drive. Signed out, nothing is searched. Tests: `tests/mocked/search.spec.js`.

## Bin guard: 00 CHECK on the Bin page

A Google Apps Script owned by the business account (the "bin guard", code kept in Drive, not in this public repo) looks in the bins every day at about 8am UK. Anything whose name does not start `ZZ_DELETE_` or `ZZ_SUPERSEDED_` is taken back out and put in **LD > *00 Current > 00 CHECK**. It never deletes for good and never empties a bin.

The Bin page shows 00 CHECK ("Check: put back by the bin guard") with ticks, **Select all**, **Clear**, **Approve binning** and **Ask the AI to sort**. The page only **reads** 00 CHECK. The two buttons open the guard's own Google page (a web app that only puppyclassroom.com accounts can open, and only Lisa can use) with the ticked ids; nothing changes until Lisa presses the button there. RR_ names have no tick box. Until the web app exists the card shows **Waiting for the tidy bot** instead of the buttons: it writes its address into `BIN-GUARD-WEBAPP.json` in *00 Current the first time Lisa opens it, or you can put the address in `config.js` (`binGuard.webAppUrl`). Only a `https://script.google.com/.../exec` address is accepted. Tests: `tests/mocked/bin-guard.spec.js`.

## Web Estate DNS and mail checks

The estate page only reads. It never changes DNS, a registrar or a mailbox. Every name in these tests is invented (`example.com`, `example.co.uk`, `example.net`, `other.test`). DNS answers are pretend `dns.google` JSON. Registrar answers are pretend RDAP JSON. A forwarding chain is an optional `forward_chain` field on the private sheet; when the field is absent the page does not invent one.

| Check | What is flagged | Test |
|---|---|---|
| DKIM | Google Workspace MX and no answer at `google._domainkey` or the other small selector list | `DKIM missing is flagged for Google Workspace MX when no allow-listed selector answers` in `tests/estate/mail.test.js` |
| DMARC missing | No `v=DMARC1` record (already checked; still flagged) | `DMARC policies, missing, two records` in `tests/estate/mail.test.js` |
| DMARC weak | `p=none` and no `rua` | `DMARC weak: p=none with no rua is flagged; p=none with rua stays a note` in `tests/estate/mail.test.js` |
| SPF count | More than one `v=spf1` record (already checked; still never shown as passing) | `ACCEPT: two SPF records is NEVER shown as passing` in `tests/estate/mail.test.js` |
| SPF syntax | Unknown mechanism, missing `all`, or more than 10 lookups | `SPF broken: unknown mechanism, missing all, more than 10 lookups` in `tests/estate/mail.test.js` |
| MX | Present or none, with a provider name (Google, Microsoft, Namecheap email forwarding and other forwarders). No MX is flagged | `MX: lowest preference wins, provider words` in `tests/estate/mail.test.js` |
| Forward hops | The chain and the hop count. More than one hop is flagged. A forwarder with no recorded target says "target unknown, needs registrar export" | `forward chain: hop count, flag over one hop, unknown target, absent field` in `tests/estate/mail.test.js` |
| Certificate | Inside 30 days is listed (already). 7 days or less, or already passed, is red; 8 to 30 stays amber | `certificate red tier: 7 days or less is red, 8 to 30 stays amber` in `tests/estate/alerts.test.js` |
| Nameservers and registrar | RDAP nameservers and registrar name. A nameserver change is flagged only when a previous set is known | `RDAP: nameservers and registrar from a mocked response, including a nested name` and `nameserverChange flags only when a previous set is known and different` in `tests/estate/status.test.js` |

The same flags are listed on Needs a look: `mail flags: weak DMARC, broken SPF, missing Google DKIM, no MX, forward hops, unknown target` and `nameservers changed only when a previous value is available` in `tests/estate/alerts.test.js`. The page shows them in the browser: `DNS and mail flags show on the property and in Needs a look` in `tests/mocked/estate-mail-flags.spec.js` (1 check).

## Where things live

| What | Where |
|---|---|
| The tests | `tests/mocked/` (desktop), `tests/phone/` (phone) |
| The pretend Google and Drive | `tests/support/` |
| The invented sample files | `tests/fixtures/` |
| Expected column names | `tests/contract/` |
| The "teeth" check | `tests/teeth/` |
| The robot's schedule | `.github/workflows/` (`tests.yml`, `live-after-deploy.yml`, `teeth.yml`, `fix-needs-test.yml`) |
| Weekly update nudges (never auto-merged) | `.github/dependabot.yml` |
| Settings | `playwright.config.js`, `package.json` |

Nothing in the dashboard pages themselves was changed to add these tests (Job 6 or Job 6b).

## Bin page order (TidyUp stage 5)

`tests/mocked/bin-page.spec.js` checks the Bin page follows the job file's section 8: Needs you now, Ready to bin (first card, open), Check, Not ready yet, Already in the bin, Log, Dropbox (closed, last). Only **Bin these** is red; no disabled tick boxes; no internal names (ZZ_, ledger, RR_, E02, UNSURE, lcme-grok) in the visible text outside file names, tooltips and the "why" fold; one confirm of at most 40 words bins a shared-drive row and a Work My Drive row together, and Cancel bins nothing.

## Bin page Log reads RUN-LOG (TidyUp stage 7)

`tests/mocked/bin-log.spec.js` checks the Log reads `RUN-LOG.csv` from the folder in `config.js` and shows only the last 7 days of runs, newest first, with the time in UK time (GMT or BST, including a `date_uk` cell with no offset), the engine, Dry run or Live, the counts and the result, plus the distinct lessons. A Google Sheet of the same name is read the same way. With the shipped placeholder (no folder id), no file, only old runs, or no `date_uk` column it says "No runs logged yet". A failed read shows the same neutral text, counts no problem, and Bin these still bins. The page only reads the file.

RUN-LOG.csv column contract (the private repo writes it; header row first; columns matched by name in any order; extra columns ignored):

| Column | What goes in it |
|---|---|
| `date_uk` | When the run ended, ISO 8601. With an offset (`2026-10-30T14:05:00+00:00` or `Z`) preferred; without one it is read as UK time. Required. |
| `job` (or `engine`) | Which engine ran, e.g. `bin-engine`, `bin-guard`. |
| `place` | The shared drive, Work My Drive or Dropbox the run looked at. |
| `mode` | `dry` for a dry run; `mark`, `trash` or `live` for a live run. |
| `found` | Candidates looked at (whole number). |
| `changed` | Items renamed or binned (whole number; 0 on a dry run). |
| `ledger_rows_added` | Delete-ledger rows written (whole number). |
| `errors` | Errors in the run (whole number). |
| `result` | `ok`, `partial` or `failed`. Blank = ok when errors is 0, else partial. |
| `lesson` | One short line, or blank. |

## Dropbox, iCloud and Mac pages (TidyUp stage 9)

`tests/mocked/coverage-pages.spec.js` checks the three look-only Drives pills (Dropbox, iCloud, Mac): each page opens with one purpose line, marks its own pill current, has no bin, move or rename button (only "← Dashboard"), and says "No report yet." (not a failure) until its engine writes a dry-run report. With a report, it shows the counts and "Nothing was renamed or moved." Dropbox reads the same DROPBOX-TOTALS.json as the Bin Dropbox fold; its delete steps stay in Bin. No page makes a write call
- The phone set-up QR opens the staff pages on the host serving this site. An owner `qr.base_url` rule row in force wins; otherwise that host is used. The Phone and Print cards name that address. (`tests/mocked/cdhub-admin.spec.js`).
