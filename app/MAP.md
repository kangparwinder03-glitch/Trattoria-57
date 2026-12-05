# Map of the restaurant app's sections

The restaurant app is still **one file** when it runs: `docs/index.html`. That file is built by joining
the sections in this folder, in the order in `parts.txt`. Joining them gives back the app letter for letter,
so splitting it into sections changed nothing about how the app works.

## How to change something
1. Find the area below, open that section file, change it.
2. Run `python3 app/build.py`. It rebuilds `docs/index.html`.
3. Commit the section **and** `docs/index.html` together. A check on GitHub (`app-sections.yml`) fails
   if the two don't match.

Other commands:
- `python3 app/build.py --check` checks the sections and `docs/index.html` match, and changes nothing.
- `python3 app/build.py --split` goes the other way: if `docs/index.html` was edited directly
  (for example an older branch), it cuts it back into these sections.
- `python3 app/build.py --stamp 76` sets the version to 76 with the build time of now (in section 46 and
  `docs/version.json`), then builds.

Sections run top to bottom in number order. Some areas are spread over a few sections because the code
for them sits in different places in the app; moving them closer together would change the order the app
starts up in, so they were left where they were. The "By area" list below gathers them up.

## By area

| Area | Sections |
|---|---|
| **Floor plan & tables** | `code/01` table layout, `03` floor plan screen (draw, zoom, drag, join tables), `04` table sheet, `24` open tables list, `31` move table, table timers |
| **Bookings** | `04` table turns (several bookings on one table), `25` bookings list & new booking, `35` regulars & booking reminders, `05` booking emails |
| **Menu** | `06` menu items & prices, `07` English names & half-and-half pizzas, `08` manager's price changes & typing help, `09` menu loading, `11` pizza extras & item options, `30` menu editor |
| **Ordering (waiters)** | `16` order screen, `18` order screen taps & pay buttons, `10` order records, allergies, drink chips, `31` undo, courses (starters first, mains held), repeat round, `27` waiter login |
| **Kitchen & bar screens** | `19` kitchen & bar screens (swipe to clear), `14` alerts, sounds, loud mode, big text, vibration, `41` kitchen Alexa, `27` out of stock, `32` bar staff taking orders |
| **Printing** | `36` print jobs sent to the printer tablets / till, `38` ticket, bill, takeaway receipt & report printouts, `13` printer lights, `26` QR labels, `21` PDF writer (reports & receipts as PDF) |
| **Bills, payments, splits, tips** | `12` bill totals, `17` discounts, `39` per-item discounts, `33` name tabs (separate bills on one table), `34` split bill, split by person, part payments, finishing a bill, `42` tips |
| **Takeaway & deals** | `09` Christmas menu & deals, `16` takeaway orders & numbers, `38` takeaway receipt, `31` scheduled pickup times, `30` deals & offers editor, `05` happy hour |
| **Party pre-orders** | `02` pre-order data, `37` pre-order screen & PRE-ORDER kitchen ticket |
| **Closed orders, all orders, voids** | `28` All orders (today), `29` Closed orders (any day, read only), `27` voids, `31` delete an order |
| **Staff, clock-in, hours, manager PIN** | `20` staff clock-in, PIN pad, manager PIN, manage staff, hours |
| **Reports** | `22` end-of-day, weekly & monthly reports, `21` PDF writer |
| **Guests & QR ordering** | `23` QR guest ordering page, `26` QR codes, `32` guest profiles, `35` regulars |
| **Settings, tablet modes, manager hub** | `05` settings, `40` tablet modes (what each tablet is for) & manager hub |
| **Saving & syncing (data)** | `02` saved data cleanup & floor plan merge, `13` offline outbox & two-tablets-at-once safety, `15` screen refresh, `43` saving & live sync, `44` online database |
| **Till computer hub** | `45` till computer as the hub & training mode, `47` sign-in, guest phones' limited access, finding the till on the Wi-Fi |
| **Start-up & updates** | `44` start-up, `46` auto-update & version stamp, pop-ups on top |

## Every section, in order

| File | What's in it |
|---|---|
| `page/1-top.html` | Page title, icons, fonts |
| `styles/01-base-header-floor-tables.css` | Colours, header, floor plan, tables, buttons |
| `styles/02-pop-ups-and-order-screen.css` | Table sheet, pop-ups, order screen |
| `styles/03-guest-qr-page.css` | The customers' QR menu page |
| `styles/04-service-extras-and-alerts.css` | Service extras, alert chips |
| `styles/05-tablet-and-phone-layouts.css` | Galaxy Tab landscape & portrait, phones, bar ordering screen |
| `styles/06-deals-and-app-feel.css` | Deals, press feedback |
| `page/2-screens-and-pop-ups.html` | The layout of every screen and pop-up (buttons, boxes, lists) |
| `code/01-start-and-floor-plan-layout.js` | Where each table sits, table names, on-screen keyboard |
| `code/02-saved-data-cleanup.js` | Today's data, cleaning saved bookings & pre-orders, floor plan merge between tablets |
| `code/03-floor-plan-screen.js` | Joining tables, zoom & pan, drawing the floor and tiles, dragging tables |
| `code/04-table-sheet-and-table-turns.js` | The table pop-up: seat, book, end booking; several bookings a day on one table |
| `code/05-emails-happy-hour-settings.js` | Booking emails, happy hour, Settings screen |
| `code/06-menu-items-and-prices.js` | The full menu: drinks and food with prices; pasta as starters |
| `code/07-menu-english-names-half-pizzas.js` | English names under the Italian, half & half pizzas |
| `code/08-menu-edits-and-typing-help.js` | Manager price changes, items typed by hand, spelling help |
| `code/09-christmas-deals-menu-loading.js` | Christmas Day menu, deals (when they're on, choices), loading the menu |
| `code/10-order-records-allergies-drink-chips.js` | Waiter on this tablet, manager PIN grace, saved order format, payments format, allergy & drink chips |
| `code/11-pizza-extras-item-options.js` | Pizza extras, sides, the options pop-up for an item |
| `code/12-bill-totals-and-order-tickets.js` | Bill totals (`billOf`), order status, loading live orders |
| `code/13-printer-lights-offline-sync-safety.js` | Printer lights, offline outbox, two tablets changing one bill at once |
| `code/14-alerts-sounds-big-text.js` | Floor alerts, sounds, loud mode, big text, vibration |
| `code/15-screen-refresh.js` | Redraws that wait until no finger is on the screen |
| `code/16-order-screen.js` | Opening an order, takeaway numbers, drawing the order screen, receipt |
| `code/17-discounts.js` | Whole-bill discounts |
| `code/18-order-screen-taps-and-pay-buttons.js` | Everything tapped on the order screen: items, notes, send, pay |
| `code/19-kitchen-and-bar-screens.js` | Kitchen & bar screens, swipe to clear |
| `code/20-staff-clock-in-and-hours.js` | Staff, PIN pad, clock in/out, manager PIN, manage staff, hours |
| `code/21-pdf-writer.js` | Makes PDFs: day report, hours, receipts |
| `code/22-reports-day-week-month.js` | End-of-day report, weekly & monthly reports |
| `code/23-qr-guest-ordering.js` | The customers' QR ordering page |
| `code/24-open-tables-list.js` | Open tables & takeaways list |
| `code/25-bookings-list-and-new-booking.js` | Bookings list, new booking for any date, saving days |
| `code/26-qr-codes-and-table-labels.js` | QR code sheet, table QR stickers |
| `code/27-waiter-login-out-of-stock-voids.js` | Waiter login, out of stock, voids |
| `code/28-all-orders.js` | Report → All orders |
| `code/29-closed-orders.js` | Manager → Closed orders |
| `code/30-menu-editor-and-deals-editor.js` | Menu editor, manager's own sections, deals & offers editor |
| `code/31-service-tools-undo-courses-pickup-times-move.js` | Undo send, course pacing, pickup times, table timers, delete order, repeat round, move table |
| `code/32-guest-profiles-and-bar-orders.js` | Guest profiles, bar staff ordering |
| `code/33-name-tabs.js` | Name tabs: separate bills on one table |
| `code/34-split-bill-and-payments.js` | Split bill, split by person, part payments, finishing a bill |
| `code/35-regulars-and-booking-reminders.js` | Regulars, booking reminders |
| `code/36-printing-jobs.js` | Sending print jobs to the printers |
| `code/37-pre-orders.js` | Party pre-orders screen & PRE-ORDER ticket |
| `code/38-ticket-bill-and-report-printouts.js` | Takeaway receipt, bill & report printouts, which printer |
| `code/39-per-item-discounts.js` | Discount on one item |
| `code/40-tablet-modes-and-manager-hub.js` | Tablet modes, manager hub |
| `code/41-kitchen-alexa-and-screen-switching.js` | Kitchen Alexa, switching between floor/kitchen/bar/staff/report, screen awake |
| `code/42-tips.js` | Tip question on every payment |
| `code/43-controls-dates-saving-syncing.js` | 2D/3D and other controls, dates, saving and live sync |
| `code/44-start-up-and-online-database.js` | Start-up, the online database (Supabase) |
| `code/45-till-computer-hub-and-training-mode.js` | Till computer as the hub, training mode, going live |
| `code/46-auto-update-and-pop-ups.js` | Version stamp, auto-update, pop-ups on top |
| `code/47-sign-in-and-till-finder.js` | Sign-in, guest phones' access, finding the till, opened from the till |
| `page/3-end.html` | End of the page |

## The other apps (already separate files)
- **Windows till app**: `windows/` (`main.js` starts it, `src/hub.js` the till hub, `src/station.js` printing station,
  `src/escpos.js` + `src/format.js` printer commands and ticket layout, `src/backup.js` backups).
- **Android printer app**: `print-test/app/src/main/java/uk/trattoria57/printtest/` (one file per job).
- **Database setup**: `supabase/`.
