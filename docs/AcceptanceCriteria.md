# TripBook — Acceptance Criteria and Test Plan

Companion to [Spec.md](Spec.md). Every Spec item (G1–G11, D1–D7, P1–P4, 1–109) has one block below, in Spec order. Each criterion has its own ID (`25.2` = item 25, criterion 2), so review comments can point at exactly one line.

The test pack is in `tests/` and runs with `npm test` (section C). Statuses below reflect the latest run.

## A. How the tests work

- **A1. Tooling, all free:** Node's own test runner (part of Node 24, already installed) plus one free open-source package, **jsdom**, which imitates a browser page. Chosen over Vitest because it needs one package instead of several, and so has the least upkeep.
- **A2. Server tests (U):** `Code.gs` is loaded into Node together with small stand-ins ("fakes") for the Google services it uses:
  - **A2.1** storage → an in-memory store with Google's real size limits, so "storage full" can be tested;
  - **A2.2** locking → a fake that can simulate two people saving at the same moment;
  - **A2.3** internet → canned European Central Bank rates by date, or a simulated outage;
  - **A2.4** `Utilities` and `SpreadsheetApp` → fakes that give fixed IDs and record what would have been created in a sheet.

  A test calls the same server operations the screens call (create a trip, add an expense, get the report) and checks the result.
- **A3. Screen tests (C):** each screen's code is taken from its HTML file and run inside a jsdom page. Its calls to the server go straight into the server harness from A2, so one test can "fill in the form and tap Save" and then check both what the screen shows and what was stored. Google Maps is replaced by a fake that records pins, routes and map moves.
- **A4. Fixed conditions:** each test fixes the date, time zone and rates, so results never depend on today's date or on the network.
- **A5. Running:** `npm test` on the PC. It takes a few seconds and needs no Google account, no deploy and no internet. Tests live in a `tests/` folder that is excluded from `clasp push`, so nothing reaches the live app.
- **A6. Limits:** the tests prove logic and data. They can't prove that the app feels native, that real Google Maps looks right, or that real phones meet P1–P4. Those are **M** checks, done by hand on the three platforms.

## B. Legend

- **B1. Test levels**
  - **U** server unit test (A2)
  - **C** screen test (A3)
  - **M** manual check on desktop, Android and iPhone
- **B2. Status**
  - **built**: the app already does this; the test should pass today.
  - **partial**: some of it exists; the test fails until the rest is built.
  - **new**: not built; the test is written as "to do" and fails until the feature exists.
  - **verify**: probably built, but not yet confirmed in the code; the status is settled when the test is written.
- **B3. Standard test trip** used in the examples, unless a criterion says otherwise:
  - "Austria 2025", country Austria, currency EUR, Sun 2025-03-09 to Sat 2025-03-15: 7 trip days, 6 nights (D5), conversion fee 1% (D3).
  - Rates in ILS per EUR: Fri 2025-03-07 = 3.90, Mon 2025-03-10 = 3.95, Tue 2025-03-11 = 4.00. There is no rate for weekends.

---

## Global Rules

### G1. Native feel
- G1.1 On each platform the app opens full-screen from a home-screen icon, with no browser bars.
- G1.2 Scrolling, taps and the on-screen keyboard behave like a native app: no zoom on tapping a field, and no page jump when the keyboard opens.
- Tests: M — platform checklist.
- Status: verify

### G2. Offline entry
- G2.1 With the network off, saving an expense or check-in succeeds, and it appears in its list marked "waiting to sync".
- G2.2 When the network returns, waiting entries are sent without the user doing anything, and the mark disappears.
- G2.3 Entries made offline survive closing and reopening the app before sync.
- G2.4 An expense made offline gets its rate looked up after sync (28).
- Tests: C — offline.save.queues, offline.reconnect.syncs, offline.reload.keepsQueue; M — airplane-mode check on both phones.
- Status: new

### G3. Date ranges
- G3.1 Every date-range field opens one calendar. The first tap sets the start and the second tap sets the end.
- G3.2 Tapping an end date earlier than the start swaps them, so the range is never backwards.
- G3.3 Applies to: trip dates (5, 12), lodging stay (35), the Tracker calendar filter (66) and the Planner calendar filter (91).
- Tests: C — dateRange.twoTaps.setsRange, dateRange.reverseTaps.swaps, one check per place in G3.3.
- Status: partial (trip dates only)

### G4. Navigation
- G4.1 Back returns to the page the user actually came from, for example Tracker → Planner → Back returns to the Tracker.
- G4.2 Every page except the trip list shows a home button that opens the trip list.
- G4.3 The phone's own back button behaves the same as the app's Back.
- Tests: C — nav.back.returnsToPrevious, nav.home.visibleExceptTripList, nav.home.opensTripList; M — hardware back on Android.
- Status: partial (back follows fixed rules; no home button)

### G5. Save feedback
- G5.1 Every successful save shows a short confirmation that disappears by itself.
- G5.2 Every failed save shows an error that says what failed, and stays visible long enough to read.
- Tests: C — feedback.save.ok, feedback.save.error, one per save action.
- Status: built

### G6. Shared data
- G6.1 A trip created by user A appears for user B on B's next load, with the same content.
- G6.2 Simultaneous edits follow D7.
- Tests: U — shared.twoClients.seeSameData.
- Status: built

### G7. My location on maps
- G7.1 Every map has a "my location" control. Tapping it centres and zooms the map on the device location.
- G7.2 The control is fully visible on a 320 × 568 screen and on a large desktop window (regression: Bug 8).
- G7.3 If location is denied, the app says so instead of doing nothing.
- Tests: C — map.myLocation.centres (with the fake map), map.myLocation.denied; M — small-screen check.
- Status: built

### G8. Maps look and feel like Google Maps
- G8.1 Maps use Google's standard style, with place names and points of interest shown.
- G8.2 Panning, pinch zoom and one-finger moves work as in Google Maps.
- G8.3 If the map fails to load, an error and a Retry button appear, and Retry loads it.
- Tests: C — map.loadFail.showsRetry, map.retry.reloads; M — look and gestures.
- Status: built

### G9. Touch targets
- G9.1 Every button, link and control measures at least 44 × 44 px.
- Tests: C — ui.touchTargets.min44 (scans each screen's controls; jsdom can't lay out pages, so it checks the set sizes); M — spot check on phone.
- Status: partial (delete pop-up and duplicate warning buttons are smaller)

### G10. One consistent design
- G10.1 Every delete asks for confirmation in the same kind of dialog, with the same button words.
- G10.2 The same action uses the same words and icon on every screen (Add, Edit, Delete, Save, Cancel).
- G10.3 The Tracker and Planner calendars offer the same views.
- G10.4 Every map frames its view the same way: it fits all its pins with the same margin and zooms in no closer than street level. With no located pins, it opens on all of the trip's countries (72, 95).
- G10.5 Pins show their place type's icon and colour on every map, matching the type lists (99). The Tracker and summary maps also show the visit number (69).
- G10.6 Tapping a pin opens the same kind of details panel on every map, with the same actions where they apply: Edit, open in Google Maps, and Waze on phones (71, 93).
- G10.7 The "my location" control (G7) looks the same, sits in the same place and zooms to the same level on every map, the place picker included. In the picker it also moves the pin (59).
- Tests: C — ui.confirmDialog.sameEverywhere, ui.actionLabels.consistent, map.frame.sameEverywhere, map.pins.typeIconEverywhere, map.details.sameEverywhere, map.myLocation.sameEverywhere, map.myLocation.sameZoom (with the fake map); M — visual review.
- Status: partial (see Spec Further Notes; the maps part, G10.4–G10.7, is built)


### G11. Progress for long operations
- G11.1 Importing a trip shows a progress bar from the moment it starts until the trip appears.
- G11.2 The bar says what is happening, for example "Fetching exchange rates…", and moves forward when the steps are known.
- G11.3 When the operation fails, the bar disappears and the error shows (G5). It never stays on screen after the operation ends.
- G11.4 While the bar shows, the button that started the operation can't be pressed again.
- G11.5 An operation that finishes within about one second shows no bar.
- G11.6 Applies to: first load (P4), generating the report (44–50) and the trip summary (101–106), trip import (15), re-rate (22), place import (81), repairing place links (62), export to Sheets (75), summary export (107), backup (108) and restore (109).
- Tests: C — progress.shownDuringImport, progress.label, progress.hiddenOnError, progress.buttonDisabled, progress.noneWhenQuick, one check per operation in G11.6 (with a slowed-down fake server); M — look on phone.
- Status: partial (only the first load has a progress bar)

---

## Definitions

### D1. Dates and times
- D1.1 A check-in made at 23:30 local time on 2025-03-10 is listed under 2025-03-10.
- D1.2 Opening the same trip with the device set to another time zone still shows 2025-03-10 23:30.
- D1.3 A check-in saved by an older version in world time (2025-03-10 22:30 UTC) on the Austria trip becomes 2025-03-10 23:30, once. With an unknown country the app's own time zone (Israel) is used; with several countries, the first one.
- Tests: U — dates.storedAsLocal, dates.migrateLegacy; C — dates.storedAsLocal, dates.otherTimezone.unchanged.
- Status: built (fixed: times are saved as local time, and older ones are converted)

### D2. Exchange rate for a date
- D2.1 Mon 2025-03-10 → 3.95 (the rate for that date).
- D2.2 Sat 2025-03-08 or Sun 2025-03-09 → 3.90 (Friday's rate).
- D2.3 A future date → the most recent published rate.
- D2.4 Nowhere does the app label a converted value as an "estimate".
- Tests: U — rate.exactDate, rate.weekendUsesPrior, rate.futureUsesLatest; C — ui.noEstimateLabel.
- Status: built (D2.4 verify)

### D3. Conversion fee
- D3.1 100 EUR on 2025-03-10 at 1% → 100 × 3.95 × 1.01 = 398.95 ILS.
- D3.2 100 ILS → 100 ILS; no fee is added.
- D3.3 A shekel amount typed by hand (26) → kept exactly; no fee is added.
- D3.4 A new trip defaults to 1%.
- Tests: U — fee.addedToForeign, fee.notOnIls, fee.notOnManual, fee.default1pct.
- Status: new

### D4. Report totals in dollars and euros
- D4.1 Each expense is converted to USD and EUR with its own date's rate, fee included, and the results are added up.
- D4.2 Two expenses of 100 EUR, on 2025-03-10 and 2025-03-11, at 1% fee → EUR total 202.00 (the fee is included), USD total from each date's USD rate.
- Tests: U — report.usdEur.perExpenseDate, report.table.totalsMatch.
- Status: partial (per-date conversion built; the fee is new)

### D5. Trip days and nights
- D5.1 The standard trip has 7 days and 6 nights.
- D5.2 700 ILS of meals → 100 ILS per day. 1,200 ILS of lodging → 200 ILS per night.
- D5.3 A flight booked on 2025-01-15 counts in the trip total.
- D5.4 A one-day trip (start = end) has 1 day and 0 nights; the Lodging average shows "–" and never divides by zero.
- Tests: U — days.inclusive, nights.daysMinusOne, avg.lodgingPerNight, totals.includePreTrip, nights.zeroSafe.
- Status: partial (per-night average is new)

### D6. A day's hotel
- D6.1 Two hotel check-ins on 2025-03-10, at 15:00 (A) and 21:00 (B) → that day's hotel is B.
- D6.2 No hotel check-in on 2025-03-11 → the hotel is still B.
- D6.3 The user overrides 2025-03-10 to A → A is used for that day in the calendar, the route start (70) and the driving estimate (105).
- D6.4 The override offers only hotels checked in that day.
- D6.5 On the day with a flight-out check-in, no hotel carries over.
- D6.6 Days after the last check-in get no carried-over hotel.
- Tests: C — dayHotel.latestWins, dayHotel.carriesOver, dayHotel.override, dayHotel.overrideChoicesSameDay (the day's hotel is worked out on the screen, so these are screen tests).
- Status: partial (D6.1, D6.2, D6.5 and D6.6 built; the override is new)

### D7. Simultaneous edits
- D7.1 A and B edit the same expense; B saves last → B's version is kept, and A is told their change was replaced.
- D7.2 A deletes while B edits → the item stays deleted, and B is told.
- D7.3 Two people adding different expenses at the same moment → both are kept (no lost writes).
- D7.4 The same rules apply to entries synced after being offline (G2).
- Tests: U — concurrency.lastSaveWins, concurrency.deleteBeatsEdit, concurrency.parallelAddsKept; C — concurrency.loserNotified.
- Status: partial (D7.3 built with locking; notices are new)

---

## Performance Targets

All are **M**: timed by hand (or with the browser's timing tools) on a mid-range Android phone and an iPhone over mobile data. Each result is recorded with the change.

### P1. Switching screens
- P1.1 With a trip loaded, switching Expenses ↔ Plan ↔ Track takes 0.3 s or less, 10 times in a row.
- P1.2 Switching makes no server call (C check: no server call is recorded during the switch).
- Tests: C — perf.switch.noServerCall; M — timing.
- Status: verify

### P2. Saving entries
- P2.1 After tapping Save, the entry appears in its list within 0.3 s.
- P2.2 If the server then fails, the entry is marked failed and an error shows (G5); it never silently disappears.
- Tests: C — perf.save.showsBeforeServer, perf.save.failureVisible; M — timing.
- Status: new

### P3. Maps
- P3.1 First map of the session usable within 1 s; later maps within 0.3 s.
- P3.2 Panning and zooming a trip with 100 pins shows no visible stutter.
- Tests: M — timing and a 100-pin test trip.
- Status: verify

### P4. First load
- P4.1 The trip list appears within 3 s of opening the app link.
- Tests: M — timing.
- Status: verify (likely fails today)

---

## User Stories

### Access and sharing

### 1. Open from one shared link
- 1.1 Opening the deployed link in a fresh browser shows the app, with nothing to install.
- Tests: M — fresh browser on each platform.
- Status: built

### 2. Loading indicator
- 2.1 Until the trips arrive, a loading indicator is shown and the trip list is hidden.
- 2.2 The indicator goes away when the trips arrive, and also when loading fails, where it is replaced by an error.
- Tests: C — load.showsIndicator, load.hidesOnSuccess, load.hidesOnError.
- Status: built

### 3. Storage full
- 3.1 When storage rejects a save because of its size limit, the user sees "Trip storage is full…" with advice on freeing space.
- 3.2 Existing data is left unchanged after the failed save.
- Tests: U — storage.full.friendlyError, storage.full.noPartialWrite.
- Status: built

### 4. Offline sync problems
- 4.1 An offline entry the server rejects stays in the queue, marked failed, with the reason shown.
- 4.2 An offline entry that lost to someone else's change (D7) tells the user.
- 4.3 A failed entry can be retried or discarded, and is only removed after one of those.
- Tests: C — offline.reject.keepsEntry, offline.conflict.notifies, offline.failed.retryOrDiscard.
- Status: new

### Trips

### 5. Create a trip
- 5.1 Creating "Austria 2025" with Austria, the standard dates and the default fee stores all fields, with fee = 1%.
- 5.2 Several countries can be chosen, for example Austria and Czechia.
- 5.3 A trip without a title is refused, with a message.
- 5.4 A fee typed as 2.5 is stored as 2.5%.
- Tests: U — trip.create.storesFields, trip.create.multiCountry, trip.create.feeStored; C — trip.create.requiresTitle.
- Status: partial (the fee is new)

### 6. Suggest currency
- 6.1 First country Austria → EUR is suggested. Czechia → CZK. Japan → JPY.
- 6.2 An unknown country → no suggestion, and the currency stays editable.
- 6.3 The user can change the suggested currency before saving.
- Tests: C — currency.suggest.fromFirstCountry, currency.suggest.unknown, currency.suggest.overridable.
- Status: built (fixed: the new-trip form now has a currency choice; an unknown country suggests none)

### 7. Country suggestions
- 7.1 Typing "aus" offers Austria and Australia.
- 7.2 Upper and lower case don't matter.
- Tests: C — country.suggest.prefix, country.suggest.caseInsensitive.
- Status: built

### 8. Trip list
- 8.1 Each trip card shows its countries, currency, date range and number of days (7 for the standard trip).
- 8.2 A trip without dates shows no day count instead of a wrong one.
- Tests: C — tripList.cardFields, tripList.noDates.
- Status: built

### 9. Reorder trips
- 9.1 Moving trip C above A, in the order A, B, C → stored order is C, A, B.
- 9.2 A second device loading trips gets C, A, B.
- 9.3 Reordering works with touch and with a mouse.
- Tests: U — trip.order.saved; C — trip.reorder.touch, trip.reorder.mouse.
- Status: built

### 10. Failed reorder
- 10.1 When saving a new order fails, the list returns to its previous order and an error shows.
- Tests: C — trip.reorder.failRestores.
- Status: built

### 11. No accidental reordering
- 11.1 A vertical swipe that scrolls the list leaves the order unchanged, and no save is sent.
- 11.2 A short tap on a trip opens it without reordering.
- Tests: C — trip.reorder.scrollIgnored, trip.reorder.tapOpens.
- Status: built

### 12. Edit a trip
- 12.1 Changing the title from the trip list shows the new title at once (regression: Bug 10).
- 12.2 Changing the fee from 1% to 2% recalculates every foreign expense, for example 100 EUR on 2025-03-10 → 402.90 ILS, and leaves ILS and hand-typed amounts unchanged.
- 12.3 Shortening the end date to 2025-03-13 keeps the plan for 03-14 and 03-15, and marks those days "outside the trip".
- 12.4 The default area can be changed (13).
- Tests: U — trip.update.fields, trip.update.feeRecalc, trip.update.shrinkKeepsPlan; C — trip.update.titleImmediate, trip.update.outsideFlag.
- Status: partial (12.2 and 12.3 are new)

### 13. Default area
- 13.1 A trip set to open in Planner opens in Planner; the same holds for Expenses, Tracker and Report.
- 13.2 A trip with no setting opens in Expenses.
- Tests: C — trip.open.defaultArea (one case per area), trip.open.fallback.
- Status: built

### 14. Delete a trip
- 14.1 Delete asks for confirmation; Cancel keeps everything.
- 14.2 After confirming, the trip and all its expenses, check-ins, day notes and plan are gone from storage.
- 14.3 Other trips are untouched.
- Tests: U — trip.delete.cascade, trip.delete.othersIntact; C — trip.delete.confirm.
- Status: built

### Importing past trips

### 15. Import a trip
- 15.1 A valid JSON file and the same JSON pasted as text both create the trip.
- 15.2 Importing "Austria 2025" when it already exists creates "Austria 2025 (2)". A third import creates "(3)".
- 15.3 Invalid JSON shows an error, and nothing is created.
- Tests: U — import.file, import.pasted, import.duplicateTitleSuffix, import.invalidRejected.
- Status: partial (15.2 is new)

### 16. Import preview
- 16.1 Before anything is saved, the preview shows the title, countries, dates, the number of expenses to import and to skip, and the currencies found.
- 16.2 Cancelling the preview creates nothing.
- Tests: C — import.preview.counts, import.preview.cancel.
- Status: built

### 17. Skip bad rows
- 17.1 Of 10 rows, one with no date and one with no amount → 8 imported, 2 skipped, and the preview says 2.
- Tests: U — import.skipsIncompleteRows; C — import.preview.skippedCount.
- Status: built

### 18. Unknown categories
- 18.1 A row with the category "Spa" (unknown) imports as Other, and the import succeeds.
- 18.2 A category the user added (33), for example "Spa", imports as itself.
- Tests: U — import.unknownCategoryOther, import.customCategoryKept.
- Status: built

### 19. Import uses dated rates
- 19.1 100 EUR dated 2025-03-10 → 3.95 is used. A flight dated 2025-01-15, before the trip → the rate for 2025-01-15 is used.
- Tests: U — import.rate.perExpenseDate, import.rate.preTrip.
- Status: built

### 20. Keep original amounts
- 20.1 After import, every expense still holds its original amount and currency next to the shekel value.
- Tests: U — import.keepsOriginal.
- Status: built

### 21. AI conversion help
- 21.1 The import screen shows the instructions and a ready prompt that covers Hebrew category names.
- 21.2 The prompt's category list matches the app's current categories.
- Tests: C — import.prompt.present, import.prompt.categoriesMatch.
- Status: built

### 22. Re-rate a trip
- 22.1 Re-rating gives each foreign expense its own date's rate (and the fee, D3), and reports "N expenses updated".
- 22.2 Shekel expenses and hand-typed shekel amounts (26) are never changed.
- 22.3 An expense whose rate is unavailable is left unchanged and counted separately.
- Tests: U — rerate.updatesForeign, rerate.skipsIls, rerate.skipsManual, rerate.unavailableLeftAlone.
- Status: built (22.2 fixed: re-rating no longer overwrites hand-typed amounts)

### Expenses

### 23. Add an expense
- 23.1 An expense with date, description, category, amount and currency is saved with all of them.
- 23.2 After adding a Meals expense, the next new expense on that trip and device starts on Meals.
- 23.3 The first expense ever on a device starts on the first category.
- 23.4 When the form opens, the amount field has focus, with a number keypad on phones.
- Tests: U — expense.add.storesFields; C — expense.form.lastCategory, expense.form.firstCategoryDefault, expense.form.amountFocused.
- Status: partial (23.2 and 23.4 are new)

### 24. Live shekel estimate
- 24.1 Typing 100 with EUR selected shows ≈ 398.95 ILS at once, without waiting for the server.
- 24.2 The estimate updates on every keystroke and on every currency change.
- Tests: C — expense.estimate.instant, expense.estimate.updates.
- Status: built

### 25. Save with rate and fee
- 25.1 100 EUR on 2025-03-10 → saved 398.95 ILS (rate 3.95, fee 1%).
- 25.2 100 ILS → saved 100 ILS.
- 25.3 Dated Sat 2025-03-08 → Friday's 3.90 is used (D2).
- Tests: U — expense.save.rateAndFee, expense.save.ils, expense.save.weekendRate.
- Status: partial (the fee is new)

### 26. Hand-typed shekel amount
- 26.1 Typing 410 ILS by hand for 100 EUR saves 410, whatever the rate.
- 26.2 Later changes to the rate, the fee or a re-rate leave 410 unchanged, and so does editing the expense's other fields.
- Tests: U — expense.manualIls.kept, expense.manualIls.survivesRerate; C — expense.manualIls.entry, expense.manualIls.survivesEdit.
- Status: partial (re-rate and edit fixed; with the fee is new)

### 27. Rate source shown
- 27.1 The label next to the shekel value shows the right source in each case: live, cached (service down), today's rate (future date), manual, same currency, unavailable.
- Tests: C — expense.rateBadge (one case per source).
- Status: built

### 28. Rate service down
- 28.1 With the rate service failing, the last stored rate is used even if it is several days old: 03-10's 3.95 for an expense on 03-14, and 27 shows "cached" with the rate's date.
- 28.4 A rate published after the expense's date is never used for it: with only 03-11's rate stored, an expense on 03-07 gets no rate.
- 28.5 Looking up an older date never replaces the newest stored rate.
- 28.2 With no stored rate at all, the expense saves as "unavailable" and the user can type the shekel amount.
- 28.3 An expense added offline gets its rate after sync (G2).
- Tests: U — rate.outage.usesLastPublished, rate.outage.noLaterRate, rate.outage.keepsNewest, rate.outage.noCache; C — expense.save.outage, expense.save.noRate, offline.expense.ratedAfterSync.
- Status: partial (28.3 is new)

### 29. Shekel expenses
- 29.1 An expense in ILS is stored as is, with rate 1 and no lookup.
- Tests: U — expense.ils.noLookup.
- Status: built

### 30. Currency choice
- 30.1 The currency list offers all 39 currencies in the code's list.
- Tests: C — expense.currencies.listed.
- Status: built

### 31. Shekel value in step
- 31.1 Type 100 in EUR, then switch to ILS before a slow EUR lookup returns → the saved value is 100 ILS (regression: Bug 1).
- 31.2 Changing the amount after a lookup updates the shekel value.
- Tests: C — expense.rate.staleIgnored, expense.rate.followsAmount.
- Status: built

### 32. Built-in categories
- 32.1 All 13 built-in categories are offered, each with its own icon and colour.
- Tests: C — categories.builtIn.all13.
- Status: built

### 33. Custom categories
- 33.1 Adding "Spa" makes it selectable on every trip.
- 33.2 Removing "Spa" while 3 expenses use it moves those 3 to Other. Nothing else changes.
- Tests: U — category.custom.add, category.custom.removeMovesToOther.
- Status: partial (33.2 is new)

### 34. New built-ins in old data
- 34.1 Settings saved before Phone existed still show Phone in the list (regression: Bug 9).
- Tests: U — categories.oldSettings.includeNewBuiltIns.
- Status: built

### 35. Lodging details
- 35.1 A lodging expense stores its check-in and check-out dates and "breakfast included".
- 35.2 Those fields are offered only for Lodging.
- Tests: U — lodging.storesStayAndBreakfast; C — lodging.fields.onlyForLodging.
- Status: built

### 36. Free-cancellation deadline
- 36.1 A deadline of 2025-03-05 viewed on 2025-03-01 shows "4 days left".
- 36.2 On and after the deadline, no countdown shows.
- Tests: C — lodging.cancel.countdown, lodging.cancel.afterDeadline.
- Status: built

### 37. Meal type and litres
- 37.1 Meals store a meal type; Petrol stores litres; other categories show neither field.
- Tests: U — expense.extraFields; C — expense.extraFields.visibility.
- Status: built

### 38. Notes
- 38.1 A note such as "Booking ABC123" is saved and shown on the expense.
- Tests: U — expense.note.saved.
- Status: built

### 39. Expense list
- 39.1 Expenses are grouped by date, newest date first.
- 39.2 Each row shows the original amount and currency and the shekel value.
- Tests: C — expenseList.groupedNewestFirst, expenseList.rowAmounts.
- Status: built

### 40. List header
- 40.1 Above the list: the total in shekels, the number of expenses and the trip dates.
- Tests: C — expenseList.header.
- Status: built

### 41. Category filter
- 41.1 Choosing Meals shows only Meals expenses; clearing the filter shows all.
- 41.2 On a 320 px wide screen every filter can still be reached.
- Tests: C — expenseList.filter, expenseList.filter.narrowScreen; M — phone check.
- Status: built

### 42. Edit and delete an expense
- 42.1 Tapping an expense opens it for editing with all its fields filled in.
- 42.2 Delete asks for confirmation first; after confirming, the expense is gone.
- Tests: U — expense.update, expense.delete; C — expense.tapEdits, expense.delete.confirm.
- Status: built

### 43. Pre-trip bookings
- 43.1 A flight dated 2025-01-15 is listed under 2025-01-15, not under a trip day.
- Tests: C — expenseList.preTripDate.
- Status: built

### Report

### 44. Totals in three currencies
- 44.1 The report shows the trip total in ILS, USD and EUR, calculated as D4.
- Tests: U — report.totals, report.usdEur.perExpenseDate.
- Status: built (fixed: USD and EUR now use each expense's own date)

### 45. Average per day
- 45.1 A total of 7,000 ILS on the standard trip → 1,000 ILS per day; the USD and EUR averages are worked out the same way.
- Tests: U — report.avgPerDay.
- Status: built

### 46. Pie chart
- 46.1 The chart has one slice per category that has spending, largest first.
- Tests: C — report.chart.slicesSorted (checks the data handed to the chart); M — look.
- Status: built

### 47. Chart currency
- 47.1 Switching the chart to EUR or to the trip's local currency converts every slice value.
- Tests: C — report.chart.currencySwitch.
- Status: built

### 48. Category rows
- 48.1 Each category shows its total, its share (shares add up to 100%) and its average per day.
- 48.2 Lodging shows its average per night (D5).
- Tests: U — report.category.shareAndAvg, report.lodging.perNight.
- Status: partial (48.2 is new)

### 49. Category table and hotel list
- 49.1 The table shows the count and the total in each currency per category, plus an overall total row equal to 44.
- 49.2 The hotel list shows each Lodging expense that has stay dates, with price per night in the chart's currency. Lodging without dates is left out.
- Tests: U — report.table.totalsMatch; C — report.hotelList.perNight, report.hotelList.skipsNoDates.
- Status: built

### 50. Rate source note
- 50.1 The report states the date and source of the rates it used.
- Tests: C — report.rateNote.
- Status: built

### Tracker: recording check-ins

### 51. Check in
- 51.1 A check-in is saved with its name, date, time and type.
- 51.2 A check-in made offline is queued (G2).
- Tests: U — checkin.add.storesFields; C — checkin.offline.queues.
- Status: partial (offline is new)

### 52. Automatic location
- 52.1 Opening a new check-in asks the device for its location and fills it in, showing "location found".
- 52.2 When location is denied or times out, the form says so and can still be saved without a location.
- Tests: C — checkin.gps.filled, checkin.gps.denied (fake geolocation).
- Status: built

### 53. Nearby suggestions
- 53.1 With a location found and nothing typed, the nearest places are offered; picking one fills the form in one tap.
- Tests: C — checkin.nearby.offered, checkin.nearby.oneTap (fake Places).
- Status: built

### 54. Name suggestions
- 54.1 Typing asks for places near the device or, without a location, near the trip country.
- 54.2 The search isn't limited to the trip country: typing "Ben Gurion" on the Austria trip still finds Ben Gurion Airport.
- Tests: C — checkin.search.biasNearDevice, checkin.search.biasTripCountry, checkin.search.notRestricted.
- Status: built

### 55. Fill from a suggestion
- 55.1 Picking a hotel suggestion fills its location and sets the type to Hotel; a museum sets Museum.
- Tests: C — checkin.suggestion.fillsLocationAndType.
- Status: built

### 56. Searchable types
- 56.1 Typing "gas", "fuel", "petrol" or the misspelling "fule" finds Fuel Station.
- 56.2 A misspelling that isn't in the type's word list, for example "musem", still finds Museum.
- Tests: C — types.search.synonyms, types.search.listedMisspelling, types.search.anyMisspelling.
- Status: partial (56.2: today only misspellings listed in the code are found)

### 57. Place by hand
- 57.1 Dropping the pin on the map and confirming stores that location on the check-in.
- 57.2 The confirm button stays disabled until a pin is placed.
- Tests: C — picker.pinSetsLocation, picker.confirmDisabledUntilPin.
- Status: built

### 58. Picker opening view
- 58.1 A check-in with a location → the picker opens there. Without one → on the trip country. With no country → a world view.
- Tests: C — picker.openAt (three cases).
- Status: built

### 59. My location moves the pin
- 59.1 In the picker, tapping "my location" centres the map and moves the pin to the device location.
- Tests: C — picker.myLocation.movesPin.
- Status: built

### 60. Edit and delete a check-in
- 60.1 Tapping a check-in opens it for editing; delete asks for confirmation first.
- Tests: U — checkin.update, checkin.delete; C — checkin.delete.confirm.
- Status: built

### 61. Keep a half-filled form
- 61.1 Typing a name, opening the Planner and coming back → the name is still there.
- 61.2 After saving, the form is empty again.
- Tests: C — checkin.form.survivesNav, checkin.form.clearsAfterSave.
- Status: built

### 62. Repair place links
- 62.1 A check-in with a broken place link and a same-name match within 200 m gets the new link.
- 62.2 With no close, same-name match, the check-in is left unchanged.
- 62.3 A report lists what was changed and what wasn't.
- Tests: U — repair.replacesCloseMatch, repair.keepsUnmatched; C — repair.report.
- Status: built

### Tracker: reviewing check-ins

### 63. List by day
- 63.1 Check-ins are grouped by day (D1), in time order within each day.
- 63.2 Each day heading shows the weekday in English and Hebrew, for example "Sun (יום א׳)".
- Tests: C — trackerList.byDayTimeOrder, trackerList.bilingualWeekday.
- Status: built

### 64. Check-in details and names
- 64.1 Each row shows its type, time and whether it has a location.
- 64.2 A place whose local and English names differ shows "Pravčická brána (Pravčická Archway)" in the list, calendar, map and exports.
- 64.3 This works for any place that has both names, not only the 7 in the code.
- Tests: C — trackerList.rowFields, names.localAndEnglish, names.anyPlace; U — export.names.localAndEnglish.
- Status: partial (64.3 is new)

### 65. Weekly calendar
- 65.1 Weeks run Sunday to Saturday; each day lists its check-ins, with the day's hotel (D6) shown separately.
- Tests: C — trackerCal.weeksSunSat, trackerCal.hotelSeparate.
- Status: built

### 66. Calendar range
- 66.1 By default the range runs from the first to the last check-in.
- 66.2 Narrowing it to 03-10 to 03-12 shows only those days.
- Tests: C — trackerCal.defaultRange, trackerCal.narrow.
- Status: built (single calendar per G3 is partial)

### 67. Day descriptions
- 67.1 Adding "Vienna" to 2025-03-10 shows it on that day after a reload; clearing it removes it.
- Tests: U — calDesc.saveAndClear; C — trackerCal.dayDescription.
- Status: built

### 68. Google Maps links
- 68.1 A check-in and hotel name in the calendar link to Google Maps.
- 68.2 A check-in picked from a Google suggestion links to that exact place. A typed-in one links to a search by name.
- Tests: C — trackerCal.links.exactPlace, trackerCal.links.searchFallback.
- Status: built (fixed: hotel links now open the exact place too)

### Tracker: map

### 69. Route map
- 69.1 Located check-ins show as pins numbered 1, 2, 3… in visit order, joined by a line in that order.
- 69.2 Check-ins without a location are left out of the numbering and the line.
- 69.3 A hotel the route passes on two mornings has one pin with one number.
- Tests: C — trackerMap.numbering, trackerMap.skipsUnlocated (fake map).
- Status: built

### 70. Route starts at the hotel
- 70.1 Day 2's route begins at Day 1's hotel (D6), before Day 2's first check-in.
- 70.2 On a stay of two nights or more, every morning's route starts at that hotel (D6.2).
- Tests: C — route.order.startsAtPrevHotel, route.order.carriedHotel.
- Status: built (fixed: every morning of a stay starts at the hotel)

### 71. Pin details
- 71.1 Tapping a pin shows the check-in's details, the place photo when Google has one, and an Edit action.
- 71.2 With no photo, the details still show, without an empty box.
- Tests: C — trackerMap.popup.details, trackerMap.popup.noPhoto.
- Status: built

### 72. Map with no locations
- 72.1 A trip whose check-ins all lack a location still opens the map, centred on the trip country.
- Tests: C — trackerMap.emptyCentresCountry.
- Status: built

### Tracker: exporting

### 73. My Maps export
- 73.1 The exported file holds one folder, named after the trip, with every located check-in (regression: Bug 7).
- 73.2 The file text never contains characters that break the app's loading (regression: Bug 4).
- Tests: U — kml.singleFolder, kml.allLocatedIncluded, kml.safeText; M — import into Google My Maps.
- Status: built

### 74. My Maps icons
- 74.1 Each type has an icon that My Maps supports (regression: Bug 5), and hotels are purple (regression: Bug 6).
- Tests: U — kml.iconsSupported, kml.hotelPurple; M — view in My Maps.
- Status: built

### 75. Calendar export to Sheets
- 75.1 The new sheet holds day descriptions, check-ins, hotels, Google Maps links and the calendar's colours.
- 75.2 Days outside the chosen range are greyed out.
- 75.3 Each day's footer shows that day's hotel (D6), including one carried over from the night before.
- Tests: U — sheetExport.contents, sheetExport.outsideGrey, sheetExport.carriedHotel, sheetExport.sendsDayHotel (fake SpreadsheetApp); M — open the sheet.
- Status: built

### 76. Dates in the sheet
- 76.1 Date cells are real dates, not numbers such as 45726.
- Tests: U — sheetExport.datesAreDates.
- Status: built

### Planner: the Bank

### 77. Bank places and duplicates
- 77.1 A place is saved with its name, type, location and description.
- 77.2 Adding "Belvedere" within about 20 m of an existing "Belvedere" warns first; "Save anyway" saves it.
- 77.3 The same name 500 m away saves with no warning.
- Tests: U — plan.place.save; C — plan.dup.warns, plan.dup.saveAnyway, plan.dup.farNoWarn.
- Status: built

### 78. Descriptions
- 78.1 A Hebrew description displays right-to-left, an English one left-to-right.
- 78.2 A URL in a description becomes a clickable link.
- Tests: C — plan.desc.direction, plan.desc.linksClickable.
- Status: verify (links are built; right-to-left display not yet confirmed)

### 79. Same search as Tracker
- 79.1 The Planner's name suggestions and type search give the same results as the Tracker's for the same input.
- Tests: C — plan.search.sameAsTracker.
- Status: built

### 80. Add from the map
- 80.1 Picking an empty spot offers "add to Bank" with that location.
- 80.2 Picking a known place shows its name, photo, website and summary.
- 80.3 On a computer a right-click works even inside Apps Script's frame (regression: Bug 13).
- Tests: C — plan.mapAdd.emptySpot, plan.mapAdd.knownPlace; M — right-click and phone pick.
- Status: built

### 81. Import places
- 81.1 A JSON file and a Google My Maps export both show a preview, then add the places.
- 81.2 The ready prompt has a copy button that copies the whole prompt.
- Tests: U — plan.import.json, plan.import.myMaps; C — plan.import.preview, plan.import.copyPrompt.
- Status: built

### 82. Edit or remove a Bank place
- 82.1 Editing changes the place everywhere it is assigned.
- 82.2 Removing it warns first, then also removes it from every day it was assigned to.
- Tests: U — plan.place.update, plan.place.removeCascades; C — plan.place.removeWarns.
- Status: built

### 83. Priority places
- 83.1 A place marked as a priority is highlighted in the Bank and on its map pin; unmarking removes the highlight.
- Tests: U — plan.mark.saved; C — plan.mark.highlighted.
- Status: built

### 84. Place photos
- 84.1 A saved place with an available photo shows it. Without one, no empty box shows.
- Tests: C — plan.photo.shown, plan.photo.absent.
- Status: built

### Planner: days and calendar

### 85. Assign to days
- 85.1 Assigning a place to 03-10 and 03-12 shows it on both days.
- Tests: U — plan.assign.multiDay.
- Status: built

### 86. Add many places at once
- 86.1 Day 03-10 has A. Selecting B and C and adding them → the day has A, B, C (A is kept).
- 86.2 Adding A again doesn't duplicate it.
- Tests: U — plan.addMany.keepsExisting, plan.addMany.noDuplicates.
- Status: built

### 87. Planner calendar and list
- 87.1 The calendar covers the trip dates. Without trip dates, it covers the assigned dates.
- 87.2 Places and hotels show separately on each day.
- 87.3 The user can switch between grid and list; tapping a day highlights it, and in the list the view scrolls to it.
- Tests: C — planCal.range, planCal.hotelsSeparate, planCal.viewSwitch, planCal.focusScrolls.
- Status: built

### 88. Edit a day from the calendar
- 88.1 Places can be added to and removed from a day inside the calendar.
- 88.2 A place's actions (93) can be opened from the calendar.
- Tests: C — planCal.addRemove, planCal.placeActions.
- Status: built

### 89. Day items
- 89.1 From the day itself, one step adds a note, a drive, an activity or a Bank place.
- 89.2 Drives and activities can be edited and removed later.
- Tests: U — plan.day.note, plan.day.drives, plan.day.activities; C — plan.day.addMenu, plan.day.editItem.
- Status: built

### 90. Order a day's items
- 90.1 Moving an activity above a place stores the new order, which is the same after a reload.
- 90.2 Reordering works with touch on a phone and with a mouse.
- Tests: U — plan.day.orderSaved; C — plan.day.reorder.touch, plan.day.reorder.mouse.
- Status: partial (touch is probably broken)

### 91. Planner calendar range
- 91.1 Narrowing to 03-10 to 03-12 shows only those days, using the single calendar (G3).
- Tests: C — planCal.narrow.
- Status: partial (single calendar is new)

### Planner: map

### 92. Bank map
- 92.1 Every Bank place with a location has a pin showing its type icon. Places without a location have no pin.
- 92.2 Opening and redrawing the map, for example after adding or editing a place, never raises an error.
- Tests: C — planMap.pins, map.noErrors (fake map).
- Status: built (92.2 regression: redraws used to stop with the error "fitAll is not defined")

### 93. Pin actions
- 93.1 Tapping a pin shows its description and assigned days.
- 93.2 From there the user can assign it, edit it, mark it, remove it, open it in Google Maps, or navigate with Waze (Waze on phones only).
- 93.3 "Assign to day" works, and its button isn't cut off (regressions: Bugs 11 and 12).
- Tests: C — planMap.popup.contents, planMap.popup.actions, planMap.popup.assignWorks; M — look on phone.
- Status: built

### 94. Highlight a picked place
- 94.1 Picking a place in the Bank or the calendar highlights its pin and centres it in the visible part of the map.
- Tests: C — planMap.focus.highlightsAndCentres, planMap.focus.fromCalendar.
- Status: built

### 95. Empty planner map
- 95.1 With no located places, the map opens on the trip countries.
- Tests: C — planMap.emptyCentresCountries.
- Status: built

### 96. Move to a new place
- 96.1 After adding a place, the map moves to it.
- Tests: C — planMap.newPlaceFocused.
- Status: built

### 97. Details stay with the place
- 97.1 With a place's details open, panning or zooming keeps them next to their place.
- Tests: M — pan and zoom with the details open.
- Status: built

### 98. Actions stay open
- 98.1 On a phone, opening a place's actions and lifting the finger leaves them open, including on named Google places (regression: Bug 14).
- 98.2 They close only when the user dismisses them.
- Tests: C — planMap.menu.staysOpenAfterLift, planMap.menu.closesOnDismiss; M — phone check.
- Status: built

### Shared place types

### 99. Same types everywhere
- 99.1 The Tracker and Planner type lists are identical, with the same icons, names and colours.
- Tests: C — types.sameInTrackerAndPlanner.
- Status: built

### 100. Old type names
- 100.1 A check-in saved as "petrol", "groceries" or "hike" loads as Fuel Station, Supermarket or Nature Hike.
- Tests: U — types.migrateLegacy.
- Status: built

### Trip summary

### 101. Open a summary
- 101.1 Any trip, during or after it, has a Summary the user can open.
- Tests: C — summary.open.
- Status: new

### 102. Spending summary
- 102.1 It shows the total, the total per category and the average per day, matching the Report (44–50) exactly.
- Tests: U — summary.spending.matchesReport.
- Status: new

### 103. Hotels
- 103.1 Hotel A, 03-09 to 03-12 (3 nights), two Lodging expenses of 600 + 300 ILS → one row: 3 nights, 300 ILS per night, with breakfast yes or no.
- 103.2 Lodging expenses are matched to a hotel by name; differences in case or spaces are ignored.
- Tests: U — summary.hotels.perNight, summary.hotels.mergeByName.
- Status: new

### 104. Route map
- 104.1 The summary's map shows the same pins and route as the Tracker map (69, 70).
- Tests: C — summary.map.sameAsTracker.
- Status: new

### 105. Driving distance
- 105.1 Day with previous hotel → A → B; the fake map service says 12 km and 30 km → that day is 42 km.
- 105.2 Check-ins without a location are skipped.
- 105.3 A flight-out check-in followed by a flight-in check-in adds 0 km.
- 105.4 The trip total is the sum of the days.
- 105.5 Each leg is asked for only once and then remembered.
- Tests: U — drive.daySum, drive.skipsUnlocated, drive.flightNotCounted, drive.tripTotal, drive.legsCached.
- Status: new

### 106. Check-ins as calendar and list
- 106.1 The summary shows the same calendar and list as 63–68.
- Tests: C — summary.checkins.sameAsTracker.
- Status: new

### 107. Export the summary
- 107.1 The user can export everything, or only a chosen mix of spending, check-ins and map.
- 107.2 The user chooses PDF or Google Sheet each time.
- 107.3 In both formats the map is a picture with a Google Maps link, and the calendar follows 75.
- Tests: U — summary.export.partsSelected, summary.export.sheet; C — summary.export.choices; M — open the PDF and sheet.
- Status: new

### Backup

### 108. Back up
- 108.1 A backup file holds every trip and all its expenses, check-ins, day notes, plan, categories and settings.
- 108.2 Restoring that file into an empty app gives identical data.
- Tests: U — backup.complete, backup.roundTrip.
- Status: new

### 109. Restore
- 109.1 Restoring into an app that has data never deletes or changes existing items.
- 109.2 A restored trip whose title already exists gets " (2)", as in 15.
- 109.3 A damaged file is refused with an error, and nothing changes.
- Tests: U — restore.noOverwrite, restore.titleSuffix, restore.badFileRejected.
- Status: new

---

## C. Test run

- **C1. How to run:** `npm test` in the project folder. About 12 seconds, no internet and no Google account.
- **C2. Where the tests are:**
  - `tests/harness/server.js`: the fakes for Google storage, locking, rates and Sheets (A2).
  - `tests/harness/browser.js`: the real page in jsdom, with server calls going to the server fakes (A3).
  - `tests/server/`: server tests (U). `tests/browser/`: screen tests (C).
- **C3. Reading the result:** each test name starts with the criterion ID. A failing test is a gap. A "todo" test is a feature marked **new**, and starts passing once it is built.
- **C4. Level changes found while building the pack:** the shekel value and fee on a new expense (25), per-day and per-night averages (D5.2), the hotel list (49.2), a day's hotel (D6), the route order (70) and the My Maps export (64, 73, 74) are worked out on the screen, so they are tested as C, not U.
- **C5. Open gaps (failing tests):** none. The "todo" tests cover the features still marked **new**.
- **C6. Maps:** screen tests use a stand-in for Google Maps (`tests/harness/gmaps.js`). It records pins, route lines, details panels and framing, and lets a test tap a pin or the map. It can also fail to load, have a device location or none, and look like a phone. How the map looks, gestures and timing (G8, 97, P3) stay manual checks.

