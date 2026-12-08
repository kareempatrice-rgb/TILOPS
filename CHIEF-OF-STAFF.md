# Chief of Staff (Claude working in TIL Ops)

## Autopilot (Inbox and Morning Brief)
Work the Chief of Staff prepares on its own lands in Manage → Inbox (and the Inbox bar on Home) for one-tap
approval. Settings: Inbox → Autopilot settings (Off / Ask me / Automatic per item). Everything is logged.
- Morning brief: written each morning at the chosen time (by the AI when ANTHROPIC_API_KEY is set,
  otherwise from the figures), shown at the top of Home and sent as a phone notification.
- Invoice finished jobs: a draft invoice when a job is marked done. Approve, Edit (opens the job) or Dismiss.
- Collections: reminders at 7, 14 and 30 days overdue. Email or WhatsApp after you check the message;
  Automatic emails customers who have an email address.
- Partner transfers: prepared when an invoice is paid (after any business costs it covered); add the bank
  reference and approve.
- Receipt photos: Home → Scan Receipt. The AI reads it; add the truck (and odometer for fuel), then approve.
  Saved as a fuel entry or expense with the photo attached.
Runs from netlify/functions/cos-autopilot.mjs every hour (brief and collections once a day).

## Chat inside the app
Manage → Chief of Staff (or the Chief of Staff Quick Action on Home). Ask in plain English.
Look-ups happen automatically; anything that records or sends something appears as a card
with the details and only happens when you tap Confirm.

Setup (once): create an API key at console.anthropic.com, add credit, then in Netlify add
ANTHROPIC_API_KEY (Project configuration → Environment variables, secret) and redeploy.
Optional: ANTHROPIC_MODEL (default claude-sonnet-5-5), COS_DAILY_LIMIT (replies per day, default 300).
Costs are charged by Anthropic per message; set a monthly spend limit in the Anthropic Console.

Controls: Account & Security → Chief of Staff → Chat permissions (per person) and House rules
(shared standing instructions, also used by the Claude app connection). All changes are logged.


Address: https://tilops.netlify.app/mcp/<connection key>   (netlify/functions/mcp.mjs)
Connect it under Manage → Account & Security → Chief of Staff, then add the address in Claude
(claude.ai → Settings → Connectors → Add custom connector, OAuth fields empty).

## Controls
- Each partner or admin has their own connections; each connection has its own permissions.
- Permissions are chosen when connecting and changed any time with "Permissions" (logged).
  Areas: Questions and reports · Invoices and quotes · Payments and transfers · Expenses, fuel and trucks ·
  Bookings · Drivers and driver pay · Customers and collections · Send emails (off by default) ·
  Close months (off by default).
- An area that is off is invisible to the Chief of Staff and refused by the server.
- Switch a connection off to stop it immediately.
- Activity Log → "Chief of Staff" filter shows everything it did, as "<name> (via Chief of Staff)".
- It reads back every change and waits for a yes. It never deletes, cancels, restores, reopens months,
  merges customers, or changes team access or partner shares.
- The app's own rules always apply: driver fee on every job, full payments only, closed months locked.

## Abilities
Read: figures, invoices, quotes, bookings, expenses, reports (routes, customers, operating costs,
payment speed, trucks, cash flow), month-end checks, truck renewals, driver pay.
Invoices and quotes: raise, edit, invoice finished bookings, create/edit/accept/decline quotes.
Payments: record payments, partner transfers, how an invoice's money was used.
Expenses, fuel and trucks: expenses, fuel, services and repairs, breakdowns, complete renewals.
Bookings: book jobs, mark them done. Drivers: add, update, record driver payments.
Customers and collections: update details, draft reminders, note reminders sent.
Send emails: invoice PDF to you first ("me"), then to the customer when you say so; weekly/monthly report.
Close months: close a finished month after the check.
