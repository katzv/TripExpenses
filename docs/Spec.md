# TripBook — Capability Spec

Source: Requirements.md, plus capabilities shipped since it was last updated. This spec describes what the app must let people do. It deliberately leaves out how the app does it.

## Problem Statement

Families need a tool for planning and managing their trips. It should make it easy to schedule the trip day by day, track expenses and places visited along the way, and give a location-based and financial summary after the trip.

The tool must be free, need no installation, and let everyone in the family see and edit the same trips from their own devices.

## Solution

A web app, opened from a single shared link, where the whole family sees and edits the same set of trips. Each trip has three areas:

- **Planner**: collect candidate places in a **Bank**, assign them to trip days, add per-day notes, drives and activities, and see everything on a map.
- **Expenses**: record each expense in its original currency. The app converts it to shekels at the rate for the expense's date, and a **Report** summarises the trip by category in shekels, dollars and euros.
- **Tracker**: check in at places during the trip. Check-ins can be reviewed as a list, as a weekly calendar or on a map with the route drawn between them, and can be exported.

Old trips kept in spreadsheets can be brought in through a JSON import. The trip schedule can be exported to a Google Sheet, and the tracked route to a file that Google My Maps can open.

## How to read the requirements

Every requirement starts with one of two phrases:

- **User can**: a capability the app offers. The user decides whether and when to use it.
- **App must**: behaviour the app always performs on its own, without being asked.

All requirements have the same actor, a family member using the app.

## Global Rules

These apply to every screen and every capability below.

- **G1. Native feel:** App must work and feel like a native app on desktop, Android and iPhone.
- **G2. Offline entry:** User can add expenses and check-ins while offline. App must sync them automatically once the device is back online, and show which entries are still waiting to sync.
- **G3. Date ranges:** App must let the user pick every date range, wherever it appears, in a single calendar: tap the start date, then the end date.
- **G4. Navigation:** User can go back to the previous page from every page. App must show a home button on every page except the trip list, which returns to the trip list.
- **G5. Save feedback:** App must show a short confirmation or a clear error after every save.
- **G6. Shared data:** App must show everyone the same trips, and handle edits made at the same time by different people as set out in D7.
- **G7. My location on maps:** User can tap a "my location" control on every map to centre and zoom the map on the current location, for easy navigation and finding nearby places. App must keep that control visible on any screen size.
- **G8. Maps look and feel like Google Maps:** App must show every map with the colours, level of detail and place names of Google Maps. Moving around the map (panning, zooming, touch gestures) and looking up places on it must be as easy as in Google Maps. If a map fails to load, App must say so and offer a Retry button.
- **G9. Touch targets:** App must make every button, link and control at least 44 × 44 pixels to touch.
- **G10. One consistent design:** App must use the same look and behaviour for the same kind of element everywhere: buttons, forms, date pickers, lists, calendars, maps, place menus, confirmations, messages and icons. The same action (add, edit, delete, confirm, cancel) must look and work the same way, with the same words, on every screen.
- **G11. Progress for long operations:** any operation that can take more than about one second, such as the first load, generating the report or the trip summary, importing a trip or places, re-rating, exporting and backup or restore, must show a progress bar until it finishes. The bar says what is happening and shows how far along it is when that is known. It disappears when the operation succeeds or fails, and a failure then shows its error (G5). Quick operations show no bar, so nothing flickers.

## Definitions

These fix the meaning of terms used in the requirements. Requirements point to them as D1 to D7.

- **D1. Dates and times:** every date and time is the local time where and when the entry was made. App must never shift it afterwards, even if the device later changes time zone. Times that older versions saved in world time are converted once to the local time of the trip's first country.
- **D2. Exchange rate for a date:** the European Central Bank rate published for that date. For weekends, holidays and future dates, App must use the most recent earlier published rate. All converted figures are estimates, so they are not marked as such.
- **D3. Conversion fee:** each trip has a conversion fee percentage, 1% by default, to cover card conversion charges. App must add it to the shekel value of every expense in a foreign currency. It never applies to expenses in shekels, or to shekel amounts typed by hand (26), which normally already include the fee.
- **D4. Report totals in dollars and euros:** each expense's shekel value, including the conversion fee, converted at the rate for the expense's own date (D2).
- **D5. Trip days and nights:** trip days run from the start date to the end date, both included, so the flight-in and flight-out days count. Nights are trip days minus one, because the flight-out day has no hotel. Averages per day divide by trip days; the Lodging average is per night and divides by nights. Totals include every expense of the trip, including bookings made before it.
- **D6. A day's hotel:** the hotel checked in latest that day, by check-in time. If there is none, the previous night's hotel continues, except on the day the trip flies out and after the last check-in. User can override a day's hotel with a different hotel checked in that day.
- **D7. Simultaneous edits:** when two people change the same item, the latest save wins, and a delete wins over an edit. App must tell the person whose change was replaced. The same rule applies to entries synced after being offline.

## Performance Targets

Times are measured on a mid-range phone over a mobile data connection. The numbers are proposed targets, to be confirmed.

**Priority 1**

- **P1. Switching screens:** once the app has loaded, App must switch between any two screens within 0.3 seconds, without waiting for the server.
- **P2. Saving entries:** App must show a new or edited expense or check-in in its list within 0.3 seconds of the user saving it. Confirming the save with the server happens in the background, and a failure is reported (G5).
- **P3. Maps:** App must show a usable map within 1 second the first time a map opens in a session, and within 0.3 seconds after that. Panning and zooming must stay smooth, with no visible stutter.

**Priority 2**

- **P4. First load:** App must show the trip list within 3 seconds of opening the app.

## User Stories

### Access and sharing

1. User can open the app from one shared link, with nothing to install.
2. App must show a loading indicator while trips load.
3. App must say so when a save fails because storage is full.
4. App must tell the user when an offline entry fails to sync, or was replaced by someone else's change (D7), and keep a failed entry until it is resolved.

### Trips

5. User can create a trip with a title, one or more destination countries, a date range (G3) and a conversion fee percentage (D3), which is 1% unless changed.
6. App must suggest the trip's main currency from the first destination country. User can change it before saving. For an unknown country App must suggest nothing and ask the user to choose.
7. App must suggest country names while the user types one.
8. User can see all trips, each with its countries, currency, date range and number of days.
9. User can reorder trips, by touch on a phone and with a mouse on a computer. App must keep that order on every device.
10. App must undo a reorder that fails to save, and show an error.
11. App must never reorder anything by accident, for example while the user is scrolling.
12. User can edit a trip's title, countries, dates (G3), conversion fee (D3) and default area. App must show the change immediately, and recalculate shekel values when the fee changes. When the dates shrink, App must keep planned days that now fall outside the trip and flag them as outside it.
13. User can choose which area a trip opens in: Expenses, Tracker, Planner or Report.
14. User can delete a trip after confirming. App must delete all of its expenses, check-ins, notes and plan with it.

### Importing past trips

15. User can import a past trip from a JSON file or from pasted JSON text. If a trip with the same title already exists, App must create a new trip with " (2)", " (3)" and so on added to the title.
16. App must show a preview before importing: the trip details, how many expenses will be imported and skipped, and which currencies appear.
17. App must skip rows without a date or an amount, and count them in the preview.
18. App must import unrecognised expense categories as "Other", so one bad label never fails an import.
19. App must convert imported expenses to shekels at the rate for each expense's own date, including bookings made before the trip.
20. App must keep the original amount and currency of every imported expense.
21. App must provide instructions and a ready prompt for converting a spreadsheet, including Hebrew category names, into the import format with an AI assistant.
22. User can re-rate an existing trip's foreign-currency expenses with historical rates for their dates. App must report how many expenses changed, and must never change shekel amounts typed by hand (26).

### Expenses

23. User can add an expense with a date, description, category, amount and currency. App must start a new expense with the category of the last expense added to that trip on that device, with the amount ready to type as soon as the form opens.
24. App must show an estimate in shekels while the amount is typed, without waiting.
25. App must save the shekel value using the exchange rate for the expense's date (D2), plus the trip's conversion fee for foreign currencies (D3).
26. User can type the shekel amount by hand, for example from a card statement. App must then use that value instead of any rate.
27. App must show where the rate came from: live, cached, today's estimate, manual, same currency, or unavailable.
28. App must use the last published rate it has stored when the rate service can't be reached, even if that rate is several days old, but never a rate published after the expense's date. It must also look up the rate for expenses added offline (G2) once back online.
29. App must store expenses in shekels without conversion.
30. User can choose from at least 39 common travel currencies.
31. App must keep the shekel value in step with the currency and amount on screen. An earlier rate lookup must never overwrite it.
32. User can choose a built-in category: Flight, Lodging, Car Rental, Insurance, Petrol, Toll Roads, Parking, Transportation, Meals, Souvenirs, Attractions, Phone or Other. App must show each with its own icon and colour.
33. User can add and remove custom categories. When a removed category is still in use, App must move those expenses to Other.
34. App must show new built-in categories even in data created before they existed.
35. User can record the dates of stay (G3) for lodging, and whether breakfast is included.
36. User can record a free-cancellation deadline for lodging. App must show a countdown on the expense until the deadline passes.
37. User can record the meal type for meals and the litres for petrol.
38. User can add a free-text note to any expense, such as a booking reference.
39. App must list expenses grouped by date, newest first, each showing the original amount and the shekel value.
40. App must show the trip's total in shekels, the expense count and the date range above the list.
41. User can filter the list by category. App must keep the filters fully usable on any screen size.
42. User can tap an expense to edit it, or delete it after confirming.
43. App must list expenses booked before the trip, such as flights and insurance, under their real booking date.

### Report

44. App must show each trip's total spending in shekels, dollars and euros (D4).
45. App must show the average spending per trip day in each of those currencies (D5).
46. App must show a pie chart of spending by category, largest first.
47. User can switch the chart's currency, including to the trip's local currency.
48. App must show each category's total, share of the whole and average per trip day; for Lodging, the average per night (D5).
49. App must show a table of categories with counts, totals in all three currencies and an overall total. User can open a list of hotels with each one's average price per night, in the currency selected for the chart, for every Lodging expense that has dates of stay.
50. App must state the date and source of the exchange rates used.

### Tracker: recording check-ins

51. User can check in at a place with its name, date, time and type, online or offline (G2).
52. App must capture the device location automatically when a check-in starts, and show whether it worked.
53. App must suggest nearby places before anything is typed, so checking in where you're standing takes one tap.
54. App must suggest place names while the user types, favouring places near the device or else near the trip destination. Results must not be limited to the destination country, so departure and transit countries work too.
55. App must fill in the location and a fitting type when the user picks a suggestion.
56. User can pick the type from a searchable list. The search must understand synonyms and common misspellings; for example "gas", "fuel" or "petrol" finds Fuel Station.
57. User can place or correct the location by hand on a map large enough to place it precisely.
58. App must open that map at the check-in's current location, or else the trip country, or else a world view.
59. On that map, the "my location" control (G7) must also move the location pin to the current location.
60. User can tap a check-in to edit it, or delete it after confirming.
61. App must keep a half-filled check-in form when the user leaves the screen and comes back.
62. User can repair saved check-ins whose place link no longer works. App must replace a link only with a close, name-matching place, and report what it changed.

### Tracker: reviewing check-ins

63. App must list check-ins by day (D1) in time order, with each day labelled with its weekday in English and Hebrew.
64. App must show each check-in's type and time, and whether it has a location. When a place's local name differs from its English name, App must show the local name followed by the English name in brackets, for example "Pravčická brána (Pravčická Archway)", in the list, calendar, map and exports.
65. App must show a weekly calendar, Sunday to Saturday, with each day's check-ins and that day's hotel (D6) shown separately.
66. User can narrow the calendar to a date range (G3). App must default it to the first and last check-in.
67. User can add or clear a short description for any day in the calendar, such as a town or theme.
68. App must link check-in and hotel names in the calendar to the place on Google Maps. When a check-in came from a Google suggestion, the link must open that exact place, not a search by name.

### Tracker: map

69. App must show all located check-ins on a map, numbered in visit order and joined by the route taken. Each check-in has one pin with one number, even when the route passes it more than once.
70. App must start each day's route on the map from the previous night's hotel (D6), on every morning of a stay, so the route matches how the trip really went.
71. User can tap a check-in on the map to see its details, with a photo of the place when Google has one, and edit it.
72. App must open the map even when no check-in has a location, centred on the trip country.

### Tracker: exporting

73. User can export located check-ins as a file that Google My Maps can import. App must make the export a single layer named after the trip, so it can be switched on and off in one go.
74. App must give each type a recognisable icon in Google My Maps, with hotels clearly distinguished.
75. User can export the trip calendar to a new Google Sheet. App must include day descriptions, check-ins, each day's hotel (D6), Google Maps links and the calendar's colours, and grey out days outside the range.
76. App must keep dates in the exported sheet as dates, not numbers.

### Planner: the Bank

77. User can collect candidate places in a Bank, each with a name, type, location and description. When a place with the same name already exists within about 20 m, App must warn the user, who can still save it anyway.
78. User can write descriptions in Hebrew or English. App must make links in them clickable.
79. App must offer the same place-name suggestions and searchable types as the Tracker.
80. User can add a place to the Bank straight from the map by picking any spot on it. For a known place, App must show its name, photo, website and summary.
81. User can import places from a JSON file or a Google My Maps export. App must show a preview first, and provide a ready prompt, with a copy button, for converting other lists into the import format with an AI assistant.
82. User can edit or remove a Bank place. App must warn that removing it also removes it from any assigned days.
83. User can mark a Bank place as a priority. App must highlight it in the Bank and on the map.
84. App must show a photo of a saved place when one is available.

### Planner: days and calendar

85. User can assign Bank places to one or more trip days.
86. User can select several Bank places at once and add them all to one day. App must keep what's already assigned to that day.
87. App must show a weekly calendar of the trip dates, or of the assigned dates when the trip has none, with each day's places and hotels shown separately. User can switch between this grid and a list of days, and tap a day to highlight it; in the list, App must scroll to the highlighted day.
88. User can add or remove places for a day from the calendar itself, and reach a place's actions (93) straight from the calendar.
89. User can add a note, free-text drives, free-text activities and places from the Bank to each planned day, from the day itself in one step. User can edit or remove drives and activities later.
90. User can set the order of a day's places, drives and activities, by touch on a phone and with a mouse on a computer. App must keep that order.
91. User can narrow the planner calendar to a date range (G3).

### Planner: map

92. App must show all Bank places that have a location on a map, with each place's type shown on its pin.
93. User can tap a pin to see the place's description and assigned days, and to assign, edit, mark or remove it, open it in Google Maps by name, or navigate to it with Waze on a phone.
94. App must highlight a place's pin when the user picks it in the Bank or the calendar, centred in the visible part of the screen.
95. App must open the map on the trip countries even when no place has a location yet.
96. App must move the map to a place the user has just added.
97. App must keep a place's details tied to its place while the map is panned or zoomed.
98. User can open a place's actions on a phone and on a computer. App must keep them open until the user dismisses them.

### Shared place types

99. App must use the same place types in the Tracker and the Planner, with the same icons, names and colours.
100. App must convert places saved under older type names to the current names automatically, so old trips still display correctly.

### Trip summary

101. User can open a summary of any trip at any time. It is meant mainly for after the trip.
102. App must show the spending summary: the total cost, the total per category (as in the Report, 44 to 50) and the average per trip day (D5).
103. App must list every hotel stayed in, with its dates of stay, number of nights, price per night and whether breakfast was included. Price per night is the shekel value of that hotel's Lodging expenses divided by its nights of stay; several Lodging expenses with the same hotel name are added together.
104. App must show the route taken on a map, as in 69 and 70.
105. App must estimate the distance driven each day and over the whole trip. A day's distance is the sum of Google Maps' shortest driving routes between that day's located check-ins in time order, starting from the previous day's hotel (D6). Check-ins without a location are skipped. A flight-out check-in followed by a flight-in check-in is a flight, not a drive, and isn't counted.
106. App must show the trip's check-ins as a calendar and as a list, as in 63 to 68.
107. User can export the whole summary, or pick any of its parts: spending, check-ins as a calendar and list, and the route map. User can choose the format each time: a PDF file, or a new Google Sheet. In both, App must show the route map as a picture with a link to open it in Google Maps, and lay out the calendar as in the calendar export (75).

### Backup

108. User can back up all trips and all their data to one file.
109. User can restore trips from a backup file. Restoring must never delete or overwrite existing data. A restored trip whose title already exists gets a suffix, as in 15.

## Implementation Decisions

Detailed design is out of scope here. These are the decisions that limit what the app can offer:

- **Platform:** a Google Apps Script web app, opened from one deployed link, with no servers of its own and no subscription. It must run inside the page frame Google Apps Script provides, which affects map interactions and generated files.
- **One shared data set:** everyone using the deployment sees and edits the same data, and there are no user accounts.
- **Storage:** data is kept in the script's own storage, which suits personal and family use. Its total size is capped, and saves must say so when the cap is reached.
- **Shekels as the base currency:** totals are kept in shekels and the report adds dollars and euros. The original amount and currency of every expense are always kept, so values can be recalculated.
- **Exchange rates:** official European Central Bank rates from a free service that needs no key. A historical rate is used for the expense's date, and a stored rate is used when the service can't be reached.
- **Maps and place search:** Google Maps and Google Places. These are subject to Google's quotas and billing.
- **Spreadsheets** are used only for exporting the calendar, never for storing data.

## Testing Decisions

- **What a good test is:** it checks what a user can observe, such as values shown, totals or data kept after a reload. It doesn't depend on internal names or structure.
- **Automated tests, first seam:** the app's server operations, called the way the screens call them. This covers trip, expense, check-in and plan create, edit and delete; cascade deletes; trip ordering; currency conversion and its fallback to stored rates; import and re-rating; the report's totals and averages; concurrent edits not overwriting each other; and syncing entries made offline. The rate service and storage should be replaceable with test versions here.
- **Automated tests, second seam:** the real screens in a simulated browser, with their server calls going to the first seam. This covers what is worked out on the screen: the shekel value shown and saved, averages, a day's hotel, the route order, calendar links and the map file export.
- **Manual checks, end to end:** the deployed app on a desktop browser, Chrome on Android and Safari on iPhone, as Requirements.md already requires for every change. Each change records a result per platform, or "not verified". Offline entry is checked by adding entries with the device's network turned off, then turning it back on.
- **Performance:** the targets P1 to P4 are timed on the deployed app on a real Android phone and iPhone over mobile data, and the times are recorded with each change that could affect them.
- **Exports:** the map file is checked by importing it into Google My Maps, and the calendar export by opening the new sheet.
- **Prior art:** the test pack in `tests/` (run with `npm test`), keyed to [AcceptanceCriteria.md](AcceptanceCriteria.md), and the cross-platform check rule in Requirements.md.

## Out of Scope

- Using the Planner, Report or exports while offline. Only adding expenses and check-ins must work offline (G2).
- User accounts, sign-in, permissions, or more than one shared group of users.
- Budget limits and warnings for overspending, splitting costs between people, and settling debts.
- Receipt scanning and bank or card statement imports.
- Base currencies other than shekels.
- Large-scale or public multi-user use.
- Implementation detail: screen layout, the exact visual style (colours, fonts, spacing) as long as it is consistent (G10), internal data shapes and code structure, which Requirements.md covers.

## Further Notes

- **New requirements the app doesn't meet yet:**
  - G2 (offline entry) is new. A Google Apps Script web app can't load without a connection, so this likely needs a change to the platform decision, or an installable front end that stores entries locally until it can reach the app.
  - G3: only the trip dates use the single calendar today. Lodging dates of stay and the Tracker and Planner calendar filters use two separate date fields.
  - P1 to P4 haven't been measured yet. P4 is the likeliest to fail: the current loading screen is designed for waits of up to 15 seconds, and each server call takes about 1 to 2 seconds.
  - D3 (conversion fee) and the hotel override in D6 are new.
  - Reordering a day's items (90) uses desktop drag-and-drop, which usually doesn't work by touch, so it is probably broken on phones. Not yet tested on a phone.
  - Local and English names (64) work today only for 7 Czech places listed in the code.
  - The trip summary (101 to 107), backup and restore (108, 109), the home button (G4) and the expense form's starting category (23) are new.
  - The driving estimate (105) asks Google for one route per leg, which counts towards Google's quotas and billing. Each leg's result should be kept, so it is only asked for once.
  - G4: the back button currently follows fixed rules rather than returning to the previous page, and there is no separate home control.
  - G10 is new. Places that don't meet it yet:
    - Deleting an expense, check-in or trip asks in a centred dialog with Cancel and Delete, but removing a Bank place asks in a small pop-up beside the place with Cancel and Remove.
    - The buttons in that pop-up and in the duplicate-place warning are smaller than all other buttons, which also breaks G9.
    - The Planner calendar can switch between a grid and a list, but the Tracker calendar has only a grid.
- Breakfast included (requirement 35), free-cancellation deadlines (requirement 36) and anchoring each day's map route to the previous night's lodging (requirement 70) have shipped but aren't in Requirements.md yet.
- Requirements.md is out of date in places: it says day notes exist only in the Tracker, though the Planner has them too (89), and it still describes the old header buttons instead of the fixed Expenses, Plan and Track buttons. It lists Bug 8 to Bug 14 out of number order and names the Planner tabs inconsistently ("Bank, Calendar, Map" and "Places / Calendar"). Worth tidying when it is next edited.
