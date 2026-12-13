// Core logic for the Trans Island Logistics app.
// Pure functions that take the database object and change it. The API file
// (api.mjs) loads the database from Netlify Blobs, calls these, and saves it.

import crypto from 'node:crypto';
import { COST_KEYS, invBalance as calcBalance, partnerShare, invJobProfit, expenseFunding, round2, transferDue, fundsUse, jobFuelDuplicates } from './calc.mjs';

export const DEFAULT_SETTINGS = {
  businessName: 'Trans Island Logistics SVG',
  phone: '+1 (784) 493-8441',
  whatsapp: '+44 7557 799046',
  email: 'Transislandtruckingsvg@outlook.com',
  address: 'Villa, Fountain Road\nSt Vincent & the Grenadines',
  bankName: 'Bank of St Vincent & the Grenadines (BOSVG)',
  accountName: 'Raydon Thomas',
  accountNumber: '6104060',
  paymentDays: 14,
  defaultPrice: 2200,
  invoiceNote: '',
  tagline: 'Connecting the Islands · Delivering the Grenadines',
  partners: [{ name: 'Kareem', share: 50 }, { name: 'Raydon', share: 50 }],
  gbpRate: 3.63,
  quoteDays: 30,
  monthlyTarget: 0,
  lockedThrough: '',
  // Vehicle register. The id is the name stored on every job, so it never changes; the rest is editable.
  vehicles: [
    { id: 'DAF Truck 1', nickname: 'White Knight', plate: '', make: 'DAF', model: '', year: '', vin: '', active: true },
    { id: 'DAF Truck 2', nickname: 'Big Blue', plate: '', make: 'DAF', model: '', year: '', vin: '', active: true }
  ],
  drivers: [],
  // The partner whose bank account receives customer payments and who transfers the other partner's share.
  accountHolder: 'Raydon',
  backupEmails: 'kareempatrice@icloud.com',
  driveShare: 'Prodigythomas@hotmail.co.uk',
  reportEmails: 'kareempatrice@icloud.com, Prodigythomas@hotmail.co.uk',
  // Standard prices per route: filled in automatically on invoices, quotes and bookings.
  routeRates: [
    { route: 'SVG → Mustique', price: 1750, garbagePrice: 0, driver: 150 },
    { route: 'SVG → Union Island', price: 2200, garbagePrice: 0, driver: 250 },
    { route: 'SVG → Mayreau', price: 2200, garbagePrice: 0, driver: 250 },
    { route: 'SVG → Palm Island', price: 1600, garbagePrice: 2100, driver: 150 },
    { route: 'SVG → PSV', price: 1700, garbagePrice: 2200, driver: 250 },
    { route: 'SVG → Bequia', price: 1500, garbagePrice: 0, driver: 150 }
  ]
};

export function emptyDb() {
  return {
    schema: 1,
    settings: { ...DEFAULT_SETTINGS },
    nextInvoiceNo: 1,
    users: [],
    clients: [],
    invoices: [],
    expenses: [],
    startup: [],
    quotes: [],
    nextQuoteNo: 1,
    reminders: [],
    capital: [],
    partnerTx: [],
    invites: [],
    incidents: [],
    driverPay: [],
    bookings: [],
    fuel: [],
    pushSubs: [],
    audit: []
  };
}

/** Older saved data may lack newer collections; fill them in. */
const OLD_VAT_NOTE = 'Trans Island Logistics SVG is not registered for VAT; no VAT is charged.';
export function normalise(db) {
  const e = emptyDb();
  for (const k of Object.keys(e)) if (db[k] === undefined) db[k] = e[k];
  db.settings = { ...DEFAULT_SETTINGS, ...db.settings };
  if (db.settings.invoiceNote === OLD_VAT_NOTE) db.settings.invoiceNote = '';
  if (!Array.isArray(db.settings.closedMonths)) {
    const lt = db.settings.lockedThrough, list = [];
    if (lt && /^\d{4}-\d{2}$/.test(lt)) {
      const dates = [].concat((db.invoices || []).flatMap(i => [i.issueDate].concat((i.lines || []).map(l => l.date))), (db.expenses || []).map(e => e.date)).filter(Boolean).sort();
      let m = (dates[0] || lt + '-01').slice(0, 7);
      while (m <= lt) { list.push(m); const [y, mo] = m.split('-').map(Number); m = mo === 12 ? (y + 1) + '-01' : y + '-' + String(mo + 1).padStart(2, '0'); }
    }
    db.settings.closedMonths = list; db.settings.closedInfo = db.settings.closedInfo || {};
  }
  return db;
}

export class AppError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

// ---------- small helpers ----------
const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const newId = (p = '') => p + crypto.randomBytes(6).toString('hex');
const nowIso = () => new Date().toISOString();
const str = (v, max = 500) => String(v == null ? '' : v).trim().slice(0, max);
const num = (v) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0; };
const date = (v, label) => { const s = str(v, 10); if (!ISO.test(s)) throw new AppError('Choose a valid ' + label + '.'); return s; };
export function addDays(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + (Number(days) || 0))).toISOString().slice(0, 10);
}
function audit(db, user, action, ref, extra) {
  const e = { at: nowIso(), by: user ? user.name : 'system', action, ref: ref || '' };
  if (extra) { if (extra.kind) e.kind = extra.kind; if (extra.id) e.id = extra.id; if (extra.details && extra.details.length) e.details = extra.details.slice(0, 20).map(d => String(d).slice(0, 200)); }
  db.audit.unshift(e);
  if (db.audit.length > 1000) db.audit.length = 1000;
}
const money = n => 'EC$' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const shortDate = d => { if (!d) return ''; const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; return +d.slice(8, 10) + ' ' + M[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4); };
const invRef = inv => '#' + String(inv.no).padStart(3, '0');
const clientName = (db, id) => (db.clients.find(c => c.id === id) || {}).name || 'unknown customer';
const driverLabel = (db, id) => ((db.settings.drivers || []).find(d => d.id === id) || {}).name || '';
const lineTotal = l => Math.round((l.qty || 1) * (l.price || 0) * 100) / 100;
const linesTotal = ls => Math.round(ls.reduce((t, l) => t + lineTotal(l), 0) * 100) / 100;
const lineCostsOf = l => Object.values(l.costs || {}).reduce((t, v) => t + (Number(v) || 0), 0);
/** Autopilot: what each automation does ('off', 'approve' or 'auto'). */
export const AP_DEFAULTS = { brief: 'auto', invoice: 'approve', collect: 'approve', transfer: 'approve', receipt: 'approve', briefTime: '07:00' };
export const apMode = (db, k) => Object.assign({}, AP_DEFAULTS, (db.settings && db.settings.autopilot) || {})[k];
/** Leave a piece of work in the Inbox (once per key). */
export function inboxAdd(db, item) {
  db.inbox = db.inbox || [];
  if (item.key && db.inbox.some(x => x.key === item.key)) return null;
  const it = Object.assign({ id: newId('ib'), at: nowIso(), status: 'open' }, item);
  db.inbox.unshift(it); db.inbox = db.inbox.slice(0, 300);
  return it;
}
/** Close Inbox items that were dealt with elsewhere in the app (key starting with prefix). */
function inboxClose(db, prefix, note) {
  (db.inbox || []).forEach(x => { if (x.status === 'open' && x.key && x.key.indexOf(prefix) === 0) { x.status = 'approved'; x.doneAt = nowIso(); x.doneBy = 'App'; x.note = note; } });
}
/** Bookings and invoices are kept in step automatically unless switched off in Business Settings. */
export const autoLinkOn = db => db.settings.autoLink !== false;
/** The usual driver for a truck (Business Settings, Vehicles), used when a job does not name one. */
export function truckDriverId(settings, truck) {
  const v = (settings.vehicles || []).find(x => x.id === truck), id = v && v.defaultDriverId;
  return id && (settings.drivers || []).some(d => d.id === id && d.active !== false) ? id : '';
}
/**
 * One-time: Charles Joseph drove every job on invoices #001 to #060, and is the usual driver of DAF Truck 1.
 * Sets him on those jobs (and their bookings), records it once in the Activity Log, and returns how many jobs changed.
 */
export function assignPastDrivers(db, user) {
  db.settings.migrations = db.settings.migrations || {};
  if (db.settings.migrations.charles001to060) return 0;
  let drv = (db.settings.drivers || []).find(d => /charles/i.test(d.name));
  if (!drv) { drv = { id: newId('d'), name: 'Charles Joseph', phone: '', active: true }; db.settings.drivers = (db.settings.drivers || []).concat([drv]); }
  const v1 = (db.settings.vehicles || []).find(v => v.id === 'DAF Truck 1'); if (v1 && !v1.defaultDriverId) v1.defaultDriverId = drv.id;
  delete db.settings.defaultDriverId;
  let n = 0;
  db.invoices.filter(inv => inv.no >= 1 && inv.no <= 60).forEach(inv => {
    (inv.lines || []).forEach(l => { if (l.driverId !== drv.id) { l.driverId = drv.id; n++; } });
    (db.bookings || []).forEach(b => { if (b.invoiceId === inv.id) b.driverId = drv.id; });
  });
  db.settings.migrations.charles001to060 = new Date().toISOString();
  audit(db, user, 'Set ' + drv.name + ' as the driver on invoices #001 to #060 (' + n + (n === 1 ? ' job' : ' jobs') + ' updated) and as the usual driver of DAF Truck 1', drv.name);
  return n;
}
const svgDay = () => new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
const LINKED = ['date', 'route', 'title', 'truck', 'driverId', 'load', 'category', 'qty', 'price', 'costs'];
/** Bookings for each job on an invoice: new jobs get a booking, changed jobs update theirs, removed jobs cancel theirs. */
function syncBookingsFromInvoice(db, user, inv, priorLines) {
  if (!autoLinkOn(db)) return;
  const client = db.clients.find(c => c.id === inv.clientId) || {}, t = svgDay();
  inv.lines.forEach(l => {
    let b = l.bookingId && db.bookings.find(x => x.id === l.bookingId);
    if (!b) {
      b = { id: newId('b'), status: l.date <= t ? 'Invoiced' : 'Booked', reportedBy: '', time: '', sailing: '', notes: '', phone: client.phone || '', invoiceId: inv.id, createdFrom: 'invoice' };
      db.bookings.push(b); l.bookingId = b.id; stamp(b, user, true);
    }
    LINKED.forEach(k => { b[k] = k === 'costs' ? Object.assign({}, l.costs) : l[k]; });
    b.client = client.name || b.client; b.invoiceId = inv.id;
    if (b.status === 'Booked' && l.date < t && b.createdFrom === 'invoice') b.status = 'Invoiced';
  });
  (priorLines || []).filter(o => o.bookingId && !inv.lines.some(l => l.bookingId === o.bookingId)).forEach(o => {
    const b = db.bookings.find(x => x.id === o.bookingId);
    if (b && ['Booked', 'Tentative'].includes(b.status)) { b.status = 'Cancelled'; b.invoiceId = null; b.notes = (b.notes ? b.notes + '\n' : '') + 'Removed from ' + invRef(inv) + '.'; }
    else if (b) { b.invoiceId = null; if (b.status === 'Invoiced') b.status = 'Done'; }
  });
}
/** An invoice for a confirmed or finished booking. If something is missing (a closed month, no price), the job goes to the Inbox instead. */
function invoiceFromBooking(db, user, b) {
  if (!autoLinkOn(db) || b.invoiceId || !['Booked', 'Done'].includes(b.status)) return null;
  const t = svgDay(), line = Object.assign(bookingLine(db, b), { bookingId: b.id });
  try {
    const r = actions.saveInvoice(db, Object.assign({}, user, { name: user.name + ' (automatic)' }), { invoice: { client: Object.assign({ name: b.client }, b.phone ? { phone: b.phone } : {}, b.email ? { email: b.email } : {}), issueDate: b.date > t ? b.date : t, lines: [line], fromBooking: true, internalNotes: b.notes || '' } });
    b.invoiceId = r.id; if (b.status === 'Done') b.status = 'Invoiced'; b.invoiceProblem = ''; inboxClose(db, 'inv:' + b.id, 'Invoiced automatically');
    return r;
  } catch (e) {
    b.invoiceProblem = e.message || 'Could not raise the invoice';
    apInvoiceItem(db, b);
    return null;
  }
}
/** A booking was edited: carry the changes to its invoice while that invoice can still change. */
function syncInvoiceFromBooking(db, b) {
  const inv = b.invoiceId && db.invoices.find(i => i.id === b.invoiceId);
  if (!inv || inv.void || !autoLinkOn(db)) return '';
  const l = inv.lines.find(x => x.bookingId === b.id);
  if (!l) return '';
  if ((inv.payments || []).length) return invRef(inv) + ' is paid, so it was left as it is.';
  if (closedMonths(db).includes(String(l.date).slice(0, 7)) || closedMonths(db).includes(String(b.date).slice(0, 7))) return invRef(inv) + ' is in a closed month, so it was left as it is.';
  LINKED.forEach(k => { if (b[k] !== undefined) l[k] = k === 'costs' ? Object.assign({}, l.costs, b.costs || {}) : b[k]; });
  if (inv.lines.length === 1) { const c = upsertClient(db, Object.assign({ name: b.client }, b.phone ? { phone: b.phone } : {}), { name: 'App' }); inv.clientId = c.id; }
  return 'Updated ' + invRef(inv) + ' to match.';
}
/** The wording of a payment reminder (also used by the Autopilot). */
export function collectMessage(db, inv, stage, late) {
  const s = db.settings, c = db.clients.find(x => x.id === inv.clientId) || {}, bal = money(calcBalance(inv)), ref = invRef(inv);
  const due = inv.dueDate ? shortDate(inv.dueDate) : '';
  return stage === 1 ? 'Hello ' + (c.name || '') + ', a friendly reminder that invoice ' + ref + ' for ' + bal + ' was due on ' + due + '. Payment can be made to ' + s.bankName + ', account name ' + s.accountName + ', account number ' + s.accountNumber + ', quoting ' + ref + '. If you have already paid, thank you, and please let us know. ' + s.businessName
    : stage === 2 ? 'Hello ' + (c.name || '') + ', invoice ' + ref + ' for ' + bal + ' is now ' + late + ' days overdue. Please arrange payment to ' + s.bankName + ', account ' + s.accountNumber + ', quoting ' + ref + ', or let us know when to expect it. Thank you, ' + s.businessName
    : 'Dear ' + (c.name || '') + ', invoice ' + ref + ' for ' + bal + ' is now ' + late + ' days overdue. Please arrange payment this week, or call us on ' + s.phone + ' to agree a date. Regards, ' + s.businessName;
}
/**
 * The Inbox as it stands now. Items are worked out again from the current records every time,
 * so a change to an invoice, its business costs, a booking or a payment shows straight away.
 * Items that no longer apply (paid, cancelled, nothing left to transfer, already invoiced) drop out.
 */
export function liveInbox(db) {
  const t = new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
  return (db.inbox || []).filter(x => x.status === 'open').map(x => {
    const it = Object.assign({}, x);
    if (it.kind === 'transfer') {
      const inv = db.invoices.find(i => i.id === it.invoiceId);
      if (!inv || inv.void || calcBalance(inv) > 0.009) return null;
      const p = (db.settings.partners || []).find(q => q.name === it.to) || { share: 50 }, f = fundsUse(inv, db), due = transferDue(inv, db, p.share || 50);
      if (!(due > 0.004)) return null;
      it.amount = due; it.sub = 'Payment recorded · ' + clientName(db, inv.clientId);
      it.lines = [['Job profit', money(f.profit)]].concat(f.used > 0 ? [['Used for business costs', '-' + money(f.used)], ['Profit left to share', money(f.left)]] : []).concat([[it.to + '\'s share (' + (p.share || 50) + '%)', money(due)]]);
    } else if (it.kind === 'invoice') {
      const b = db.bookings.find(z => z.id === it.bookingId);
      if (!b || b.status === 'Invoiced' || b.status === 'Cancelled' || (b.invoiceId && db.invoices.some(i => i.id === b.invoiceId && !i.void))) return null;
      const l = bookingLine(db, b);
      it.title = (b.invoiceProblem ? 'Invoice needs details: ' : 'Invoice ready: ') + (b.client || 'customer');
      it.lines = [['Job', shortDate(l.date) + ' · ' + (l.route || '') + (l.load ? ' · ' + l.load : '')], ['Truck and driver', (l.truck || '') + (driverLabel(db, l.driverId) ? ' · ' + driverLabel(db, l.driverId) : '')], ['Price', money(lineTotal(l))], ['Driver fee (private)', money(l.costs.driver)]];
    } else if (it.kind === 'website') {
      const b = db.bookings.find(z => z.id === it.bookingId);
      if (!b || b.status !== 'Tentative') return null;
    } else if (it.kind === 'collect') {
      const inv = db.invoices.find(i => i.id === it.invoiceId);
      if (!inv || inv.void || calcBalance(inv) <= 0.009) return null;
      const late = inv.dueDate ? Math.round((Date.parse(t) - Date.parse(inv.dueDate)) / 864e5) : 0, c = db.clients.find(z => z.id === inv.clientId) || {};
      it.sub = invRef(inv) + ' · ' + money(calcBalance(inv)) + ' · ' + late + ' days late · ' + ['first', 'second', 'final'][(it.stage || 1) - 1] + ' reminder';
      it.message = collectMessage(db, inv, it.stage || 1, late); it.email = c.email || it.email || ''; it.phone = c.whatsapp || c.phone || it.phone || '';
    }
    return it;
  }).filter(Boolean);
}
/** A booking request from the public website (tranislandlogistics.com). It lands as a Tentative booking
 *  with an Inbox item; nothing is invoiced until someone in the office confirms the job. */
const WEB_ISLANDS = [['Bequia'], ['Mustique'], ['Canouan'], ['Mayreau'], ['Union Island', 'Union'], ['Palm Island', 'Palm'], ['PSV', 'Petit St Vincent', 'Petit Saint Vincent']];
function webIsland(text) {
  const t = ' ' + String(text || '').toLowerCase() + ' ';
  const hit = WEB_ISLANDS.find(names => names.some(n => new RegExp('[^a-z]' + n.toLowerCase().replace(/ /g, '\\s+') + '[^a-z]').test(t)));
  return hit ? hit[0] : '';
}
const WEB_WORK = ['Building Materials', 'Waste/Garbage Removal', 'Household Items', 'General Freight', 'Other'];
const WEB_LOADS = ['Sand', 'Rabacca', 'Stone', 'Premix', 'Top Soil', 'Blocks', 'Cement', 'Steel', 'Lumber', 'Garbage', 'Household items', 'Other'];
export function webBooking(db, input) {
  const f = input || {};
  const first = str(f.firstName, 50), last = str(f.lastName, 50), phone = str(f.phone, 40), email = str(f.email, 120);
  const pickup = str(f.pickup, 120), delivery = str(f.delivery, 120), size = str(f.cargoSize, 80), desc = str(f.cargoDescription, 800);
  const loads = (Array.isArray(f.loads) ? f.loads : []).map(x => str(x, 30)).filter(x => WEB_LOADS.includes(x)).slice(0, 12);
  const waste = /waste|garbage/i.test(String(f.service || '')) || loads.includes('Garbage');
  // Which way the truck goes: the form says so directly; older forms only said "waste".
  const inbound = f.direction === 'in' ? true : f.direction === 'out' ? false : waste;
  const category = WEB_WORK.includes(f.category) ? f.category : (waste ? 'Waste/Garbage Removal' : 'Building Materials');
  if (!first || !phone || !pickup || !delivery || (!desc && !loads.length)) throw new AppError('Please fill in your name, phone, where we are going and what we are moving.');
  if (!/\d{5,}/.test(phone.replace(/[^\d]/g, ''))) throw new AppError('Please enter a valid phone number.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError('Please enter a valid email address.');
  const day = str(f.preferredDate, 10), t = svgDay();
  if (!ISO.test(day) || day < addDays(t, -1) || day > addDays(t, 400)) throw new AppError('Please choose a preferred date from today onwards.');
  const island = inbound ? webIsland(pickup) : webIsland(delivery);
  const route = island ? (inbound ? island + ' → SVG' : 'SVG → ' + island) : '';
  const ref = 'TIL-W' + String(Date.now()).slice(-5) + crypto.randomBytes(1).toString('hex').toUpperCase();
  const name = (first + ' ' + last).trim();
  // Where the customer came from, when the link said so (e.g. the Book button on Instagram).
  const CH = { instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp', google: 'Google', email: 'Email' }, channel = CH[String(f.from || '').toLowerCase()] || '';
  // The load field matches the invoice's load list when the customer picked one thing.
  const load = loads.length === 1 ? loads[0] : loads.length ? loads.join(', ') : '';
  const what = [loads.join(', '), desc].filter(Boolean).join(' · ');
  const b = { id: newId('b'), status: 'Tentative', reportedBy: '', source: 'website', channel, webRef: ref, email,
    date: day, time: '', truck: 'DAF Truck 1', route, client: name, phone, load, title: category, sailing: '',
    category, price: 0, qty: 1, costs: COST_KEYS.reduce((o, k) => { o[k] = 0; return o; }, {}), driverId: '',
    notes: [(channel ? channel + ' booking ' : 'Website booking ') + ref, 'Type of work: ' + category + (inbound ? ' (Grenadines to SVG)' : ' (SVG to Grenadines)'), 'Pickup: ' + pickup, 'Delivery: ' + delivery,
      loads.length ? 'Load: ' + loads.join(', ') : '', size ? 'Load size: ' + size : '', desc ? 'Details: ' + desc : '', email ? 'Email: ' + email : ''].filter(Boolean).join('\n') };
  const sys = { id: 'website', name: 'Website', role: 'owner' };
  stamp(b, sys, true);
  db.bookings.push(b);
  audit(db, sys, 'Booking request from the website: ' + name, day, { kind: 'booking', id: b.id });
  inboxAdd(db, { kind: 'website', key: 'web:' + b.id, bookingId: b.id, phone, email, title: (channel ? channel + ' booking: ' : 'Website booking: ') + name,
    sub: shortDate(day) + ' · ' + category + ' · ref ' + ref,
    lines: [['Preferred date', shortDate(day)], ['Pickup', pickup], ['Delivery', delivery], ['Moving', what]].concat(size ? [['Load size', size]] : []).concat([['Phone', phone]]).concat(email ? [['Email', email]] : []) });
  return { id: b.id, ref, name, day, waste: category, label: category, channel };
}
function bookingLine(db, b) {
  const r = (db.settings.routeRates || []).find(x => x.route === b.route), costs = Object.assign({}, b.costs || {});
  if (!(Number(costs.driver) > 0) && r) costs.driver = r.driver;
  return { date: b.date, route: b.route, title: 'Trucking to ' + String(b.route || '').replace(/^SVG\s*→\s*/, ''), truck: b.truck, load: b.load || '', category: b.category || 'Building Materials', qty: b.qty || 1,
    price: Number(b.price) > 0 ? b.price : (r ? r.price : 0), costs, driverId: b.driverId || '' };
}
function apInvoiceItem(db, b) {
  const l = bookingLine(db, b);
  return inboxAdd(db, { kind: 'invoice', key: 'inv:' + b.id, bookingId: b.id, title: (b.invoiceProblem ? 'Invoice needs details: ' : 'Invoice ready: ') + (b.client || 'customer'),
    sub: b.invoiceProblem ? b.invoiceProblem + ' Tap Edit to finish the job details; the invoice is then raised automatically.' : 'Job marked done' + (b.reportedBy ? ' by ' + b.reportedBy : ''),
    lines: [['Job', shortDate(l.date) + ' · ' + (l.route || '') + (l.load ? ' · ' + l.load : '')], ['Truck and driver', (l.truck || '') + (driverLabel(db, l.driverId) ? ' · ' + driverLabel(db, l.driverId) : '')], ['Price', money(lineTotal(l))], ['Driver fee (private)', money(l.costs.driver)]] });
}
function apTransferItem(db, inv) {
  const from = db.settings.accountHolder, to = (db.settings.partners || []).find(p => p.name !== from);
  if (!to) return null;
  const amt = transferDue(inv, db, to.share || 50);
  if (!(amt > 0)) return null;
  return inboxAdd(db, { kind: 'transfer', key: 'tr:' + inv.id, invoiceId: inv.id, amount: amt, to: to.name, from, needsRef: true, title: 'Transfer to ' + to.name + ' for ' + invRef(inv), sub: 'Payment recorded · ' + clientName(db, inv.clientId),
    lines: [['Job profit', money(invJobProfit(inv))], [to.name + '\'s share (' + (to.share || 50) + '%)', money(amt)]] });
}
function describeLine(db, l) {
  return [shortDate(l.date), l.route || l.title, money(lineTotal(l)), l.load, driverLabel(db, l.driverId) ? 'driver ' + driverLabel(db, l.driverId) : ''].filter(Boolean).join(' · ');
}
/** Plain-English list of what changed between two versions of an invoice. */
function invoiceChanges(db, before, after) {
  const out = [], b = before, a = after;
  if (b.clientId !== a.clientId) out.push('Customer: ' + clientName(db, b.clientId) + ' → ' + clientName(db, a.clientId));
  if (b.issueDate !== a.issueDate) out.push('Issue date: ' + shortDate(b.issueDate) + ' → ' + shortDate(a.issueDate));
  if (b.dueDate !== a.dueDate) out.push('Due date: ' + shortDate(b.dueDate) + ' → ' + shortDate(a.dueDate));
  const bt = linesTotal(b.lines), at = linesTotal(a.lines);
  if (Math.abs(bt - at) > 0.004) out.push('Total: ' + money(bt) + ' → ' + money(at));
  const n = Math.max(b.lines.length, a.lines.length);
  for (let k = 0; k < n; k++) {
    const x = b.lines[k], y = a.lines[k], tag = 'Job ' + (k + 1) + (n > 1 ? '' : '');
    if (!x) { out.push('Added job: ' + describeLine(db, y)); continue; }
    if (!y) { out.push('Removed job: ' + describeLine(db, x)); continue; }
    const ch = [];
    if (x.date !== y.date) ch.push('date ' + shortDate(x.date) + ' → ' + shortDate(y.date));
    if ((x.route || '') !== (y.route || '')) ch.push('route ' + (x.route || 'none') + ' → ' + (y.route || 'none'));
    if ((x.title || '') !== (y.title || '') && (x.route || '') === (y.route || '')) ch.push('description changed');
    if (lineTotal(x) !== lineTotal(y)) ch.push('price ' + money(lineTotal(x)) + ' → ' + money(lineTotal(y)));
    if ((x.load || '') !== (y.load || '')) ch.push('load ' + (x.load || 'none') + ' → ' + (y.load || 'none'));
    if ((x.truck || '') !== (y.truck || '')) ch.push('truck ' + (x.truck || 'none') + ' → ' + (y.truck || 'none'));
    if ((x.driverId || '') !== (y.driverId || '')) ch.push('driver ' + (driverLabel(db, x.driverId) || 'none') + ' → ' + (driverLabel(db, y.driverId) || 'none'));
    const xc = x.costs || {}, yc = y.costs || {};
    [['driver', 'driver fee'], ['fuel', 'fuel'], ['boat', 'boat transport'], ['material', 'materials'], ['loading', 'loading'], ['other', 'other job cost']].forEach(([k, nm]) => {
      if (Math.abs((Number(xc[k]) || 0) - (Number(yc[k]) || 0)) > 0.004) ch.push(nm + ' ' + money(xc[k]) + ' → ' + money(yc[k]));
    });
    if (ch.length) out.push(tag + ': ' + ch.join('; '));
  }
  if ((b.notes || '') !== (a.notes || '')) out.push('Notes on the invoice changed');
  if ((b.internalNotes || '') !== (a.internalNotes || '')) out.push('Private notes changed');
  return out;
}
const stamp = (obj, user, isNew) => {
  if (isNew) { obj.createdBy = user.name; obj.createdAt = nowIso(); }
  obj.updatedBy = user.name; obj.updatedAt = nowIso();
};

// ---------- passwords and sessions ----------
export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash };
}
function passwordOk(user, password) {
  const { hash } = hashPassword(password, user.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.hash, 'hex'));
}
function checkNewPassword(p) {
  if (String(p || '').length < 10) throw new AppError('Use a password of at least 10 characters.');
}
const b64u = (buf) => Buffer.from(buf).toString('base64url');
export function makeToken(user, secret, days = 60, sid) {
  const body = b64u(JSON.stringify(Object.assign({ u: user.id, v: user.tokenVersion || 0, e: Date.now() + days * 86400000 }, sid ? { s: sid } : {})));
  const sig = b64u(crypto.createHmac('sha256', secret).update(body).digest());
  return body + '.' + sig;
}
/** Records a new signed-in device; keeps the latest 15. */
export function addSession(db, userId, device) {
  const u = db.users.find(x => x.id === userId); if (!u) return '';
  const id = newId('s');
  u.sessions = [{ id, device: String(device || 'Unknown device').slice(0, 80), at: new Date().toISOString() }].concat(u.sessions || []).slice(0, 15);
  db.audit.unshift({ at: new Date().toISOString(), by: u.name, what: 'Signed in on ' + String(device || 'a device').slice(0, 60), ref: '' });
  return id;
}
export function deviceName(ua) {
  ua = String(ua || '');
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Device';
  const br = /CriOS|Chrome\//.test(ua) && !/Edg/.test(ua) ? 'Chrome' : /Edg/.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Safari/.test(ua) ? 'Safari' : 'browser';
  return os + ' · ' + br;
}
/** Single-use invitation, valid 72 hours. Only a hash of the code is stored. */
export function inviteByCode(db, code) {
  const h = crypto.createHash('sha256').update(String(code || '')).digest('hex');
  const inv = (db.invites || []).find(i => i.hash === h);
  if (!inv || inv.usedAt || Date.parse(inv.expires) < Date.now()) return null;
  return inv;
}
export function acceptInvite(db, { code, username, password }) {
  const inv = inviteByCode(db, code); if (!inv) throw new AppError('This invitation has expired or been used. Ask for a new one.', 400);
  const owner = db.users.find(u => u.role === 'owner'); if (!owner) throw new AppError('Setup is not complete.');
  actions.addUser(db, owner, { name: inv.name, username, password, role: inv.role });
  const u = db.users[db.users.length - 1]; u.mustChange = false; inv.usedAt = new Date().toISOString(); inv.userId = u.id;
  audit(db, u, 'Accepted invitation and set a password');
  return u;
}
export function readToken(db, token, secret) {
  if (!token || typeof token !== 'string' || token.indexOf('.') < 0) return null;
  const [body, sig] = token.split('.');
  const expect = b64u(crypto.createHmac('sha256', secret).update(body).digest());
  if (sig.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
  let p; try { p = JSON.parse(Buffer.from(body, 'base64url').toString()); } catch { return null; }
  if (!p || Date.now() > p.e) return null;
  const user = db.users.find(u => u.id === p.u && u.active !== false);
  if (!user || (user.tokenVersion || 0) !== p.v) return null;
  if (p.s && !(user.sessions || []).some(x => x.id === p.s)) return null; // signed out remotely
  Object.defineProperty(user, '_sid', { value: p.s || '', enumerable: false, configurable: true, writable: true });
  return user;
}
export const publicUser = (u) => ({ id: u.id, name: u.name, username: u.username, role: u.role, active: u.active !== false, mustChange: !!u.mustChange, passkeys: (u.passkeys || []).length, prefs: u.prefs || {}, notify: u.notify || {}, lastLogin: u.lastLogin || '', sessions: (u.sessions || []).length, createdAt: u.createdAt || '' , claudeKeys: (u.claudeKeys || []).map(k => ({ id: k.id, label: k.label, createdAt: k.createdAt, lastUsed: k.lastUsed || '', allow: Array.isArray(k.allow) ? k.allow : ['read', 'invoices', 'payments', 'costs', 'bookings', 'drivers', 'customers'] })), cosAllow: Array.isArray(u.cosAllow) ? u.cosAllow : ['read', 'invoices', 'payments', 'costs', 'bookings', 'drivers', 'customers']});

export function setupOwner(db, { name, username, password }) {
  if (db.users.length) throw new AppError('The app is already set up. Sign in instead.');
  checkNewPassword(password);
  const u = { id: newId('u'), name: str(name, 40) || 'Kareem', username: str(username, 40).toLowerCase(), role: 'owner', active: true, tokenVersion: 0, ...hashPassword(password) };
  if (!/^[a-z0-9._-]{3,}$/.test(u.username)) throw new AppError('Choose a username of at least 3 letters or numbers.');
  db.users.push(u);
  audit(db, u, 'Set up the app', u.username);
  return u;
}

export function login(db, { username, password }) {
  const u = db.users.find(x => x.username === str(username, 40).toLowerCase() && x.active !== false);
  const fail = new AppError('Username or password not recognised.', 401);
  if (!u) throw fail;
  if (u.lockedUntil && Date.now() < u.lockedUntil) {
    throw new AppError('Too many wrong attempts. Try again in ' + Math.ceil((u.lockedUntil - Date.now()) / 60000) + ' minutes.', 429);
  }
  if (!passwordOk(u, password || '')) {
    u.failed = (u.failed || 0) + 1;
    if (u.failed >= 5) { u.lockedUntil = Date.now() + 15 * 60000; u.failed = 0; }
    return { ok: false, user: u, error: fail };
  }
  u.failed = 0; u.lockedUntil = 0; u.lastLogin = nowIso();
  return { ok: true, user: u };
}

// ---------- validation of records ----------
// Only the driver fee is required on a job (rule in force from this date; older jobs are left as recorded).
export const DRIVER_FEE_RULE_FROM = '2026-10-16';
function requireDriverFees(lines, existing) {
  const before = {}; (existing || []).forEach(l => { before[l.id] = l; });
  lines.forEach((l, i) => {
    const old = before[l.id];
    const applies = !old || l.date >= DRIVER_FEE_RULE_FROM;
    if (applies && !(l.costs.driver > 0)) throw new AppError('Enter the driver fee for ' + (lines.length > 1 ? 'job ' + (i + 1) : 'this job') + '. Every job has a driver fee.');
  });
}

function cleanLine(l, settings) {
  const qty = num(l.qty) || 1;
  const price = num(l.price);
  if (price <= 0) throw new AppError('Each line needs a price greater than zero.');
  return {
    id: str(l.id, 40) || newId('l'),
    date: date(l.date, 'job date'),
    title: str(l.title, 120) || 'Trucking',
    detail: str(l.detail, 300),
    truck: str(l.truck, 40) || 'DAF Truck 1',
    route: str(l.route, 80),
    category: str(l.category, 60) || 'Building Materials',
    load: str(l.load, 60),
    qty, price,
    costs: COST_KEYS.reduce((o, k) => { const v = num(l.costs && l.costs[k]); if (v < 0) throw new AppError('Costs cannot be negative.'); o[k] = v; return o; }, {}),
    costNote: str(l.costNote, 120),
    driverId: str(l.driverId, 40) || (l.driverId === undefined && settings ? truckDriverId(settings, str(l.truck, 40) || 'DAF Truck 1') : ''),
    garbage: !!l.garbage,
    bookingId: str(l.bookingId, 40)
  };
}

function upsertClient(db, c, user) {
  const name = str(c && c.name, 100);
  if (!name) throw new AppError('Enter the customer name.');
  let client = c.id ? db.clients.find(x => x.id === c.id) : db.clients.find(x => x.name.toLowerCase() === name.toLowerCase());
  const isNew = !client;
  if (!client) { client = { id: newId('c') }; db.clients.push(client); }
  client.name = name;
  if (c.phone !== undefined) client.phone = str(c.phone, 40);
  if (c.email !== undefined) { const e = str(c.email, 120); if (e.toLowerCase() !== String(client.email || '').toLowerCase()) { delete client.emailBounce; } client.email = e; } // a new address clears any bounce flag
  if (c.address !== undefined) client.address = str(c.address, 200);
  if (c.notes !== undefined) client.notes = str(c.notes, 500);
  stamp(client, user, isNew);
  return client;
}

// ---------- actions ----------
export const actions = {
  deleteClient(db, user, { clientId }) {
    adminOnly(user);
    const c = db.clients.find(x => x.id === clientId);
    if (!c) throw new AppError('That customer no longer exists.');
    const inv = db.invoices.filter(i => i.clientId === clientId).length, q = (db.quotes || []).filter(x => x.clientId === clientId).length;
    if (inv || q) throw new AppError(c.name + ' has ' + [inv ? inv + (inv === 1 ? ' invoice' : ' invoices') : '', q ? q + (q === 1 ? ' quote' : ' quotes') : ''].filter(Boolean).join(' and ') + '. Delete or move those first.');
    db.clients = db.clients.filter(x => x.id !== clientId);
    audit(db, user, 'Deleted customer ' + c.name);
    return {};
  },

  saveClient(db, user, { client }) {
    const c = upsertClient(db, client || {}, user);
    audit(db, user, 'Saved customer', c.name);
    return { id: c.id };
  },

  saveInvoice(db, user, { invoice }) {
    if (!invoice) throw new AppError('Nothing to save.');
    const lines = (invoice.lines || []).map(l => cleanLine(l, db.settings));
    if (!invoice.id && (db.settings.drivers || []).some(d => d.active !== false) && lines.some(l => !l.driverId)) throw new AppError('Choose the driver for each job.');
    if (!lines.length) throw new AppError('Add at least one line to the invoice.');
    const client = upsertClient(db, invoice.client || {}, user);
    const issueDate = date(invoice.issueDate, 'invoice date');
    const dueDate = invoice.dueDate ? date(invoice.dueDate, 'due date') : addDays(issueDate, db.settings.paymentDays);
    assertOpen(db, [issueDate].concat(lines.map(l => l.date)));
    const prior = invoice.id ? (db.invoices.find(x => x.id === invoice.id) || {}).lines : null;
    requireDriverFees(lines, prior);
    let inv, before = null;
    if (invoice.id) {
      inv = db.invoices.find(x => x.id === invoice.id);
      if (inv) before = JSON.parse(JSON.stringify({ clientId: inv.clientId, issueDate: inv.issueDate, dueDate: inv.dueDate, lines: inv.lines, notes: inv.notes, internalNotes: inv.internalNotes }));
      if (!inv) throw new AppError('That invoice no longer exists.');
      if (inv.void) throw new AppError('A cancelled invoice cannot be edited.');
      assertOpen(db, invDates(inv));
    } else {
      let no = db.nextInvoiceNo;
      if (invoice.no !== undefined && invoice.no !== null && String(invoice.no).trim() !== '') {
        // Owner only: record a past invoice under its original number.
        adminOnly(user);
        no = parseInt(String(invoice.no).replace(/\D/g, ''), 10);
        if (!(no > 0)) throw new AppError('Enter a valid invoice number.');
        if (db.invoices.some(x => x.no === no)) throw new AppError('Invoice #' + String(no).padStart(3, '0') + ' already exists.');
      }
      inv = { id: newId('i'), no, payments: [], sent: [], void: null };
      db.invoices.push(inv);
      if (no >= db.nextInvoiceNo) db.nextInvoiceNo = no + 1;
    }
    Object.assign(inv, { clientId: client.id, issueDate, dueDate, lines, notes: str(invoice.notes, 500), internalNotes: str(invoice.internalNotes, 1000) });
    stamp(inv, user, !invoice.id);
    if (invoice.bookingId) {
      const b = db.bookings.find(x => x.id === invoice.bookingId);
      if (b) { b.status = 'Invoiced'; b.invoiceId = inv.id; stamp(b, user, false); inv.lines.forEach((l, k) => { if (!k && !l.bookingId) l.bookingId = b.id; }); }
    }
    if (!invoice.fromBooking) syncBookingsFromInvoice(db, user, inv, prior);
    if (before) {
      const ch = invoiceChanges(db, before, inv);
      audit(db, user, 'Edited invoice ' + invRef(inv) + ' for ' + client.name, invRef(inv), { kind: 'invoice', id: inv.id, details: ch.length ? ch : ['Saved with no changes to amounts, dates, jobs or customer'] });
    } else {
      const total = linesTotal(lines), costs = lines.reduce((t, l) => t + lineCostsOf(l), 0);
      audit(db, user, 'Raised invoice ' + invRef(inv) + ' for ' + client.name + ', ' + money(total), invRef(inv), { kind: 'invoice', id: inv.id,
        details: ['Issued ' + shortDate(issueDate) + ', due ' + shortDate(dueDate)].concat(lines.map(l => 'Job: ' + describeLine(db, l)))
          .concat(['Job costs ' + money(costs) + ' (private), job profit ' + money(total - costs)]).concat(invoice.bookingId || invoice.fromBooking ? ['Created from a booking'] : []) });
    }
    if (invoice.bookingId) inboxClose(db, 'inv:' + invoice.bookingId, 'Invoiced from the job');
    return { id: inv.id, no: inv.no };
  },

  addPayment(db, user, { invoiceId, payment }) {
    const inv = findInvoice(db, invoiceId);
    const amount = num(payment && payment.amount);
    if (amount <= 0) throw new AppError('Enter the amount received.');
    if (inv.void) throw new AppError('This invoice is cancelled.');
    const due = calcBalance(inv);
    if (due <= 0.009) throw new AppError('This invoice is already paid.');
    if (Math.abs(amount - due) > 0.009) throw new AppError('Payments clear the full balance of EC$' + due.toFixed(2) + '. Part-payments are not used.');
    const p = { id: newId('p'), date: date(payment.date, 'payment date'), amount, method: str(payment.method, 40) || 'Cash', note: str(payment.note, 200), by: user.name, at: nowIso() };
    assertOpen(db, [p.date]);
    inv.payments.push(p);
    stamp(inv, user, false);
    const days = Math.round((Date.parse(p.date) - Date.parse(inv.issueDate)) / 86400000), late = inv.dueDate ? Math.round((Date.parse(p.date) - Date.parse(inv.dueDate)) / 86400000) : null;
    audit(db, user, 'Recorded payment of ' + money(amount) + ' on ' + invRef(inv) + ' from ' + clientName(db, inv.clientId), invRef(inv), { kind: 'payment', id: inv.id,
      details: ['Received ' + shortDate(p.date) + ' by ' + p.method + (p.note ? ' (' + p.note + ')' : ''), 'Invoice now paid in full',
        (days <= 0 ? 'Paid the same day it was issued' : 'Paid ' + days + (days === 1 ? ' day' : ' days') + ' after it was issued') + (late == null ? '' : late > 0 ? ', ' + late + (late === 1 ? ' day' : ' days') + ' late' : late < 0 ? ', ' + (-late) + (late === -1 ? ' day' : ' days') + ' early' : ', on the due date')] });
    if (calcBalance(inv) <= 0.009) { inboxClose(db, 'col:' + inv.id, 'Paid'); if (apMode(db, 'transfer') === 'approve') apTransferItem(db, inv); }
    // The customer's "payment received" email goes out straight after this is saved (lib/receipts.mjs)
    if (!(db.settings.receipts && db.settings.receipts.on === false)) db.receiptQueue = (db.receiptQueue || []).concat([{ invoiceId: inv.id, paymentId: p.id, at: p.at, tries: 0 }]);
    return { id: p.id };
  },

  deletePayment(db, user, { invoiceId, paymentId }) {
    const inv = findInvoice(db, invoiceId);
    const p = inv.payments.find(x => x.id === paymentId);
    if (!p) throw new AppError('Payment not found.');
    assertOpen(db, [p.date]);
    inv.payments = inv.payments.filter(x => x.id !== paymentId);
    db.receiptQueue = (db.receiptQueue || []).filter(q => q.paymentId !== paymentId);
    stamp(inv, user, false);
    audit(db, user, 'Removed payment of ' + money(p.amount) + ' from ' + invRef(inv) + ' (' + clientName(db, inv.clientId) + ')', invRef(inv), { kind: 'payment', id: inv.id,
      details: ['The payment was dated ' + shortDate(p.date) + ', by ' + p.method + (p.by ? ', recorded by ' + p.by : ''), 'Invoice is now unpaid: ' + money(calcBalance(inv)) + ' owed'] });
    return {};
  },

  voidInvoice(db, user, { invoiceId, reason }) {
    const inv = findInvoice(db, invoiceId);
    if (!str(reason)) throw new AppError('Give a reason for cancelling.');
    assertOpen(db, invDates(inv));
    inv.void = { at: nowIso(), by: user.name, reason: str(reason, 200) };
    stamp(inv, user, false);
    (db.bookings || []).forEach(b => { if (b.invoiceId !== inv.id) return; b.invoiceId = null;
      if (['Booked', 'Tentative'].includes(b.status)) { b.status = 'Cancelled'; b.notes = (b.notes ? b.notes + '\n' : '') + 'Invoice ' + invRef(inv) + ' cancelled.'; } else if (b.status === 'Invoiced') b.status = 'Done'; });
    audit(db, user, 'Cancelled invoice ' + invRef(inv) + ' for ' + clientName(db, inv.clientId) + ', ' + money(linesTotal(inv.lines)), invRef(inv), { kind: 'invoice', id: inv.id, details: ['Reason: ' + str(reason, 200)] });
    return {};
  },

  markSent(db, user, { invoiceId, via }) {
    const inv = findInvoice(db, invoiceId);
    const v = str(via, 40) || 'Shared';
    inv.sent.push({ at: nowIso(), by: user.name, via: v });
    const rem = /Reminder/.test(v);
    audit(db, user, (rem ? 'Prepared a payment reminder for ' : 'Sent invoice ') + invRef(inv) + (rem ? '' : ' to ' + clientName(db, inv.clientId)), invRef(inv), { kind: 'invoice', id: inv.id,
      details: [rem ? v.replace('Reminder prepared ', 'By ').replace(/[()]/g, '') + ', ' + money(calcBalance(inv)) + ' owed' : 'Shared as a PDF, ' + money(linesTotal(inv.lines))] });
    return {};
  },

  saveExpense(db, user, { expense }) {
    const e0 = expense || {};
    if (!e0.id && !e0.allowDuplicate && /fuel/i.test(e0.category || '')) {
      const amt = num(e0.amount), d0 = String(e0.date || '');
      const f = (db.fuel || []).find(z => z.expenseId && Math.abs(num(z.cost) - amt) < 0.01 && (!e0.truck || e0.truck === z.truck) && d0 && Math.abs((Date.parse(z.date) - Date.parse(d0)) / 864e5) <= 3);
      if (f) throw new AppError('DUPLICATE_FUEL: This looks like the fill-up already logged on ' + shortDate(f.date) + ' for ' + f.truck + ' (' + money(f.cost) + '), which is already counted. Save it as a separate purchase anyway?');
    }
    return actions.__saveExpense(db, user, { expense });
  },
  __saveExpense(db, user, { expense }) {
    const e = expense || {};
    const amount = num(e.amount);
    if (amount <= 0) throw new AppError('Enter an amount greater than zero.');
    const rec = {
      daysOff: Math.max(0, Math.min(365, Math.round(num(e.daysOff)))),
      date: date(e.date, 'date'),
      truck: str(e.truck, 40) || 'Both trucks',
      category: str(e.category, 60) || 'Other',
      description: str(e.description, 200),
      amount,
      method: str(e.method, 40),
      paidBy: str(e.paidBy, 40),
      notes: str(e.notes, 500),
      workshop: str(e.workshop, 80), jobType: str(e.jobType, 60), parts: num(e.parts), labour: num(e.labour), other: num(e.other), odometer: Math.max(0, Math.round(num(e.odometer))), downtimeHours: Math.max(0, Math.min(9000, num(e.downtimeHours))),
      warrantyMonths: Math.max(0, Math.min(120, parseInt(e.warrantyMonths, 10) || 0))
    };
    // Off-the-road dates: hours and days are worked out here so every screen and report agrees
    const okDt = v => /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(String(v || ''));
    rec.offFrom = okDt(e.offFrom) ? String(e.offFrom) : ''; rec.offTo = rec.offFrom && okDt(e.offTo) ? String(e.offTo) : '';
    if (rec.offFrom) {
      const t = v => Date.parse(v.length === 10 ? v + 'T00:00' : v);
      if (rec.offTo) {
        const h = (t(rec.offTo) - t(rec.offFrom)) / 3600000;
        if (!(h >= 0)) throw new AppError('Back on the road must be after the truck went off the road.');
        if (h > 24 * 366) throw new AppError('That is more than a year off the road. Check the dates.');
        rec.downtimeHours = Math.round(h); rec.daysOff = Math.ceil(h / 24);
      } else { rec.downtimeHours = 0; rec.daysOff = 0; }
    }
    if (!rec.description) throw new AppError('Describe the expense.');
    assertOpen(db, [rec.date]);
    let x;
    if (e.id) { x = db.expenses.find(z => z.id === e.id); if (!x) throw new AppError('That expense no longer exists.'); if (x.void) throw new AppError('A cancelled expense cannot be edited.'); assertOpen(db, [x.date]); }
    else { x = { id: newId('e'), void: null }; db.expenses.push(x); }
    Object.assign(x, rec);
    stamp(x, user, !e.id);
    audit(db, user, (e.id ? 'Edited' : 'Added') + ' expense EC$' + amount.toFixed(2), rec.description);
    return { id: x.id };
  },

  voidExpense(db, user, { id, reason }) {
    const x = db.expenses.find(z => z.id === id);
    if (!x) throw new AppError('That expense no longer exists.');
    if (!str(reason)) throw new AppError('Give a reason for cancelling.');
    assertOpen(db, [x.date]);
    x.void = { at: nowIso(), by: user.name, reason: str(reason, 200) };
    stamp(x, user, false);
    audit(db, user, 'Cancelled expense: ' + str(reason, 200), x.description);
    return {};
  },

  saveStartup(db, user, { item }) {
    const e = item || {};
    const amount = num(e.amount);
    if (amount <= 0) throw new AppError('Enter the amount in EC$.');
    const rec = {
      date: e.date ? date(e.date, 'date') : '',
      truck: str(e.truck, 40) || 'DAF Truck 1',
      category: str(e.category, 60) || 'Other',
      description: str(e.description, 200),
      amount,
      original: str(e.original, 60),
      paidBy: str(e.paidBy, 40),
      notes: str(e.notes, 1500)
    };
    if (!rec.description) rec.description = rec.category;
    let x;
    if (e.id) { x = db.startup.find(z => z.id === e.id); if (!x) throw new AppError('That item no longer exists.'); }
    else { x = { id: newId('s') }; db.startup.push(x); }
    Object.assign(x, rec);
    stamp(x, user, !e.id);
    audit(db, user, (e.id ? 'Edited' : 'Added') + ' start-up cost EC$' + amount.toFixed(2), rec.description);
    return { id: x.id };
  },

  deleteStartup(db, user, { id }) {
    const x = db.startup.find(z => z.id === id);
    if (!x) throw new AppError('That item no longer exists.');
    db.startup = db.startup.filter(z => z.id !== id);
    audit(db, user, 'Deleted start-up cost EC$' + x.amount.toFixed(2), x.description);
    return {};
  },

  saveSettings(db, user, { settings }) {
    adminOnly(user);
    const s = settings || {};
    const out = { ...db.settings };
    ['businessName', 'phone', 'whatsapp', 'email', 'address', 'bankName', 'accountName', 'accountNumber', 'invoiceNote', 'tagline']
      .forEach(k => { if (s[k] !== undefined) out[k] = str(s[k], 300); });
    if (s.paymentDays !== undefined) out.paymentDays = Math.max(0, Math.min(120, parseInt(s.paymentDays, 10) || 0));
    if (s.defaultPrice !== undefined) out.defaultPrice = num(s.defaultPrice);
    if (s.gbpRate !== undefined) out.gbpRate = num(s.gbpRate) || out.gbpRate;
    if (s.monthlyTarget !== undefined) out.monthlyTarget = Math.max(0, num(s.monthlyTarget));
    if (Array.isArray(s.vehicles)) {
      const known = {}; (db.settings.vehicles || []).forEach(v => { known[v.id] = v; });
      const list = s.vehicles.map(v => ({ id: str(v.id, 40), nickname: str(v.nickname, 40), plate: str(v.plate, 20), make: str(v.make, 30), model: str(v.model, 40),
        year: str(v.year, 4), vin: str(v.vin, 40), active: v.active !== false, defaultDriverId: v.defaultDriverId !== undefined ? str(v.defaultDriverId, 40) : ((known[str(v.id, 40)] || {}).defaultDriverId || '') })).filter(v => v.id);
      // Purchase details are set from the truck's Value tab; keep them when the settings screen saves without them
      list.forEach(v => { const src = s.vehicles.find(x => x && str(x.id, 40) === v.id) || {}, old = known[v.id] || {};
        ['purchasePrice', 'purchaseDate', 'lifeYears', 'residualPct'].forEach(f => { if (src[f] !== undefined) v[f] = src[f]; else if (old[f] !== undefined) v[f] = old[f]; });
        v.purchasePrice = v.purchasePrice ? Math.max(0, num(v.purchasePrice)) : 0;
        v.purchaseDate = /^\d{4}-\d{2}-\d{2}$/.test(String(v.purchaseDate || '')) ? v.purchaseDate : '';
        v.lifeYears = Math.max(1, Math.min(40, parseInt(v.lifeYears, 10) || 10));
        v.residualPct = v.residualPct === '' || v.residualPct == null ? 20 : Math.max(0, Math.min(90, num(v.residualPct))); });
      Object.keys(known).forEach(id => { if (!list.some(v => v.id === id)) list.push(Object.assign({}, known[id], { active: false })); }); // never lose a vehicle that jobs refer to
      if (new Set(list.map(v => v.id)).size !== list.length) throw new AppError('Two vehicles have the same name.');
      out.vehicles = list;
    }
    if (Array.isArray(s.drivers)) {
      out.drivers = s.drivers.map(d => ({ id: str(d.id, 40) || newId('d'), name: str(d.name, 60), phone: str(d.phone, 40), active: d.active !== false })).filter(d => d.name);
    }
    if (s.accountHolder !== undefined && user.role !== 'admin') out.accountHolder = str(s.accountHolder, 40);
    if (s.quarterlyReports !== undefined) out.quarterlyReports = !!s.quarterlyReports;
    if (Array.isArray(s.alertDays)) out.alertDays = s.alertDays.map(n => parseInt(n, 10)).filter(n => n > 0 && n <= 365).slice(0, 6).sort((a, b) => b - a);
    if (s.overdueReminderDays !== undefined) out.overdueReminderDays = Math.max(0, Math.min(90, parseInt(s.overdueReminderDays, 10) || 0));
    ['docShowLogo', 'docShowBank', 'docShowTerms', 'backupAlerts'].forEach(k => { if (s[k] !== undefined) out[k] = !!s[k]; });
    if (s.website !== undefined) out.website = str(s.website, 120);
    if (Array.isArray(s.expenseCategories)) out.expenseCategories = s.expenseCategories.map(x => str(x, 40)).filter(Boolean).slice(0, 40);
    if (s.annualReports !== undefined) out.annualReports = !!s.annualReports;
    if (s.weeklyEmail !== undefined) out.weeklyEmail = !!s.weeklyEmail;
    if (s.autoLink !== undefined) out.autoLink = !!s.autoLink;
    if (s.autoDriverPay !== undefined) out.autoDriverPay = !!s.autoDriverPay;
    if (s.autopilot && typeof s.autopilot === 'object') {
      const ap = {}, ok = { brief: ['off', 'auto'], invoice: ['off', 'approve'], collect: ['off', 'approve', 'auto'], transfer: ['off', 'approve'], receipt: ['off', 'approve'] };
      Object.keys(ok).forEach(k => { ap[k] = ok[k].includes(s.autopilot[k]) ? s.autopilot[k] : AP_DEFAULTS[k]; });
      ap.briefTime = /^\d{2}:\d{2}$/.test(s.autopilot.briefTime || '') ? s.autopilot.briefTime : AP_DEFAULTS.briefTime;
      out.autopilot = ap;
    }
    if (s.monthlyEmail !== undefined) out.monthlyEmail = !!s.monthlyEmail;

    const emails = v => str(v, 400).split(/[,;\s]+/).filter(Boolean);
    ['backupEmails', 'reportEmails', 'driveShare'].forEach(k => {
      if (s[k] === undefined) return;
      const list = emails(s[k]);
      if (list.some(x => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x))) throw new AppError('Check the email addresses: one of them is not valid.');
      out[k] = list.join(', ');
    });
    if (Array.isArray(s.routeRates)) out.routeRates = s.routeRates.map(r => ({ route: str(r.route, 80), price: num(r.price), garbagePrice: num(r.garbagePrice), driver: num(r.driver), fuel: num(r.fuel), boat: num(r.boat), material: num(r.material), loading: num(r.loading) })).filter(r => r.route && (r.price || r.driver));
    if (s.quoteDays !== undefined) out.quoteDays = Math.max(1, Math.min(180, parseInt(s.quoteDays, 10) || 30));
    if (Array.isArray(s.partners) && user.role !== 'admin') {
      const p = s.partners.map(x => ({ name: str(x.name, 40), share: num(x.share) })).filter(x => x.name);
      const total = p.reduce((t, x) => t + x.share, 0);
      if (Math.abs(total - 100) > 0.01) throw new AppError('Partner shares must add up to 100%.');
      out.partners = p;
    }
    if (s.nextInvoiceNo !== undefined) {
      const n = parseInt(s.nextInvoiceNo, 10);
      const max = db.invoices.reduce((m, i) => Math.max(m, i.no || 0), 0);
      if (!(n > max)) throw new AppError('The next invoice number must be higher than ' + max + '.');
      db.nextInvoiceNo = n;
    }
    db.settings = out;
    audit(db, user, 'Changed business settings');
    return {};
  },

  addUser(db, user, { name, username, password, role }) {
    fullOnly(user);
    username = str(username, 40).toLowerCase();
    if (!/^[a-z0-9._-]{3,}$/.test(username)) throw new AppError('Choose a username of at least 3 letters or numbers.');
    if (db.users.some(u => u.username === username)) throw new AppError('That username is already taken.');
    checkNewPassword(password);
    const u = { id: newId('u'), name: str(name, 40) || username, username, role: ['admin', 'driver', 'other'].includes(role) ? role : 'member', active: true, mustChange: true, tokenVersion: 0, ...hashPassword(password) };
    db.users.push(u);
    audit(db, user, 'Gave access to ' + u.name, username);
    return {};
  },

  resetPassword(db, user, { userId, password }) {
    fullOnly(user);
    const u = db.users.find(x => x.id === userId);
    if (!u) throw new AppError('User not found.');
    if (u.role === 'owner' && user.role !== 'owner') throw new AppError('Only the account owner can reset their own password.');
    checkNewPassword(password);
    Object.assign(u, hashPassword(password), { mustChange: u.id !== user.id, tokenVersion: (u.tokenVersion || 0) + 1, failed: 0, lockedUntil: 0 });
    audit(db, user, 'Reset password for ' + u.name);
    return {};
  },

  setUserRole(db, user, { userId, role }) {
    fullOnly(user);
    const u = db.users.find(x => x.id === userId);
    if (!u) throw new AppError('User not found.');
    if (u.role === 'owner') throw new AppError('The account owner\'s role cannot be changed.');
    u.role = ['admin', 'driver', 'other'].includes(role) ? role : 'member';
    u.tokenVersion = (u.tokenVersion || 0) + 1;
    audit(db, user, 'Changed ' + u.name + ' to ' + ({ admin: 'admin', driver: 'driver', other: 'other', member: 'partner' }[u.role]) + ' access');
    return {};
  },

  setUserActive(db, user, { userId, active }) {
    fullOnly(user);
    const u = db.users.find(x => x.id === userId);
    if (!u) throw new AppError('User not found.');
    if (u.role === 'owner') throw new AppError('The account owner cannot be suspended or removed.');
    u.active = !!active;
    u.tokenVersion = (u.tokenVersion || 0) + 1; // signs them out everywhere
    audit(db, user, (active ? 'Restored' : 'Removed') + ' access for ' + u.name);
    return {};
  },

  changePassword(db, user, { current, password }) {
    const u = db.users.find(x => x.id === user.id);
    if (!passwordOk(u, current || '')) throw new AppError('Your current password is not right.');
    checkNewPassword(password);
    Object.assign(u, hashPassword(password), { mustChange: false });
    audit(db, user, 'Changed own password');
    return {};
  },


  // Owner only: permanently remove an invoice (for test or mistaken invoices).
  deleteInvoice(db, user, { invoiceId, confirm }) {
    adminOnly(user);
    const inv = db.invoices.find(x => x.id === invoiceId);
    if (!inv) throw new AppError('That invoice no longer exists.');
    if (parseInt(String(confirm || '').replace(/\D/g, ''), 10) !== inv.no) throw new AppError('Type the invoice number exactly to confirm.');
    if ((inv.payments || []).length) throw new AppError('This invoice has payments recorded. Remove the payments first, then delete it.');
    assertOpen(db, invDates(inv));
    db.invoices = db.invoices.filter(x => x.id !== invoiceId);
    // Unlink anything that pointed at it.
    db.bookings.forEach(b => { if (b.invoiceId === invoiceId) { b.invoiceId = null; if (b.status === 'Invoiced') b.status = 'Done'; else if (['Booked', 'Tentative'].includes(b.status)) b.status = 'Cancelled'; } });
    db.quotes.forEach(q => { if (q.invoiceId === invoiceId) { q.invoiceId = null; q.status = 'Open'; } });
    // If it was the latest number, give that number back.
    const maxLeft = db.invoices.reduce((m, i) => Math.max(m, i.no || 0), 0);
    if (!db.invoices.length) db.nextInvoiceNo = Math.min(db.nextInvoiceNo, inv.no);
    else if (inv.no >= maxLeft && db.nextInvoiceNo > maxLeft + 1) db.nextInvoiceNo = maxLeft + 1;
    audit(db, user, 'Permanently deleted invoice #' + String(inv.no).padStart(3, '0') + ' (' + ((db.clients.find(c => c.id === inv.clientId) || {}).name || 'unknown customer') + ')', '#' + inv.no);
    return { no: inv.no, nextInvoiceNo: db.nextInvoiceNo, fileIds: (inv.attachments || []).map(a => a.id) };
  },

  // ---- merge two customer records that are the same customer (owner) ----
  mergeClients(db, user, { fromId, intoId }) {
    adminOnly(user);
    const from = db.clients.find(c => c.id === fromId), into = db.clients.find(c => c.id === intoId);
    if (!from || !into) throw new AppError('Choose both customers.');
    if (from.id === into.id) throw new AppError('Choose two different customers.');
    let inv = 0, q = 0, bk = 0;
    db.invoices.forEach(i => { if (i.clientId === from.id) { i.clientId = into.id; inv++; } });
    (db.quotes || []).forEach(x => { if (x.clientId === from.id) { x.clientId = into.id; q++; } });
    (db.bookings || []).forEach(b => { if ((b.client || '').trim().toLowerCase() === from.name.trim().toLowerCase()) { b.client = into.name; bk++; } });
    ['phone', 'email', 'address', 'whatsapp'].forEach(k => { if (!into[k] && from[k]) into[k] = from[k]; });
    if (from.notes && from.notes !== into.notes) into.notes = [into.notes, from.notes].filter(Boolean).join('\n');
    db.clients = db.clients.filter(c => c.id !== from.id);
    audit(db, user, 'Merged customer "' + from.name + '" into "' + into.name + '" (' + inv + ' invoices, ' + q + ' quotes, ' + bk + ' bookings)');
    return { invoices: inv, quotes: q, bookings: bk };
  },

  // ---- Chief of Staff connection keys (Claude working in the app): each partner or admin can create their own, and switch it off at any time ----
  createClaudeKey(db, user, { label, allow }) {
    adminOnly(user);
    const u = db.users.find(x => x.id === user.id);
    u.claudeKeys = (u.claudeKeys || []).slice(-4);
    const key = 'tilc_' + crypto.randomBytes(24).toString('hex');
    const all = ['read', 'invoices', 'payments', 'costs', 'bookings', 'drivers', 'customers', 'send', 'monthend'], grant = Array.isArray(allow) ? all.filter(g => allow.includes(g)) : all.filter(g => g !== 'send' && g !== 'monthend');
    const rec = { id: newId('k'), label: str(label, 40) || 'Chief of Staff', hash: crypto.createHash('sha256').update(key).digest('hex'), createdAt: nowIso(), lastUsed: '', allow: grant };
    u.claudeKeys.push(rec);
    audit(db, user, 'Connected a Chief of Staff (' + rec.label + ')');
    return { id: rec.id, key };
  },
  setCosChatAccess(db, user, { allow }) {
    adminOnly(user);
    const u = db.users.find(x => x.id === user.id), all = ['read', 'invoices', 'payments', 'costs', 'bookings', 'drivers', 'customers', 'send', 'monthend'];
    const before = Array.isArray(u.cosAllow) ? u.cosAllow : all.filter(g => g !== 'send' && g !== 'monthend');
    u.cosAllow = all.filter(g => (allow || []).includes(g));
    const on = u.cosAllow.filter(g => !before.includes(g)), off = before.filter(g => !u.cosAllow.includes(g));
    audit(db, user, 'Changed what the Chief of Staff can do in the app chat', '', { details: [on.length ? 'Allowed: ' + on.join(', ') : '', off.length ? 'Stopped: ' + off.join(', ') : ''].filter(Boolean) });
    return {};
  },
  saveCosRules(db, user, { rules }) {
    adminOnly(user);
    const before = db.settings.cosRules || '';
    db.settings.cosRules = str(rules, 2000);
    audit(db, user, 'Updated the Chief of Staff house rules', '', { details: [db.settings.cosRules ? 'Now: ' + db.settings.cosRules.slice(0, 180) : 'Cleared'].concat(before ? ['Was: ' + before.slice(0, 180)] : []) });
    return {};
  },
  setClaudeKeyAccess(db, user, { id, allow }) {
    const u = db.users.find(x => x.id === user.id), k = (u.claudeKeys || []).find(x => x.id === id);
    if (!k) throw new AppError('That connection no longer exists.');
    const all = ['read', 'invoices', 'payments', 'costs', 'bookings', 'drivers', 'customers', 'send', 'monthend'], before = Array.isArray(k.allow) ? k.allow : all.filter(g => g !== 'send' && g !== 'monthend');
    k.allow = all.filter(g => (allow || []).includes(g));
    const on = k.allow.filter(g => !before.includes(g)), off = before.filter(g => !k.allow.includes(g));
    audit(db, user, 'Changed what the Chief of Staff can do (' + k.label + ')', '', { details: [on.length ? 'Allowed: ' + on.join(', ') : '', off.length ? 'Stopped: ' + off.join(', ') : ''].filter(Boolean) });
    return {};
  },
  revokeClaudeKey(db, user, { id }) {
    const u = db.users.find(x => x.id === user.id);
    const k = (u.claudeKeys || []).find(x => x.id === id);
    if (!k) return {};
    u.claudeKeys = u.claudeKeys.filter(x => x.id !== id);
    audit(db, user, 'Switched off a Chief of Staff connection (' + k.label + ')');
    return {};
  },

  // ---- Fuel entered on an invoice job that is also a logged fill-up: move it to "Some paid business costs" ----
  fixJobFuel(db, user, { invoiceId, line }) {
    adminOnly(user);
    const d = jobFuelDuplicates(db).find(x => x.invoiceId === invoiceId && x.line === Number(line));
    if (!d) throw new AppError('Nothing to fix here any more.');
    const inv = db.invoices.find(i => i.id === invoiceId), l = inv.lines[d.line];
    assertOpen(db, [l.date, inv.issueDate]);
    l.costs = Object.assign({}, l.costs, { fuel: 0 });
    // Link only what other invoices have not already covered, so the fill-up is never deducted twice
    const room = round2(d.amount - expenseFunding(db, d.expenseId, inv.id).total);
    if (room > 0.004) {
      const u = inv.useOfFunds && typeof inv.useOfFunds === 'object' ? inv.useOfFunds : { mode: 'full', links: [] };
      u.links = (u.links || []).filter(x => x.expenseId !== d.expenseId).concat([{ expenseId: d.expenseId, amount: room }]);
      if (u.mode === 'full') u.mode = 'part';
      inv.useOfFunds = u;
    }
    stamp(inv, user, false);
    audit(db, user, 'Moved the ' + money(d.amount) + ' fuel on ' + invRef(inv) + ' from the job to "Some paid business costs"', invRef(inv),
      { kind: 'invoice', id: inv.id, details: ['The ' + shortDate(d.expenseDate) + ' fill-up stays a running cost and is counted once', room > 0.004 ? 'Linked ' + money(room) + ' of it to this invoice\'s business costs' : 'It is already linked to another invoice\'s business costs, so nothing more is deducted here'] });
    return {};
  },

  // ---- Inbox: approve or dismiss work the Chief of Staff prepared ----
  inboxDecide(db, user, { id, decision, edits }) {
    adminOnly(user);
    const it = (db.inbox || []).find(x => x.id === id);
    if (!it) throw new AppError('That item is no longer in the Inbox.');
    if (it.status !== 'open') throw new AppError('This has already been ' + it.status + '.');
    if (decision === 'approve' && !liveInbox(db).some(x => x.id === it.id)) { it.status = 'dismissed'; it.doneAt = nowIso(); it.doneBy = 'App'; it.note = 'No longer needed'; throw new AppError('This no longer applies (the invoice or job has changed), so it has been cleared from the Inbox.'); }
    const e = edits || {}, tag = Object.assign({}, user, { name: user.name + ' (via Chief of Staff)' });
    let note = '';
    if (decision === 'approve') {
      if (it.kind === 'invoice') {
        const b = db.bookings.find(x => x.id === it.bookingId);
        if (!b) throw new AppError('That job no longer exists.');
        if (b.status === 'Invoiced') throw new AppError('This job has already been invoiced.');
        const r = actions.saveInvoice(db, tag, { invoice: { client: { name: b.client }, issueDate: e.issueDate || new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10), lines: [bookingLine(db, b)], bookingId: b.id } });
        b.status = 'Invoiced'; b.invoiceId = r.id; note = 'Raised ' + invRef(db.invoices.find(i => i.id === r.id)); it.resultId = r.id;
      } else if (it.kind === 'transfer') {
        const inv = db.invoices.find(x => x.id === it.invoiceId);
        if (!inv) throw new AppError('That invoice no longer exists.');
        actions.savePartnerTx(db, tag, { tx: { date: e.date || new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10), from: it.from, to: it.to, amount: num(e.amount) || transferDue(inv, db, ((db.settings.partners || []).find(p => p.name === it.to) || {}).share || 50), type: 'Profit share', invoiceId: inv.id, method: e.method || 'Bank transfer', reference: str(e.reference, 80) } });
        note = 'Recorded the transfer to ' + it.to;
      } else if (it.kind === 'receipt') {
        const f = Object.assign({}, it.fields || {}, e), date = ISO.test(f.date || '') ? f.date : new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
        let rec;
        if (f.type === 'fuel' && num(f.litres) > 0 && num(f.odometer) > 0) {
          actions.saveFuel(db, tag, { entry: { date, truck: f.truck || 'DAF Truck 1', litres: num(f.litres), cost: num(f.amount), odometer: num(f.odometer), full: true, station: str(f.supplier, 80) } });
          rec = db.fuel[db.fuel.length - 1]; note = 'Fuel log entry saved';
        } else {
          actions.saveExpense(db, tag, { expense: { date, truck: f.truck || 'Both trucks', category: f.category || (f.type === 'fuel' ? 'Fuel' : 'Other'), description: str(f.description || f.supplier || 'Receipt', 200), amount: num(f.amount), paidBy: f.paidBy || 'Business', method: f.method || 'Cash' } });
          rec = db.expenses[db.expenses.length - 1]; note = 'Expense saved';
        }
        if (it.photoId && rec) { rec.attachments = rec.attachments || []; rec.attachments.push({ id: it.photoId, name: 'Receipt photo.jpg', type: 'image/jpeg', size: 0, at: nowIso(), by: user.name, docType: 'Receipt', expires: '' }); }
      } else if (it.kind === 'collect') {
        const inv = db.invoices.find(x => x.id === it.invoiceId);
        if (inv) actions.markSent(db, tag, { invoiceId: inv.id, via: 'Reminder prepared (' + (e.channel === 'email' ? 'Email' : 'WhatsApp') + ')' });
        note = 'Reminder ' + (e.channel === 'email' ? 'emailed' : 'sent by WhatsApp');
      }
    }
    if (it.kind === 'website' && decision !== 'approve') {
      const b = db.bookings.find(x => x.id === it.bookingId);
      if (b && b.status === 'Tentative') { b.status = 'Cancelled'; b.notes = (b.notes ? b.notes + '\n' : '') + user.name + ': declined the website request.'; stamp(b, user, false); }
      note = 'Request declined';
    }
    it.status = decision === 'approve' ? 'approved' : 'dismissed'; it.doneAt = nowIso(); it.doneBy = user.name; it.note = note;
    if (decision !== 'approve') audit(db, user, 'Dismissed from the Inbox: ' + it.title, '', { kind: 'inbox' });
    return { note };
  },

  // ---- month-end: close or reopen one month at a time (owner) ----
  closeMonth(db, user, { month }) {
    adminOnly(user);
    const m = str(month, 7);
    if (!YM.test(m)) throw new AppError('Choose the month.');
    if (m >= new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 7)) throw new AppError('Only months that have finished can be closed.');
    if (isClosed(db, m)) return {};
    db.settings.closedMonths = closedMonths(db).concat([m]).sort();
    db.settings.closedInfo = Object.assign({}, db.settings.closedInfo, { [m]: { closedBy: user.name, closedAt: nowIso() } });
    audit(db, user, 'Closed ' + monthName(m));
    return {};
  },
  reopenMonth(db, user, { month, reason }) {
    adminOnly(user);
    const m = str(month, 7), why = str(reason, 200);
    if (!isClosed(db, m)) return {};
    if (!why) throw new AppError('Say why the month is being reopened. It is kept in the Activity Log.');
    db.settings.closedMonths = closedMonths(db).filter(x => x !== m);
    const info = Object.assign({}, (db.settings.closedInfo || {})[m], { reopenedBy: user.name, reopenedAt: nowIso(), reason: why });
    db.settings.closedInfo = Object.assign({}, db.settings.closedInfo, { [m]: info });
    audit(db, user, 'Reopened ' + monthName(m) + ': ' + why);
    return {};
  },

  // ---- invitations (owner) ----
  createInvite(db, user, { name, role, code }) {
    fullOnly(user);
    const n = str(name, 60); if (!n) throw new AppError('Enter the person\'s name.');
    if (!['member', 'admin', 'driver', 'other'].includes(role)) throw new AppError('Choose a role.');
    if (!/^[a-f0-9]{48}$/.test(String(code || ''))) throw new AppError('Invitation code missing.');
    const inv = { id: newId('iv'), hash: crypto.createHash('sha256').update(code).digest('hex'), name: n, role, expires: new Date(Date.now() + 72 * 3600000).toISOString(), createdBy: user.name, at: nowIso() };
    db.invites.push(inv); audit(db, user, 'Invited ' + n + ' (' + role + ')');
    return { id: inv.id, expires: inv.expires };
  },
  cancelInvite(db, user, { id }) { fullOnly(user); const i = db.invites.find(x => x.id === id); if (!i) throw new AppError('Invitation not found.'); i.usedAt = i.usedAt || 'cancelled'; audit(db, user, 'Cancelled invitation for ' + i.name); return {}; },
  // ---- sessions: see and sign out devices ----
  revokeSession(db, user, { id, others, current }) {
    const u = db.users.find(x => x.id === user.id);
    const before = (u.sessions || []).length;
    if (!others && id === current) throw new AppError('Use Sign Out to sign out of this device.');
    u.sessions = (u.sessions || []).filter(x => others ? x.id === current : x.id !== id);
    if (others && !current) throw new AppError('Sign out and back in once on this device first, so it can stay signed in.');
    audit(db, u, others ? 'Signed out other devices' : 'Signed out a device');
    return { removed: before - u.sessions.length };
  },
  // ---- per-person notification preferences ----
  saveNotify(db, user, { notify }) {
    const n = notify || {}, u = db.users.find(x => x.id === user.id), out = {};
    ['collections', 'bookings', 'maintenance', 'reports', 'security', 'summary'].forEach(k => { out[k] = n[k] !== false; });
    out.summaryFreq = ['weekly', 'monthly', 'both'].includes(n.summaryFreq) ? n.summaryFreq : 'weekly';
    u.notify = out; return {};
  },
  // ---- vehicle incidents and breakdowns ----
  saveIncident(db, user, { incident }) {
    const x0 = incident || {};
    const rec = { truck: str(x0.truck, 40), date: date(x0.date, 'date'), type: str(x0.type, 40) || 'Breakdown', location: str(x0.location, 80), description: str(x0.description, 400),
      estimate: num(x0.estimate), status: ['Open', 'Awaiting repair', 'Resolved'].includes(x0.status) ? x0.status : 'Open',
      offFrom: x0.offFrom && ISO.test(x0.offFrom) ? x0.offFrom : '', offTo: x0.offTo && ISO.test(x0.offTo) ? x0.offTo : '' };
    if (!(db.settings.vehicles || []).some(v => v.id === rec.truck)) throw new AppError('Choose the vehicle.');
    if (!rec.description) throw new AppError('Describe what happened.');
    if (rec.offFrom && rec.offTo && rec.offTo < rec.offFrom) throw new AppError('The truck cannot be back before it went off the road.');
    let x;
    if (x0.id) { x = db.incidents.find(z => z.id === x0.id); if (!x) throw new AppError('That incident no longer exists.'); }
    else { x = { id: newId('in') }; db.incidents.push(x); }
    Object.assign(x, rec); stamp(x, user, !x0.id);
    audit(db, user, (x0.id ? 'Updated ' : 'Recorded ') + rec.type.toLowerCase() + ' on ' + rec.truck, rec.date);
    return { id: x.id };
  },
  deleteIncident(db, user, { id }) { adminOnly(user); const x = db.incidents.find(z => z.id === id); if (!x) throw new AppError('That incident no longer exists.'); db.incidents = db.incidents.filter(z => z.id !== id); audit(db, user, 'Deleted incident on ' + x.truck); return {}; },

  // ---- each person's own display preferences (Home layout, theme, density) ----
  savePrefs(db, user, { prefs }) {
    const p = prefs || {}, u = db.users.find(x => x.id === user.id);
    const list = (v, max) => Array.isArray(v) ? v.map(x => str(x, 20)).filter(Boolean).slice(0, max) : undefined;
    const out = Object.assign({}, u.prefs || {});
    if (list(p.homeOrder, 40)) out.homeOrder = list(p.homeOrder, 40);
    if (list(p.homeOff, 40)) out.homeOff = list(p.homeOff, 40);
    if (list(p.home2Order, 40)) out.home2Order = list(p.home2Order, 40);
    if (list(p.home2Off, 40)) out.home2Off = list(p.home2Off, 40);
    if (list(p.quick, 20)) out.quick = list(p.quick, 20);
    if (p.hideAmounts !== undefined) out.hideAmounts = !!p.hideAmounts;
    if (p.reduceMotion !== undefined) out.reduceMotion = !!p.reduceMotion;
    if (['comfortable', 'compact'].includes(p.density)) out.density = p.density;
    if (['auto', 'light', 'dark'].includes(p.theme)) out.theme = p.theme;
    u.prefs = out;
    return {};
  },

  // ---- cash flow forecast assumptions (partners); the opening balance must be confirmed by a person ----
  saveForecast(db, user, { forecast }) {
    const f = forecast || {}, old = db.settings.forecast || {};
    const pick = (k, d, max) => f[k] === undefined ? (old[k] !== undefined ? old[k] : d) : Math.max(0, Math.min(max, parseInt(f[k], 10) || 0));
    const out = { baseDelay: pick('baseDelay', 0, 120), cautiousDelay: pick('cautiousDelay', 14, 120), optimisticRecovery: pick('optimisticRecovery', 50, 100),
      partnerTransfers: f.partnerTransfers === undefined ? old.partnerTransfers !== false : f.partnerTransfers !== false, runningCosts: f.runningCosts === undefined ? old.runningCosts !== false : f.runningCosts !== false };
    if (f.openingBalance === null || f.openingBalance === '' || f.openingBalance === undefined) Object.assign(out, { openingBalance: null, openingDate: '', confirmedBy: '' });
    else {
      out.openingBalance = num(f.openingBalance);
      const same = old.openingBalance === out.openingBalance;
      out.openingDate = same && old.openingDate ? old.openingDate : new Date().toISOString().slice(0, 10);
      out.confirmedBy = same && old.confirmedBy ? old.confirmedBy : user.name;
    }
    db.settings.forecast = out;
    audit(db, user, 'Updated cash flow forecast settings' + (out.openingBalance != null && old.openingBalance !== out.openingBalance ? ' (opening balance EC$' + out.openingBalance.toFixed(2) + ')' : ''));
    return {};
  },

  // ---- how a paid invoice's money was used: shared, partly used for business costs, or kept ----
  setInvoiceFunds(db, user, { invoiceId, mode, links }) {
    const inv = db.invoices.find(i => i.id === invoiceId);
    if (!inv || inv.void) throw new AppError('That invoice no longer exists.');
    if (calcBalance(inv) > 0.009) throw new AppError('Record the customer payment first.');
    const m = ['full', 'part', 'all'].includes(mode) ? mode : 'full';
    const clean = m === 'full' ? [] : (Array.isArray(links) ? links : []).map(l => ({ expenseId: str(l.expenseId, 40), amount: round2(num(l.amount)) })).filter(l => l.amount > 0);
    const seen = new Set();
    clean.forEach(l => {
      const e = db.expenses.find(x => x.id === l.expenseId && !x.void);
      if (!e) throw new AppError('A linked expense no longer exists.');
      if (seen.has(e.id)) throw new AppError('An expense is linked twice.'); seen.add(e.id);
      const other = expenseFunding(db, e.id, inv.id).total;
      if (l.amount > round2(e.amount - other) + 0.005) throw new AppError(e.description + ': only EC$' + Math.max(0, e.amount - other).toFixed(2) + ' of it is left to be paid from an invoice.');
    });
    const total = round2(clean.reduce((t, l) => t + l.amount, 0)), profit = invJobProfit(inv);
    if (total > Math.max(0, profit) + 0.005) throw new AppError('The linked amounts (EC$' + total.toFixed(2) + ') are more than this invoice\'s job profit (EC$' + profit.toFixed(2) + ').');
    inv.useOfFunds = { mode: m, links: clean, by: user.name, at: nowIso() };
    audit(db, user, m === 'full' ? 'Set invoice money to be shared as normal' : m === 'all' ? 'Kept invoice money for business costs' : 'Linked EC$' + total.toFixed(2) + ' of business costs to the invoice', '#' + String(inv.no).padStart(3, '0'));
    return {};
  },

  // ---- partner transactions: transfers and settlements between the partners (never business expenses) ----
  savePartnerTx(db, user, { tx }) {
    const t = tx || {};
    const names = (db.settings.partners || []).map(p => p.name);
    const rec = { date: date(t.date, 'date'), from: str(t.from, 40), to: str(t.to, 40), amount: num(t.amount),
      type: ['Profit share', 'Expense settlement', 'Other'].includes(t.type) ? t.type : 'Other',
      invoiceId: str(t.invoiceId, 40), method: str(t.method, 40) || 'Bank transfer', reference: str(t.reference, 80), note: str(t.note, 300) };
    if (rec.amount <= 0) throw new AppError('Enter the amount transferred.');
    if (!names.includes(rec.from) || !names.includes(rec.to) || rec.from === rec.to) throw new AppError('Choose who paid and who received it.');
    if (rec.invoiceId) {
      const inv = db.invoices.find(i => i.id === rec.invoiceId);
      if (!inv) throw new AppError('That invoice no longer exists.');
      if (calcBalance(inv) > 0.009) throw new AppError('Record the customer payment first; the transfer follows once the invoice is paid.');
    }
    let x;
    if (t.id) { x = db.partnerTx.find(z => z.id === t.id); if (!x) throw new AppError('That transaction no longer exists.'); }
    else { x = { id: newId('pt') }; db.partnerTx.push(x); }
    Object.assign(x, rec); stamp(x, user, !t.id);
    audit(db, user, (t.id ? 'Edited' : 'Recorded') + ' partner transfer EC$' + rec.amount.toFixed(2) + ' from ' + rec.from + ' to ' + rec.to, rec.invoiceId ? '#' + ((db.invoices.find(i => i.id === rec.invoiceId) || {}).no || '') : '');
    if (rec.invoiceId) inboxClose(db, 'tr:' + rec.invoiceId, 'Transfer recorded');
    return { id: x.id };
  },

  deletePartnerTx(db, user, { id }) {
    adminOnly(user);
    const x = db.partnerTx.find(z => z.id === id);
    if (!x) throw new AppError('That transaction no longer exists.');
    db.partnerTx = db.partnerTx.filter(z => z.id !== id);
    audit(db, user, 'Deleted partner transfer EC$' + x.amount.toFixed(2) + ' (' + x.date + ')');
    return {};
  },

  // ---- driver pay: what was paid to each driver (owed = their driver fees on jobs, less these payments) ----
  saveDriverPay(db, user, { pay }) {
    const p = pay || {};
    const drv = (db.settings.drivers || []).find(d => d.id === p.driverId);
    if (!drv) throw new AppError('Choose the driver.');
    const rec = { driverId: drv.id, date: date(p.date, 'date'), amount: num(p.amount), method: str(p.method, 40) || 'Cash', paidBy: str(p.paidBy, 40), note: str(p.note, 300) };
    if (rec.amount <= 0) throw new AppError('Enter the amount paid.');
    let x;
    if (p.id) { x = db.driverPay.find(z => z.id === p.id); if (!x) throw new AppError('That payment no longer exists.'); }
    else { x = { id: newId('dp') }; db.driverPay.push(x); }
    Object.assign(x, rec); stamp(x, user, !p.id);
    audit(db, user, (p.id ? 'Edited' : 'Recorded') + ' driver payment EC$' + rec.amount.toFixed(2) + ' to ' + drv.name);
    return { id: x.id };
  },

  deleteDriverPay(db, user, { id }) {
    adminOnly(user);
    const x = db.driverPay.find(z => z.id === id);
    if (!x) throw new AppError('That payment no longer exists.');
    db.driverPay = db.driverPay.filter(z => z.id !== id);
    audit(db, user, 'Deleted driver payment EC$' + x.amount.toFixed(2));
    return {};
  },

  // ---- quotes ----
  saveQuote(db, user, { quote }) {
    if (!quote) throw new AppError('Nothing to save.');
    const lines = (quote.lines || []).map(l => cleanLine(l, db.settings));
    if (!lines.length) throw new AppError('Add at least one line to the quote.');
    requireDriverFees(lines, quote.id ? (db.quotes.find(x => x.id === quote.id) || {}).lines : null);
    const client = upsertClient(db, quote.client || {}, user);
    const issueDate = date(quote.issueDate, 'quote date');
    const validUntil = quote.validUntil ? date(quote.validUntil, 'valid-until date') : addDays(issueDate, db.settings.quoteDays || 30);
    let q;
    if (quote.id) {
      q = db.quotes.find(x => x.id === quote.id);
      if (!q) throw new AppError('That quote no longer exists.');
      if (q.status === 'Accepted') throw new AppError('This quote has already become an invoice.');
    } else {
      q = { id: newId('q'), no: db.nextQuoteNo++, status: 'Open', sent: [] };
      db.quotes.push(q);
    }
    Object.assign(q, { clientId: client.id, issueDate, validUntil, lines, notes: str(quote.notes, 500), internalNotes: str(quote.internalNotes, 1000) });
    stamp(q, user, !quote.id);
    audit(db, user, (quote.id ? 'Edited quote Q' : 'Created quote Q') + q.no + ' for ' + client.name + ', ' + money(linesTotal(lines)), 'Q' + q.no,
      { kind: 'quote', id: q.id, details: lines.map(l => 'Job: ' + describeLine(db, l)).concat(['Valid until ' + shortDate(validUntil)]) });
    return { id: q.id, no: q.no };
  },

  setQuoteStatus(db, user, { quoteId, status }) {
    const q = db.quotes.find(x => x.id === quoteId);
    if (!q) throw new AppError('That quote no longer exists.');
    if (!['Open', 'Declined'].includes(status)) throw new AppError('Unknown status.');
    if (q.status === 'Accepted') throw new AppError('This quote has already become an invoice.');
    q.status = status; stamp(q, user, false);
    audit(db, user, 'Marked quote ' + status.toLowerCase(), 'Q' + q.no);
    return {};
  },

  deleteQuote(db, user, { quoteId }) {
    const q = db.quotes.find(x => x.id === quoteId);
    if (!q) throw new AppError('That quote no longer exists.');
    if (q.status === 'Accepted') throw new AppError('This quote has become an invoice and is kept for the record.');
    db.quotes = db.quotes.filter(x => x.id !== quoteId);
    audit(db, user, 'Deleted quote', 'Q' + q.no);
    return {};
  },

  convertQuote(db, user, { quoteId, jobDate }) {
    const q = db.quotes.find(x => x.id === quoteId);
    if (!q) throw new AppError('That quote no longer exists.');
    if (q.status === 'Accepted') throw new AppError('This quote has already become an invoice.');
    const d = jobDate ? date(jobDate, 'job date') : new Date().toISOString().slice(0, 10);
    assertOpen(db, [d]);
    q.lines.forEach(l => {
      if ((l.costs || {}).driver > 0) return;
      const rate = (db.settings.routeRates || []).find(r => r.route === l.route);
      if (rate && rate.driver > 0) { l.costs = Object.assign({}, l.costs, { driver: rate.driver }); return; }
      throw new AppError('Add the driver fee to this quote (Edit quote) before turning it into an invoice.');
    });
    const inv = { id: newId('i'), no: db.nextInvoiceNo++, clientId: q.clientId, issueDate: d, dueDate: addDays(d, db.settings.paymentDays),
      lines: q.lines.map(l => ({ ...l, id: newId('l'), date: d, bookingId: '' })), notes: q.notes, internalNotes: (q.internalNotes ? q.internalNotes + ' | ' : '') + 'From quote Q' + q.no,
      payments: [], sent: [], void: null, fromQuote: q.id };
    stamp(inv, user, true);
    db.invoices.push(inv);
    syncBookingsFromInvoice(db, user, inv, null);
    q.status = 'Accepted'; q.invoiceId = inv.id; stamp(q, user, false);
    audit(db, user, 'Turned quote Q' + q.no + ' into invoice ' + invRef(inv) + ' for ' + clientName(db, inv.clientId) + ', ' + money(linesTotal(inv.lines)), invRef(inv), { kind: 'invoice', id: inv.id, details: inv.lines.map(l => 'Job: ' + describeLine(db, l)) });
    return { id: inv.id, no: inv.no };
  },

  markQuoteSent(db, user, { quoteId, via }) {
    const q = db.quotes.find(x => x.id === quoteId);
    if (!q) throw new AppError('That quote no longer exists.');
    q.sent.push({ at: nowIso(), by: user.name, via: str(via, 40) || 'Shared' });
    return {};
  },

  // ---- truck reminders ----
  saveReminder(db, user, { reminder }) {
    const r = reminder || {};
    const rec = { truck: str(r.truck, 40) || 'DAF Truck 1', type: str(r.type, 60) || 'Other', due: r.due ? date(r.due, 'due date') : '',
      dueKm: Math.max(0, Math.round(num(r.dueKm))), everyKm: Math.max(0, Math.round(num(r.everyKm))),
      repeatMonths: Math.max(0, Math.min(60, parseInt(r.repeatMonths, 10) || 0)), note: str(r.note, 300), expectedCost: num(r.expectedCost) };
    if (!rec.due && !rec.dueKm) throw new AppError('Give a due date, a due mileage, or both.');
    let x;
    if (r.id) { x = db.reminders.find(z => z.id === r.id); if (!x) throw new AppError('That reminder no longer exists.'); }
    else { x = { id: newId('r'), history: [] }; db.reminders.push(x); }
    Object.assign(x, rec);
    stamp(x, user, !r.id);
    audit(db, user, (r.id ? 'Edited' : 'Added') + ' reminder: ' + rec.type, rec.truck);
    return { id: x.id };
  },

  completeReminder(db, user, { id, doneDate, cost, method, odometer }) {
    const x = db.reminders.find(z => z.id === id);
    if (!x) throw new AppError('That reminder no longer exists.');
    const done = doneDate ? date(doneDate, 'date done') : new Date().toISOString().slice(0, 10);
    if (num(cost) > 0) assertOpen(db, [done]);
    x.history = x.history || [];
    x.history.unshift({ due: x.due, dueKm: x.dueKm, done, odometer: Math.round(num(odometer)) || 0, by: user.name, cost: num(cost) });
    let expenseId = null;
    if (num(cost) > 0) {
      const e = { id: newId('e'), date: done, truck: x.truck, category: /insur/i.test(x.type) ? 'Insurance' : /licen|tax|inspect/i.test(x.type) ? 'Licensing' : 'Maintenance',
        description: x.type + (x.note ? ' - ' + x.note : ''), amount: num(cost), method: str(method, 40) || 'Cash', paidBy: '', notes: 'From reminder', void: null };
      stamp(e, user, true); db.expenses.push(e); expenseId = e.id;
    }
    const odo = Math.round(num(odometer)) || latestOdometer(db, x.truck);
    if (x.repeatMonths || x.everyKm) {
      if (x.repeatMonths && x.due) {
        const [y, m, d] = x.due.split('-').map(Number);
        x.due = new Date(Date.UTC(y, m - 1 + x.repeatMonths, d)).toISOString().slice(0, 10);
      }
      if (x.everyKm) x.dueKm = (odo || x.dueKm || 0) + x.everyKm;
    } else {
      db.reminders = db.reminders.filter(z => z.id !== id);
    }
    audit(db, user, 'Completed ' + x.type, x.truck);
    return { expenseId };
  },

  deleteReminder(db, user, { id }) {
    const x = db.reminders.find(z => z.id === id);
    if (!x) throw new AppError('That reminder no longer exists.');
    db.reminders = db.reminders.filter(z => z.id !== id);
    audit(db, user, 'Deleted reminder: ' + x.type, x.truck);
    return {};
  },

  // ---- partner capital records ----
  saveCapital(db, user, { entry }) {
    const e = entry || {};
    const amount = num(e.amount);
    if (amount <= 0) throw new AppError('Enter the EC$ value.');
    const rec = { partner: str(e.partner, 40), type: e.type === 'drawing' ? 'drawing' : 'contribution', truck: str(e.truck, 40), item: str(e.item, 120),
      original: str(e.original, 60), gbp: num(e.gbp), amount, date: e.date ? date(e.date, 'date') : '', notes: str(e.notes, 1500) };
    if (!rec.partner) throw new AppError('Choose the partner.');
    if (!rec.item) rec.item = rec.type === 'drawing' ? 'Profit paid out' : 'Contribution';
    let x;
    if (e.id) { x = db.capital.find(z => z.id === e.id); if (!x) throw new AppError('That record no longer exists.'); }
    else { x = { id: newId('k') }; db.capital.push(x); }
    Object.assign(x, rec);
    stamp(x, user, !e.id);
    audit(db, user, (e.id ? 'Edited ' : 'Added ') + rec.type + ' for ' + rec.partner, 'EC$' + amount.toFixed(2));
    return { id: x.id };
  },

  deleteCapital(db, user, { id }) {
    const x = db.capital.find(z => z.id === id);
    if (!x) throw new AppError('That record no longer exists.');
    db.capital = db.capital.filter(z => z.id !== id);
    audit(db, user, 'Deleted ' + x.type + ' for ' + x.partner, x.item);
    return {};
  },

  // ---- attachment records (file contents live in a separate store) ----
  addAttachment(db, user, { target, file }) {
    if (user.role === 'driver' && !['booking', 'fuel', 'incident'].includes(target && target.kind)) throw new AppError('Your access does not include that.', 403);
    const rec = findTarget(db, target);
    rec.attachments = rec.attachments || [];
    if (rec.attachments.length >= (target.kind === 'vehicle' ? 60 : 10)) throw new AppError('No more room for files on this record.');
    rec.attachments.push({ id: str(file.id, 60), name: str(file.name, 120), type: str(file.type, 60), size: Number(file.size) || 0, at: nowIso(), by: user.name,
      docType: str(file.docType, 40), expires: file.expires && ISO.test(file.expires) ? file.expires : '' });
    audit(db, user, 'Attached ' + str(file.name, 120), target.kind);
    return {};
  },

  removeAttachment(db, user, { target, fileId }) {
    const rec = findTarget(db, target);
    rec.attachments = (rec.attachments || []).filter(a => a.id !== fileId);
    audit(db, user, 'Removed attachment', target.kind);
    return {};
  },


  // ---- bookings (jobs planned ahead) ----
  saveBooking(db, user, { booking }) {
    const b = booking || {};
    const driver = user.role === 'driver';
    const rec = {
      date: date(b.date, 'job date'), time: str(b.time, 10), truck: str(b.truck, 40) || 'DAF Truck 1', route: str(b.route, 80),
      client: str(b.client, 100), phone: str(b.phone, 40), load: str(b.load, 80), title: str(b.title, 120), sailing: str(b.sailing, 120),
      notes: str(b.notes, 1000), driverId: str(b.driverId, 40)
    };
    if (!rec.client) throw new AppError('Enter the customer.');
    let x;
    if (b.id) {
      x = db.bookings.find(z => z.id === b.id);
      if (!x) throw new AppError('That booking no longer exists.');
      if (x.status === 'Invoiced') throw new AppError('This job has been invoiced; edit the invoice instead.');
    } else {
      x = { id: newId('b'), status: b.status === 'Done' ? 'Done' : b.status === 'Tentative' ? 'Tentative' : 'Booked', reportedBy: '' };
      db.bookings.push(x);
      if (x.status === 'Done') { x.doneAt = nowIso(); x.reportedBy = user.name; }
    }
    if (!driver) { rec.price = num(b.price); rec.qty = num(b.qty) || 1; rec.category = str(b.category, 60) || 'Building Materials';
      rec.costs = COST_KEYS.reduce((o, k) => { o[k] = num(b.costs && b.costs[k]); return o; }, {}); rec.driverId = str(b.driverId, 40); }
    else if (b.costs) { rec.costs = Object.assign({}, x.costs || {}, { fuel: num(b.costs.fuel), boat: num(b.costs.boat) }); }
    Object.assign(x, rec);
    stamp(x, user, !b.id);
    if (b.id && ['Tentative', 'Booked'].includes(b.status) && ['Tentative', 'Booked'].includes(x.status) && user.role !== 'driver') x.status = b.status;
    audit(db, user, (b.id ? 'Edited booking' : (x.status === 'Done' ? 'Reported job' : 'Booked job')) + ' for ' + rec.client, rec.date);
    // Keep the invoice in step: raise one for a confirmed job, or carry the changes to the existing one
    let linked = '';
    if (x.invoiceId) linked = syncInvoiceFromBooking(db, x);
    else { const r = invoiceFromBooking(db, user, x); if (r) linked = 'Raised ' + invRef(db.invoices.find(i => i.id === r.id)); else if (x.invoiceProblem) linked = 'Invoice not raised: ' + x.invoiceProblem + ' It is waiting in the Inbox.'; }
    return { id: x.id, linked };
  },

  setBookingStatus(db, user, { id, status, note }) {
    const x = db.bookings.find(z => z.id === id);
    if (!x) throw new AppError('That booking no longer exists.');
    if (x.status === 'Invoiced') throw new AppError('This job has already been invoiced.');
    // A booking that already has its invoice: done means done and invoiced; cancelled cancels the invoice if nothing has been paid
    if (x.invoiceId && status === 'Done') { x.status = 'Invoiced'; x.doneAt = nowIso(); x.reportedBy = user.name; if (note) x.notes = (x.notes ? x.notes + '\n' : '') + user.name + ': ' + str(note, 500); stamp(x, user, false); audit(db, user, 'Marked booking done', x.client); return { linked: 'Already invoiced' }; }
    if (x.invoiceId && status === 'Cancelled') {
      const inv = db.invoices.find(i => i.id === x.invoiceId);
      if (inv && !inv.void && !(inv.payments || []).length && inv.lines.length === 1 && !closedMonths(db).includes(String(inv.issueDate).slice(0, 7))) {
        inv.void = { at: nowIso(), by: user.name, reason: 'Booking cancelled' }; stamp(inv, user, false);
        audit(db, user, 'Cancelled invoice ' + invRef(inv) + ' because its booking was cancelled', invRef(inv), { kind: 'invoice', id: inv.id });
      }
    }
    if (!['Tentative', 'Booked', 'Done', 'Cancelled'].includes(status)) throw new AppError('Unknown status.');
    if (user.role === 'driver' && status === 'Cancelled') throw new AppError('Ask the office to cancel a booking.');
    x.status = status;
    if (status === 'Done') { x.doneAt = nowIso(); x.reportedBy = user.name; }
    let linked = '';
    if (['Booked', 'Done'].includes(status) && !x.invoiceId) {
      if (autoLinkOn(db)) { const r = invoiceFromBooking(db, user, x); linked = r ? 'Raised ' + invRef(db.invoices.find(i => i.id === r.id)) : 'Invoice waiting in the Inbox'; }
      else if (status === 'Done' && apMode(db, 'invoice') === 'approve') apInvoiceItem(db, x);
    }
    if (note) x.notes = (x.notes ? x.notes + '\n' : '') + user.name + ': ' + str(note, 500);
    stamp(x, user, false);
    audit(db, user, 'Marked booking ' + status.toLowerCase(), x.client);
    return { linked };
  },

  deleteBooking(db, user, { id }) {
    const x = db.bookings.find(z => z.id === id);
    if (!x) throw new AppError('That booking no longer exists.');
    if (x.status === 'Invoiced') throw new AppError('This job has been invoiced and is kept for the record.');
    db.bookings = db.bookings.filter(z => z.id !== id);
    audit(db, user, 'Deleted booking', x.client);
    return {};
  },

  // ---- fuel and mileage ----
  saveFuel(db, user, { entry }) {
    const e = entry || {};
    const litres = num(e.litres), cost = num(e.cost), odometer = Math.round(num(e.odometer));
    if (litres <= 0) throw new AppError('Enter the litres.');
    if (odometer <= 0) throw new AppError('Enter the odometer reading.');
    const rec = { date: date(e.date, 'date'), truck: str(e.truck, 40) || 'DAF Truck 1', litres, cost, odometer, full: e.full !== false, station: str(e.station, 80), notes: str(e.notes, 300), driverId: str(e.driverId, 40) };
    if (litres > 1500) throw new AppError('That is more litres than a truck tank holds. Check the figure.');
    const prev = db.fuel.filter(f => f.truck === rec.truck && f.id !== e.id && f.date <= rec.date).sort((a, b) => a.odometer - b.odometer).pop();
    if (prev && odometer < prev.odometer) throw new AppError('That odometer reading is lower than the last one for this truck (' + prev.odometer + ').');
    let x;
    if (e.id) { x = db.fuel.find(z => z.id === e.id); if (!x) throw new AppError('That entry no longer exists.'); }
    else { x = { id: newId('fu') }; db.fuel.push(x); }
    Object.assign(x, rec);
    stamp(x, user, !e.id);
    // The same fill-up already entered as a fuel expense: link to it instead of adding a second one
    const sameExp = !e.id && e.asExpense && cost > 0 ? (db.expenses || []).find(z => !z.void && /fuel/i.test(z.category || '') && Math.abs(num(z.amount) - cost) < 0.01 && (!z.truck || z.truck === rec.truck || z.truck === 'Both trucks') && Math.abs((Date.parse(z.date) - Date.parse(rec.date)) / 864e5) <= 3 && !db.fuel.some(f => f.expenseId === z.id)) : null;
    if (sameExp) { x.expenseId = sameExp.id; e.asExpense = false; }
    if (!e.id && e.asExpense && cost > 0 && user.role !== 'driver') {
      assertOpen(db, [rec.date]);
      const ex = { id: newId('e'), date: rec.date, truck: rec.truck, category: 'Fuel', description: litres + ' L fuel' + (rec.station ? ' at ' + rec.station : ''), amount: cost, method: 'Cash', paidBy: '', notes: 'From fuel log', void: null };
      stamp(ex, user, true); db.expenses.push(ex); x.expenseId = ex.id;
    }
    audit(db, user, (e.id ? 'Edited' : 'Logged') + ' fuel ' + litres + ' L', rec.truck);
    return { id: x.id };
  },

  deleteFuel(db, user, { id }) {
    const x = db.fuel.find(z => z.id === id);
    if (!x) throw new AppError('That entry no longer exists.');
    if (user.role === 'driver' && x.createdBy !== user.name) throw new AppError('Ask the office to remove this entry.');
    db.fuel = db.fuel.filter(z => z.id !== id);
    audit(db, user, 'Deleted fuel entry', x.truck);
    return {};
  },

  // ---- phone notifications ----
  savePushSub(db, user, { sub, prefs, tz }) {
    if (!sub || !sub.endpoint || !sub.keys) throw new AppError('Notifications could not be set up on this device.');
    db.pushSubs = db.pushSubs.filter(p => p.endpoint !== sub.endpoint);
    db.pushSubs.push({ userId: user.id, endpoint: str(sub.endpoint, 1000), keys: { p256dh: str(sub.keys.p256dh, 200), auth: str(sub.keys.auth, 100) },
      prefs: Object.assign({ overdue: true, reminders: true, weekly: true, bookings: true, messages: true }, prefs || {}), tz: str(tz, 60), at: nowIso() });
    return {};
  },

  updatePushPrefs(db, user, { endpoint, prefs }) {
    const p = db.pushSubs.find(x => x.endpoint === endpoint && x.userId === user.id);
    if (!p) throw new AppError('Notifications are not switched on for this device.');
    p.prefs = Object.assign(p.prefs || {}, prefs || {});
    return {};
  },

  removePushSub(db, user, { endpoint }) {
    db.pushSubs = db.pushSubs.filter(p => !(p.endpoint === endpoint && p.userId === user.id));
    return {};
  },

  importData(db, user, { payload, replace }) {
    fullOnly(user);
    const p = payload || {};
    const hasData = db.invoices.length || db.expenses.length || db.startup.length;
    if (hasData && !replace) throw new AppError('The app already holds records. Tick "Replace existing records" to import anyway.');
    const clients = [], invoices = [], expenses = [], startup = [];
    const clientByName = {};
    (p.invoices || []).forEach(src => {
      const name = str(src.client, 100) || 'Unknown customer';
      let c = clientByName[name.toLowerCase()];
      if (!c) { c = { id: newId('c'), name, phone: '', email: '', address: '', notes: '', createdBy: user.name, createdAt: nowIso() }; clientByName[name.toLowerCase()] = c; clients.push(c); }
      const lines = (src.lines || []).map(l => cleanLine(l, db.settings));
      if (!lines.length) return;
      const issueDate = date(src.issueDate, 'invoice date');
      invoices.push({
        id: newId('i'), no: parseInt(src.no, 10) || 0, clientId: c.id, issueDate,
        dueDate: addDays(issueDate, db.settings.paymentDays), lines, notes: str(src.notes, 500), internalNotes: str(src.internalNotes, 1000),
        payments: (src.payments || []).map(x => ({ id: newId('p'), date: date(x.date, 'payment date'), amount: num(x.amount), method: str(x.method, 40), note: str(x.note, 200), by: 'Import', at: nowIso() })),
        sent: [], void: null, createdBy: 'Import', createdAt: nowIso(), updatedBy: 'Import', updatedAt: nowIso()
      });
    });
    (p.expenses || []).forEach(e => {
      const amount = num(e.amount); if (amount <= 0) return;
      expenses.push({ id: newId('e'), date: date(e.date, 'date'), truck: str(e.truck, 40), category: str(e.category, 60), description: str(e.description, 200) || str(e.category, 60), amount, method: str(e.method, 40), paidBy: '', notes: str(e.notes, 500), void: null, createdBy: 'Import', createdAt: nowIso() });
    });
    (p.startup || []).forEach(s => {
      const amount = num(s.amount); if (amount <= 0) return;
      startup.push({ id: newId('s'), date: '', truck: str(s.truck, 40), category: str(s.category, 60), description: str(s.description, 200) || str(s.category, 60), amount, original: str(s.original, 60), paidBy: str(s.paidBy, 40), notes: str(s.notes, 1500), createdBy: 'Import', createdAt: nowIso() });
    });
    const capital = [];
    (p.capital || []).forEach(k => {
      const amount = num(k.amount); if (amount <= 0) return;
      capital.push({ id: newId('k'), partner: str(k.partner, 40), type: 'contribution', truck: str(k.truck, 40), item: str(k.item, 120), original: str(k.original, 60),
        gbp: num(k.gbp), amount, date: '', notes: str(k.notes, 1500), createdBy: 'Import', createdAt: nowIso() });
    });
    if (!invoices.length && !expenses.length) throw new AppError('No records were found in that file.');
    db.clients = clients; db.invoices = invoices; db.expenses = expenses; db.startup = startup;
    if (capital.length) db.capital = capital;
    if (num(p.gbpRate) > 0) db.settings.gbpRate = num(p.gbpRate);
    db.nextInvoiceNo = Math.max(db.nextInvoiceNo, invoices.reduce((m, i) => Math.max(m, i.no), 0) + 1);
    audit(db, user, 'Imported workbook: ' + invoices.length + ' invoices, ' + expenses.length + ' expenses, ' + startup.length + ' start-up items');
    return { invoices: invoices.length, expenses: expenses.length, startup: startup.length, clients: clients.length, capital: capital.length };
  }
};

// ---- closed months: once a month is closed, nothing dated in it can change ----
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const YM = /^\d{4}-\d{2}$/;
export const monthName = ym => MONTHS[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4);
export function closedMonths(db) { return ((db.settings && db.settings.closedMonths) || []).filter(m => YM.test(m)); }
export const isClosed = (db, ym) => closedMonths(db).includes(ym);
/** Kept for anything older that asks for a single cut-off: the latest closed month's last day. */
export function lockEnd(db) {
  const c = closedMonths(db).sort(); if (!c.length) return '';
  const [y, mo] = c[c.length - 1].split('-').map(Number);
  return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
}
function assertOpen(db, dates) {
  const hit = (dates || []).filter(Boolean).map(d => String(d).slice(0, 7)).find(m => isClosed(db, m));
  if (hit) throw new AppError(monthName(hit) + ' is closed, so records dated in it can no longer be changed. Reopen the month under Manage, Month-End if a correction is needed.');
}
const invDates = inv => [inv.issueDate].concat((inv.lines || []).map(l => l.date));

function findInvoice(db, id) {
  const inv = db.invoices.find(x => x.id === id);
  if (!inv) throw new AppError('That invoice no longer exists.');
  if (inv.void) throw new AppError('That invoice has been cancelled.');
  return inv;
}
function findTarget(db, t) {
  if (t && t.kind === 'vehicle') { const v = (db.settings.vehicles || []).find(x => x.id === t.id); if (!v) throw new AppError('That vehicle no longer exists.'); return v; }
  const list = { invoice: db.invoices, expense: db.expenses, quote: db.quotes, booking: db.bookings, fuel: db.fuel, incident: db.incidents }[t && t.kind];
  const rec = list && list.find(x => x.id === t.id);
  if (!rec) throw new AppError('That record no longer exists.');
  return rec;
}
export function latestOdometer(db, truck) {
  return (db.fuel || []).filter(f => f.truck === truck).reduce((m, f) => Math.max(m, f.odometer || 0), 0);
}
export const OTHER_ACTIONS = ['savePrefs', 'saveNotify', 'revokeSession', 'changePassword', 'savePushSub', 'updatePushPrefs', 'removePushSub'];
export const DRIVER_ACTIONS = ['savePrefs', 'saveNotify', 'revokeSession', 'saveIncident', 'addAttachment', 'saveBooking', 'setBookingStatus', 'saveFuel', 'deleteFuel', 'changePassword', 'savePushSub', 'updatePushPrefs', 'removePushSub', 'markSent'];
function ownerOnly(user) { if (user.role !== 'owner') throw new AppError('Only the account owner can do that.', 403); }
/** Partners: everything except overall control (team access, restoring a backup, importing). */
function adminOnly(user) { if (!['owner', 'member', 'admin'].includes(user.role)) throw new AppError('Your access does not include that.', 403); }
/** Overall control (team access, ownership shares, importing): the owner and partners, not admins. */
function fullOnly(user) { if (user.role !== 'owner' && user.role !== 'member') throw new AppError('Only a partner can do that.', 403); }

/** What the app receives: everything except password data. */
export function clientView(db, user) {
  if (user.role === 'driver') {
    const s = db.settings;
    return {
      me: publicUser(user),
      settings: { businessName: s.businessName, phone: s.phone, partners: [], defaultPrice: 0, paymentDays: s.paymentDays, vehicles: s.vehicles, drivers: (s.drivers || []).map(d => ({ id: d.id, name: d.name })) },
      clients: db.clients.map(c => ({ id: c.id, name: c.name, phone: c.phone || '' })),
      bookings: db.bookings.map(b => { const { price, qty, costs, category, ...rest } = b; return Object.assign(rest, { costs: costs ? { fuel: costs.fuel || 0, boat: costs.boat || 0 } : {} }); }),
      fuel: db.fuel, reminders: db.reminders, incidents: db.incidents, mySessions: (db.users.find(u => u.id === user.id).sessions || []).map(x => ({ id: x.id, device: x.device, at: x.at, current: x.id === user._sid })),
      invoices: [], expenses: [], startup: [], quotes: [], capital: [], users: [], audit: [],
      nextInvoiceNo: 0, nextQuoteNo: 0, pushCount: db.pushSubs.filter(p => p.userId === user.id).length
    };
  }
  return {
    bookings: db.bookings,
    fuel: db.fuel,
    pushCount: db.pushSubs.filter(p => p.userId === user.id).length,
    me: publicUser(user),
    settings: db.settings,
    nextInvoiceNo: db.nextInvoiceNo,
    clients: db.clients,
    invoices: db.invoices,
    expenses: db.expenses,
    startup: db.startup,
    quotes: db.quotes,
    nextQuoteNo: db.nextQuoteNo,
    reminders: db.reminders,
    capital: db.capital,
    partnerTx: db.partnerTx,
    driverPay: db.driverPay,
    incidents: db.incidents,
    invites: (user.role === 'owner' || user.role === 'member') ? db.invites.filter(i => !i.usedAt && Date.parse(i.expires) > Date.now()).map(i => ({ id: i.id, name: i.name, role: i.role, expires: i.expires, createdBy: i.createdBy })) : [],
    mySessions: (db.users.find(u => u.id === user.id).sessions || []).map(x => ({ id: x.id, device: x.device, at: x.at, current: x.id === user._sid })),
    users: (user.role === 'owner' || user.role === 'member') ? db.users.map(publicUser) : [],
    audit: db.audit.slice(0, 200),
    inbox: ['owner', 'member', 'admin'].includes(user.role) ? liveInbox(db).concat((db.inbox || []).filter(x => x.status !== 'open').slice(0, 30)) : [],
    brief: ['owner', 'member', 'admin'].includes(user.role) ? (db.brief || null) : null,
    website: ['owner', 'member', 'admin'].includes(user.role) ? (db.website || null) : null,
    reviewAsks: ['owner', 'member', 'admin'].includes(user.role) ? (db.reviewAsks || []).slice(-20) : [],
    statementLog: ['owner', 'member', 'admin'].includes(user.role) ? (db.statementLog || []).slice(-80) : [],
    receiptLog: ['owner', 'member', 'admin'].includes(user.role) ? (db.receiptLog || []).slice(-80) : [],
    mailEvents: ['owner', 'member', 'admin'].includes(user.role) ? (db.mailEvents || []).slice(-40) : []
  };
}
