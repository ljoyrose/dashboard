// Every save the save script accepts, and the one @live test that proves the deployed page sends it (save audit, 29 Nov 2026).
// The live check runs these tests against the published pages after each deploy, with a pretend save script, so a page
// change that stops a save shows on the live-site issue the same day. A save with no page path, or one the live script
// has switched off, says why instead of naming a test; its owner is the session or person who decides it.
//
// tests/mocked/ci-guards.spec.js fails when the script gains a table or an action that is not listed here, when a named
// test does not exist, or when it is not tagged @live. Name a test as "<file> › <start of its title>".

const tables = {
  area_reading: 'cdhub-round-photo › a saved reading offers a photo; a chosen photo is kept and linked to the reading',
  guest_reading: 'staff-guest › a guest saves a room reading',
  sensor_reading: 'staff-temperature › Sensor CSV opens for an owner',
  thermometer: 'staff-setup-qr › thermometer cards: one per thermometer',
  requirement: 'cdhub-work-actions › Done saves one dated row, ticks, and the row leaves Waiting on you',
  area_link: { none: 'no page sends it (owner setup rows only)', owner: 'unowned' },
  check_type: 'cdhub-sop-records › an SOP with no linked check still records Checked today',
  check_field: { none: 'no page sends it (owner setup rows only)', owner: 'unowned' },
  check_value: { none: 'written only inside a check_log save with form answers', owner: 'covered by check_log' },
  dispense: 'cdhub-meds-save-path › a medicine dose is saved through the save script, not by rewriting the Drive file',
  med_course: 'cdhub-meds-course › Start a course: twice a day for 7 days saves one plan row, not doses',
  prescription: 'cdhub-meds-prescription › Add prescription saves one row with every field and then offers Take photo',
  diet: 'cdhub-diet › Save diet sends one new row from its date and the card line changes',
  feed_products: { none: 'the save script only (feeding design tables, 4 Dec 2026); the dog card sends it from the feeding page PR; switched off live', owner: 'feeding helper' },
  feeding_plans: { none: 'the save script only (feeding design tables, 4 Dec 2026); the dog card sends it from the feeding page PR; switched off live', owner: 'feeding helper' },
  feeding_plan_lines: { none: 'the save script only (feeding design tables, 4 Dec 2026); the dog card sends it from the feeding page PR; switched off live', owner: 'feeding helper' },
  score_scheme: { none: 'the save script only (S1, 4 Dec 2026); Breed Better > More > My system sends it from the set-up forms PR; switched off live', owner: 'feeding helper (Breed Better set-up)' },
  score_band: { none: 'the save script only (S1, 4 Dec 2026); Breed Better > More > My system sends it from the set-up forms PR; switched off live', owner: 'feeding helper (Breed Better set-up)' },
  score_criterion: { none: 'the save script only (S1, 4 Dec 2026); Breed Better > More > My system sends it from the set-up forms PR; switched off live', owner: 'feeding helper (Breed Better set-up)' },
  score_point: { none: 'the save script only (S1, 4 Dec 2026); Breed Better > More > My system sends it from the set-up forms PR; switched off live', owner: 'feeding helper (Breed Better set-up)' },
  field_visibility: { none: 'Who sees what editor sends it (Breed Better, 4 Dec 2026); switched off live', owner: 'feeding helper (Breed Better set-up)' },
  subject_status: { none: 'Breed Better Current status form sends it (4 Dec 2026); switched off live', owner: 'feeding helper (Breed Better)' },
  med_batch: 'cdhub-meds-stock › a dose from a batch past its use-by is refused; Batch received saves one row',
  check_log: 'staff-jobs › a dog scan shows that dog\'s jobs, groups them, and one tap saves as scanned',
  readings: 'cdhub-items-clickthrough › kennel, UK: a PAT with an outside reading',
  items: 'cdhub-items-clickthrough › add an item with room, start date and photo link',
  item_kinds: { none: 'no page sends it (owner setup rows only)', owner: 'unowned' },
  occupancy: 'cdhub-round › a saved move shows the dog in its new room',
  occupancy_out: 'cdhub-dog-card-room › a pup with no room has Place on its card',
  area_access: 'cdhub-round › a room sign opens the room: its dogs, the flap buttons',
  qr_tag: 'staff-setup-qr › thermometer cards: one per thermometer',   // the Print page saves a code for a card that has none
  code_vaults: 'code-vault-page › first use: the password is set twice',
  occupancy_check: 'staff-where-find › All the rest unmoved saves one occupancy_check',
  check_setting: 'cdhub-admin › Check settings saves times a day and feeding age bands as breeding rules',
  retention_setting: 'cdhub-admin › How long check records are kept: 7 years saves one retention_setting row',
  breeding_rule: 'job34-cdhub-views › saving a rule sends ONE breeding_rule row',
  person: { none: 'the hub button is hidden: config cdhub.enquiriesWrites is false', owner: 'owner (config switch)' },
  household: { none: 'the hub button is hidden: config cdhub.enquiriesWrites is false', owner: 'owner (config switch)' },
  household_member: { none: 'the hub button is hidden: config cdhub.enquiriesWrites is false', owner: 'owner (config switch)' },
  subject_owner: { none: 'the hub button is hidden: config cdhub.enquiriesWrites is false', owner: 'owner (config switch)' },
  sale: { none: 'the hub button is hidden: config cdhub.enquiriesWrites is false', owner: 'owner (config switch)' },
  fit_to_breed: { none: 'off until TABLE_ON_fit_to_breed is set; the Breed Better form that sends it (PR 911) adds its @live test', owner: 'owner (script switch)' },
  inspection: { none: 'off until TABLE_ON_inspection is set; the Compliance form that sends it follows in its own PR with an @live test', owner: 'owner (script switch)' },
  finding: { none: 'off until TABLE_ON_finding is set; the Compliance form that sends it follows in its own PR with an @live test', owner: 'owner (script switch)' },
  credential: { none: 'off until TABLE_ON_credential is set; the Compliance form that sends it follows in its own PR with an @live test', owner: 'owner (script switch)' },
  credential_version: { none: 'off until TABLE_ON_credential_version is set; the Compliance form that sends it follows in its own PR with an @live test', owner: 'owner (script switch)' },
  duty_assignment: { none: 'off until TABLE_ON_duty_assignment is set; the hub Rota page that sends it follows in its own PR with an @live test', owner: 'owner (script switch)' },
  leave: { none: 'off until TABLE_ON_leave is set; the hub Rota page and staff My shift that send it follow in their own PRs with an @live test', owner: 'owner (script switch)' }
};

// Actions on a table save (Sink.gs) and the dog-card, file, link, visit and score actions (Web.gs doPost). "read" is not a save.
const actions = {
  add: 'staff-jobs › a dog scan shows that dog\'s jobs, groups them, and one tap saves as scanned',
  add_site: 'cdhub-job-calendar › Compliance opens with a calendar per daily job',
  add_session: 'cdhub-dog-card-1112 › Round present saves a check_log row',
  add_many: 'cdhub-never-lose › temps never wait for Present rows: a kept temperature reading goes in its own lane',
  correct: { none: 'no page sends it; corrections are sent as a corrects_id field (see the save audit, Present correction)', owner: 'unowned' },
  weighing: 'cdhub-dog-card-add-in-place › no weight: Add weight opens inside the card',
  vaccination: 'cdhub-dog-card-1112 › Add vaccination sends one row',
  vaccination_void: 'cdhub-dog-card-1112 › Add vaccination sends one row',
  vaccination_delete: 'cdhub-dog-card-1112 › Add vaccination sends one row',
  dog_details: 'cdhub-dog-card-1112 › header: one sex mark',
  subject_video: 'cdhub-dog-videos › Add video:',
  dog_photo: 'cdhub-dog-photos › a successful upload sends the picture for that dog',
  file_add: 'cdhub-dog-gallery-edit › gallery: × and ✎ sit on each photo',
  file_add_link: 'cdhub-photo-one-call › a 1.5.93 script: the photo is kept and linked with one file_add_link',
  link_add: 'cdhub-gallery-remove-inplace › make main still sets the card photo',
  link_end: 'cdhub-gallery-remove-inplace › remove one photo in place',
  code_check: 'code-vault-page › add an existing code: checked by the script first',
  delegation_give: 'cdhub-visits › let someone give visits',
  delegation_end: 'cdhub-visits › only live give_visit rows list',
  grant_give: 'cdhub-visits › Give a visit by card, now for X hours',
  grant_end: 'cdhub-visits › End now needs a reason, sends grant_end',
  grant_type_save: 'cdhub-visits › no types yet: a suggestion fills the form; Save sends a dated row',
  grant_extend: 'cdhub-visits › Extend needs a reason and a later end, sends grant_extend',
  score_save: 'bb-save-score-switch › Save score can be pressed once saving scores is switched on',   // switched off live (TABLE_ON_score_assessment) until the owner says go; the button waits for it
  card_add: { none: 'no page sends it', owner: 'unowned' },
  subject_create: 'cdhub-litter-add-pup › Add pup on a litter card',
  subject_link: { none: 'no page sends it', owner: 'unowned' },
  subject_link_end: { none: 'no page sends it', owner: 'unowned' },
  record_edit: { none: 'no page sends it; switched off live (RECORD_EDIT_ON)', owner: 'owner (switch)' },
  record_archive: { none: 'no page sends it; switched off live (RECORD_EDIT_ON)', owner: 'owner (switch)' },
  record_delete: { none: 'no page sends it; switched off live (RECORD_EDIT_ON)', owner: 'owner (switch)' },
  grant_open: { none: 'sent by the inspector visit page, which only reads in this repo', owner: 'unowned' },
  grant_review: { none: 'sent by the inspector visit page, which only reads in this repo', owner: 'unowned' },
  grant_record: { none: 'sent by the inspector visit page, which only reads in this repo', owner: 'unowned' },
  inspect_photo: { none: 'a read, not a save: the inspector page asks for an approved kept photo (photo gates, 30 Nov 2026)', owner: 'CLOUD EXPORTS' }
};

// Saves that are one kind of check_log row but are their own job for the person tapping (the owner's list, 29 Nov 2026).
const checks = {
  medicine: 'staff-jobs › Medicine given on a dog scan asks for the medicine and dose',
  room_clean: 'staff-clean-feed › a room scan: Done on Room clean saves one check_log row',
  feeding: 'staff-clean-feed › a dog scan: Done on Feeding saves one check_log row'
};

module.exports = { tables, actions, checks };
