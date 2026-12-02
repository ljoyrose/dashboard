# Owner device: typing a staff code on the saving card did nothing visible, and kept the code

- Date: 2 Dec 2026
- Where: CD Hub, The round, "Saving on this device" card, on a device whose Google saves were accepted as the owner's.
- What happened: the owner typed a staff code and pressed "Use these" to see the staff view. Nothing showed. The code was
  written to the device (`cdhub.sink.code` and the tab's session copy) although an owner device never uses it (PR 1065).
- Fix: on such a device the card shows one plain line instead of the code box; "Use these" keeps only the save address;
  a code already kept can be forgotten with "Forget the staff code here", which leaves saving on.
- Test: "owner device: the saving card shows no staff code box, says why, keeps no code from Use these, and can forget a
  kept one @regression" in `tests/mocked/cdhub-staff-code-save.spec.js`. It fails on main (no line; the code box shows).
