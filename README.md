# TIL Ops

Private operations app for Trans Island Logistics SVG: invoices, payments, expenses,
start-up costs, dashboard and reports. Hosted on Netlify.

## What lives where

- `public/` — the app itself (what you see on the phone).
- `netlify/functions/api.mjs` — the private server that checks sign-ins and saves records.
- `netlify/lib/core.mjs` — the business rules (invoices, payments, users).
- `netlify/functions/daily-backup.mjs` — copies all records once a day (kept 180 days).
- `netlify.toml` — Netlify settings and security headers.

Records are stored in Netlify Blobs (store `til-data`); backups in store `til-backups`.

## Environment variables (Netlify > Project configuration > Environment variables)

- `SESSION_SECRET` — a random string of at least 32 characters. Changing it signs everyone out.
- `SETUP_CODE` — any phrase; needed once to create the owner account.
