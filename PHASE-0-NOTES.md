# Phase 0: Foundations

## Files in this package
| File | Change |
|---|---|
| netlify/lib/calc.mjs | NEW. The single calculation layer (see CALCULATIONS.md). |
| public/calc.js | NEW. Browser copy of calc.mjs, generated from it. |
| public/index.html | Loads calc.js before app.js. |
| public/sw.js | Offline cache v8, includes calc.js. |
| public/app.js, public/app.css | Job costs (driver fee required, optional costs added only when paid, live job contribution), driver on each job, full-balance payments, partner share card and transfer form on paid invoices, Partner Transactions tab, Drivers and Pay ledger, vehicle register and drivers in Business Settings, truck nicknames in every truck list. |
| netlify/lib/core.mjs | Server rules for all of the above; Loading and Other cost types; partnerTx and driverPay records; vehicles, drivers and account holder settings. |
| netlify/lib/reports.mjs, alerts.mjs | Year-end pack, exports and weekly alert now use calc.mjs (identical results; Loading and Other included). |

## New data (all additive; nothing existing is changed or removed)
- settings.vehicles (DAF Truck 1 "White Knight", DAF Truck 2 "Big Blue"), settings.drivers, settings.accountHolder ("Raydon")
- job line: costs.loading, costs.other, driverId
- partnerTx: date, from, to, amount, type (Profit share / Expense settlement / Other), invoiceId, method, reference, note
- driverPay: driverId, date, amount, method, paidBy, note

## Tests performed
- Baseline comparison: 17 reporting periods (all time, every month, every quarter, a week) plus route, customer, truck and load groupings, invoice statuses and start-up total, before vs after: identical. Year-end pack summary: identical.
- Server rules: invoice without driver fee refused; older jobs editable as recorded; part-payment refused; transfer refused before the invoice is paid; Kareem's share = 50% x (EC$1,750 - EC$300) = EC$725; transfers create no expense; partner cannot delete a transfer; quote conversion fills a missing driver fee from the route price.
- Browser end to end against a real server: settings, invoice, payment, transfer, Partner Transactions, Drivers and Pay; no errors.

## Deploy
1. In the app: Backups, then Back up now (a safety copy before the update).
2. GitHub, til-ops repository, Add file, Upload files: drag in the public and netlify folders and the two .md files, then Commit changes.
3. Wait for Published in Netlify, then close and reopen the app.

## Roll back if anything looks wrong
Netlify, Deploys, click the deploy from before this one, Publish deploy. The previous version is live again in seconds.
The new data fields are additive, so the previous version simply ignores them; no records are lost either way.

## Regression checklist after deploying
- Open an old invoice: figures unchanged; Download PDF works.
- Dashboard and Reports totals match what you saw before.
- Create a test invoice: it asks for the driver fee; save; record payment; record the transfer; then Delete permanently.

# Phase 1, part 1: Navigation (included in this package)
- Bottom bar: Home (building icon), Invoices, +, Reports, Manage.
- Reports home grouped: Financial Performance (Financial Overview, Financial Reports, Cash Flow Forecast), Operations & Profitability (Route, Load, Fleet, Customer Performance), Ownership & Records (Partner Capital & Distributions, Transaction Ledger), Insights last.
- Manage grouped: Operations (Bookings & Jobs, Fleet Management, Drivers & Pay) and Business Administration (Capital & Investment, Business Settings, Team & Permissions, Data Management, Activity Log). No Customers entry (reached from Reports and your name menu).
- New hubs: Fleet Management (vehicles, Maintenance & Compliance, Fuel & Mileage, Fleet Performance), Data Management (Backups, Export, Import), Account & Security (Face ID & Passkeys, Change Password), Appearance.
- Name menu: profile, Quick Access (Bookings, Customers, Fleet), Account & Security, Notifications, Appearance, Manage Business, Data Sync with last-updated time, Sign Out.
- Title Case names throughout. Screen routes are unchanged, so nothing that links in breaks.
