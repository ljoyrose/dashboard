# SETUP - turning on staff saving, the daily location check and staff reading (for the owner)

**What this does.** Staff use screens in Bloodline (CD Hub): **Where is everyone?** (the daily check of which room each dog is in: tap **Moved** for the dogs that moved, then one **All the rest unmoved**) and **Enter temperatures**. A small Google program (an "Apps Script") adds each entry as one new line at the bottom of a file in your BLD-app-tables folder. Staff can never change or delete a line that is already there. Only you can, from your own approvals page (section G).

**It ships OFF.** Nothing happens until you do steps 12 to 15. You can switch it all off again at any time (step 19).

**Files it may touch:** only four.
- `BLD-area_reading.csv` - the temperature log (new file).
- `BLD-occupancy.csv` - where each dog is (your existing file). A move **adds a new line** (dog, room, today's date). It never changes an old line and never fills in `moved_out`. A dog's current room is its line with the latest `moved_in`. Has its own switch, **off by default**.
- `BLD-occupancy_check.csv` - the **daily check log** (new file). **One new line per tap of All the rest unmoved**: who confirmed (their code id), when, and the list of dogs confirmed where they were last recorded. Has its own switch, **off by default**.
- `BLD-_pending.csv` - the **approvals queue** (new file). It also holds a note each time you switch a staff code off.

Nothing else, ever. The staff roster is only a proposal in the code and is refused until you agree it.

**Please do not edit those files by hand in Drive.** A hand edit can collide with a save, and it leaves no record. If an entry is wrong: **staff tell you** (they cannot see past entries, so they cannot correct them); you fix it yourself from your approvals page (section G).

If a file is edited by hand anyway (for example a settings list), saves can take up to about 3 minutes to use the change, because Drive reports a file's change time at most every 3 minutes. Settings lists can take up to 10 minutes.

**Time:** about 50 minutes the first time. Do the practice run (step 8) before the real folder.

Words used here:
- **Apps Script** = a free program that lives in your Google account and can read and write your Drive files.
- **Deployment** = publishing that program at a web address so the screens can talk to it.
- **Script Property** = a private setting stored inside the program. Not visible to anyone else.
- **Staff code** = a personal password-like code for each person. No Google sign-in is needed for staff. Each code also has a short public **code id** (like `sc-k3f9ab`); it is not secret and cannot be used to sign in. It is how a permission row names one person.
- **Approvals queue** = the list of entries waiting for you (`BLD-_pending.csv`). Approve adds one line; Reject adds nothing.

## 7 Nov 2026 update: the tables are Google Sheets now, and CD Hub's **The round** page saves

Read this first; it changes a few steps below.

- **Every BLD table is now a Google Sheet that keeps its `.csv` name.** The program reads and adds to Sheets the same way it did to CSV files: one new row at the bottom, stored as plain text, checked straight after; if the check fails the new row is taken out again and a `write_check_failed` line goes in `BLD-_pending.csv`. A table that is still a real CSV file keeps working the old way.
- **`BLD-area_reading.csv` already exists** (as a Sheet), so step 7 only needs to make `BLD-_pending.csv` (and `BLD-occupancy_check.csv` if you want the daily check). New files are now made as Sheets.
- **Room temperatures are 1 decimal place** (for example `21.4`). Two decimals are refused. Each reading also fills the unnamed 7th column (max minus min), as in your live Sheet. If you ever give that column a name, the program stops saving until its list is changed to match (it refuses rather than guesses).
- **CD Hub, The round page:** at the top is **Saving on this device**. Paste the step 10 address and your own staff code, press **Turn saving on**. Then:
  - a temperature saves once **both** min and max are typed (morning slot = from midnight, afternoon = from 12:00). Once saved it is never changed from the hub; a wrong one is fixed in section G.
  - **add a dog** to a cabin saves one move. For a dog that moved, add it to the cabin it moved to (the × does not save).
  - **how a cabin is run** (flap open or shut) does not save yet: the hub says so.
- **For you only, so your own moves do not queue for yourself:** set `MODE_occupancy` = `direct`. Leave it unset if you want 14 days of checking first (step 13).
- **Your own code:** make one with `ROLE` = `OWNER` (step 6) and use it on The round page.

---

## A. Make the program

1. Sign in to Google with your work account (the one that owns the BLD folder). Open **script.google.com** and press **New project**. Name it `BLD save`.
2. Add the code. In the left list, next to **Files**, press **+**.
   - Choose **Script** ten times, one for each name: `Config`, `Csv`, `Specs`, `Validate`, `Auth`, `Store`, `Sink`, `Read`, `Web`, `Admin`. Paste in the matching file from the `apps-script` folder (for example `Config.gs` goes in `Config`). Delete the empty `Code.gs` the editor made.
   - Choose **HTML** once, name it `ApprovePage`, and paste in `ApprovePage.html`.
   - Open **Project Settings** (cog icon) and tick **Show "appsscript.json" manifest file in editor**. Go back to Editor, open `appsscript.json`, and replace its contents with the `appsscript.json` from the folder.
3. Press **Save** (disk icon).

## B. Private settings

4. Open **Project Settings** and scroll to **Script Properties**. Press **Add script property** and add these three:
   - `BLD_FOLDER_ID` = the long text at the end of the BLD-app-tables folder's web address in Drive. **Use your practice folder for now (step 8).**
   - `TENANT_ID` = the `id` in the first data row of `BLD-tenant.csv` (it starts `ten-`).
   - `ADMIN_EMAILS` = your own Google address (the one that will approve and edit). More than one: separate with commas.
5. In the editor, choose the function **adminSetup** from the drop-down at the top and press **Run**. Google will ask you to allow access and say the app is "not verified". That is normal for your own program: press **Advanced**, then **Go to BLD save (unsafe)**, then **Allow**.
6. Give each person a staff code. Open `Admin`, find `adminAddStaffCode`, change `NAME` to the person's name and `ROLE` to `STAFF` (or `OWNER` for you). Press **Run**. Open **Execution log** at the bottom: it shows the code **once**, and the person's code id. Write the code down and give it to that person. It cannot be shown again (it is stored scrambled). Repeat for each person. To see who has codes and their ids: run `adminListStaff`. If you made codes with an earlier version, run `adminAssignCodeIds` once to give them ids. To stop someone, use your approvals page (section F); the editor route `adminRevokeStaff` also works.

## C. The two new files (your decision)

The temperature log, the daily check log and the approvals queue do not exist yet. The program will **not** create them by itself. (`BLD-occupancy.csv` already exists.)

7. Create them one of two ways:
   - **Easy way:** add the Script Property `ALLOW_CREATE` = `true`. Run `adminCreateEmptyTables`. It makes `BLD-area_reading.csv`, `BLD-occupancy_check.csv` and `BLD-_pending.csv` with a header line only (and refuses to touch any file that already exists). **Then set `ALLOW_CREATE` back to `false`.**
   - **By hand:** make three text files with these names, each holding this single header line:
     - `BLD-area_reading.csv`: `id,tenant_id,area_id,reading_type,min_c,max_c,spot_c,precision_dp,period_start,taken_at,taken_by,device_id,reset_after_reading,applied_limit_id,in_range,compliant,mitigation_required,corrects_id,mitigation_note`
     - `BLD-_pending.csv`: `event_id,pending_id,event,at,by,role,target_file,kind,row_id,corrects_id,note,payload_json,result`
     - `BLD-occupancy_check.csv`: `id,tenant_id,confirmed_at,confirmed_by,dog_ids,moved_count,note`

   Two columns of the temperature log, `corrects_id` and `mitigation_note`, and the whole daily check log are my proposal and are not in the original design (see the Q&A slips).

## D. Practice first (recommended)

8. In Drive make a new folder `BLD practice`. Copy into it `BLD-area.csv`, `BLD-subject.csv`, `BLD-subject_status.csv`, `BLD-occupancy.csv`, `BLD-person.csv`, `BLD-role.csv` and `BLD-field_visibility.csv`. Point `BLD_FOLDER_ID` at this folder, run step 7 so the two new files land here, then do steps 9 to 17. Practice moves land in the **copy** of `BLD-occupancy.csv`, so the real one is never touched. When you are happy, change `BLD_FOLDER_ID` to the real folder and run step 7 again there.

## E. Publish and switch on

9. Run `adminCheckSetup`. Every line should say `OK` (or `--` for things fine to be missing). Fix any line saying `FIX`.
10. **Deploy > New deployment**. Type **Web app**. Description `BLD save`. **Execute as: Me. Who has access: Anyone.** Press **Deploy** and **copy the Web app URL** (ends `/exec`). "Anyone" only means anyone holding the address can knock. Every save and every read still needs a staff code.
11. **Deploy > New deployment** again, for your approvals page. **Execute as: User accessing the web app. Who has access: Only myself.** Copy that URL and add `?page=approve` to the end. Bookmark it.
12. Switch **saving** on. Add Script Properties `SAVE_ENABLED` = `true` and `TABLE_ON_area_reading` = `true`. Temperature readings then go **straight in** (they are added at once and cannot be edited by staff). To hold them in the approvals queue instead, add `MODE_area_reading` = `pending`.
13. Switch the **daily location check** on (separately): add `TABLE_ON_occupancy` = `true` (dog moves) and `TABLE_ON_occupancy_check` = `true` (the one-tap log). **On go-live day run `adminStartMovesQueue`.** For that day and the next 13 (14 days) moves go **into the approvals queue** for you; after that they go **straight in**. (If you never run it, moves always queue. `MODE_occupancy` = `direct` or `pending`, if you set it, beats the date.) The daily check log always goes straight in. A wrong move is fixed by moving the dog again (or by you, section G).
14. Let staff **read** (so staff can load the dogs with their own code, no Google sign-in): add `READ_ENABLED` = `true`, then add the rows you agree from `AA_2026-10-16_JOB4-PROPOSED-visibility-rows__claude-job4.csv` (42 rows) to your `BLD-field_visibility.csv` (replace `ten-REPLACE-ME` with your tenant id). **No row, no reading: nothing is shown to anyone by default.** As you decided, **staff see no past temperature entries, not even their own**: only you (the owner code) can read the temperature log. What each row means is in the MAP note. The script only ever reads that file; it never changes it.
    - **One person different from the rest?** Add rows whose `audience_id` is `person:` followed by their code id, for example `person:sc-k3f9ab`. A person row **beats** the role row for the same column and for the row rule; where a person has no row, the role's rows apply; no row anywhere still means nothing is shown. To **take away** something from one person, add a row with `visible` = `no`. Find the code ids with `adminListStaff` or on your approvals page.
15. Tell the screens: open Bloodline, go to **Where is everyone?** (or **Enter temperatures**), find **Turn saving on**, paste the step 10 URL, press **Use this address**. The banner changes to "Saving is on." Repeat on each device. Staff then type their code and press **Load the dogs**.
16. Try it: load the dogs, tap **Moved** on one, pick a room, **Save move**, open your approvals page, press **Approve**, check the new line at the bottom of `BLD-occupancy.csv`.
17. Press **All the rest unmoved**. One new line appears at the bottom of `BLD-occupancy_check.csv`: the code id of the person, the time, and every dog that did not move. Dogs with no recorded room, and dogs that are **Away** (at the vet, groomer and so on), are not in the list.

18. **Breeding rules (Compliance, under More in CD Hub).** Make a new Sheet named `BLD-breeding_rule.csv` in the BLD folder with this header row only: `id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by`. Add the Script Property `TABLE_ON_breeding_rule` = `true` (off by default). Then open CD Hub, **More**, **Compliance**, and with your **owner** code enter your three rules (for example 12 months between litters, at most 6 litters, youngest age at mating 12 months), each with the date it is in force from and where it comes from. Only an owner code can save a rule. A change is a **new line from a later date**; nothing saved is ever edited, and older litters stay judged by the rule in force on their own date. Until a rule is set, its check says "not checked".

19. **File types for photos and proof (new installs).** Photos, PDFs and files kept as proof are refused until a `file.types` rule row exists. Copy the two rows from `AA_2026-12-02_STARTER-breeding_rule-file-rows.csv` into `BLD-breeding_rule.csv` (replace `ten-REPLACE-ME` with your tenant id). They allow photos, PDFs and CSV spreadsheets (a medicines import keeps its CSV as proof) up to 10 MB. To change the list later, add a new row from a later date; an existing install keeps the rows it already has.

## F. Day to day

- **Approve:** open your approvals bookmark. **Approve** adds one line. **Reject** adds nothing.
- **A wrong entry (staff):** staff cannot edit or delete, and they cannot see past temperatures. The screen says "Wrong entry? Tell the owner - she can fix it." You fix it with section G. For a dog in the wrong room staff move it again.
- **New staff:** step 6. **Someone leaves:** open your approvals page, **Staff codes**, **Show staff codes**, **Switch this code off**. It stops working at once for reading and saving. The entry stays in the list (nothing is deleted), and one line is added to `BLD-_pending.csv` (`code_revoke`: who switched it off, when, and the code id; never the code). If that file is missing the code is still switched off and the page says the note could not be written.
- **Dogs that are away:** give a dog the status `off_site_temp` in `BLD-subject_status.csv` and it shows as **Away**, keeps its room and is not asked to move. Sold, owned by a family, Collected and deceased dogs are left off the daily check altogether.
- **Missing rooms:** the bot fills them once from your register with `tools/backfill-rooms.js`, as new lines only, on a copy first (see `docs/PRACTICE-RUN.md`).
- **If a save ever fails its safety check:** the program puts the exact old text back, tells the person, and writes a line `write_check_failed` in `BLD-_pending.csv`. Open that file and run `adminCheckSetup` before saving again.

## G. Fixing a wrong entry yourself (owner only, off by default)

Only you can do this, from your approvals page, signed in with your own Google account. Staff codes cannot reach it, not even an `OWNER` code.

18. Add the Script Property `OWNER_EDIT_ENABLED` = `true`. On your approvals page, under **Edit an entry**, choose the list, press **Show newest entries**, then **Edit** on the entry, change the values, tick the box and press **Overwrite this entry**.

**What to know before you use it:**
- It **overwrites the entry in place**. **No record of the old value is kept** by this system: no extra line, no log.
- Drive's own **file history** still holds the earlier version of the whole file for a while (right-click the file, Manage versions), and so do the nightly backup copies if you switch them on (section H). You cannot make those disappear from here.
- Anyone looking at the log later, an inspector for example, will see only the corrected value. For anything an inspector might ask about, a **correction** (a new line pointing at the old one) is the version that shows its working.
- You can change the fields staff could enter (for a temperature: room, min, max, spot, period start, note; for a dog's location: dog, room, and the dates `moved_in` and `moved_out`). You cannot change the id, who entered it or when.
- It uses the same lock and file check as a staff save, so it cannot clash with one: if someone is saving at that moment it says "Someone else is saving right now", and you press again.
- To switch it off: set `OWNER_EDIT_ENABLED` to `false` (or delete it).

## H. Optional: a daily backup copy

Off unless you turn it on. Each night it copies the three files into a sub-folder called `BLD-backups`, as `BLD-area_reading.csv.pre-daily-<date>.bak`, one copy per file per day. It never deletes or overwrites anything, so the copies pile up and you decide when to tidy them. CD Hub does not load them (they are `.bak` files in a sub-folder).

- **Turn on:** add the Script Property `BACKUP_ON` = `true`, then run `adminInstallDailyBackup` once.
- **Turn off:** run `adminRemoveDailyBackup` (existing copies stay), and set `BACKUP_ON` to `false`.

### Save warm-up (optional, recommended)

The first save after a quiet spell is slow (about 7 s of it is reading the room, dog and check lists again, because the script remembers them for 6 hours). The warm-up reads them every 4 hours so the first save of the morning does not wait. It only reads; it never writes a record. `?status=1` shows its last run under `lastWarm`.

- **Turn on:** run `adminInstallSaveWarmup` once (after publishing).
- **Turn off:** run `adminRemoveSaveWarmup`.

### Hourly file check (optional)

A file the script has checked is trusted for 65 minutes, but the warm-up runs every 4 hours, so the first save after a quiet hour asks Drive for every file again (about 3 s). The hourly check asks Drive where the files are once an hour and renews that trust. It reads no list and writes no record. It skips when the warm-up ran under 5 minutes ago (1.5.97: it was 55, which left about 20 minutes after each warm-up when files were looked up again). `?status=1` shows its last run under `lastTrustRenew` (`at`, `ms`, `listed`, `renewed`, `fallback`, `missing`, `failed`, `skipped`). Since 1.5.60 it asks Drive once for all the files (one listing); a file not where it was (renamed, replaced, binned, two with one name) is checked on its own, as before.

- **Turn on or off:** the owner page, Features on/off, the row "Quick first save after a quiet spell (hourly check)".
- **If the owner page cannot be used:** run `adminInstallTrustRenew` once to turn it on, or `adminRemoveTrustRenew` to turn it off. Neither touches the warm-up's or the backup's schedule.

## I. Switch off or undo

19. **Instant off:** set `SAVE_ENABLED` to `false` (or delete it). Reading has its own switch, `READ_ENABLED`, and owner edit has `OWNER_EDIT_ENABLED`. **Full stop:** Deploy > Manage deployments > archive both. **Undo something written:** fix it yourself with section G, or send an owner correction row (it waits in the approvals queue). In an emergency, right-click the file in Drive > **Manage versions** and restore the earlier version.

## J. Dog photos on the Dogs cards

The Dogs cards show the `photo` cell of `BLD-subject.csv` (the column is found by that header name; the sheet's tab name is not used). An empty cell shows the paw. **Add photo** / **Change photo** sends the picture to this save script. The script stores the file in a Shared Drive folder and writes the file id back into that dog's `photo` cell. The file is not shared with anyone new. The folder id is never put in the repository.

One-time steps for the owner:

1. On the **Shared Drive** (not My Drive), create a folder for dog photos.
2. Copy that folder's id from its web address.
3. Add the Script Property `DOG_PHOTOS_FOLDER_ID` with that id. Leave it unset and every photo upload is refused.
4. The subject sheet needs a column whose header is exactly `photo`. The live sheet already has it, last, after `rx_moxi_file_url`.
5. Nothing to paste: the merged code goes live by itself (see **Changing the code later**). The web app address stays the same.
6. On the hub, The round page already has **Saving on this device**. The same script address and staff code (owner or staff) are what a photo upload uses. `SAVE_ENABLED` must be `true`.

A failed upload says so on that card and leaves the card as it was. An earlier photo file is left in the folder; only the cell changes.

## Changing the code later (automatic publish)

Nobody publishes by hand any more. Every merge to `main` goes live by itself once the tests pass:
`.github/workflows/script-publish.yml` runs after **Publish site (after tests)** finishes green on a push to `main`, runs the
save-script tests again, then `tools/script-publish/publish.mjs`:

1. uploads every `.gs`, `.html` and `appsscript.json` in `cdhub-write/apps-script` (a live file the repo does not have is kept);
2. makes a version described `<first 8 of the commit> auto`;
3. reads that version back and checks every file's SHA-256 against the repo (nothing moves if one differs);
4. moves the **existing** web-app deployment (the one in `GAS_DEPLOYMENT_ID`) to it: same address, never a new deployment;
5. reads the deployment back: **Execute as** and **Who has access** must be what they were, else it goes back and the run fails;
6. checks `?status=1` shows the `VERSION` in `Config.gs`, else it goes back and the run fails.

The run summary lists the version number and every file's SHA-256. A merge that does not change the script makes no new version.
Two publishes never overlap. It never runs on a pull request or a fork.

**Roll back:** GitHub > Actions > **Publish save script (after tests)** > **Run workflow** > `version` = the earlier version number.
Only the web-app deployment moves, with the same access check. The next merge moves it forward again.

**One-time setup (owner, in the browser, no terminal):** the five secrets go into the GitHub Environment `apps-script-prod`
(Settings > Environments; deployment branch `main` only; no required reviewers, or every publish waits for a click):
`GAS_CLIENT_ID`, `GAS_CLIENT_SECRET`, `GAS_REFRESH_TOKEN` (Google OAuth Playground with your own OAuth client, scopes
`https://www.googleapis.com/auth/script.projects` and `https://www.googleapis.com/auth/script.deployments`),
`GAS_SCRIPT_ID` (Apps Script > Project Settings), `GAS_DEPLOYMENT_ID` (Deploy > Manage deployments > the web app), plus
`GAS_STATUS_URL` (the full `/exec` address). Turn on the Apps Script API at script.google.com/home/usersettings, enable it in
the Cloud project that holds the OAuth client, and set that project's OAuth consent screen to **In production**: a token from
an app left in **Testing** stops working after 7 days. Leave `GAS_OWNER_DEPLOYMENT_ID` unset: the approvals page runs as the
person opening it, which the shared `appsscript.json` cannot say, so moving it by API would fail the access check. Then run
the workflow once with **dry_run** ticked, then once without. Secret values go only into GitHub's secret form, never into chat,
email or a file.

**What the API cannot do (still one click each, in the Apps Script editor, signed in as you):** Script Properties (Project
Settings > Script Properties) and the warm-up timer (pick `adminInstallSaveWarmup`, press **Run**, once). There is no web
route for these on purpose: the web app is open to anyone holding the address, so admin jobs stay in the editor.

## If something looks wrong

Run `adminCheckSetup`; read the `FIX` lines. Common ones: "two files called X" (rename one), "header does not match" (someone edited the first line; put it back as in step 7).
