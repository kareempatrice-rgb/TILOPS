/* Trans Island Logistics SVG - private operations app */
(function () {
'use strict';

/* ==================== state & helpers ==================== */
var S = {
  token: null, data: null, view: 'dashboard', param: null,
  period: { type: 'month', anchor: null, from: null, to: null },
  invFilter: 'open', invSearch: '', logFilter: 'all', logSearch: '', logTruck: 'all',
  charts: [], logo: null, lastLoad: 0
};
try { S.token = localStorage.getItem('til_token') || null; } catch (e) {}

var ROUTE_GROUPS = [
  ['From St Vincent', ['SVG → Bequia', 'SVG → Mustique', 'SVG → Canouan', 'SVG → Mayreau', 'SVG → Union Island', 'SVG → Palm Island', 'SVG → PSV']],
  ['Back to St Vincent', ['Bequia → SVG', 'Mustique → SVG', 'Canouan → SVG', 'Mayreau → SVG', 'Union Island → SVG', 'Palm Island → SVG', 'PSV → SVG']],
  ['On St Vincent', ['Mainland St Vincent']]
];
var ROUTES = ROUTE_GROUPS.reduce(function (a, g) { return a.concat(g[1]); }, []);
/** Route dropdown: every route and its return, plus Other with a box to type it in. */
function routeSelect(attrs, value) {
  var sel = !value ? '' : ROUTES.indexOf(value) >= 0 ? value : 'Other';
  return '<select ' + attrs + '><option value=""' + (sel ? '' : ' selected') + '>Choose a route</option>' +
    ROUTE_GROUPS.map(function (g) { return '<optgroup label="' + g[0] + '">' + g[1].map(function (r) { return '<option' + (r === sel ? ' selected' : '') + '>' + r + '</option>'; }).join('') + '</optgroup>'; }).join('') +
    '<option value="Other"' + (sel === 'Other' ? ' selected' : '') + '>Other (type it in)</option></select>';
}
function routeOther(attrs, value) {
  var other = value && ROUTES.indexOf(value) < 0;
  return '<label class="f' + (other ? '' : ' hidden') + '" data-other-wrap><span>Other route</span><input ' + attrs + ' value="' + (other ? esc(value) : '') + '" placeholder="e.g. Union Island → Carriacou"></label>';
}
function routeTitle(route) {
  var dest = (route || '').split('→').pop().trim();
  if (!dest || route.indexOf('→') < 0) return '';
  return /^(SVG|St Vincent)$/i.test(dest) ? 'Trucking to St Vincent' : 'Trucking to ' + dest;
}
var WORK_TYPES = ['Building Materials', 'Waste/Garbage Removal', 'Household Items', 'General Freight', 'Other'];
var LOADS = ['Sand', 'Rabacca', 'Stone', 'Premix', 'Top Soil', 'Blocks', 'Cement', 'Steel', 'Lumber', 'Garbage', 'Household items'];
/** Tidies older spellings so the same material is counted together. */
function normalizeLoad(v) {
  v = String(v || '').trim();
  if (!v) return '';
  if (/pre[\s-]?mix/i.test(v)) return 'Premix';
  if (/garbage|waste/i.test(v)) return 'Garbage';
  if (/household/i.test(v)) return 'Household items';
  if (/top\s?soil/i.test(v)) return 'Top Soil';
  var m = LOADS.find(function (x) { return x.toLowerCase() === v.toLowerCase(); });
  return m || v;
}
/** Load dropdown with Other and a box to type it in. */
function loadSelect(attrs, value) {
  var n = normalizeLoad(value), sel = !n ? '' : LOADS.indexOf(n) >= 0 ? n : 'Other';
  return '<select ' + attrs + '><option value=""' + (sel ? '' : ' selected') + '>Choose a load</option>' +
    LOADS.map(function (x) { return '<option' + (x === sel ? ' selected' : '') + '>' + x + '</option>'; }).join('') +
    '<option value="Other"' + (sel === 'Other' ? ' selected' : '') + '>Other (type it in)</option></select>';
}
function loadOther(attrs, value) {
  var n = normalizeLoad(value), other = n && LOADS.indexOf(n) < 0;
  return '<label class="f' + (other ? '' : ' hidden') + '" data-load-wrap><span>Other load</span><input ' + attrs + ' value="' + (other ? esc(n) : '') + '" placeholder="e.g. Furniture, machinery"></label>';
}
var EXPENSE_TYPES = ['Fuel', 'Maintenance', 'Repairs', 'Insurance', 'Licensing', 'Port Fees', 'Boat Fare', 'Driver', 'Tyres', 'Other'];
var MAINT = ['Maintenance', 'Repairs', 'Tyres'];
var STARTUP_TYPES = ['Truck Cost', 'Customs Duties', 'Shipping', 'Port Storage', 'Ad Blue Removal', 'Start Up Maintenance', 'Equipment', 'Incidentals', 'Other'];
var METHODS = ['Cheque', 'Cash', 'Bank transfer', 'Other'];
var TRUCKS = ['DAF Truck 1', 'DAF Truck 2'];
/** Vehicle register: ids stay as stored on jobs ("DAF Truck 1"); nicknames and details come from Business Settings. */
function vehicles() { return ((S.data && S.data.settings && S.data.settings.vehicles) || []); }
function syncVehicles() { var v = vehicles().filter(function (x) { return x.active !== false; }).map(function (x) { return x.id; }); if (v.length) TRUCKS = v; }
function truckName(id) { var v = vehicles().find(function (x) { return x.id === id; }); return v && v.nickname ? id + ' · ' + v.nickname : (id || ''); }
function truckOptsCompat(extra, sel) { return truckOpts(sel, extra); }
function truckOpts(sel, extra) {
  var list = TRUCKS.concat(extra || []); if (sel && list.indexOf(sel) < 0) list.push(sel);
  return list.map(function (t) { return '<option value="' + esc(t) + '"' + (t === sel ? ' selected' : '') + '>' + esc(truckName(t)) + '</option>'; }).join('');
}
function drivers() { return ((S.data && S.data.settings && S.data.settings.drivers) || []); }
function driverName(id) { var d = drivers().find(function (x) { return x.id === id; }); return d ? d.name : ''; }
function truckDriver(truck) { var v = vehicles().find(function (x) { return x.id === truck; }); return (v && v.defaultDriverId && drivers().some(function (d) { return d.id === v.defaultDriverId && d.active !== false; })) ? v.defaultDriverId : ''; }
function driverOpts(sel, truck) {
  if (sel === undefined || sel === null) sel = truckDriver(truck || 'DAF Truck 1'); return '<option value="">Choose the driver</option>' + drivers().filter(function (d) { return d.active !== false || d.id === sel; }).map(function (d) { return '<option value="' + esc(d.id) + '"' + (d.id === sel ? ' selected' : '') + '>' + esc(d.name) + '</option>'; }).join(''); }
var DRIVER_RULE_FROM = '2026-10-16';

function $(id) { return document.getElementById(id); }
function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
var F0 = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
var F2 = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function ec(n) { n = n || 0; return (n < 0 ? '-' : '') + 'EC$' + F0.format(Math.abs(Math.round(n))); }
function ec2(n) { n = n || 0; return (n < 0 ? '-' : '') + 'EC$' + F2.format(Math.abs(n)); }
function pct(n) { return isFinite(n) ? (n * 100).toFixed(1) + '%' : '–'; }
function round2(n) { return Math.round(n * 100) / 100; }
function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : 0; }
function pad3(n) { return String(n).padStart(3, '0'); }
function invNo(inv) { return '#' + pad3(inv.no); }

/* Dates are kept as YYYY-MM-DD text everywhere. */
function isoOf(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function today() { return isoOf(new Date()); }
function parseIso(s) { var p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
function addDays(s, n) { var d = parseIso(s); d.setDate(d.getDate() + n); return isoOf(d); }
function monthName(iso) { var d = parseIso(iso); return MONTH[d.getMonth()] + ' ' + d.getFullYear(); }
function addMonths(s, n) { var d = parseIso(s); d.setDate(1); d.setMonth(d.getMonth() + n); return isoOf(d); }
function daysBetween(a, b) { return Math.round((parseIso(b) - parseIso(a)) / 86400000); }
var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function nice(s) { if (!s) return ''; var d = parseIso(s); return d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear(); }
function niceShort(s) { var d = parseIso(s); return d.getDate() + ' ' + MON[d.getMonth()]; }
function longDate(s) { var d = parseIso(s); return d.getDate() + ' ' + MONTH[d.getMonth()] + ' ' + d.getFullYear(); }

function toast(msg, err) {
  var t = $('toast'); t.textContent = msg; t.className = 'toast' + (err ? ' err' : '');
  clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.add('hidden'); }, err ? 6000 : 2600);
}
function busy(msg) { if (msg) { $('busy-text').textContent = msg; $('busy').classList.remove('hidden'); } else $('busy').classList.add('hidden'); }

/* ---- offline support: records saved without signal wait on the phone and are sent later ---- */
var QUEUEABLE = ['msgSend', 'saveInvoice', 'addPayment', 'saveExpense', 'saveStartup', 'saveClient', 'saveQuote', 'saveReminder', 'completeReminder', 'markSent', 'saveCapital'];
function lsGet(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function queue() { return lsGet('til_queue', []); }
function isNetErr(m) { return /Failed to fetch|Load failed|NetworkError|network/i.test(m || ''); }
var flushing = false;
function flushQueue(quiet) {
  var q = queue();
  if (!q.length || flushing || !S.token || !navigator.onLine) return Promise.resolve(0);
  flushing = true; var sent = 0;
  function next() {
    var item = queue()[0];
    if (!item) return Promise.resolve();
    return rawApi(item.action, item.payload).then(function (res) {
      if (!res.ok && res.error === 'SIGNED_OUT') throw new Error('signed out');
      if (!res.ok) item.error = res.error; else { sent++; if (res.data) { S.data = res.data; cacheData(); } }
      var rest = queue().slice(1); if (!res.ok) rest.push(item); lsSet('til_queue', rest.length ? rest : null);
      if (!res.ok && rest.length === 1) return; // only failing items left
      return next();
    });
  }
  return next().catch(function () {}).then(function () {
    flushing = false;
    if (sent && !quiet) toast(sent + (sent === 1 ? ' record' : ' records') + ' sent from this phone.');
    if (sent) render();
    return sent;
  });
}
function cacheData() { lsSet('til_cache', S.data); }
function rawApi(action, payload) {
  var body = Object.assign({ action: action, token: S.token }, payload || {});
  return fetch('/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    .then(function (r) { return r.json().catch(function () { return { ok: false, error: 'The server sent an unexpected reply (' + r.status + ').' }; }); });
}
window.addEventListener('online', function () { flushQueue(); });

S.tap = { el: null, at: 0 };
document.addEventListener('pointerdown', function (e) {
  var b = e.target.closest && e.target.closest('button, .btn');
  if (!b || b.disabled) return;
  S.tap = { el: b, at: Date.now() };
  if (b.classList.contains('btn')) {
    var r = b.getBoundingClientRect(), d = Math.max(r.width, r.height), sp = document.createElement('span');
    sp.className = 'ripple'; sp.style.width = sp.style.height = d + 'px';
    sp.style.left = (e.clientX - r.left - d / 2) + 'px'; sp.style.top = (e.clientY - r.top - d / 2) + 'px';
    b.appendChild(sp); setTimeout(function () { sp.remove(); }, 550);
    if (navigator.vibrate) { try { navigator.vibrate(8); } catch (x) {} }
  }
}, { passive: true });
function tapBusy(on, ok) {
  var b = S.tap.el;
  if (!b || !document.contains(b) || Date.now() - S.tap.at > 4000 || !(b.classList.contains('btn') || b.parentNode && b.parentNode.classList.contains('sheet-head'))) return;
  if (on) { b.classList.add('is-busy'); b.setAttribute('aria-busy', 'true'); }
  else { b.classList.remove('is-busy'); b.removeAttribute('aria-busy'); if (ok) { b.classList.add('is-done'); setTimeout(function () { b.classList.remove('is-done'); }, 900); } S.tap.el = null; }
}
function apiQuiet(action, payload) {
  if (window.PREVIEW || !navigator.onLine || !S.token) return Promise.resolve(null);
  return fetch('/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ action: action, token: S.token }, payload || {})) })
    .then(function (r) { return r.json(); }).then(function (r) { return r && r.ok ? r : null; }).catch(function () { return null; });
}
function api(action, payload, busyMsg) {
  var slow = null;
  if (busyMsg) { tapBusy(true); slow = setTimeout(function () { busy(busyMsg); }, 650); }
  var done = function (ok) { if (slow) { clearTimeout(slow); slow = null; } if (busyMsg) tapBusy(false, ok); };
  var body = Object.assign({ action: action, token: S.token }, payload || {});
  if (!navigator.onLine && QUEUEABLE.indexOf(action) >= 0) return Promise.resolve(queueIt());
  function queueIt() {
    done(true); busy(null);
    var q = queue(); q.push({ action: action, payload: payload, at: new Date().toISOString() }); lsSet('til_queue', q);
    setTimeout(function () { toast('No signal. Saved on this phone and will send automatically when you are back online.'); }, 60);
    setTimeout(render, 50);
    return { ok: true, queued: true, result: {} };
  }
  return fetch('/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    .then(function (r) { return r.json().catch(function () { return { ok: false, error: 'The server sent an unexpected reply (' + r.status + ').' }; }); })
    .then(function (res) {
      done(res.ok); busy(null);
      if (!res.ok) {
        if (res.error === 'SIGNED_OUT') { signOutLocal(); throw new Error('Please sign in again.'); }
        throw new Error(res.error || 'Something went wrong.');
      }
      if (res.data) { S.data = res.data; S.lastLoad = Date.now(); cacheData(); }
      return res;
    })
    .catch(function (err) {
      done(false); busy(null);
      var m = err && err.message || String(err);
      // A fuel expense that repeats a logged fill-up: ask before saving it twice
      if (/^DUPLICATE_FUEL:/.test(m)) { if (window.confirm(m.replace(/^DUPLICATE_FUEL:\s*/, ''))) { payload.expense.allowDuplicate = true; return api(action, payload, busyMsg); } toast('Not saved. The fill-up is already counted.'); throw err; }
      if (isNetErr(m) && QUEUEABLE.indexOf(action) >= 0) return queueIt();
      if (/Failed to fetch|Load failed|NetworkError/i.test(m)) m = 'No connection. Check your signal and try again.';
      toast(m, true);
      throw err;
    });
}

/* ==================== derived figures ==================== */
function clientOf(inv) { return (S.data.clients.find(function (c) { return c.id === inv.clientId; }) || { name: 'Unknown customer' }); }
/* All money figures come from the shared calculation layer (calc.js), the same code the server uses for PDFs and emails. */
var COST_TYPES = Calc.COST_TYPES, COST_KEYS = Calc.COST_KEYS;
function lineAmount(l) { return Calc.lineAmount(l); }
function lineCosts(l) { return Calc.lineCosts(l); }
function invTotal(inv) { return Calc.invTotal(inv); }
function invPaid(inv) { return Calc.invPaid(inv); }
function invBalance(inv) { return Calc.invBalance(inv); }
function invStatus(inv) { return Calc.invStatus(inv, today()); }
function liveInvoices() { return Calc.liveInvoices(S.data); }

/** Every job line and expense as dated entries. */
function facts() { return Calc.facts(S.data, function (j) { j.loadN = normalizeLoad(j.load) || 'Not set'; }); }
function within(d, a, b) { return Calc.within(d, a, b); }
function summarise(f, a, b) { return Calc.summarise(f, a, b); }
function startupTotal() { return Calc.startupTotal(S.data); }

/* ==================== periods ==================== */
function periodRange(p) {
  var t = p.type, a = p.anchor || today(), d = parseIso(a);
  if (t === 'week') { var dow = (d.getDay() + 6) % 7; var s = addDays(a, -dow); return { from: s, to: addDays(s, 6) }; }
  if (t === 'month') { var m1 = new Date(d.getFullYear(), d.getMonth(), 1); return { from: isoOf(m1), to: isoOf(new Date(d.getFullYear(), d.getMonth() + 1, 0)) }; }
  if (t === 'quarter') { var q = Math.floor(d.getMonth() / 3) * 3; return { from: isoOf(new Date(d.getFullYear(), q, 1)), to: isoOf(new Date(d.getFullYear(), q + 3, 0)) }; }
  if (t === 'year') return { from: d.getFullYear() + '-01-01', to: d.getFullYear() + '-12-31' };
  if (t === 'custom') return { from: p.from || addDays(today(), -29), to: p.to || today() };
  return { from: null, to: null };
}
function shiftPeriod(p, dir) {
  var a = p.anchor || today();
  if (p.type === 'week') p.anchor = addDays(a, 7 * dir);
  else if (p.type === 'month') p.anchor = addMonths(a, dir);
  else if (p.type === 'quarter') p.anchor = addMonths(a, 3 * dir);
  else if (p.type === 'year') p.anchor = addMonths(a, 12 * dir);
}
function previousRange(p) {
  if (p.type === 'all') return null;
  if (p.type === 'custom') { var r = periodRange(p), len = daysBetween(r.from, r.to); return { from: addDays(r.from, -len - 1), to: addDays(r.from, -1) }; }
  var q = { type: p.type, anchor: p.anchor || today() }; shiftPeriod(q, -1); return periodRange(q);
}
function periodLabel(p) {
  var r = periodRange(p);
  if (p.type === 'all') return 'All time';
  if (p.type === 'week') return niceShort(r.from) + ' – ' + nice(r.to);
  if (p.type === 'month') { var d = parseIso(r.from); return MONTH[d.getMonth()] + ' ' + d.getFullYear(); }
  if (p.type === 'quarter') { var q = parseIso(r.from); return 'Q' + (Math.floor(q.getMonth() / 3) + 1) + ' ' + q.getFullYear(); }
  if (p.type === 'year') return r.from.slice(0, 4);
  return nice(r.from) + ' – ' + nice(r.to);
}
function prevLabel(p) {
  if (p.type === 'all') return '';
  if (p.type === 'custom') return 'Previous ' + (daysBetween(periodRange(p).from, periodRange(p).to) + 1) + ' days';
  return { week: 'Last week', month: 'Last month', quarter: 'Last quarter', year: 'Last year' }[p.type];
}
/** Buckets for charts within a range. */
function buckets(r, f) {
  var from = r.from, to = r.to;
  if (!from) {
    var dates = f.jobs.map(function (j) { return j.date; }).concat(f.expenses.map(function (e) { return e.date; })).sort();
    if (!dates.length) return [];
    from = dates[0].slice(0, 8) + '01'; to = today();
  }
  var span = daysBetween(from, to), out = [];
  if (span <= 10) {
    for (var d = from; d <= to; d = addDays(d, 1)) out.push({ from: d, to: d, label: niceShort(d) });
  } else if (span <= 62) {
    var s = from;
    while (s <= to) { var e = addDays(s, 6); if (e > to) e = to; out.push({ from: s, to: e, label: niceShort(s) }); s = addDays(e, 1); }
  } else {
    var m = from.slice(0, 8) + '01';
    while (m <= to) {
      var md = parseIso(m), end = isoOf(new Date(md.getFullYear(), md.getMonth() + 1, 0));
      out.push({ from: m < from ? from : m, to: end > to ? to : end, label: MON[md.getMonth()] + (span > 366 ? ' ' + String(md.getFullYear()).slice(2) : '') });
      m = addMonths(m, 1);
    }
  }
  return out;
}

/* ==================== shell, auth, routing ==================== */
var ICONS = {
  dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21V5.5a1.5 1.5 0 0 1 1.5-1.5h8A1.5 1.5 0 0 1 15 5.5V21M15 10h3.5a1.5 1.5 0 0 1 1.5 1.5V21M2.5 21h19"/><path d="M8 8h3M8 12h3M8 16h3M17.5 14v.01M17.5 17.5v.01"/></svg>',
  invoices: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h8M9 17h8"/></svg>',
  reports: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></svg>',
  bookings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  fuel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16M3 21h13M7 8h5"/><path d="M15 10h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V9l-3-3"/></svg>'
};
var TITLES = { website: 'Website', messages: 'Messages', thread: 'Messages', cosadmin: 'Chief of Staff', inbox: 'Inbox', autopilot: 'Autopilot', cos: 'Chief of Staff', monthend: 'Month-End', opcosts: 'Operating Costs', vehicle: 'Vehicle', dashboard: 'Home', invoices: 'Invoices', invoice: 'Invoice', quote: 'Quote', log: 'Transaction Ledger', more: 'Manage', clients: 'Customers', client: 'Customer',
  insights: 'Insights', driverpay: 'Drivers & Pay', bookings: 'Bookings & Jobs', fuel: 'Fuel & Mileage', notify: 'Notifications', cashflow: 'Cash Flow Forecast', yearend: 'Financial Reports', passkeys: 'Face ID & Passkeys',
  reports: 'Reports', loads: 'Load Performance', monthly: 'Financial Overview', month: 'Month', routes: 'Route Performance', custreport: 'Customer Performance', trucks: 'Fleet Performance', capital: 'Partner Capital & Distributions', reminders: 'Maintenance & Compliance',
  startup: 'Capital & Investment', partners: 'Partner Split', exportx: 'Export to Excel', settings: 'Business Settings', users: 'Team & Permissions',
  importx: 'Import from Excel', backups: 'Backups', activity: 'Activity Log', password: 'Change Password', fleet: 'Fleet Management', data: 'Data Management', security: 'Account & Security', appearance: 'Appearance' };
var TOP_TABS = ['dashboard', 'invoices', 'reports', 'more', 'bookings', 'fuel'];
function isDriver() { return S.data && S.data.me && S.data.me.role === 'driver'; }
function isViewOnly() { return S.data && S.data.me && S.data.me.role === 'other'; }
function topTabs() { return isDriver() ? ['bookings', 'fuel', 'more'] : ['dashboard', 'invoices', 'reports', 'more']; }
var DRIVER_VIEWS = ['bookings', 'fuel', 'more', 'password', 'notify', 'reminders', 'passkeys', 'security', 'appearance', 'messages', 'thread'];
var REPORT_VIEWS = ['opcosts', 'insights', 'cashflow', 'yearend', 'loads', 'monthly', 'month', 'routes', 'custreport', 'trucks', 'capital', 'partners', 'log'];

function shell() {
  $('root').innerHTML =
    '<header class="topbar"><div class="row"><button class="back hidden" id="back" aria-label="Back">‹</button><img src="/logo-round.jpg" alt="">' +
    '<h1 id="title"></h1><button class="eye-btn hidden" id="eyeBtn" aria-label="Hide amounts" aria-pressed="false"></button><button class="who" id="who" aria-label="Menu" aria-haspopup="true"><span id="whoName"></span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button></div></header><main id="view"></main>' +
    '<nav class="tabbar" aria-label="Sections">' +
    (isDriver()
      ? tab('bookings', 'Jobs') + '<button class="plus" id="plus" aria-label="New"><span class="circle">+</span></button>' + tab('fuel', 'Fuel') + tab('more', 'Manage')
      : tab('dashboard', 'Home') + tab('invoices', 'Invoices') + '<button class="plus cos-plus" id="plus" aria-label="Chief of Staff and new items"><span class="circle"><svg viewBox="0 0 64 64" width="36" height="36" aria-hidden="true"><path d="M32 4 L37 27 L60 32 L37 37 L32 60 L27 37 L4 32 L27 27 Z" fill="#f5a623"/><path d="M32 18 L34.5 29.5 L46 32 L34.5 34.5 L32 46 L29.5 34.5 L18 32 L29.5 29.5 Z" fill="#0d1b3e"/><circle cx="32" cy="32" r="3.4" fill="#fff"/></svg></span><span class="cos-dot hidden" id="plusDot"></span></button>' + tab('reports', 'Reports') + tab('more', 'Manage')) + '</nav>';
  qa('[data-tab]').forEach(function (b) { b.onclick = function () { var same = S.view === b.dataset.tab; go(b.dataset.tab); if (same) window.scrollTo(0, 0); }; });
  $('plus').onclick = newMenu;
  $('back').onclick = function () { history.back(); };
  $('whoName').textContent = S.data.me.name;
  $('who').onclick = function (ev) { ev.stopPropagation(); toggleMenu(); };
  $('eyeBtn').onclick = function () { S.mask = !S.mask; document.body.classList.toggle('mask', S.mask); drawEye(); };
}
function toggleMenu(force) {
  var open = $('menuPop');
  if (open || force === false) { if (open) open.remove(); return; }
  var me = S.data.me, drv = isDriver();
  var quick = drv ? [['bookings', 'calendar', 'Jobs'], ['fuel', 'fuel', 'Fuel'], ['reminders', 'alarm', 'Reminders']]
    : [['bookings', 'calendar', 'Bookings'], ['clients', 'user', 'Customers'], ['fleet', 'truck', 'Fleet']];
  var acct = [['security', 'shield', 'Account & Security'], ['notify', 'bell', 'Notifications'], ['appearance', 'sliders', 'Appearance']];
  var last = S.lastLoad ? new Date(S.lastLoad).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
  var pop = document.createElement('div');
  pop.id = 'menuPop'; pop.className = 'menu-pop'; pop.setAttribute('role', 'menu');
  pop.innerHTML = '<div class="mp-user"><span class="mp-avatar">' + esc((me.name || '?').charAt(0).toUpperCase()) + '</span><span><b>' + esc(me.name) + '</b><br><span class="small muted">' + roleLabel(me.role) + ' · @' + esc(me.username) + '</span></span></div>' +
    '<div class="mp-label">Quick Access</div><div class="mp-quick">' + quick.map(function (q) { return '<button data-mgo="' + q[0] + '">' + icon(q[1], 'gi-menu') + '<span>' + q[2] + '</span></button>'; }).join('') + '</div>' +
    '<div class="mp-label">My Account</div>' + acct.map(function (i) { return '<button role="menuitem" data-mgo="' + i[0] + '">' + icon(i[1], 'gi-menu') + '<span>' + i[2] + '</span><span class="chev">›</span></button>'; }).join('') +
    '<div class="mp-sep"></div>' + (drv ? '' : '<button role="menuitem" data-mgo="more">' + icon('sliders', 'gi-menu') + '<span><b>Manage Business</b></span><span class="chev">›</span></button><div class="mp-sep"></div>') +
    '<button role="menuitem" id="mpRefresh">' + icon('history', 'gi-menu') + '<span>Data Sync<br><span class="small muted">' + (S.offline ? 'Offline · will sync when connected' : last ? 'Last updated ' + last : 'Tap to update') + '</span></span></button>' +
    '<button role="menuitem" id="mpOut" class="danger">' + icon('upload', 'gi-menu') + '<span>Sign Out</span></button>';
  document.body.appendChild(pop);
  qa('[data-mgo]', pop).forEach(function (b) { b.onclick = function () { toggleMenu(false); go(b.dataset.mgo); }; });
  $('mpRefresh').onclick = function () { toggleMenu(false); api('load', {}, 'Syncing…').then(function () { S.lastLoad = Date.now(); toast('Up to date.'); }).catch(function () {}); };
  $('mpOut').onclick = function () { toggleMenu(false); signOutLocal(); };
}
document.addEventListener('click', function (e) { var p = $('menuPop'); if (p && !p.contains(e.target)) p.remove(); });
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') toggleMenu(false); });
window.addEventListener('hashchange', function () { toggleMenu(false); });

function tab(id, label) { return '<button data-tab="' + id + '">' + ICONS[id] + '<span>' + label + '</span></button>'; }

function go(view, param, replace) {
  if (view === 'settings' && S.view !== 'settings') S.setCat = null;
  var hash = '#/' + view + (param ? '/' + encodeURIComponent(param) : '');
  if (location.hash !== hash) { if (replace) history.replaceState(null, '', hash); else history.pushState(null, '', hash); }
  route();
}
function route() {
  var parts = (location.hash || '#/dashboard').slice(2).split('/');
  S.view = parts[0] || (isDriver() ? 'bookings' : 'dashboard'); S.param = parts[1] ? decodeURIComponent(parts[1]) : null;
  if (!VIEWS[S.view]) S.view = isDriver() ? 'bookings' : 'dashboard';
  if (isDriver() && DRIVER_VIEWS.indexOf(S.view) < 0) S.view = 'bookings';
  if (S.data && S.data.me && ((!isAdmin() && ['settings', 'backups', 'monthend'].indexOf(S.view) >= 0) || (!isFull() && ['users', 'importx'].indexOf(S.view) >= 0))) S.view = isDriver() ? 'bookings' : 'more';
  // A different screen always opens at the top (the chat opens at its latest message)
  var key = S.view + '|' + (S.param || ''), changed = key !== S.routeKey; S.routeKey = key;
  document.body.setAttribute('data-view', S.view);
  if (S.data && !S.pendingChecked) { S.pendingChecked = true; setTimeout(checkPendingOpen, 50); }
  if (!window.PREVIEW && S.token && !S.msgsAt) { S.msgsAt = 1; msgRefresh(); setInterval(function () { if (!document.hidden && S.token) msgRefresh(); }, 60000); }
  render();
  if (changed && S.view !== 'cos') window.scrollTo(0, 0);
}
window.addEventListener('popstate', function () { if (S.data) { closeSheet(); route(); } });
/** Tapping a notification: go straight to that conversation and that message. */
function openFromNotification(o) {
  if (!o || !o.url || !S.data) return;
  var parts = String(o.url).split('#/')[1]; if (!parts) return;
  var bits = parts.split('/'), view = bits[0], param = bits[1] ? decodeURIComponent(bits[1]) : null;
  if (!VIEWS[view]) return;
  closeSheet(); if (view === 'thread') { S.thread = null; S.jumpMsg = o.msg || ''; }
  var op = String(o.open || ''), k = op.split(':')[0], v = op.slice(k.length + 1);
  if (k === 'invoices') S.invFilter = v;                       // e.g. several invoices now overdue
  if (k === 'inbox') S.inboxF = v;                             // e.g. reminders ready to send
  if (k === 'week') S.period = { type: 'week', anchor: v };    // the weekly summary opens on that week
  if (k === 'day') S.calAnchor = v;
  if (k === 'website') S.webTab = v;                          // e.g. statements sent, opens Customer emails
  go(view, param);
  // open the exact item once its screen is showing
  setTimeout(function () {
    if (k === 'reminder') { var r = (S.data.reminders || []).find(function (x) { return x.id === v; }); if (r && typeof reminderSheet === 'function') reminderSheet(r); }
    if (k === 'booking') { var b = (S.data.bookings || []).find(function (x) { return x.id === v; }); if (b) bookingSheet(b); }
    if (k === 'top' || !op) window.scrollTo(0, 0);
  }, 150);
}
function checkPendingOpen() {
  if (!S.data || !window.caches) return;
  caches.open('til-open').then(function (c) { return c.match('/__open').then(function (r) { if (!r) return; return r.json().then(function (o) { c.delete('/__open'); if (Date.now() - (o.at || 0) < 10 * 60 * 1000) openFromNotification(o); }); }); }).catch(function () {});
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (e) { if (e.data && e.data.type === 'open') { if (window.caches) caches.open('til-open').then(function (c) { c.delete('/__open'); }).catch(function () {}); openFromNotification(e.data); } });
// Opening the app starts at the top; so does coming back to it after a while
try { history.scrollRestoration = 'manual'; } catch (e) {}
window.addEventListener('load', function () { window.scrollTo(0, 0); });
window.addEventListener('pageshow', function () { window.scrollTo(0, 0); });
document.addEventListener('visibilitychange', function () {
  if (document.hidden) { S.hiddenAt = Date.now(); return; }
  setTimeout(checkPendingOpen, 50);
  if (S.hiddenAt && Date.now() - S.hiddenAt > 5 * 60 * 1000 && !sheetIsOpen() && S.view !== 'cos') window.scrollTo(0, 0);
});

var EYE_OPEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
var EYE_SHUT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.9 9.9 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
function drawEye() { var b = $('eyeBtn'); if (!b) return; b.innerHTML = S.mask ? EYE_SHUT : EYE_OPEN; b.setAttribute('aria-pressed', S.mask ? 'true' : 'false'); b.setAttribute('aria-label', S.mask ? 'Show amounts' : 'Hide amounts'); }
function render() {
  syncVehicles();
  if (S.data && S.data.me) applyPrefs();
  if ($('eyeBtn')) { $('eyeBtn').classList.toggle('hidden', S.view !== 'dashboard' || isDriver()); drawEye(); }
  var mTab = document.querySelector('[data-tab="more"]'); if (mTab) { var mu = msgUnread(); mTab.classList.toggle('has-dot', mu > 0); }
  if ($('plusDot')) { var nIn = isAdmin() ? inboxOpen() : 0; $('plusDot').textContent = nIn; $('plusDot').classList.toggle('hidden', !nIn); }
  if (!S.data) return;
  if (!$('view')) shell();
  S.charts.forEach(function (c) { try { c.destroy(); } catch (e) {} }); S.charts = [];
  var top = topTabs().indexOf(S.view) >= 0;
  document.body.classList.toggle('readonly', !!isViewOnly());
  $('back').classList.toggle('hidden', top);
  qa('[data-tab]').forEach(function (b) {
    var grp = top ? S.view : (S.view === 'invoice' || S.view === 'quote') ? 'invoices' : REPORT_VIEWS.indexOf(S.view) >= 0 ? 'reports' : 'more';
    if (isDriver() && ['bookings', 'fuel'].indexOf(S.view) < 0) grp = 'more';
    var on = b.dataset.tab === grp;
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  $('title').textContent = TITLES[S.view] || '';
  setTimeout(function () { if (typeof updateTop === 'function') updateTop(); }, 0);
  try { VIEWS[S.view](); } catch (err) {
    console.error(err);
    $('view').innerHTML = '<div class="alert err"><b>This screen could not be shown.</b><br>' + esc(err.message) + '</div>';
  }
}

function skeletonScreen() {
  var blk = function (w, h, mt) { return '<div class="sk" style="width:' + w + ';height:' + h + 'px;margin-top:' + (mt || 0) + 'px"></div>'; };
  var card = function () { return '<div class="card">' + blk('38%', 11) + blk('62%', 26, 10) + blk('84%', 11, 10) + '</div>'; };
  $('root').innerHTML = '<header class="topbar"><div class="row"><img src="/logo-round.jpg" alt=""><h1>&nbsp;</h1></div></header>' +
    '<main class="sk-main" aria-busy="true" aria-label="Loading">' + card() + card() + card() + '<div class="card">' + blk('50%', 12) + blk('100%', 120, 12) + '</div></main>';
}
function start() {
  var ivm = location.hash.match(/^#\/invite\/([a-f0-9]{48})$/); if (ivm) { inviteScreen(ivm[1]); return; }
  if (!S.token) return authScreen();
  var cached = lsGet('til_cache', null), shownFromCache = false;
  if (!S.data && cached && cached.me) {
    // Show the figures saved on this phone straight away, then update them in the background.
    S.data = cached; shownFromCache = true;
    if (!location.hash) history.replaceState(null, '', isDriver() ? '#/bookings' : '#/dashboard');
    shell(); route();
  } else if (!S.data) skeletonScreen();
  rawApi('load', {}).then(function (res) {
    if (!res.ok) { if (res.error === 'SIGNED_OUT') { signOutLocal(); return; } throw new Error(res.error); }
    var roleWas = S.data && S.data.me && S.data.me.role;
    S.data = res.data; S.lastLoad = Date.now(); cacheData(); S.offline = false;
    if (S.data.me.mustChange) return forcePassword();
    if (!location.hash) history.replaceState(null, '', isDriver() ? '#/bookings' : '#/dashboard');
    if (!$('view') || roleWas !== S.data.me.role) shell();
    if ($('sheet-wrap') && !$('sheet-wrap').classList.contains('hidden')) { flushQueue(); return; } // do not disturb an open form
    route(); flushQueue();
  }).catch(function (err) {
    if (cached) {
      S.data = S.data || cached; S.offline = true;
      if (!location.hash) history.replaceState(null, '', '#/dashboard');
      if (!$('view')) shell(); route(); toast('Offline: showing the figures saved on this phone.');
    } else { toast((err && err.message) || 'Cannot reach the server.', true); if (!S.data) authScreen(); }
  });
}
function signOutLocal() {
  if (queue().length && !confirm('There are records on this phone that have not been sent yet. Signing out deletes them. Sign out anyway?')) return;
  S.token = null; S.data = null; lsSet('til_token', null); lsSet('til_cache', null); lsSet('til_queue', null);
  try { localStorage.removeItem('til_token'); } catch (e) {} closeSheet(); authScreen();
}
function syncBanner() {
  var q = queue();
  if (!q.length && !S.offline) return '';
  return '<div class="alert">' + (S.offline ? '<b>Offline.</b> Showing figures saved on this phone. ' : '') +
    (q.length ? '<b>' + q.length + (q.length === 1 ? ' record is' : ' records are') + ' waiting to send</b>' + (q.some(function (x) { return x.error; }) ? ' (one or more need attention: ' + esc(q.filter(function (x) { return x.error; })[0].error) + ')' : '') + '. ' : '') +
    '<button class="btn link" id="syncNow">Try now</button></div>';
}
function bindSync() { if ($('syncNow')) $('syncNow').onclick = function () { start(); }; }

function authScreen() {
  $('root').innerHTML = '<div class="auth"><img src="/logo.jpg" alt="Trans Island Logistics"><div class="brand">Trans Island <span>Logistics</span></div>' +
    '<div class="sub">Operations · private access</div><div class="lane"></div><div class="form" id="authForm"><p class="sub">Checking…</p></div></div>';
  fetch('/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'status' }) })
    .then(function (r) { return r.json(); })
    .then(function (res) {
      if (!res.ok) { $('authForm').innerHTML = '<div class="alert err">' + esc(res.error) + '</div>'; return; }
      res.setUp ? loginForm() : setupForm();
    })
    .catch(function () { $('authForm').innerHTML = '<div class="alert err">Cannot reach the server. Check your connection.</div>'; });
}
function loginForm() {
  $('authForm').innerHTML =
    '<form id="lf" autocomplete="on"><label class="f"><span>Username</span><input id="lu" name="username" autocomplete="username" autocapitalize="none" required></label>' +
    '<label class="f"><span>Password</span><input id="lp" name="password" type="password" autocomplete="current-password" required></label>' +
    '<button class="btn gold block" type="submit">Sign in</button></form>' +
    (passkeysSupported() ? '<div style="height:12px"></div><button class="btn quiet block" id="pkLogin">' + icon('faceid', 'gi-inline') + ' Sign in with Face ID or fingerprint</button>' : '');
  if ($('pkLogin')) $('pkLogin').onclick = function () {
    passkeySignIn().then(function (res) { S.token = res.token; try { localStorage.setItem('til_token', res.token); } catch (e) {} start(); }).catch(pkError);
  };
  $('lf').onsubmit = function (ev) {
    ev.preventDefault();
    api('login', { username: $('lu').value, password: $('lp').value }, 'Signing in…').then(function (res) {
      S.token = res.token; try { localStorage.setItem('til_token', res.token); } catch (e) {}
      start();
    }).catch(function () {});
  };
}
function setupForm() {
  $('authForm').innerHTML =
    '<div class="alert">First-time setup. Create the main account. You will need the SETUP_CODE you added in Netlify.</div>' +
    '<form id="sf"><label class="f"><span>Setup code</span><input id="sc" autocomplete="off" required></label>' +
    '<label class="f"><span>Your name</span><input id="sn" value="Kareem" required></label>' +
    '<label class="f"><span>Username</span><input id="su" value="kareem" autocapitalize="none" autocomplete="username" required></label>' +
    '<label class="f"><span>Password (at least 10 characters)</span><input id="sp" type="password" autocomplete="new-password" required></label>' +
    '<button class="btn gold block" type="submit">Create account</button></form>';
  $('sf').onsubmit = function (ev) {
    ev.preventDefault();
    api('setup', { setupCode: $('sc').value, name: $('sn').value, username: $('su').value, password: $('sp').value }, 'Setting up…').then(function (res) {
      S.token = res.token; try { localStorage.setItem('til_token', res.token); } catch (e) {}
      start();
    }).catch(function () {});
  };
}
function forcePassword() {
  $('root').innerHTML = '<div class="auth"><img src="/logo.jpg" alt=""><div class="brand">Welcome, <span>' + esc(S.data.me.name) + '</span></div>' +
    '<div class="sub">Choose your own password to finish signing in.</div><div class="lane"></div>' +
    '<form class="form" id="fp"><label class="f"><span>Temporary password</span><input id="fc" type="password" autocomplete="current-password" required></label>' +
    '<label class="f"><span>New password (at least 10 characters)</span><input id="fn" type="password" autocomplete="new-password" required></label>' +
    '<button class="btn gold block" type="submit">Save password</button></form></div>';
  $('fp').onsubmit = function (ev) {
    ev.preventDefault();
    api('changePassword', { current: $('fc').value, password: $('fn').value }, 'Saving…').then(function () { toast('Password saved.'); history.replaceState(null, '', '#/dashboard'); shell(); route(); }).catch(function () {});
  };
}

/* ---- line icons (replace emojis; colour comes from CSS) ---- */
var GLYPHS = {
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.9 5.6 3.9 9s-1.3 6.4-3.9 9c-2.6-2.6-3.9-5.6-3.9-9s1.3-6.4 3.9-9z"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  chat: '<path d="M4 5.5h16v10H9.5L5 19.5v-4H4z"/><path d="M8 9.5h8M8 12.5h5"/>',
  compass: '<path d="M12 2.5 L13.7 10.3 L21.5 12 L13.7 13.7 L12 21.5 L10.3 13.7 L2.5 12 L10.3 10.3 Z" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="var(--card, #fff)" stroke="none"/>',
  send: '<path d="M4 12l16-8-6 16-2.5-6.5L4 12z"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  arrowup: '<path d="M12 19V5M5.5 11.5L12 5l6.5 6.5"/>',
  palette: '<path d="M12 3a9 9 0 0 0 0 18c1.1 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7H16a5 5 0 0 0 5-5c0-4-4-7.2-9-7.2z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7.3" r="1.2"/><circle cx="14.5" cy="7.3" r="1.2"/>',
  sync: '<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4"/>',
  signout: '<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9"/>',
  bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1.1 2V17h5v-1.2c.1-.8.5-1.5 1.1-2A6 6 0 0 0 12 3z"/>',
  clip: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 12l2 2 4-4"/>',
  chart: '<path d="M3 3v18h18"/><path d="M8 17V11M13 17V7M18 17v-4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
  money: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9.5v5M18 9.5v5"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  arrin: '<path d="M17 7 7 17M7 9v8h8"/>', arrout: '<path d="M7 17 17 7M9 7h8v8"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  calplus: '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M12 13v5M9.5 15.5h5"/>',
  route: '<circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/><path d="M7 19h8.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H17"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.3a6.5 6.5 0 0 1 3.5 5.7"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  truck: '<path d="M2 5.5h11v11H2zM13 9h4.2l3.8 4v3.5h-8"/><circle cx="6.5" cy="17.5" r="2"/><circle cx="17" cy="17.5" r="2"/>',
  pie: '<path d="M11 3.1A9 9 0 1 0 20.9 13H11z"/><path d="M14 2.5A8 8 0 0 1 21.5 10H14z"/>',
  receipt: '<path d="M5.5 2.5h13v19l-3.2-2-3.3 2-3.3-2-3.2 2z"/><path d="M9 7.5h6M9 11.5h6M9 15.5h3.5"/>',
  package: '<path d="M3 7.5l9-4.5 9 4.5v9l-9 4.5-9-4.5z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9"/>',
  alarm: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M5 3 2.5 5.5M19 3l2.5 2.5"/>',
  fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16M3 21h13M7 8h5"/><path d="M15 10h2a2 2 0 0 1 2 2v4.5a1.5 1.5 0 0 0 3 0V9l-3-3"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.8 2H4.2z"/><path d="M10 21.5h4"/>',
  upload: '<path d="M12 15V3.5M7 8.5l5-5 5 5"/><path d="M4 14.5V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4.5"/>',
  download: '<path d="M12 3.5V15M7 10l5 5 5-5"/><path d="M4 14.5V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4.5"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 3.5V8h4.5M12 7.5V12l3 2"/>',
  key: '<circle cx="8" cy="15.5" r="4.5"/><path d="M11.2 12.3 20 3.5M16.5 7l3 3M14.5 9l2 2"/>',
  sliders: '<path d="M4 6h9M18 6h2M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15.5" cy="6" r="2.2"/><circle cx="9" cy="12" r="2.2"/><circle cx="17" cy="18" r="2.2"/>',
  shield: '<path d="M12 2.5 20 5.5v6c0 5-3.4 8.5-8 10-4.6-1.5-8-5-8-10v-6z"/><path d="M8.8 12l2.2 2.2 4.3-4.4"/>',
  archive: '<rect x="2.5" y="3.5" width="19" height="5" rx="1.2"/><path d="M4.5 8.5V19a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8.5M10 12.5h4"/>',
  invoice: '<path d="M14 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8z"/><path d="M14 2.5V8h5.5M8.5 13h7M8.5 17h4.5"/>',
  quote: '<rect x="4.5" y="4" width="15" height="17.5" rx="2"/><path d="M9 2.5h6v3.5H9zM8.5 11.5h7M8.5 15.5h4.5"/>',
  wallet: '<path d="M19 7V5.5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2H5"/><circle cx="16.5" cy="14" r="1.2"/>',
  checkc: '<circle cx="12" cy="12" r="9"/><path d="M8 12.2l2.8 2.8 5.2-5.5"/>',
  camera: '<path d="M3 8.5h3.5L8.5 5.5h7l2 3H21V19H3z"/><circle cx="12" cy="13.5" r="3.5"/>',
  file: '<path d="M14 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8z"/><path d="M14 2.5V8h5.5"/>',
  ferry: '<path d="M3 16.5 5 20h14l2-3.5H3zM6 16.5V11h12v5.5M9 11V7.5h6V11M12 4.5v3"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
  faceid: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M9 9v1.2M15 9v1.2M12 9v4h-1M9.3 16a3.8 3.8 0 0 0 5.4 0"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2.5"/>',
  book: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H19v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H19v-3M8 7.5h7M8 11h5"/>'
};
function icon(name, cls) {
  return '<svg class="' + (cls || 'gi') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (GLYPHS[name] || GLYPHS.file) + '</svg>';
}
/** The Chief of Staff mark: a gold compass star on navy. */
function cosMark(size, dark) {
  return '<svg class="cos-mark" width="' + size + '" height="' + size + '" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" fill="' + (dark ? '#1c2c56' : '#0d1b3e') + '"/>' +
    '<path d="M32 10 L36 28 L54 32 L36 36 L32 54 L28 36 L10 32 L28 28 Z" fill="#f5a623"/><path d="M32 20 L34 30 L44 32 L34 34 L32 44 L30 34 L20 32 L30 30 Z" fill="' + (dark ? '#1c2c56' : '#0d1b3e') + '"/><circle cx="32" cy="32" r="3" fill="#fff"/></svg>';
}
function tileIcon(name) { return '<span class="ico">' + icon(name) + '</span>'; }

/* ==================== sheets (editors) ==================== */
/* ---- back-to-top arrow: appears once you scroll down a page or an editor ---- */
var toTop = document.createElement('button');
toTop.className = 'to-top'; toTop.type = 'button'; toTop.setAttribute('aria-label', 'Back to top');
toTop.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
document.body.appendChild(toTop);
function sheetIsOpen() { return !$('sheet-wrap').classList.contains('hidden'); }
function updateTop() {
  var y = sheetIsOpen() ? $('sheet').scrollTop : (window.scrollY || document.documentElement.scrollTop);
  toTop.classList.toggle('show', y > 450);
  document.body.classList.toggle('sheet-open', sheetIsOpen());
}
toTop.onclick = function () {
  var smooth = !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var opts = { top: 0, behavior: smooth ? 'smooth' : 'auto' };
  if (sheetIsOpen()) $('sheet').scrollTo(opts); else window.scrollTo(opts);
};
window.addEventListener('scroll', updateTop, { passive: true });
$('sheet').addEventListener('scroll', updateTop, { passive: true });

function openSheet(title, html, actionLabel) {
  $('sheet').innerHTML = '<div class="sheet-head"><button data-close>Cancel</button><h3>' + esc(title) + '</h3>' +
    (actionLabel ? '<button id="sheetGo">' + esc(actionLabel) + '</button>' : '<span style="width:52px"></span>') + '</div>' + html;
  $('sheet-wrap').classList.remove('hidden'); document.body.style.overflow = 'hidden'; $('sheet').scrollTop = 0; updateTop();
  qa('[data-close]', $('sheet')).forEach(function (b) { b.onclick = closeSheet; });
}
function closeSheet() { $('sheet-wrap').classList.add('hidden'); $('sheet').innerHTML = ''; document.body.style.overflow = ''; if (typeof updateTop === 'function') updateTop(); }
$('sheet-wrap').addEventListener('click', function (ev) { if (ev.target === this) closeSheet(); });

function newMenu() {
  if (isDriver()) {
    openSheet('Add new', '<ul class="list card flush menu">' + menuItem('mJob', 'checkc', 'Report a finished job', 'A job that was not booked in the app') +
      menuItem('mBk', 'calplus', 'Book a job', 'Something coming up') + menuItem('mFuel', 'fuel', 'Fuel fill-up', 'Litres, cost and odometer') + '</ul>');
    $('mJob').onclick = function () { bookingEditor({ status: 'Done', date: today() }); };
    $('mBk').onclick = function () { bookingEditor(); };
    $('mFuel').onclick = function () { fuelEditor(); };
    return;
  }
  var nW = inboxOpen();
  openSheet('Add new', '<ul class="list card flush menu">' +
    '<li><button class="row-btn cos-item" id="mCos"><span class="ico">' + cosMark(40) + '</span><span><span class="t">Chief of Staff</span><br><span class="m">' + (nW ? nW + ' waiting for approval · ' : '') + 'Ask a question or have it do the work</span></span><span class="chev">›</span></button></li>' +
    menuItem('mBk', 'calplus', 'Booking', 'A job coming up, before it is invoiced') +
    menuItem('mInv', 'invoice', 'Invoice for a job', 'Logs the trip and creates the invoice') +
    menuItem('mQuo', 'quote', 'Quote', 'Price a job before it is confirmed') +
    menuItem('mExp', 'wallet', 'Running expense', 'Fuel, repairs, insurance, port fees…') +
    menuItem('mRem', 'alarm', 'Truck reminder', 'Insurance, licences, servicing') +
    menuItem('mFuel', 'fuel', 'Fuel fill-up', 'Litres, cost and odometer for mileage tracking') +
    menuItem('mSu', 'truck', 'Start-up cost', 'One-off investment in a truck') +
    menuItem('mCl', 'user', 'Customer', 'Save contact details') + '</ul>');
  $('mCos').onclick = function () { closeSheet(); go('cos'); };
  $('mInv').onclick = function () { invoiceEditor(); };
  $('mExp').onclick = function () { expenseEditor(); };
  $('mQuo').onclick = function () { invoiceEditor(null, null, 'quote'); };
  $('mRem').onclick = function () { reminderEditor(); };
  $('mBk').onclick = function () { bookingEditor(); };
  $('mFuel').onclick = function () { fuelEditor(); };
  $('mSu').onclick = function () { startupEditor(); };
  $('mCl').onclick = function () { clientEditor(); };
}
function menuItem(id, ico, t, m) {
  return '<li><button class="row-btn" id="' + id + '">' + tileIcon(ico) + '<span><span class="t">' + t + '</span><br><span class="m">' + m + '</span></span><span class="chev">›</span></button></li>';
}
function opts(list, sel) {
  var l = list.slice(); if (sel && l.indexOf(sel) < 0) l.push(sel);
  return l.map(function (o) { return '<option' + (o === sel ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('');
}
function datalist(id, list) { return '<datalist id="' + id + '">' + list.map(function (o) { return '<option value="' + esc(o) + '">'; }).join('') + '</datalist>'; }
function v(x) { return x === 0 || x == null ? '' : esc(x); }
function uniq(arr) { var s = {}; return arr.filter(function (x) { if (!x || s[x]) return false; s[x] = 1; return true; }); }

/* ==================== period control ==================== */
function periodControl(onChange) {
  var p = S.period;
  var types = [['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter'], ['year', 'Year'], ['all', 'All'], ['custom', 'Custom']];
  var r = periodRange(p);
  var html = '<div class="period"><div class="seg">' + types.map(function (t) {
    return '<button data-pt="' + t[0] + '" aria-pressed="' + (p.type === t[0]) + '">' + t[1] + '</button>'; }).join('') + '</div>';
  if (p.type === 'custom') html += '<div class="custom-range"><input type="date" id="pf" value="' + r.from + '"><input type="date" id="pt" value="' + r.to + '"></div>';
  else html += '<div class="period-nav"><button id="pprev" aria-label="Previous"' + (p.type === 'all' ? ' disabled' : '') + '>‹</button><span class="label">' + esc(periodLabel(p)) +
    '</span><button id="pnext" aria-label="Next"' + (p.type === 'all' || (r.to && r.to >= today()) ? ' disabled' : '') + '>›</button></div>';
  html += '</div>';
  setTimeout(function () {
    qa('[data-pt]').forEach(function (b) { b.onclick = function () { p.type = b.dataset.pt; if (p.type !== 'custom') p.anchor = today(); onChange(); }; });
    if ($('pprev')) $('pprev').onclick = function () { shiftPeriod(p, -1); onChange(); };
    if ($('pnext')) $('pnext').onclick = function () { shiftPeriod(p, 1); onChange(); };
    if ($('pf')) $('pf').onchange = function () { p.from = this.value; onChange(); };
    if ($('pt')) $('pt').onchange = function () { p.to = this.value; onChange(); };
  });
  return html;
}

/* ==================== dashboard ==================== */
var COLORS = { navy: '#0d1b3e', gold: '#f5a623', ocean: '#1a6fa8', green: '#2d7a2d', grey: '#b8c3d6', red: '#d63c3c',
  palette: ['#0d1b3e', '#1a6fa8', '#f5a623', '#2d7a2d', '#7d8db0', '#d97a2b', '#4fb0e0', '#9b5fc0', '#c94f4f', '#5c6f8f'] };

function isDark() { var t = document.documentElement.dataset.theme; return t === 'dark' || (t !== 'light' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); }
function themeColours() {
  var d = isDark();
  COLORS.navy = d ? '#8fa9e3' : '#0d1b3e'; COLORS.grey = d ? '#3a4a6b' : '#b8c3d6';
  COLORS.palette[0] = COLORS.navy;
}
function applyTheme(t) {
  t = t || lsGet('til_theme', 'auto');
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', isDark() ? '#070d1a' : '#0d1b3e');
  themeColours();
}
applyTheme();
if (window.matchMedia) { var mq = window.matchMedia('(prefers-color-scheme: dark)'); var onMq = function () { applyTheme(); if (S.data) render(); }; if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq); }
function themeControl() {
  var t = lsGet('til_theme', 'auto');
  return '<div class="card"><h2>Appearance</h2><div class="seg" id="themeSeg">' + [['auto', 'Match Device'], ['light', 'Light'], ['dark', 'Dark']].map(function (o) { return '<button data-theme-set="' + o[0] + '" aria-pressed="' + (t === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div></div>';
}
function bindTheme() { qa('[data-theme-set]').forEach(function (b) { b.onclick = function () { lsSet('til_theme', b.dataset.themeSet); applyTheme(b.dataset.themeSet); render(); }; }); }
function chart(id, cfg) {
  if (!window.Chart) return;
  var el = $(id); if (!el) return;
  Chart.defaults.font.family = '"Source Sans 3", Arial, sans-serif';
  Chart.defaults.color = isDark() ? '#9aa6bd' : '#66728a';
  Chart.defaults.borderColor = isDark() ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.08)';
  S.charts.push(new Chart(el, cfg));
}
function moneyTicks() { return { callback: function (v) { return Math.abs(v) >= 1000 ? (v / 1000) + 'k' : v; } }; }
function moneyTip() { return { callbacks: { label: function (c) { return (c.dataset.label ? c.dataset.label + ': ' : '') + ec(c.parsed.y != null && c.chart.config.options.indexAxis !== 'y' ? c.parsed.y : (c.parsed.x != null ? c.parsed.x : c.parsed)); } } }; }

function roadCard() {
  var inv = startupTotal(), f = facts(), all = summarise(f, null, null), rec = all.net;
  var p = inv ? Math.max(0, Math.min(1, rec / inv)) : 0;
  var head = !inv ? 'Add start-up costs to track recovery.' : rec >= inv
    ? 'Start-up costs <b>fully recovered</b>, with ' + ec(rec - inv) + ' surplus.'
    : '<b>' + pct(rec / inv) + '</b> of start-up costs recovered. ' + ec(inv - rec) + ' to go.';
  return '<div class="road-card"><div class="kicker">Capital recovery · all time</div><div class="headline">' + head + '</div>' +
    '<div class="road" role="img" aria-label="' + pct(p) + ' recovered"><div class="done" style="width:' + (p * 100) + '%"></div>' +
    '<svg viewBox="0 0 64 34" style="left:clamp(24px,' + (p * 100) + '%,calc(100% - 24px))" aria-hidden="true"><rect x="2" y="6" width="38" height="18" rx="2" fill="#e9eef7"/><path d="M40 10h12l8 8v6H40z" fill="#2d7a2d"/><rect x="44" y="12" width="7" height="5" fill="#0d1b3e"/><circle cx="13" cy="27" r="5" fill="#111" stroke="#e9eef7" stroke-width="2"/><circle cx="50" cy="27" r="5" fill="#111" stroke="#e9eef7" stroke-width="2"/></svg>' +
    '<div class="flag"></div></div><div class="road-foot"><span>Invested ' + ec(inv) + '</span><span>Profit to date ' + ec(rec) + '</span></div></div>';
}

function changeCell(cur, prev, isPct, invert) {
  if (!isFinite(cur) || !isFinite(prev)) return '<td class="n muted">–</td>';
  var d = cur - prev;
  var good = invert ? d < 0 : d > 0;
  var txt = isPct ? (d >= 0 ? '+' : '') + (d * 100).toFixed(1) + ' pts' : (d >= 0 ? '+' : '-') + ec(Math.abs(d)).replace('-', '');
  var rel = !isPct && prev ? '<span class="chg">' + (d >= 0 ? '+' : '') + (d / Math.abs(prev) * 100).toFixed(0) + '%</span>' : '';
  return '<td class="n ' + (Math.abs(d) < 0.005 ? 'muted' : good ? 'pos' : 'neg') + '">' + txt + rel + '</td>';
}

VIEWS = {};
var VIEWS;
/* ==================== Home: configurable sections ==================== */
var HOME_SECTIONS = [
  ['brief', 'Morning Brief & Inbox', 'Your Chief of Staff\'s note for today and work waiting for approval', true],
  ['needs', 'Needs Attention', 'Overdue money, jobs to invoice and fleet issues', true],
  ['quick', 'Quick Actions', 'Your shortcuts in a two-column panel', true],
  ['summary', 'Financial Summary', 'Operating profit, revenue, trips and money owed for the period', true],
  ['ops', 'Bookings & Operations', 'Today\'s jobs and each truck\'s status', true],
  ['cash', 'Next 30 Days', 'Money expected in and out', true],
  ['capital', 'Capital Performance', 'Cumulative profit against the money invested', true],
  ['compare', 'Period Comparison', 'This period against the one before', true],
  ['charts', 'Detailed Charts', 'Revenue, costs and operating profit over time', true],
  ['routes', 'Income by Route', 'Revenue by route for the period', true],
  ['customers', 'Top Customers', 'Revenue by customer for the period', true],
  ['trips', 'Trips by Route', 'How many trips each route had', true],
  ['receivables', 'Receivables', 'Who owes what, by how late', true],
  ['partner', 'Partner Split', 'Each partner\'s share of the period\'s profit', true],
  ['highlights', 'Business Highlights', 'Best route, top customer and busiest truck', false]
];
var HOME2_SECTIONS = [
  ['hero', 'Chief of Staff & Inbox', 'Today in one sentence, your Inbox and the Chief of Staff', true],
  ['search', 'Search', 'Find customers, invoices and trucks', true],
  ['quick', 'Quick Actions', 'Your shortcuts, including Messages', true],
  ['figures', 'Figures & Chart', 'Operating profit, revenue, expenses and trips for the period, with the chart', true],
  ['today', 'Today', 'What each truck is doing today', true],
  ['needs', 'Needs You', 'Overdue money and truck renewals', true],
  ['owed', 'Who Owes What', 'Money owed, by how late', true],
  ['income', 'Where Your Income Comes From', 'Revenue by route for the period', true],
  ['trips', 'Trips by Route', 'How many trips each route had', true],
  ['customers', 'Your Best Customers', 'Revenue by customer for the period', true],
  ['split', 'Partner Split', 'Each partner\'s share of the period\'s profit', true],
  ['capital', 'Capital Performance', 'Profit against the money invested', true],
  ['highlights', 'Highlights', 'Best route, top customer and busiest truck', true]
];
var QUICK_ACTIONS = [
  ['inv', 'invoice', 'New Invoice'], ['bk', 'calplus', 'New Booking'], ['exp', 'wallet', 'Record Expense'],
  ['pay', 'checkc', 'Record Payment'], ['fuel', 'fuel', 'Log Fuel'], ['quote', 'quote', 'New Quote'], ['cos', 'compass', 'Chief of Staff'], ['scan', 'camera', 'Scan Receipt']
];
var PREF_DEFAULTS = { homeOrder: HOME_SECTIONS.map(function (x) { return x[0]; }), homeOff: HOME_SECTIONS.filter(function (x) { return !x[3]; }).map(function (x) { return x[0]; }),
  home2Order: HOME2_SECTIONS.map(function (x) { return x[0]; }), home2Off: [],
  quick: QUICK_ACTIONS.map(function (q) { return q[0]; }), hideAmounts: false, density: 'comfortable', reduceMotion: false, theme: 'auto' };
function prefs() {
  var p = Object.assign({}, PREF_DEFAULTS, (S.data && S.data.me && S.data.me.prefs) || {});
  var known = HOME_SECTIONS.map(function (x) { return x[0]; });
  p.homeOrder = (p.homeOrder || []).filter(function (k) { return known.indexOf(k) >= 0; });
  if (p.homeOrder.indexOf('brief') < 0) p.homeOrder.unshift('brief'); // the brief always starts at the top
  known.forEach(function (k) { if (p.homeOrder.indexOf(k) < 0) p.homeOrder.push(k); }); // new sections appear at the end
  var known2 = HOME2_SECTIONS.map(function (x) { return x[0]; });
  p.home2Order = (p.home2Order || []).filter(function (k) { return known2.indexOf(k) >= 0; });
  known2.forEach(function (k) { if (p.home2Order.indexOf(k) < 0) p.home2Order.push(k); });
  p.home2Off = (p.home2Off || []).filter(function (k) { return known2.indexOf(k) >= 0; });
  return p;
}
function savePrefs(patch) {
  var p = Object.assign(prefs(), patch);
  S.data.me.prefs = p; cacheData(); applyPrefs();
  return api('savePrefs', { prefs: p }).catch(function () {});
}
function applyPrefs() {
  var p = prefs();
  document.body.classList.toggle('compact', p.density === 'compact');
  document.body.classList.toggle('reduce-motion', !!p.reduceMotion);
  if (S.mask === undefined) S.mask = !!p.hideAmounts;
  document.body.classList.toggle('mask', !!S.mask);
  if (p.theme && p.theme !== lsGet('til_theme', 'auto')) { lsSet('til_theme', p.theme); applyTheme(p.theme); }
}
/** Money on Home is wrapped so the eye button can hide it without changing any figure. */
function mny(x, cls) { return '<span class="money' + (cls ? ' ' + cls : '') + '">' + ec(x) + '</span>'; }
function sec(id, title, body, link) {
  return '<section class="hsec" data-sec="' + id + '"><div class="card-head"><h2 style="margin:0">' + title + '</h2>' + (link ? '<button class="btn link" data-go="' + link[0] + '">' + link[1] + ' ›</button>' : '') + '</div>' + body + '</section>';
}
function needsAttention() {
  var t = today(), items = [];
  var od = liveInvoices().filter(function (i) { return invStatus(i) === 'Overdue'; });
  if (od.length) items.push(['money', 'danger', od.length + (od.length === 1 ? ' overdue invoice' : ' overdue invoices'), mny(od.reduce(function (a, i) { return a + invBalance(i); }, 0)) + ' past due · oldest ' + daysBetween(od.map(function (i) { return i.dueDate; }).sort()[0], t) + ' days', 'odinv']);
  var toInv = (S.data.bookings || []).filter(function (b) { return b.status === 'Done' || (b.status === 'Booked' && b.date < t); });
  if (toInv.length) items.push(['calendar', 'warn', toInv.length + (toInv.length === 1 ? ' job to invoice' : ' jobs to invoice'), 'Finished or past bookings without an invoice', 'bookings']);
  var rem = remindersDue(14), late = rem.filter(function (r) { return r.due && r.due < t; });
  if (rem.length) items.push(['alarm', late.length ? 'danger' : 'warn', rem.length + ' truck ' + (rem.length === 1 ? 'item' : 'items') + ' due', late.length ? late.length + ' overdue · ' + esc(late[0].type) + ' (' + esc(late[0].truck) + ')' : esc(rem[0].type) + ' (' + esc(rem[0].truck) + ')', 'reminders']);
  var f = facts(), recent = summarise(f, addDays(t, -29), t);
  TRUCKS.forEach(function (tr) { if (!recent.jobs.some(function (j) { return j.truck === tr; })) items.push(['truck', 'warn', truckName(tr) + ': activity review', 'No trips recorded in the last 30 days', 'fleet']); });
  var oldQ = (S.data.quotes || []).filter(function (q) { return q.status === 'Open' && daysBetween(q.issueDate, t) >= 5; });
  if (oldQ.length) items.push(['quote', 'info', oldQ.length + (oldQ.length === 1 ? ' quote' : ' quotes') + ' awaiting an answer', 'Open for 5 days or more', 'quotes']);
  return items;
}
/* ==================== New look (preview): Home and invoice ==================== */
var NL_COLORS = ['#e8a33c', '#3c8fb4', '#7a5cc2', '#3f9b6b', '#d1603d', '#2f6db3', '#b5487a', '#5d7a1f'];
function nlAvatar(name, size) {
  var n = String(name || '?').trim(), h = 0; for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0;
  var ini = n.split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase();
  return '<span class="nl-av" style="width:' + (size || 40) + 'px;height:' + (size || 40) + 'px;background:' + NL_COLORS[h % NL_COLORS.length] + ';font-size:' + Math.round((size || 40) * 0.38) + 'px">' + esc(ini) + '</span>';
}
function nlTruck(v, size) {
  var body = /blue/i.test(v.nickname || '') || v.id === 'DAF Truck 2' ? '#1f4fa3' : '#e9edf3', cab = /blue/i.test(v.nickname || '') || v.id === 'DAF Truck 2' ? '#163a7a' : '#ffffff', w = size || 64;
  return '<svg class="nl-truck" width="' + w + '" height="' + Math.round(w * 0.62) + '" viewBox="0 0 64 40" aria-hidden="true"><rect x="2" y="8" width="38" height="22" rx="3" fill="' + body + '" stroke="#0d1b3e" stroke-width="1.5"/><path d="M40 14h12l8 8v8H40z" fill="' + cab + '" stroke="#0d1b3e" stroke-width="1.5"/><rect x="44" y="17" width="8" height="6" rx="1" fill="#9fd0ee"/><circle cx="13" cy="32" r="5" fill="#0d1b3e"/><circle cx="31" cy="32" r="5" fill="#0d1b3e"/><circle cx="51" cy="32" r="5" fill="#0d1b3e"/><circle cx="13" cy="32" r="2" fill="#f5a623"/><circle cx="31" cy="32" r="2" fill="#f5a623"/><circle cx="51" cy="32" r="2" fill="#f5a623"/></svg>';
}
function nlAgo(iso) { var m = Math.round((Date.now() - Date.parse(iso)) / 60000); if (m < 60) return m <= 1 ? 'just now' : m + ' min ago'; var h = Math.round(m / 60); if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago'); var d = Math.round(h / 24); return d === 1 ? 'yesterday' : d + ' days ago'; }
function nlCount() { qa('[data-count]').forEach(function (el) { var to = Number(el.dataset.count) || 0, t0 = null; var step = function (ts) { if (!t0) t0 = ts; var p = Math.min(1, (ts - t0) / 700), e = 1 - Math.pow(1 - p, 3); el.textContent = ec(to * e); if (p < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }); }
function nlToggle() { if (!window.PREVIEW) return '<span id="nlToggle" hidden></span>'; return '<button class="nl-toggle" id="nlToggle">' + (S.newLook ? 'New look \u00b7 show current' : 'Current look \u00b7 show new') + '</button>'; }

VIEWS.home2 = function () {
  var t = today(), d = parseIso(t), hr = new Date().getHours(), me = (S.data.me && S.data.me.name || '').split(' ')[0], p = prefs();
  var greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  var f = facts(), r = periodRange(S.period), pr = previousRange(S.period), cur = summarise(f, r.from, r.to), prev = pr ? summarise(f, pr.from, pr.to) : null;
  var open = liveInvoices().filter(function (i) { return invBalance(i) > 0.009; }), od = open.filter(function (i) { return invStatus(i) === 'Overdue'; });
  var owed = open.reduce(function (a, i) { return a + invBalance(i); }, 0), odAmt = od.reduce(function (a, i) { return a + invBalance(i); }, 0), byC = {};
  od.forEach(function (i) { var n = clientOf(i).name; byC[n] = (byC[n] || 0) + invBalance(i); });
  var top = Object.keys(byC).sort(function (a, b) { return byC[b] - byC[a]; })[0];
  var vs = vehicles().filter(function (v) { return v.active !== false; });
  var todays = (S.data.bookings || []).filter(function (b) { return b.date === t && b.status !== 'Cancelled'; });
  var free = vs.filter(function (v) { return !todays.some(function (b) { return b.truck === v.id; }) && !unavailableOn(v.id, t); });
  var lead = od.length ? ec(odAmt) + ' is overdue' + (top ? ', mostly ' + top : '') + '.' : 'Nobody owes you anything overdue.';
  var sub = free.length === vs.length ? (vs.length === 2 ? 'Both trucks are free today.' : 'All trucks are free today.') : free.length ? free.map(function (v) { return v.nickname || v.id; }).join(' and ') + ' is free today.' : 'Every truck is busy today.';
  var nIn = isAdmin() ? inboxOpen() : 0;
  var html = {};
  var h = nlToggle() + '<div class="nl-greet"><div class="nl-hello">' + greet + (me ? ', ' + esc(me) : '') + '</div><div class="nl-date">' + ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()] + ' ' + d.getDate() + ' ' + MONTH[d.getMonth()] + '</div></div>';
  html['hero'] = function () { var h = '';
  // the day in one sentence, with the Chief of Staff and its Inbox
  h += '<div class="nl-hero"><div class="nl-hero-row"><div class="nl-hero-mark">' + cosMark(44, true) + '</div><div><p class="nl-lead">' + esc(lead) + '</p><p class="nl-sub">' + esc(sub) + '</p></div></div>' +
    (isAdmin() ? '<button class="nl-inbox" data-go="inbox"><span>' + icon('receipt', 'gi-inline') + ' <b>Inbox</b></span><span>' + (nIn ? '<span class="ibadge">' + nIn + '</span> waiting for you' : 'Nothing waiting') + ' \u203a</span></button>' : '') +
    '<button class="nl-btn block" id="nlAsk">Ask Chief of Staff</button></div>';
  return h; };
  html['search'] = function () { var h = '';
  h += '<label class="nl-search">' + icon('search', 'gi-inline') + '<input placeholder="Search customers, invoices, trucks\u2026" id="nlQ"></label>';
  return h; };
  html['quick'] = function () { var h = '';
  // quick actions
  var q = QUICK_ACTIONS.filter(function (a) { return (p.quick || []).indexOf(a[0]) >= 0 && a[0] !== 'cos'; }).concat([['msg', 'chat', 'Messages' + (msgUnread() ? ' \u00b7 ' + msgUnread() : '')]]);
  if (q.length && !isViewOnly()) h += '<div class="nl-sec"><div class="nl-h">Quick actions</div><div class="nl-qa">' + q.map(function (a) { return '<button data-qa="' + a[0] + '"><span class="nl-qa-ic">' + icon(a[1], 'gi-inline') + '</span><span>' + a[2] + '</span></button>'; }).join('') + '</div></div>';
  return h; };
  html['figures'] = function () { var h = '';
  // the period, its figures and the chart below
  h += '<div class="nl-sec"><div class="nl-period">' + periodControl(render) + '</div>' +
    '<div class="nl-money four"><div class="kept"><span>Operating profit</span><b data-count="' + cur.net + '">' + ec(cur.net) + '</b>' + (prev ? '<small class="' + (cur.net >= prev.net ? 'up' : 'down') + '">' + (cur.net >= prev.net ? '\u25B2 ' : '\u25BC ') + ec(Math.abs(cur.net - prev.net)) + '</small>' : '') + '</div>' +
      '<div><span>Revenue</span><b data-count="' + cur.income + '">' + ec(cur.income) + '</b>' + (cur.income ? '<small>' + Math.round(cur.net / cur.income * 100) + '% margin</small>' : '') + '</div>' +
      '<button data-go="opcosts"><span>Expenses \u203a</span><b data-count="' + cur.costs + '">' + ec(cur.costs) + '</b><small>Every cost, by type and truck</small></button>' +
      '<div><span>Total trips</span><b>' + cur.trips + '</b>' + (prev ? '<small>' + prev.trips + ' ' + esc(prevLabel(S.period)).toLowerCase() + '</small>' : '') + '</div></div>' +
    '<div class="nl-card" style="margin-top:10px"><div class="chart-box tall"><canvas id="nlTrend"></canvas></div></div></div>';
  return h; };
  html['today'] = function () { var h = '';
  // today
  h += '<div class="nl-sec"><div class="nl-h">Today</div>' + vs.map(function (v) {
    var bk = todays.filter(function (b) { return b.truck === v.id; }), off = unavailableOn(v.id, t);
    var line = off ? 'Off the road today' : bk.length ? bk.map(function (b) { return (b.route || '').replace('SVG \u2192 ', '') + (b.client ? ' for ' + b.client : '') + (b.time ? ' at ' + b.time : ''); }).join(', ') : 'Free all day';
    return '<button class="nl-truckrow" data-veh2="' + esc(v.id) + '">' + nlTruck(v, 56) + '<span class="nl-tr-mid"><b>' + esc(v.nickname || v.id) + '</b><span>' + esc(line) + '</span></span><span class="nl-dot ' + (off ? 'off' : bk.length ? 'busy' : 'free') + '"></span></button>'; }).join('') + '</div>';
  return h; };
  html['needs'] = function () { var h = '';
  // needs you
  var needs = [];
  od.slice().sort(function (a, b) { return a.dueDate < b.dueDate ? -1 : 1; }).slice(0, 3).forEach(function (i) { var late = daysBetween(i.dueDate, t); needs.push({ who: clientOf(i).name, text: clientOf(i).name + ' owes ' + ec(invBalance(i)) + ' on ' + invNo(i), sub: late + (late === 1 ? ' day late' : ' days late'), act: 'Remind', inv: i.id }); });
  (S.data.reminders || []).filter(function (x) { return x.due && x.due <= addDays(t, 10) && !x.archived; }).slice(0, 2).forEach(function (x) { var v = vehicles().find(function (y) { return y.id === x.truck; }) || {}; needs.push({ truck: v, text: x.type + ' for ' + (v.nickname || x.truck), sub: x.due < t ? 'Overdue since ' + nice(x.due) : 'Due ' + nice(x.due), act: 'Open' }); });
  h += '<div class="nl-sec"><div class="nl-h">Needs you</div><div class="nl-card nl-list">' + (needs.length ? needs.map(function (n) { return '<div class="nl-need">' + (n.truck ? '<span class="nl-av nl-av-t">' + icon('truck', 'gi-inline') + '</span>' : nlAvatar(n.who, 40)) + '<span class="nl-need-mid"><b>' + esc(n.text) + '</b><span>' + esc(n.sub) + '</span></span><button class="nl-chip" ' + (n.inv ? 'data-inv2="' + n.inv + '"' : 'data-go="reminders"') + '>' + n.act + '</button></div>'; }).join('') : '<div class="nl-empty">' + icon('checkc', 'gi-inline') + ' Nothing needs you right now.</div>') + '</div></div>';
  return h; };
  html['owed'] = function () { var h = '';
  // who owes what
  var age = { a: 0, b: 0, c: 0, d: 0 }; open.forEach(function (i) { var o = daysBetween(i.dueDate, t), v0 = invBalance(i); if (o <= 0) age.a += v0; else if (o <= 30) age.b += v0; else if (o <= 60) age.c += v0; else age.d += v0; });
  var seg = function (v0, c0) { return v0 > 0 ? '<span style="flex:' + v0 + ';background:' + c0 + '"></span>' : ''; };
  h += '<div class="nl-sec"><div class="nl-h">Who owes what<button class="nl-more" data-go="invoices">Invoices \u203a</button></div><div class="nl-card"><div class="nl-owed"><b>' + ec(owed) + '</b>' + (od.length ? '<span class="nl-status bad">' + od.length + ' overdue</span>' : '<span class="nl-status good">Nothing overdue</span>') + '</div>' +
    '<div class="nl-agebar">' + seg(age.a, '#3c8fb4') + seg(age.b, 'var(--gold)') + seg(age.c, '#e07a2b') + seg(age.d, '#d1603d') + '</div>' +
    '<div class="nl-agekey"><span><i style="background:#3c8fb4"></i>Not yet due <b>' + ec(age.a) + '</b></span><span><i style="background:var(--gold)"></i>1\u201330 days <b>' + ec(age.b) + '</b></span><span><i style="background:#e07a2b"></i>31\u201360 days <b>' + ec(age.c) + '</b></span><span><i style="background:#d1603d"></i>Over 60 days <b>' + ec(age.d) + '</b></span></div></div></div>';
  return h; };
  // where the income comes from, trips by route and the best customers
  html.income = function () { return cur.trips ? '<div class="nl-sec"><div class="nl-h">Where your income comes from</div><div class="nl-card"><div class="chart-box"><canvas id="nlRoutes"></canvas></div></div></div>' : ''; };
  html.trips = function () { return cur.trips ? '<div class="nl-sec"><div class="nl-h">Trips by route</div><div class="nl-card"><div class="chart-box"><canvas id="nlTrips"></canvas></div></div></div>' : ''; };
  html.customers = function () { return cur.trips ? '<div class="nl-sec"><div class="nl-h">Your best customers</div><div class="nl-card"><div class="chart-box"><canvas id="nlCust"></canvas></div></div></div>' : ''; };
  html['split'] = function () { var h = '';
  // partner split
  var ps = S.data.settings.partners || [];
  if (ps.length && isFull()) h += '<div class="nl-sec"><div class="nl-h">Partner split<span class="nl-info" title="Each partner\u2019s share of operating profit for this period. It is not an amount owed; transfers are recorded on paid invoices.">\u24D8</span></div><div class="nl-split">' + ps.map(function (x) { return '<div>' + nlAvatar(x.name, 34) + '<span>' + esc(x.name) + ' \u00b7 ' + x.share + '%</span><b>' + ec(cur.net * x.share / 100) + '</b></div>'; }).join('') + '</div></div>';
  return h; };
  html['capital'] = function () { var h = '';
  // capital performance
  var invested = startupTotal();
  if (invested && isFull()) { var cum = summarise(f, null, null).net, pc = cum / invested;
    h += '<div class="nl-sec"><div class="nl-h">Capital performance<span class="nl-info" title="Profit since the start compared with the money put in to start the business. Accounting profit, not cash returned to the partners.">\u24D8</span></div><div class="nl-cap"><div class="nl-cap-row"><div><span>Invested</span><b>' + ec(invested) + '</b></div><div><span>Profit so far</span><b>' + ec(cum) + '</b></div><div><span>Profit / investment</span><b>' + Math.round(pc * 100) + '%</b></div></div>' +
      '<div class="nl-meter"><span style="width:' + Math.max(0, Math.min(100, pc * 100)) + '%"></span></div><p>' + (pc >= 1 ? 'The business has earned back everything that was put in.' : ec(invested - cum) + ' still to earn back.') + '</p></div></div>'; }
  return h; };
  html['highlights'] = function () { var h = '';
  // business highlights
  if (cur.trips) { var rt = groupStats(cur.jobs, 'route')[0], cu = groupStats(cur.jobs, 'client').sort(function (a, b) { return b.income - a.income; })[0], tk = groupStats(cur.jobs, 'truck').sort(function (a, b) { return b.trips - a.trips; })[0];
    h += '<div class="nl-sec"><div class="nl-h">Highlights</div><div class="nl-card nl-list">' +
      (rt ? '<div class="nl-hl"><span class="nl-hl-ic">' + icon('route', 'gi-inline') + '</span><span><b>' + esc(rt.name) + '</b> was the best route, ' + ec(rt.net) + ' from ' + rt.trips + (rt.trips === 1 ? ' trip.' : ' trips.') + '</span></div>' : '') +
      (cu ? '<div class="nl-hl">' + nlAvatar(cu.name, 34) + '<span><b>' + esc(cu.name) + '</b> was the top customer, ' + ec(cu.income) + ' in revenue.</span></div>' : '') +
      (tk ? '<div class="nl-hl"><span class="nl-hl-ic">' + icon('truck', 'gi-inline') + '</span><span><b>' + esc(truckName(tk.name)) + '</b> was the busiest truck, ' + tk.trips + ' trips.</span></div>' : '') + '</div></div>'; }
  return h; };
  p.home2Order.forEach(function (k) { if ((p.home2Off || []).indexOf(k) < 0 && html[k]) h += html[k](); });
  $('view').innerHTML = '<div class="nl">' + h + '</div>'; bindGo(); nlCount();
  $('nlToggle').onclick = function () { S.newLook = !S.newLook; render(); };
  if ($('nlAsk')) $('nlAsk').onclick = function () { go('cos'); };
  if ($('nlQ')) $('nlQ').onkeydown = function (e) { if (e.key === 'Enter') { S.invQ = this.value; go('invoices'); } };
  qa('[data-qa]').forEach(function (b) { b.onclick = function () { quickAction(b.dataset.qa); }; });
  qa('[data-inv2]').forEach(function (b) { b.onclick = function () { go('invoice', b.dataset.inv2); }; });
  qa('[data-veh2]').forEach(function (b) { b.onclick = function () { go('vehicle', b.dataset.veh2); }; });
  // the chart for the chosen period, in the new style
  var bs = buckets(r, f), bd = bs.map(function (b) { return summarise(f, b.from, b.to); });
  chart('nlTrend', { data: { labels: bs.map(function (b) { return b.label; }), datasets: [
    { type: 'bar', label: 'Revenue', data: bd.map(function (x) { return round2(x.income); }), backgroundColor: COLORS.navy, borderRadius: 6, order: 2 },
    { type: 'bar', label: 'Expenses', data: bd.map(function (x) { return round2(x.costs); }), backgroundColor: COLORS.grey, borderRadius: 6, order: 3 },
    { type: 'line', label: 'Operating profit', data: bd.map(function (x) { return round2(x.net); }), borderColor: COLORS.gold, backgroundColor: COLORS.gold, borderWidth: 3, pointRadius: bs.length > 14 ? 2 : 4, tension: .3, cubicInterpolationMode: 'monotone', order: 1 }] },
    options: { maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, usePointStyle: true } }, tooltip: moneyTip() }, scales: { y: { ticks: moneyTicks(), grid: { color: 'rgba(127,127,127,.12)' } }, x: { grid: { display: false } } } } });
  if (cur.trips) {
    hbar('nlRoutes', groupSum(cur.jobs, 'route'), COLORS.ocean); hbar('nlCust', groupSum(cur.jobs, 'client', 6), COLORS.navy);
    var tc = {}; cur.jobs.forEach(function (j) { var k = (j.route || 'Not set').trim(); tc[k] = (tc[k] || 0) + 1; });
    var tp = Object.keys(tc).map(function (k) { return [k, tc[k]]; }).sort(function (a, b) { return b[1] - a[1]; }), el = $('nlTrips'); if (el) el.parentNode.style.height = Math.max(160, 30 * tp.length + 40) + 'px';
    chart('nlTrips', { type: 'bar', data: { labels: tp.map(function (x) { return x[0]; }), datasets: [{ data: tp.map(function (x) { return x[1]; }), backgroundColor: COLORS.gold, borderRadius: 6 }] },
      options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { precision: 0 }, grid: { color: 'rgba(127,127,127,.12)' } }, y: { grid: { display: false } } } } });
  }
};

function nlDecorateInvoice() {
  var inv = S.data.invoices.find(function (i) { return i.id === S.param; }); if (!inv) return;
  var c = clientOf(inv), t = today(), bal = invBalance(inv), tot = invTotal(inv), paid = bal <= 0.009 && !inv.void;
  var late = inv.dueDate && inv.dueDate < t ? daysBetween(inv.dueDate, t) : 0, left = inv.dueDate && inv.dueDate >= t ? daysBetween(t, inv.dueDate) : 0;
  var lastPay = (inv.payments || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).pop();
  var said = inv.void ? 'Cancelled' : paid ? 'Paid ' + nice(lastPay.date) + ' \u00b7 ' + daysBetween(inv.issueDate, lastPay.date) + ' days after it was raised' : late ? late + (late === 1 ? ' day late' : ' days late') : left === 0 ? 'Due today' : 'Due in ' + left + (left === 1 ? ' day' : ' days');
  var tone = inv.void ? 'muted' : paid ? 'good' : late ? 'bad' : 'wait';
  var steps = [['Raised', inv.issueDate, true], ['Sent', (inv.sent || [])[0] ? String((inv.sent || [])[0].at || '').slice(0, 10) : '', (inv.sent || []).length > 0], ['Due', inv.dueDate, inv.dueDate <= t], ['Paid', lastPay && paid ? lastPay.date : '', paid]];
  var top = '<div class="nl">' + nlToggle() + '<button class="nl-inv-top" id="nlCust" aria-label="Open ' + esc(c.name) + '\u2019s account">' + nlAvatar(c.name, 56) + '<div><div class="nl-inv-c">' + esc(c.name) + '</div><div class="nl-inv-n">Invoice ' + invNo(inv) + ' \u00b7 <span class="nl-link">Account and statement \u203a</span></div></div></button>' +
    '<div class="nl-inv-amt">' + ec2(paid ? tot : inv.void ? 0 : bal) + '</div><div class="nl-status ' + tone + '">' + esc(said) + '</div>' +
    '<div class="nl-steps">' + steps.map(function (s0, k) { return '<div class="nl-step ' + (s0[2] ? 'on' : '') + (k === 2 && late && !paid ? ' late' : '') + '"><i></i><b>' + s0[0] + '</b><span>' + (s0[1] ? nice(s0[1]).replace(/ \d{4}$/, '') : '') + '</span></div>'; }).join('') + '</div>' +
    (!inv.void ? '<div class="nl-acts"><button class="nl-big gold" id="nlPay"' + (paid ? ' disabled' : '') + '>' + icon('checkc', 'gi-inline') + (paid ? ' Paid' : ' Record payment') + '</button><button class="nl-big" id="nlSend">' + icon('send', 'gi-inline') + ' Send</button></div>' +
      '<div class="nl-mini"><button id="nlRem"' + (paid ? ' disabled' : '') + '>' + icon('alarm', 'gi-inline') + '<span>Remind</span></button><button id="nlEdit">' + icon('sliders', 'gi-inline') + '<span>Edit</span></button><button id="nlMsg">' + icon('chat', 'gi-inline') + '<span>Messages</span></button><button id="nlPdf">' + icon('receipt', 'gi-inline') + '<span>PDF</span></button></div>' : '') + '</div>';
  var view = $('view'), hero = view.querySelector('.inv-hero');
  if (!hero) return;
  hero.insertAdjacentHTML('beforebegin', top);
  [hero, view.querySelector('.pay-time'), $('aSend') && $('aSend').closest('.btn-row'), view.querySelector('.msg-jobbtn')].forEach(function (el) { if (el) el.remove(); });
  // the job, as a route, at the top of the Work card
  qa('#view .card h2').forEach(function (h2) { if (h2.textContent !== 'Work') return; h2.textContent = 'The job' + (inv.lines.length > 1 ? 's' : '');
    h2.insertAdjacentHTML('afterend', inv.lines.map(function (l) { var place = function (x) { x = String(x || '').trim(); return /^SVG$/i.test(x) ? 'St Vincent' : x; };
      var to = place((l.route || '').split('\u2192').pop()) || 'the job', from = (l.route || '').indexOf('\u2192') > 0 ? place((l.route || '').split('\u2192')[0]) : 'St Vincent';
      return l.route ? '<div class="nl-route" style="margin:0 0 6px">' + '<span>' + esc(from) + '</span><i></i><span>' + esc(to) + '</span></div>' : ''; }).join('')); });
  // the job's conversation sits with the customer's details further down
  qa('#view .card h2').forEach(function (h2) { if (h2.textContent === 'Customer') { var link = h2.parentNode.querySelector('#aClient'); if (link) link.textContent = 'Customer account and statement \u203a'; } });
  $('nlToggle').onclick = function () { S.newLook = !S.newLook; render(); };
  $('nlCust').onclick = function () { if (c.id) go('client', c.id); };
  if ($('nlPay')) $('nlPay').onclick = function () { if (!paid) paymentEditor(inv); };
  if ($('nlSend')) $('nlSend').onclick = function () { sendPdf(inv); };
  if ($('nlPdf')) $('nlPdf').onclick = function () { sendPdf(inv); };
  if ($('nlEdit')) $('nlEdit').onclick = function () { invoiceEditor(inv); };
  if ($('nlMsg')) $('nlMsg').onclick = function () { S.thread = null; go('thread', 'job:invoice:' + inv.id); };
  if ($('nlRem')) $('nlRem').onclick = function () { var b0 = $('aRemind'); if (b0) b0.click(); else toast('Nothing to remind about on this invoice.'); };
}

VIEWS.dashboard = function () {
  if (S.newLook !== false && !isDriver()) { S.newLook = true; return VIEWS.home2(); }
  applyPrefs();
  var p = prefs(), off = p.homeOff || [];
  var f = facts(), r = periodRange(S.period), pr = previousRange(S.period);
  var cur = summarise(f, r.from, r.to), prev = pr ? summarise(f, pr.from, pr.to) : null;
  var open = liveInvoices().filter(function (i) { return invBalance(i) > 0.009; });
  var owed = open.reduce(function (t, i) { return t + invBalance(i); }, 0), overdue = open.filter(function (i) { return invStatus(i) === 'Overdue'; });
  var charts = [], html = {};
  html.brief = function () {
    if (!isAdmin()) return '';
    var b = morningBrief(), n = inboxItems().filter(function (x) { return !x.done; }).length;
    return '<section class="hsec brief" data-sec="brief"><div class="brief-head"><div class="cos-badge sm">' + cosMark(40, true) + '</div><div><div class="brief-k">Morning brief · ' + esc(b.day) + '</div><div class="brief-t">' + esc(b.headline) + '</div></div></div>' +
      '<ul class="brief-l">' + b.lines.map(function (l) { return '<li>' + l + '</li>'; }).join('') + '</ul>' +
      '<button class="inbox-btn" data-go="inbox"><span>' + icon('receipt', 'gi-inline') + ' <b>Inbox</b></span><span>' + (n ? '<span class="ibadge">' + n + '</span> waiting for you' : 'Nothing waiting') + ' ›</span></button></section>';
  };
  html.needs = function () {
    var items = needsAttention();
    return '<section class="hsec needs" data-sec="needs"><div class="card-head"><h2 style="margin:0">' + icon('alarm', 'gi-inline') + ' Needs Attention</h2><span class="kicker">' + (items.length ? items.length + ' to review' : 'All clear') + '</span></div>' +
      (items.length ? '<div class="needs-list">' + items.map(function (it) { return '<button class="need ' + it[1] + '" data-need="' + it[4] + '">' + icon(it[0], 'gi-need') + '<span><b>' + it[2] + '</b><br><span class="small">' + it[3] + '</span></span><span class="chev">›</span></button>'; }).join('') + '</div>'
        : '<p class="small muted" style="margin:6px 0 0">Nothing overdue, no jobs waiting to be invoiced and no truck admin due.</p>') + '</section>';
  };
  html.quick = function () {
    var q = QUICK_ACTIONS.filter(function (a) { return p.quick.indexOf(a[0]) >= 0; });
    if (!q.length || isViewOnly()) return '';
    return sec('quick', 'Quick Actions', '<div class="qa-grid">' + q.map(function (a) { return '<button class="qa-btn" data-qa="' + a[0] + '">' + icon(a[1], 'gi-qa') + '<span>' + a[2] + '</span></button>'; }).join('') + '</div>', ['appearance', 'Edit']);
  };
  html.summary = function () {
    return '<section class="hsec" data-sec="summary">' + periodControl(render) + '<div class="tiles">' +
      '<div class="tile accent"><div class="label">Operating profit</div><div class="fig ' + (cur.net < 0 ? 'neg' : '') + '">' + mny(cur.net) + '</div>' + (prev ? '<div class="small muted">' + deltaTxt(cur.net, prev.net) + '</div>' : '') +
        (function () { var cs = collectedSplit(cur); return cs.held > 0.5 ? '<button class="collected" data-go="invoices"><span>Collected <b>' + mny(cs.collected) + '</b></span><span>Awaiting payment <b>' + mny(cs.held) + '</b></span></button>' : '<div class="collected"><span>All collected</span></div>'; })() + '</div>' +
      '<div class="tile"><div class="label">Revenue</div><div class="fig">' + mny(cur.income) + '</div>' + (prev ? '<div class="small muted">' + deltaTxt(cur.income, prev.income, true) + '</div>' : '') + '</div>' +
      '<div class="tile"><div class="label">Completed trips</div><div class="fig">' + cur.trips + '</div>' + (prev ? '<div class="small muted">' + (cur.trips - prev.trips >= 0 ? '+' : '') + (cur.trips - prev.trips) + ' vs before</div>' : '') + '</div>' +
      '<button class="tile" id="owedTile"><div class="label">Owed</div><div class="fig">' + mny(owed) + '</div><div class="small ' + (overdue.length ? 'neg' : 'muted') + '">' + open.length + ' open' + (overdue.length ? ', ' + overdue.length + ' overdue' : '') + '</div></button></div>' +
      (S.data.settings.monthlyTarget ? targetTile() : '') + '</section>';
  };
  html.ops = function () {
    var t = today(), bk = S.data.bookings || [];
    var rows = TRUCKS.map(function (tr) {
      var todays = bk.filter(function (b) { return b.truck === tr && b.date === t && b.status !== 'Cancelled'; });
      var next = bk.filter(function (b) { return b.truck === tr && b.date > t && b.status === 'Booked'; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; })[0];
      var active = summarise(f, addDays(t, -29), t).jobs.some(function (j) { return j.truck === tr; });
      var st = todays.length ? ['Scheduled today', 'Unpaid'] : active ? ['No job today', 'Paid'] : ['Review activity', 'Overdue'];
      return '<div class="ops-truck"><div><b>' + esc(truckName(tr)) + '</b><div class="small muted">' + (todays.length ? todays.map(function (b) { return (b.time ? esc(b.time) + ' ' : '') + esc(b.route || b.client); }).join(', ') : next ? 'Next: ' + niceShort(next.date) + ' · ' + esc(next.route || next.client) : 'Nothing booked') + '</div></div><span class="pill ' + st[1] + '">' + st[0] + '</span></div>';
    }).join('');
    var soon = bk.filter(function (b) { return b.status === 'Booked' && b.date >= t && b.date <= addDays(t, 6); }).length;
    return sec('ops', 'Bookings & Operations', '<div class="ops-grid">' + rows + '</div><p class="small muted" style="margin:8px 0 0">' + soon + (soon === 1 ? ' job' : ' jobs') + ' booked in the next 7 days. Status comes from bookings and recorded trips.</p>', ['bookings', 'Bookings']);
  };
  html.cash = function () { var c = cashCard(); return c ? '<section class="hsec bare" data-sec="cash">' + c.replace(/EC\$[\d,.\-]+/g, function (m) { return '<span class="money">' + m + '</span>'; }) + '</section>' : ''; };
  html.capital = function () {
    var inv = startupTotal(); if (!inv) return '';
    var cum = summarise(f, null, null).net, pc = cum / inv;
    return '<section class="hsec cap" data-sec="capital"><div class="kicker">Capital performance · all time</div><div class="cap-row"><div><span class="small">Invested</span><b>' + mny(inv) + '</b></div><div><span class="small">Cumulative profit</span><b>' + mny(cum) + '</b></div><div><span class="small">Profit / investment</span><b>' + pct(pc) + '</b></div></div>' +
      '<div class="meter"><span style="width:' + Math.max(0, Math.min(100, pc * 100)) + '%"></span></div><p class="small" style="margin:8px 0 0;opacity:.8">Accounting profit compared with start-up capital; not cash returned to the partners.</p></section>';
  };
  html.compare = function () {
    if (!prev) return '';
    var rows = [['Revenue', 'income'], ['Costs', 'costs', false, true], ['Operating profit', 'net'], ['Margin', 'margin', true], ['Trips', 'trips', 'count']];
    return sec('compare', 'Period Comparison', '<div class="scroll-x"><table class="kpi-table"><thead><tr><th>Metric</th><th class="n">' + esc(periodLabel(S.period)) + '</th><th class="n">' + esc(prevLabel(S.period)) + '</th><th class="n">Change</th></tr></thead><tbody>' +
      rows.map(function (row) { var k = row[1], fmt = row[2] === true ? pct : row[2] === 'count' ? String : function (x) { return mny(x); };
        return '<tr><td>' + row[0] + '</td><td class="n"><b>' + fmt(cur[k]) + '</b></td><td class="n muted">' + fmt(prev[k]) + '</td>' + (row[2] === 'count' ? changeCountCell(cur[k], prev[k]) : changeCell(cur[k], prev[k], row[2] === true, row[3])) + '</tr>'; }).join('') +
      '</tbody></table></div>' + (prev.net < 0 && cur.net > 0 ? '<p class="small muted">Profit improved from a loss, so the EC$ change is more meaningful than a percentage.</p>' : ''));
  };
  html.charts = function () { if (!cur.trips && !cur.exps.length) return ''; charts.push('trend'); return sec('charts', 'Revenue, Costs and Profit', '<div class="chart-box tall"><canvas id="cTrend"></canvas></div>'); };
  html.routes = function () { if (!cur.trips) return ''; charts.push('routes'); return sec('routes', 'Income by Route', '<div class="chart-box"><canvas id="cRoutes"></canvas></div>', ['routes', 'Details']); };
  html.customers = function () { if (!cur.trips) return ''; charts.push('cust'); return sec('customers', 'Top Customers', '<div class="chart-box"><canvas id="cCust"></canvas></div>', ['custreport', 'Details']); };
  html.trips = function () { if (!cur.trips) return ''; charts.push('trips'); return sec('trips', 'Trips by Route', '<div class="chart-box"><canvas id="cTripsR"></canvas></div>'); };
  html.receivables = function () {
    if (!open.length) return sec('receivables', 'Receivables', '<p class="small muted">Nothing is owed right now.</p>');
    var t = today(), age = { a: 0, b: 0, c: 0, d: 0 };
    open.forEach(function (i) { var od = daysBetween(i.dueDate, t), v = invBalance(i); if (od <= 0) age.a += v; else if (od <= 30) age.b += v; else if (od <= 60) age.c += v; else age.d += v; });
    return sec('receivables', 'Who Owes What', '<div class="big-fig">' + mny(owed) + ' <span class="small ' + (overdue.length ? 'neg' : 'muted') + '">' + overdue.length + ' overdue</span></div>' +
      vStack([{ label: 'Not yet due', value: age.a, color: 'var(--ocean)' }, { label: '1–30 days late', value: age.b, color: 'var(--gold)' }, { label: '31–60 days', value: age.c, color: '#e07a2b' }, { label: 'Over 60 days', value: age.d, color: 'var(--danger)' }]).replace(/EC\$[\d,.\-]+/g, function (m) { return '<span class="money">' + m + '</span>'; }) +
      '<p class="small muted" style="margin:0">All outstanding invoices today, not filtered by the period above.</p>', ['invoices', 'Invoices']);
  };
  html.partner = function () {
    var ps = S.data.settings.partners || []; if (!ps.length) return '';
    return sec('partner', 'Partner Split', '<div class="ps-grid">' + ps.map(function (x) { return '<div class="ps"><span class="small muted">' + esc(x.name) + ' · ' + x.share + '%</span><b>' + mny(cur.net * x.share / 100) + '</b></div>'; }).join('') + '</div>' +
      '<p class="small muted" style="margin:6px 0 0">Each partner\'s share of this period\'s operating profit, for information. It is not an amount owed; transfers are recorded on paid invoices.</p>');
  };
  html.highlights = function () {
    if (!cur.trips) return '';
    var rt = groupStats(cur.jobs, 'route')[0], cu = groupStats(cur.jobs, 'client').sort(function (a, b) { return b.income - a.income; })[0], tk = groupStats(cur.jobs, 'truck').sort(function (a, b) { return b.trips - a.trips; })[0];
    return sec('highlights', 'Business Highlights', '<ul class="hl">' + (rt ? '<li>Best route by contribution: <b>' + esc(rt.name) + '</b>, ' + mny(rt.net) + ' from ' + rt.trips + (rt.trips === 1 ? ' trip' : ' trips') + '.</li>' : '') +
      (cu ? '<li>Top customer: <b>' + esc(cu.name) + '</b>, ' + mny(cu.income) + ' revenue.</li>' : '') + (tk ? '<li>Busiest truck: <b>' + esc(truckName(tk.name)) + '</b>, ' + tk.trips + ' trips.</li>' : '') + '</ul>');
  };
  var h = syncBanner() + faceIdHint();
  p.homeOrder.forEach(function (k) { if (off.indexOf(k) >= 0 || !html[k]) return; h += html[k](); });
  if (h.replace(/\s/g, '') === (syncBanner() + faceIdHint()).replace(/\s/g, '')) h += '<div class="card empty">Every Home section is switched off. Turn some on under Appearance.</div>';
  $('view').innerHTML = '<div class="home">' + h + '</div>';
  bindOwed(); bindSync(); bindFaceIdHint(); bindGo(); bindReminders();
  if ($('cashCard')) $('cashCard').onclick = function () { go('cashflow'); };
  qa('[data-need]').forEach(function (b) { b.onclick = function () { var n = b.dataset.need; if (n === 'odinv') { S.invFilter = 'overdue'; go('invoices'); } else if (n === 'bookings') { S.bkFilter = 'toinvoice'; go('bookings'); } else if (n === 'quotes') { S.invMode = 'quotes'; go('invoices'); } else go(n); }; });
  qa('[data-qa]').forEach(function (b) { b.onclick = function () { quickAction(b.dataset.qa); }; });
  if (charts.indexOf('trend') >= 0) {
    var bs = buckets(r, f), bd = bs.map(function (b) { return summarise(f, b.from, b.to); });
    chart('cTrend', { data: { labels: bs.map(function (b) { return b.label; }), datasets: [
      { type: 'bar', label: 'Revenue', data: bd.map(function (x) { return round2(x.income); }), backgroundColor: COLORS.navy, borderRadius: 4, order: 2 },
      { type: 'bar', label: 'Costs', data: bd.map(function (x) { return round2(x.costs); }), backgroundColor: COLORS.grey, borderRadius: 4, order: 3 },
      { type: 'line', label: 'Operating profit', data: bd.map(function (x) { return round2(x.net); }), borderColor: COLORS.gold, backgroundColor: COLORS.gold, borderWidth: 3, pointRadius: 3, tension: 0, order: 1 }] },
      options: { maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } }, tooltip: moneyTip() },
        scales: { y: { ticks: moneyTicks() }, x: { grid: { display: false } } } } });
  }
  if (charts.indexOf('money') >= 0) { var cp = {}, cs0 = Calc.costSplit(cur.jobs); COST_TYPES.forEach(function (c) { if (cs0[c[0]]) cp[c[1]] = cs0[c[0]]; }); doughnut('cCosts', cp); }
  if (charts.indexOf('routes') >= 0) hbar('cRoutes', groupSum(cur.jobs, 'route'), COLORS.ocean);
  if (charts.indexOf('cust') >= 0) hbar('cCust', groupSum(cur.jobs, 'client', 8), COLORS.navy);
  if (charts.indexOf('trips') >= 0) { var tc = {}; cur.jobs.forEach(function (j) { var k = (j.route || 'Not set').trim(); tc[k] = (tc[k] || 0) + 1; });
    var tp = Object.keys(tc).map(function (k) { return [k, tc[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
    var el = $('cTripsR'); if (el) el.parentNode.style.height = Math.max(160, 34 * tp.length + 40) + 'px';
    chart('cTripsR', { type: 'bar', data: { labels: tp.map(function (x) { return x[0]; }), datasets: [{ data: tp.map(function (x) { return x[1]; }), backgroundColor: COLORS.gold, borderRadius: 4 }] },
      options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { precision: 0 } }, y: { grid: { display: false } } } } }); }
};
function deltaTxt(c, p, rel) {
  if (!isFinite(c) || !isFinite(p)) return '';
  var d = c - p; return (d >= 0 ? '+' : '−') + ec(Math.abs(d)) + (rel && p ? ' (' + (d >= 0 ? '+' : '') + Math.round(d / Math.abs(p) * 100) + '%)' : '') + ' vs before';
}
function quickAction(k) {
  if (k === 'cos') return go('cos');
  if (k === 'scan') return scanReceipt();
  if (k === 'msg') return go('messages');
  if (k === 'inv') invoiceEditor(); else if (k === 'bk') bookingEditor(); else if (k === 'exp') expenseEditor(); else if (k === 'fuel') fuelEditor(); else if (k === 'quote') invoiceEditor(null, null, 'quote');
  else if (k === 'pay') {
    var un = liveInvoices().filter(function (i) { return invBalance(i) > 0.009; }).sort(function (a, b) { return a.issueDate < b.issueDate ? -1 : 1; });
    openSheet('Record a payment', un.length ? '<p class="small muted">Choose the invoice that was paid.</p><ul class="list">' + un.map(function (i) { return '<li><button class="row-btn" data-payinv="' + i.id + '"><span class="t">' + esc(clientOf(i).name) + '</span><span class="a">' + ec2(invBalance(i)) + '</span><span class="m">' + invNo(i) + ' · issued ' + nice(i.issueDate) + '</span><span><span class="pill ' + invStatus(i) + '">' + invStatus(i) + '</span></span></button></li>'; }).join('') + '</ul>' : '<p class="muted">No unpaid invoices.</p>');
    qa('[data-payinv]').forEach(function (b) { b.onclick = function () { paymentEditor(S.data.invoices.find(function (x) { return x.id === b.dataset.payinv; })); }; });
  }
}
function bindDashExtras() {
  if ($('dashRem')) $('dashRem').onclick = function () { go('reminders'); };
  if ($('dashBk')) $('dashBk').onclick = function () { S.bkFilter = 'upcoming'; go('bookings'); };
  qa('[data-bkgo]').forEach(function (b) { b.onclick = function () { S.bkFilter = 'upcoming'; go('bookings'); }; });
}
function changeCountCell(c, p) { var d = c - p; return '<td class="n ' + (d > 0 ? 'pos' : d < 0 ? 'neg' : 'muted') + '">' + (d > 0 ? '+' : '') + d + '</td>'; }
function bindOwed() { if ($('owedTile')) $('owedTile').onclick = function () { S.invFilter = 'open'; go('invoices'); }; }
function groupSum(list, key, top) {
  var m = {}; list.forEach(function (j) { var k = (j[key] || 'Not set').trim(); m[k] = (m[k] || 0) + j.amount; });
  var arr = Object.keys(m).map(function (k) { return [k, round2(m[k])]; }).sort(function (a, b) { return b[1] - a[1]; });
  return top ? arr.slice(0, top) : arr;
}
function hbar(id, pairs, color) {
  var el = $(id); if (el) el.parentNode.style.height = Math.max(160, 34 * pairs.length + 40) + 'px';
  chart(id, { type: 'bar', data: { labels: pairs.map(function (p) { return p[0]; }), datasets: [{ data: pairs.map(function (p) { return p[1]; }), backgroundColor: color, borderRadius: 4 }] },
    options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return ec(c.parsed.x); } } } },
      scales: { x: { ticks: moneyTicks(), grid: { color: '#eef1f6' } }, y: { grid: { display: false } } } } });
}
function doughnut(id, obj) {
  var keys = Object.keys(obj).filter(function (k) { return obj[k] > 0; }).sort(function (a, b) { return obj[b] - obj[a]; });
  chart(id, { type: 'doughnut', data: { labels: keys, datasets: [{ data: keys.map(function (k) { return round2(obj[k]); }), backgroundColor: COLORS.palette, borderWidth: 2, borderColor: '#fff' }] },
    options: { maintainAspectRatio: false, cutout: '58%', plugins: { legend: { position: 'right', labels: { boxWidth: 12, font: { size: 12 } } },
      tooltip: { callbacks: { label: function (c) { var t = c.dataset.data.reduce(function (a, b) { return a + b; }, 0); return c.label + ': ' + ec(c.parsed) + ' (' + pct(c.parsed / t) + ')'; } } } } } });
}
function partnerTable(net) {
  var ps = S.data.settings.partners || [];
  return '<table><tbody>' + ps.map(function (p) {
    return '<tr><td>' + esc(p.name) + ' <span class="muted small">' + p.share + '%</span></td><td class="n ' + (net < 0 ? 'neg' : '') + '"><b>' + ec2(net * p.share / 100) + '</b></td></tr>'; }).join('') +
    '<tr class="total"><td>Net profit</td><td class="n">' + ec2(net) + '</td></tr></tbody></table>';
}

/* ==================== invoices ==================== */
function invoiceRow(inv, showAge) {
  var st = invStatus(inv), bal = invBalance(inv), total = invTotal(inv);
  var meta = invNo(inv) + ' · ' + nice(inv.issueDate);
  if (!inv.void && bal > 0.009) { var age = daysBetween(inv.issueDate, today()), late = inv.dueDate ? daysBetween(inv.dueDate, today()) : 0; meta += ' · ' + age + (age === 1 ? ' day' : ' days') + ' since issue' + (late > 0 ? ' · <b class="neg">' + late + (late === 1 ? ' day' : ' days') + ' past due</b>' : ' · due ' + niceShort(inv.dueDate)); }
  var acts = !inv.void && bal > 0.009 && !isViewOnly() ? '<button class="sw-rem" data-sw="remind" data-id="' + inv.id + '">' + icon('bell', 'gi-sw') + 'Remind</button>' +
    '<button class="sw-pay" data-sw="pay" data-id="' + inv.id + '">' + icon('checkc', 'gi-sw') + 'Paid</button>' : '';
  return '<li' + (acts ? ' class="srow"' : '') + '>' + (acts ? '<div class="sw-acts">' + acts + '</div>' : '') + '<button class="row-btn" data-inv="' + inv.id + '"><span class="t">' + esc(clientOf(inv).name) + '</span><span class="a">' +
    ec2(st === 'Paid' || inv.void ? total : bal) + '</span><span class="m">' + meta + '</span><span><span class="pill ' + st + '">' + st + '</span></span></button></li>';
}
function bindInvRows() { qa('[data-inv]').forEach(function (b) { b.onclick = function () { if (b._swiped) { b._swiped = false; return; } go('invoice', b.dataset.inv); }; }); bindSwipes(); }
/** Rows with hidden actions: drag left to reveal them, tap an action, or tap the row as normal. */
function bindSwipes() {
  if (isViewOnly()) return;
  var rows = qa('.srow').filter(function (r) { return !r._sw; });
  rows.forEach(function (row) {
    row._sw = true;
    var c = row.querySelector('.row-btn'), acts = row.querySelector('.sw-acts'), w = function () { return acts.offsetWidth; };
    var x0 = 0, y0 = 0, dx = 0, base = 0, active = false, horiz = null;
    function set(v, anim) { c.style.transition = anim ? 'transform .25s ease' : 'none'; c.style.transform = v ? 'translateX(' + v + 'px)' : ''; }
    function closeOthers() { qa('.srow.open').forEach(function (o) { if (o !== row) { o.classList.remove('open'); var oc = o.querySelector('.row-btn'); oc.style.transition = 'transform .25s ease'; oc.style.transform = ''; } }); }
    c.addEventListener('pointerdown', function (e) { if (e.pointerType === 'mouse' && e.button !== 0) return; active = true; horiz = null; x0 = e.clientX; y0 = e.clientY; base = row.classList.contains('open') ? -w() : 0; dx = base; });
    c.addEventListener('pointermove', function (e) {
      if (!active) return;
      var mx = e.clientX - x0, my = e.clientY - y0;
      if (horiz === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) { horiz = Math.abs(mx) > Math.abs(my); if (horiz) { try { c.setPointerCapture(e.pointerId); } catch (x) {} closeOthers(); } }
      if (!horiz) return;
      dx = Math.max(-w() - 24, Math.min(0, base + mx)); set(dx);
    });
    function end() {
      if (!active) return; active = false;
      if (horiz) { c._swiped = true; setTimeout(function () { c._swiped = false; }, 350); var open = dx < -w() / 2.5; row.classList.toggle('open', open); set(open ? -w() : 0, true); }
    }
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  });
  qa('[data-sw]').forEach(function (b) { if (b._b) return; b._b = true; b.onclick = function (e) {
    e.stopPropagation(); var row = b.closest('.srow'); row.classList.remove('open'); var rc = row.querySelector('.row-btn'); rc.style.transition = 'transform .25s ease'; rc.style.transform = '';
    var inv = S.data.invoices.find(function (x) { return x.id === b.dataset.id; });
    if (b.dataset.sw === 'pay' && inv) paymentEditor(inv);
    if (b.dataset.sw === 'remind' && inv) sendReminder(inv);
    if (b.dataset.sw === 'done') api('setBookingStatus', { id: b.dataset.id, status: 'Done' }, 'Saving…').then(function () { toast('Job marked done.'); render(); }).catch(function () {});
  }; });
  // Show new users once that rows can be swiped.
  if (rows.length && !lsGet('til_swipe_hint', 0) && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    lsSet('til_swipe_hint', 1); var first = rows[0].querySelector('.row-btn');
    setTimeout(function () { first.style.transition = 'transform .35s ease'; first.style.transform = 'translateX(-64px)'; setTimeout(function () { first.style.transform = ''; }, 650); }, 700);
  }
}

S.invMode = 'invoices';
function docSeg() {
  return '<div class="seg" style="margin-bottom:12px"><button data-mode="invoices" aria-pressed="' + (S.invMode === 'invoices') + '">Invoices</button><button data-mode="quotes" aria-pressed="' + (S.invMode === 'quotes') + '">Quotes</button></div>';
}
function bindDocSeg() { qa('[data-mode]').forEach(function (b) { b.onclick = function () { S.invMode = b.dataset.mode; render(); }; }); }
VIEWS.quotes = function () {
  var qs = (S.data.quotes || []).slice().sort(function (a, b) { return b.no - a.no; });
  var open = qs.filter(function (q) { return quoteStatus(q) === 'Open'; });
  $('view').innerHTML = docSeg() + '<div class="toolbar"><button class="btn gold" id="newQ">+ New quote</button></div>' +
    '<p class="muted small">' + open.length + ' open ' + (open.length === 1 ? 'quote' : 'quotes') + ' worth ' + ec2(open.reduce(function (t, q) { return t + quoteTotal(q); }, 0)) + '. Accepted quotes become invoices with one tap.</p>' +
    '<div class="card flush"><ul class="list">' + (qs.length ? qs.map(quoteRow).join('') : '<li class="empty">No quotes yet.</li>') + '</ul></div>';
  bindDocSeg();
  $('newQ').onclick = function () { invoiceEditor(null, null, 'quote'); };
  qa('[data-quote]').forEach(function (b) { b.onclick = function () { go('quote', b.dataset.quote); }; });
};
VIEWS.invoices = function () {
  if (S.invMode === 'quotes') return VIEWS.quotes();
  var q = S.invSearch.toLowerCase();
  var list = S.data.invoices.filter(function (i) {
    var st = invStatus(i);
    if (S.invFilter === 'open' && !(invBalance(i) > 0.009)) return false;
    if (S.invFilter === 'overdue' && st !== 'Overdue') return false;
    if (S.invFilter === 'paid' && st !== 'Paid') return false;
    if (S.invFilter === 'void' && !i.void) return false;
    if (S.invFilter !== 'void' && S.invFilter !== 'all' && i.void) return false;
    if (!q) return true;
    var c = clientOf(i);
    return (invNo(i) + ' ' + c.name + ' ' + (c.phone || '') + ' ' + i.lines.map(function (l) { return l.title + ' ' + l.route + ' ' + l.load; }).join(' ')).toLowerCase().indexOf(q) >= 0;
  }).sort(function (a, b) { return S.invFilter === 'open' || S.invFilter === 'overdue' ? (a.issueDate < b.issueDate ? -1 : 1) : (b.no - a.no || (b.issueDate > a.issueDate ? 1 : -1)); });
  var total = list.reduce(function (t, i) { return t + (S.invFilter === 'open' || S.invFilter === 'overdue' ? invBalance(i) : invTotal(i)); }, 0);
  var chips = [['all', 'All'], ['open', 'Owed'], ['overdue', 'Overdue'], ['paid', 'Paid'], ['void', 'Cancelled']];
  var byCust = '';
  if (S.invFilter === 'open' && !q) {
    var m = {}; liveInvoices().forEach(function (i) { var b = invBalance(i); if (b > 0.009) { var g = m[i.clientId] || (m[i.clientId] = { id: i.clientId, n: 0, owed: 0, oldest: i.issueDate }); g.n++; g.owed += b; if (i.issueDate < g.oldest) g.oldest = i.issueDate; } });
    var gs = Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.owed - a.owed; });
    if (gs.length) byCust = '<div class="card"><h2>Who owes what</h2><ul class="list">' + gs.map(function (g) {
      var c = S.data.clients.find(function (x) { return x.id === g.id; }) || { name: '?' };
      return '<li><button class="row-btn" data-c="' + g.id + '"><span class="t">' + esc(c.name) + '</span><span class="a neg">' + ec2(g.owed) + '</span><span class="m">' + g.n + (g.n === 1 ? ' invoice' : ' invoices') + ', oldest ' + daysBetween(g.oldest, today()) + ' days</span><span class="m">Statement ›</span></button></li>'; }).join('') + '</ul></div>';
  }
  var openAll = liveInvoices().filter(function (i) { return invBalance(i) > 0.009; }), odAll = openAll.filter(function (i) { return invStatus(i) === 'Overdue'; });
  var owedAll = openAll.reduce(function (a, i) { return a + invBalance(i); }, 0), odAmt = odAll.reduce(function (a, i) { return a + invBalance(i); }, 0);
  var recv = '<div class="card"><div class="mgrid"><div class="mcard"><span class="ml">Total outstanding</span><b>' + ec(owedAll) + '</b><span class="ms">' + openAll.length + (openAll.length === 1 ? ' invoice' : ' invoices') + '</span></div>' +
    '<div class="mcard"><span class="ml">Overdue amount</span><b class="' + (odAmt ? 'neg' : '') + '">' + ec(odAmt) + '</b><span class="ms">' + odAll.length + ' overdue, from due dates</span></div></div>' +
    '<p class="small muted" style="margin:8px 0 0">Invoiced is not the same as collected: these are balances still unpaid today.</p></div>';
  if (byCust) byCust = byCust.replace('<h2>Who owes what</h2><ul class="list">', '<h2>Outstanding by Customer</h2><ul class="list clip" id="obcList">').replace(/<li><button class="row-btn" data-c=/g, function (m, off) { return m; });
  $('view').innerHTML = docSeg() + recv + byCust + '<div class="toolbar"><input type="search" id="iq" placeholder="Search customer, invoice number, route" value="' + esc(S.invSearch) + '">' +
    '<button class="btn gold" id="newInv">+ New invoice</button></div><div class="toolbar">' +
    chips.map(function (c) { return '<button class="chip" data-f="' + c[0] + '" aria-pressed="' + (S.invFilter === c[0]) + '">' + c[1] + '</button>'; }).join('') + '</div>' +
    '<p class="muted small">' + list.length + (list.length === 1 ? ' invoice' : ' invoices') + ', ' + ec2(total) + (S.invFilter === 'open' || S.invFilter === 'overdue' ? ' outstanding, oldest first' : '') + '</p>' +
    '<div class="card flush"><ul class="list">' + (list.length ? list.slice(0, 300).map(function (i) { return invoiceRow(i, S.invFilter === 'open' || S.invFilter === 'overdue'); }).join('') : '<li class="empty">No invoices here.</li>') + '</ul></div>';
  bindInvRows(); bindDocSeg();
  var ol = $('obcList'); if (ol) { var lis = qa('li', ol); lis.forEach(function (li, k) { if (k >= 3) li.classList.add('xrow'); }); if (lis.length > 3) ol.insertAdjacentHTML('afterend', '<div style="padding:0 2px">' + moreBtn('obcList', lis.length, 3, 'customer balances') + '</div>'); bindMore(); }
  qa('[data-c]').forEach(function (b) { b.onclick = function () { go('client', b.dataset.c); }; });
  $('newInv').onclick = function () { invoiceEditor(); };
  $('iq').oninput = function () { S.invSearch = this.value; var pos = this.selectionStart; VIEWS.invoices(); var el = $('iq'); el.focus(); el.setSelectionRange(pos, pos); };
  qa('[data-f]').forEach(function (b) { b.onclick = function () { S.invFilter = b.dataset.f; VIEWS.invoices(); }; });
};

VIEWS.invoice = function () {
  invoiceClassic();
  if (S.newLook !== false) nlDecorateInvoice();
};
function invoiceClassic() {
  var inv = S.data.invoices.find(function (i) { return i.id === S.param; });
  if (!inv) { $('view').innerHTML = '<div class="card empty">Invoice not found.</div>'; return; }
  var c = clientOf(inv), st = invStatus(inv), total = invTotal(inv), paid = invPaid(inv), bal = invBalance(inv);
  var costs = inv.lines.reduce(function (t, l) { return t + lineCosts(l); }, 0);
  $('title').textContent = 'Invoice ' + invNo(inv);
  var h = '<div class="inv-hero"><div class="inv-top"><div class="no">' + invNo(inv) + '</div><span class="pill ' + st + '">' + st + '</span></div>' +
    '<div class="client">' + esc(c.name) + '</div><div class="meta">Issued ' + nice(inv.issueDate) + ' · Due ' + nice(inv.dueDate) + '</div>' +
    '<div class="bal"><span class="meta">Balance due</span><span class="fig">' + ec2(inv.void ? 0 : bal) + '</span></div></div>';
  var pt = payTiming(inv);
  if (pt) h += '<div class="pay-time ' + (pt.onTime ? 'ok' : 'late') + '">' + icon(pt.onTime ? 'checkc' : 'alarm', 'gi-inline') + '<span>' + (pt.counted ? 'Paid in <b>' + pt.days + (pt.days === 1 ? ' day' : ' days') + '</b>' + (pt.vsDue != null ? ', ' + vsDueText(pt.vsDue) : '') + '. Counted in this customer\'s payment record.' : 'Imported as paid with an assumed date, so it is not counted in payment timing.') + '</span></div>';
  else if (!inv.void && bal > 0.009) { var age0 = daysBetween(inv.issueDate, today()); h += '<div class="pay-time wait">' + icon('history', 'gi-inline') + '<span>Waiting <b>' + age0 + (age0 === 1 ? ' day' : ' days') + '</b> since it was issued' + (inv.dueDate ? (inv.dueDate < today() ? ', ' + daysBetween(inv.dueDate, today()) + ' past due.' : ', due in ' + daysBetween(today(), inv.dueDate) + ' days.') : '.') + '</span></div>'; }
  var locked = [inv.issueDate].concat(inv.lines.map(function (l) { return l.date; })).some(isLocked);
  if (locked) h += '<div class="alert">' + icon('lock', 'gi-inline') + ' This invoice is in a closed month (' + esc(uniq([inv.issueDate].concat(inv.lines.map(function (l) { return l.date; })).filter(isLocked).map(function (d) { return ymName(d.slice(0, 7)); })).join(', ')) + '), so it can no longer be edited or cancelled. Payments can still be recorded.' + (isAdmin() ? ' <button class="btn link" data-go="monthend">Month-End ›</button>' : '') + '</div>';
  if (inv.void) h += '<div class="alert err">Cancelled ' + nice(inv.void.at.slice(0, 10)) + ' by ' + esc(inv.void.by) + ': ' + esc(inv.void.reason) + '. It no longer counts towards any totals.</div>';
  if (!inv.void) h += '<div class="btn-row"><button class="btn gold" id="aSend">Send PDF</button><button class="btn" id="aPay"' + (bal <= 0.009 ? ' disabled' : '') + '>Record payment</button></div>';
  // Fuel typed into a job that is also a logged fill-up: offer to move it to "Some paid business costs"
  if (isAdmin()) Calc.jobFuelDuplicates(S.data).filter(function (d) { return d.invoiceId === inv.id; }).forEach(function (d) {
    h += '<div class="alert">' + icon('fuel', 'gi-inline') + '<span>The ' + ec2(d.amount) + ' fuel on this job is also logged as the ' + nice(d.expenseDate) + ' fill-up, so it is counted twice. Move it to <b>Some paid business costs</b>: the fill-up stays a running cost, and it still comes off the profit shared on this invoice.</span>' +
      '<button class="btn gold block" style="margin-top:8px" data-fixfuel="' + d.line + '"' + (locked ? ' disabled' : '') + '>Fix: count it once</button>' + (locked ? '<span class="small muted">Reopen this month in Month-End first.</span>' : '') + '</div>';
  });
  if (!isDriver()) { var jtId = 'job:invoice:' + inv.id, jt = msgListData().threads.find(function (x) { return x.id === jtId; });
    h += '<button class="btn quiet block msg-jobbtn" data-jt="' + esc(jtId) + '">' + icon('chat', 'gi-inline') + (jt ? ' Messages about this job' + (jt.unread ? ' \u00b7 ' + jt.unread + ' new' : '') : ' Message the team about this job') + '</button>'; }
  h += transferCard(inv);

  h += '<div class="card"><h2>Work</h2><ul class="list lines">' +
    inv.lines.map(function (l) {
      var meta = [nice(l.date), truckName(l.truck), driverName(l.driverId) ? 'Driver: ' + driverName(l.driverId) : '', l.route, l.load && l.load !== l.detail ? l.load : ''].filter(Boolean).join(' · ');
      return '<li><div class="ln"><div><b>' + esc(l.title) + '</b><div class="small muted">' + esc(meta) + '</div>' + (l.detail ? '<div class="small">' + esc(l.detail) + '</div>' : '') +
        (l.qty !== 1 ? '<div class="small muted">' + l.qty + ' × ' + ec2(l.price) + '</div>' : '') + '</div><div class="num"><b>' + ec2(lineAmount(l)) + '</b></div></div></li>'; }).join('') +
    '</ul><div class="ln total-ln"><b>Total</b><b class="num">' + ec2(total) + '</b></div>' +
    '<p class="small muted" style="margin:10px 0 0">Your costs on this job: ' + ec2(costs) + '. Net after costs: <b>' + ec2(total - costs) + '</b>. Costs never appear on the invoice.</p></div>';

  h += '<div class="card"><h2>Payments</h2>' + (inv.payments.length ? '<table><tbody>' + inv.payments.map(function (p) {
    return '<tr><td>' + nice(p.date) + '<br><span class="small muted">' + esc(p.method) + (p.note ? ' · ' + esc(p.note) : '') + ' · recorded by ' + esc(p.by) + (p.receiptSent ? '<br><span class="rc-sent">' + icon('checkc', 'gi-inline') + ' Receipt emailed ' + esc(longDate(p.receiptSent.slice(0, 10))) + '</span>' : '') + '</span></td><td class="n">' + ec2(p.amount) +
      (inv.void ? '' : '<br><span class="pay-acts"><button class="btn link small" data-receipt="' + p.id + '">Receipt</button>' + (isLocked(p.date) ? '' : '<button class="btn link small" data-delpay="' + p.id + '">Remove</button>') + '</span>') + '</td></tr>'; }).join('') +
    '<tr class="total"><td>Received</td><td class="n">' + ec2(paid) + '</td></tr></tbody></table>' : '<p class="muted">No payments recorded yet.</p>') + '</div>';

  h += '<div class="card"><h2>Customer</h2><p style="margin:0">' + esc(c.name) + '<br><span class="muted">' + esc([c.phone, c.email, c.address].filter(Boolean).join(' · ') || 'No contact details saved') + '</span></p>' +
    (inv.internalNotes ? '<p class="small"><b>Private notes:</b> ' + esc(inv.internalNotes) + '</p>' : '') +
    (inv.notes ? '<p class="small"><b>Printed note:</b> ' + esc(inv.notes) + '</p>' : '') +
    (inv.sent.length ? '<p class="small muted">Sent: ' + inv.sent.map(function (s) { return nice(s.at.slice(0, 10)) + ' (' + esc(s.via) + ', ' + esc(s.by) + ')'; }).join('; ') + '</p>' : '') +
    '<button class="btn link" id="aClient">Customer account and statement ›</button></div>' + attachmentsCard('Photos and documents', inv.attachments, !inv.void);

  h += '<div class="stack"><button class="btn quiet block" id="aDl">Download PDF</button>' +
    (!inv.void && bal > 0.009 && !isViewOnly() ? '<button class="btn quiet block" id="aRemind">' + icon('bell', 'gi-inline') + ' Send Reminder</button>' : '') +
    (c.phone && !inv.void && bal <= 0.009 ? '<button class="btn quiet block" id="aWa">Open WhatsApp chat with ' + esc(c.name.split(' ')[0]) + '</button>' : '') +
    (!inv.void && !locked ? '<button class="btn quiet block" id="aEdit">Edit invoice</button>' : '') +
    '<button class="btn quiet block" id="aDup">Copy as new invoice</button>' +
    (!inv.void && !locked ? '<button class="btn danger block" id="aVoid">Cancel invoice</button>' : '') +
    (isAdmin() && !locked ? '<button class="btn link block" id="aDel" style="color:var(--danger)">Delete permanently</button>' : '') + '</div>' +
    '<p class="small muted">Created by ' + esc(inv.createdBy || '') + ' · last changed by ' + esc(inv.updatedBy || '') + ' on ' + nice((inv.updatedAt || '').slice(0, 10)) + '</p>';
  $('view').innerHTML = h;

  qa('[data-jt]').forEach(function (b) { b.onclick = function () { S.thread = null; go('thread', b.dataset.jt); }; });
  qa('[data-fixfuel]').forEach(function (b) { b.onclick = function () { api('fixJobFuel', { invoiceId: inv.id, line: Number(b.dataset.fixfuel) }, 'Fixing…').then(function () { toast('Fuel now counted once.'); render(); }).catch(function () {}); }; });
  if ($('aSend')) $('aSend').onclick = function () { sendPdf(inv); };
  if ($('aPay')) $('aPay').onclick = function () { paymentEditor(inv); };
  $('aDl').onclick = function () { makePdf(inv).then(function (file) { var url = URL.createObjectURL(file); var a = document.createElement('a'); a.href = url; a.download = file.name; a.target = '_blank'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 30000); }); };
  if ($('aWa')) $('aWa').onclick = function () {
    var phone = (c.phone || '').replace(/[^0-9]/g, '');
    var msg = 'Good day ' + c.name.split(' ')[0] + ', this is ' + S.data.settings.businessName + '. Invoice ' + invNo(inv) + ' for ' + ec2(bal) + ' is attached. Thank you.';
    window.open('https://wa.me/' + phone + '?text=' + encodeURIComponent(msg), '_blank');
  };
  if ($('aRemind')) $('aRemind').onclick = function () { sendReminder(inv); };
  $('aClient').onclick = function () { go('client', c.id); };
  qa('[data-ptnew]').forEach(function (b) { b.onclick = function () { partnerTxEditor({ to: b.dataset.ptnew, from: holder(), invoiceId: inv.id }, inv); }; });
  bindFunds(inv); qa('[data-go="monthend"]').forEach(function (b) { b.onclick = function () { go('monthend'); }; });
  qa('[data-ptx]').forEach(function (b) { b.onclick = function () { partnerTxEditor((S.data.partnerTx || []).find(function (t) { return t.id === b.dataset.ptx; }), inv); }; });
  bindAttachments({ kind: 'invoice', id: inv.id }, inv.attachments);
  qa('[data-receipt]').forEach(function (b) { b.onclick = function () {
    var p = inv.payments.find(function (x) { return x.id === b.dataset.receipt; });
    pdfSheet('Receipt for ' + invNo(inv), function () { return receiptPdf(inv, p); }, c);
  }; });
  if ($('aEdit')) $('aEdit').onclick = function () { invoiceEditor(inv); };
  $('aDup').onclick = function () {
    var copy = JSON.parse(JSON.stringify(inv)); delete copy.id; copy.issueDate = today(); copy.dueDate = '';
    copy.lines.forEach(function (l) { delete l.id; l.date = today(); });
    invoiceEditor(copy);
  };
  if ($('aDel')) $('aDel').onclick = function () { deleteInvoicePrompt(inv); };
  if ($('aVoid')) $('aVoid').onclick = function () { reasonPrompt('Cancel invoice ' + invNo(inv), 'The invoice stays on record, marked cancelled, and stops counting towards totals.', function (why) {
    return api('voidInvoice', { invoiceId: inv.id, reason: why }, 'Saving…').then(function () { toast('Invoice cancelled.'); render(); }); }); };
  qa('[data-delpay]').forEach(function (b) { b.onclick = function () {
    if (!confirm('Remove this payment?')) return;
    api('deletePayment', { invoiceId: inv.id, paymentId: b.dataset.delpay }, 'Saving…').then(function () { toast('Payment removed.'); render(); }); }; });
}

function deleteInvoicePrompt(inv) {
  var paid = inv.payments.length, sent = inv.sent.length;
  openSheet('Delete ' + invNo(inv) + ' permanently',
    '<div class="alert err">This removes the invoice completely. It cannot be undone and it will not appear in any report or backup made from now on. Use it only for test invoices or ones created by mistake. For a real invoice, use Cancel instead.</div>' +
    (paid ? '<p><b>This invoice has ' + paid + (paid === 1 ? ' payment' : ' payments') + ' recorded.</b> Remove the payments first, then delete it.</p>' : '') +
    (sent ? '<p class="small">It was shared ' + sent + (sent === 1 ? ' time' : ' times') + ', most recently on ' + nice(inv.sent[inv.sent.length - 1].at.slice(0, 10)) + '. Make sure the customer has not been asked to pay it.</p>' : '') +
    '<p class="small muted">If it is the latest invoice, its number is freed up, so the next invoice uses it again.</p>' +
    '<label class="f"><span>Type ' + pad3(inv.no) + ' to confirm</span><input id="delNo" inputmode="numeric" autocomplete="off"></label>' +
    '<button class="btn danger block" id="delGo"' + (paid ? ' disabled' : '') + '>Delete invoice ' + invNo(inv) + '</button>');
  $('delGo').onclick = function () {
    api('deleteInvoice', { invoiceId: inv.id, confirm: $('delNo').value }, 'Deleting…').then(function (res) {
      closeSheet(); toast('Invoice ' + invNo(inv) + ' deleted. The next invoice will be #' + pad3(res.result.nextInvoiceNo) + '.'); go('invoices', null, true);
    }).catch(function () {});
  };
}
function reasonPrompt(title, note, fn) {
  openSheet(title, '<p class="muted">' + esc(note) + '</p><label class="f"><span>Reason</span><input id="why" placeholder="For example: entered twice"></label>' +
    '<button class="btn danger block" id="whyGo">Confirm</button>');
  $('whyGo').onclick = function () { fn($('why').value).then(closeSheet).catch(function () {}); };
}

function partners() { return (S.data.settings.partners || []); }
/** Partners can do everything the owner can, except team access, restoring a backup and importing. */
function isAdmin() { var r = S.data && S.data.me && S.data.me.role; return r === 'owner' || r === 'member' || r === 'admin'; }
/** Overall control: team access, ownership shares, restoring backups and importing. Partners and the owner only. */
var COS_GROUPS = [['read', 'Questions and reports', 'Figures, invoices, reports, payment speed, cash flow', true], ['invoices', 'Invoices and quotes', 'Raise and edit; invoice finished jobs; accept or decline quotes', true],
  ['payments', 'Payments and transfers', 'Record payments, partner transfers, how invoice money was used', true], ['costs', 'Expenses, fuel and trucks', 'Expenses, fuel, services, breakdowns, renewals', true],
  ['bookings', 'Bookings', 'Book jobs and mark them done', true], ['drivers', 'Drivers and driver pay', 'Add or update drivers, record driver payments', true],
  ['customers', 'Customers and collections', 'Update contact details, draft and note payment reminders', true], ['send', 'Send emails', 'Email invoices (to you first, then the customer) and reports', false],
  ['monthend', 'Close months', 'Close a finished month after checking it', false]];
function cosToggles(allow) { return '<div class="cos-perms">' + COS_GROUPS.map(function (g) { var on = allow ? allow.indexOf(g[0]) >= 0 : g[3];
  return '<label class="switch-row"><span><b>' + g[1] + '</b><br><span class="small muted">' + g[2] + '</span></span><input type="checkbox" class="switch" data-cosg="' + g[0] + '"' + (on ? ' checked' : '') + '></label>'; }).join('') + '</div>'; }
function cosRead() { return qa('[data-cosg]').filter(function (x) { return x.checked; }).map(function (x) { return x.dataset.cosg; }); }
function isFull() { var r = S.data && S.data.me && S.data.me.role; return r === 'owner' || r === 'member'; }
function isOwner() { return !!(S.data && S.data.me && S.data.me.role === 'owner'); }
var OWNER_ONLY_UI = false; // everything is shared with partners
/** Who paid: the business account or one of the partners personally. */
function payerOpts(sel) { return opts(['', 'Business'].concat(partners().map(function (p) { return p.name; })), sel || ''); }
function holder() { var h = S.data.settings.accountHolder || 'Raydon'; return partners().some(function (p) { return p.name === h; }) ? h : (partners()[1] || partners()[0] || {}).name; }
function invTransfers(inv) { return (S.data.partnerTx || []).filter(function (t) { return t.invoiceId === inv.id; }); }
/** The invoice's job costs, one line per type, with the driver's name beside the driver fee. */
function jobCostRows(inv) {
  var multi = inv.lines.length > 1;
  return COST_TYPES.map(function (c) {
    var amt = 0, who = [];
    inv.lines.forEach(function (l) { var v = Number((l.costs || {})[c[0]]) || 0; if (v) { amt += v; if (c[0] === 'driver' && driverName(l.driverId) && who.indexOf(driverName(l.driverId)) < 0) who.push(driverName(l.driverId)); } });
    if (!amt) return '';
    return '<tr class="share-sub"><td>' + c[1] + (who.length ? ' <span class="muted">(' + esc(who.join(', ')) + ')</span>' : '') + '</td><td class="n">' + ec2(amt) + '</td></tr>';
  }).join('') + (multi ? '<tr class="share-sub"><td colspan="2" class="muted">Across ' + inv.lines.length + ' jobs on this invoice</td></tr>' : '');
}
function transferCard(inv) {
  if (isViewOnly() || invStatus(inv) !== 'Paid' || partners().length < 2) return '';
  var from = holder(), others = partners().filter(function (p) { return p.name !== from; }), done = invTransfers(inv), U = Calc.fundsUse(inv, S.data);
  var exById = {}; S.data.expenses.forEach(function (e) { exById[e.id] = e; });
  var rows = done.map(function (t) { return '<li><button class="row-btn" data-ptx="' + t.id + '"><span class="t">' + esc(t.from) + ' → ' + esc(t.to) + '</span><span class="a">' + ec2(t.amount) + '</span><span class="m">' + nice(t.date) + ' · ' + esc(t.method) + (t.reference ? ' · ' + esc(t.reference) : '') + '</span><span></span></button></li>'; }).join('');
  var dueAll = others.reduce(function (a, p) { return a + Calc.transferDue(inv, S.data, p.share || 50); }, 0), none = dueAll <= 0.004;
  var opt = function (k, ic, t, sub) { return '<button class="fu-opt' + (U.mode === k ? ' on' : '') + '" data-fu="' + k + '">' + icon(ic, 'gi-inline') + '<span><b>' + t + '</b><br><span class="small muted">' + sub + '</span></span></button>'; };
  return '<div class="card share-card"><div class="card-head"><h2 style="margin:0">Partner share</h2><span class="pill ' + (done.length ? 'Paid' : none ? 'muted' : 'Unpaid') + '">' + (done.length ? 'Transferred' : none ? 'Kept in business' : 'To transfer') + '</span></div>' +
    '<table class="share-tbl"><tbody><tr><td>Invoice paid</td><td class="n">' + ec2(invTotal(inv)) + '</td></tr><tr><td>Less job costs</td><td class="n">−' + ec2(Calc.invCosts(inv)) + '</td></tr>' + jobCostRows(inv) +
    '<tr class="total"><td>Job profit</td><td class="n">' + ec2(U.profit) + '</td></tr></tbody></table>' +
    '<div class="small" style="font-weight:600;margin:4px 0 8px">How was this money used?</div>' +
    opt('full', 'trend', 'Share it as normal', 'Each partner gets their share of the job profit') +
    opt('part', 'receipt', 'Some paid business costs', 'Link the expenses it covered; the rest is shared') +
    opt('all', 'archive', 'All kept for business costs', 'No transfer for this invoice') +
    (U.mode !== 'full' ? '<div class="fu-links">' + (U.links.length ? '<div class="small" style="font-weight:600;margin:6px 0 2px">Expenses paid from this invoice</div><ul class="list">' + U.links.map(function (l) { var e = exById[l.expenseId];
        return '<li><button class="row-btn" data-fuexp="' + e.id + '"><span class="t">' + esc(e.description || e.category) + '</span><span class="a">' + ec2(l.amount) + '</span><span class="m">' + esc(e.truck || '') + ' · ' + nice(e.date) + ' · ' + esc(e.category) + (l.amount < e.amount - 0.005 ? ' · part of ' + ec2(e.amount) : '') + '</span><span></span></button></li>'; }).join('') + '</ul>' : '<p class="small muted" style="margin:6px 0">No expenses linked yet.</p>') +
      '<div class="btn-row" style="margin-top:8px"><button class="btn quiet" id="fuLink">' + icon('receipt', 'gi-inline') + ' Link expenses</button><button class="btn quiet" id="fuNew">+ New expense</button></div></div>' : '') +
    '<div class="share-sum">' + (U.mode !== 'full' ? '<div class="share-line"><span>Used for business costs</span><span>−' + ec2(U.used) + (U.mode === 'all' && U.linked < U.used - 0.005 ? '<br><span class="small muted">' + ec2(U.used - U.linked) + ' kept in the account</span>' : '') + '</span></div><div class="share-line" style="font-weight:700"><span>Profit left to share</span><span>' + ec2(U.left) + '</span></div>' : '') +
    others.map(function (p) { var amt = Calc.transferDue(inv, S.data, p.share || 50), sent = done.filter(function (t) { return t.to === p.name; }), sentAmt = sent.reduce(function (a, t) { return a + t.amount; }, 0);
      return '<div class="share-due"><span>' + (amt > 0.004 ? esc(p.name) + '\'s share (' + (p.share || 50) + '%)' + (sent.length ? ', transferred' : ', to transfer') : 'No transfer due for this invoice') + '</span><b>' + ec2(amt) + '</b></div>' +
        (sent.length && Math.abs(sentAmt - amt) > 0.005 ? '<div class="alert">' + ec2(sentAmt) + ' was recorded as transferred, but the share is now ' + ec2(amt) + '. Open the transfer below to correct it.</div>' : '') +
        (!sent.length && amt > 0.004 ? '<button class="btn gold block" data-ptnew="' + esc(p.name) + '">Record transfer to ' + esc(p.name) + '</button>' : ''); }).join('') + '</div>' +
    (rows ? '<ul class="list" style="margin-top:6px">' + rows + '</ul>' : '') + '</div>';
}
function bindFunds(inv) {
  var U = Calc.fundsUse(inv, S.data), save = function (mode, links, msg) {
    return api('setInvoiceFunds', { invoiceId: inv.id, mode: mode, links: links }, 'Saving…').then(function () { if (msg) toast(msg); render(); });
  };
  qa('[data-fu]').forEach(function (b) { b.onclick = function () { var m = b.dataset.fu; if (m === U.mode) return; save(m, m === 'full' ? [] : U.links, m === 'full' ? 'Shared as normal.' : m === 'all' ? 'Kept for business costs.' : null).then(function () { if (m === 'part' && !U.links.length) linkPicker(inv); }).catch(function () {}); }; });
  qa('[data-fuexp]').forEach(function (b) { b.onclick = function () { var e = S.data.expenses.find(function (x) { return x.id === b.dataset.fuexp; }); if (e) (MAINT.indexOf(e.category) >= 0 && TRUCKS.indexOf(e.truck) >= 0 ? serviceEditor(e.truck, e) : expenseEditor(e)); }; });
  if ($('fuLink')) $('fuLink').onclick = function () { linkPicker(inv); };
  if ($('fuNew')) $('fuNew').onclick = function () {
    expenseEditor({ paidBy: 'Business' }, function (newId) {
      var e = S.data.expenses.find(function (x) { return x.id === newId; }); if (!e) return;
      var room = Math.max(0, U.profit - U.linked), amt = Math.min(e.amount, room);
      if (amt <= 0) return toast('Expense saved, but this invoice has no profit left to cover it.', true);
      save(U.mode, U.links.concat([{ expenseId: newId, amount: amt }]), 'Expense saved and linked to ' + invNo(inv) + '.').catch(function () {});
    });
  };
}
/** Choose which expenses this invoice paid for, and how much of each. */
function linkPicker(inv) {
  var U = Calc.fundsUse(inv, S.data), cur = {}; U.links.forEach(function (l) { cur[l.expenseId] = l.amount; });
  var list = S.data.expenses.filter(function (e) { return !e.void; }).map(function (e) { var other = Calc.expenseFunding(S.data, e.id, inv.id); return { e: e, room: round2(e.amount - other.total), other: other }; })
    .filter(function (x) { return x.room > 0.004 || cur[x.e.id]; }).sort(function (a, b) { return a.e.date < b.e.date ? 1 : -1; });
  openSheet('Expenses paid from ' + invNo(inv),
    '<p class="small muted" style="margin-top:0">Tick each expense this invoice paid for. Change the amount if it only covered part of a bill. Job profit available: <b>' + ec2(U.profit) + '</b>.</p>' +
    '<input type="search" id="lpQ" placeholder="Search expenses" style="margin-bottom:8px">' +
    '<div id="lpList">' + (list.length ? list.map(function (x) { var on = !!cur[x.e.id];
      return '<div class="lp-row" data-lp="' + x.e.id + '" data-text="' + esc((x.e.description + ' ' + x.e.category + ' ' + (x.e.truck || '')).toLowerCase()) + '"><label class="lp-main"><input type="checkbox"' + (on ? ' checked' : '') + '><span><b>' + esc(x.e.description || x.e.category) + '</b><br><span class="small muted">' + nice(x.e.date) + ' · ' + esc(x.e.category) + (x.e.truck ? ' · ' + esc(x.e.truck) : '') + ' · ' + ec2(x.e.amount) + (x.other.total ? ' · ' + ec2(x.other.total) + ' already paid from ' + x.other.from.map(function (o) { return invNo(o.inv); }).join(', ') : '') + '</span></span></label>' +
        '<label class="lp-amt"><span class="small muted">Paid from this invoice</span><input inputmode="decimal" value="' + (on ? cur[x.e.id] : '') + '" data-max="' + x.room + '" placeholder="' + x.room.toFixed(2) + '"></label></div>'; }).join('') : '<p class="muted">No expenses to link. Record the expense first.</p>') + '</div>' +
    '<div class="share-line" style="font-weight:700;margin-top:10px"><span>Total linked</span><span id="lpTot">EC$0.00</span></div><div id="lpErr" class="small neg"></div>', 'Save');
  var tot = function () {
    var t = 0, err = '';
    qa('.lp-row').forEach(function (r) { var c = r.querySelector('input[type=checkbox]'), a = r.querySelector('.lp-amt input'); r.classList.toggle('on', c.checked);
      if (c.checked) { if (!a.value) a.value = Math.min(+a.dataset.max, Math.max(0, U.profit - t)).toFixed(2); var v = num(a.value); if (v > +a.dataset.max + 0.005) err = 'An amount is more than is left of that expense.'; t += v; } });
    if (t > U.profit + 0.005) err = 'The total is more than this invoice\'s job profit (' + ec2(U.profit) + ').';
    $('lpTot').textContent = ec2(t); $('lpErr').textContent = err; return err;
  };
  qa('.lp-row input').forEach(function (el) { el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', tot); });
  $('lpQ').oninput = function () { var q = this.value.toLowerCase(); qa('.lp-row').forEach(function (r) { r.style.display = r.dataset.text.indexOf(q) >= 0 ? '' : 'none'; }); };
  tot();
  $('sheetGo').onclick = function () {
    if (tot()) return toast($('lpErr').textContent, true);
    var links = qa('.lp-row').filter(function (r) { return r.querySelector('input[type=checkbox]').checked; }).map(function (r) { return { expenseId: r.dataset.lp, amount: num(r.querySelector('.lp-amt input').value) }; }).filter(function (l) { return l.amount > 0; });
    api('setInvoiceFunds', { invoiceId: inv.id, mode: U.mode === 'full' ? 'part' : U.mode, links: links }, 'Saving…').then(function () { closeSheet(); toast(links.length ? links.length + (links.length === 1 ? ' expense linked.' : ' expenses linked.') : 'Links cleared.'); render(); }).catch(function () {});
  };
}
function partnerTxEditor(t, inv) {
  var editing = !!(t && t.id); t = t || {};
  var share = inv ? Calc.transferDue(inv, S.data, (partners().find(function (p) { return p.name === t.to; }) || {}).share || 50) : 0, U0 = inv ? Calc.fundsUse(inv, S.data) : null;
  var names = partners().map(function (p) { return p.name; });
  openSheet(editing ? 'Partner transfer' : (inv ? 'Transfer to ' + t.to : 'Record a partner transaction'),
    (inv ? '<div class="paybox"><span class="small muted">' + esc(t.to) + '\'s share of ' + invNo(inv) + ' (' + ((partners().find(function (p) { return p.name === t.to; }) || {}).share || 50) + '% of ' + (U0 && U0.used ? 'profit left after business costs, ' + ec2(U0.left) : 'job profit ' + ec2(Calc.invJobProfit(inv))) + ')</span><b>' + ec2(share) + '</b></div>' : '') +
    '<div class="cols"><label class="f"><span>From</span><select id="txF">' + opts(names, t.from || holder()) + '</select></label><label class="f"><span>To</span><select id="txT">' + opts(names, t.to || names.filter(function (n) { return n !== holder(); })[0]) + '</select></label></div>' +
    '<div class="cols"><label class="f"><span>Amount (EC$)</span><input id="txA" inputmode="decimal" value="' + v(t.amount || share || '') + '"></label><label class="f"><span>Date</span><input id="txD" type="date" value="' + v(t.date || today()) + '"></label></div>' +
    '<div class="cols"><label class="f"><span>Type</span><select id="txY">' + opts(['Profit share', 'Expense settlement', 'Other'], t.type || (inv ? 'Profit share' : 'Expense settlement')) + '</select></label><label class="f"><span>Method</span><select id="txM">' + opts(['Bank transfer', 'Cash', 'Cheque', 'Other'], t.method || 'Bank transfer') + '</select></label></div>' +
    '<label class="f"><span>Bank reference (optional)</span><input id="txR" value="' + v(t.reference) + '"></label>' +
    '<label class="f"><span>Note (optional)</span><input id="txN" value="' + v(t.note) + '" placeholder="e.g. settles fuel paid by Kareem"></label>' +
    '<p class="small muted">Partner transfers are kept separate from business expenses, so they never change profit.</p>' +
    (editing && isAdmin() ? '<button class="btn link block" id="txDel" style="color:var(--danger)">Delete this record</button>' : ''), 'Save');
  $('sheetGo').onclick = function () {
    api('savePartnerTx', { tx: { id: t.id, invoiceId: t.invoiceId || (inv && inv.id) || '', from: $('txF').value, to: $('txT').value, amount: $('txA').value, date: $('txD').value, type: $('txY').value, method: $('txM').value, reference: $('txR').value, note: $('txN').value } }, 'Saving…')
      .then(function () { closeSheet(); toast('Transfer recorded.'); render(); }).catch(function () {});
  };
  if ($('txDel')) $('txDel').onclick = function () { if (confirm('Delete this transfer record?')) api('deletePartnerTx', { id: t.id }, 'Deleting…').then(function () { closeSheet(); render(); }).catch(function () {}); };
}
function paymentEditor(inv) {
  var bal = invBalance(inv);
  openSheet('Payment for ' + invNo(inv),
    '<p class="muted">' + esc(clientOf(inv).name) + ' · balance ' + ec2(bal) + '</p>' +
    '<div class="paybox"><span class="small muted">Amount received, the full balance</span><b>' + ec2(bal) + '</b><input type="hidden" id="pa" value="' + bal.toFixed(2) + '"></div>' +
    '<label class="f"><span>Date received</span><input id="pd" type="date" value="' + today() + '"></label>' +
    '<label class="f"><span>Paid by</span><select id="pm">' + opts(METHODS, 'Cheque') + '</select></label>' +
    '<label class="f"><span>Note (cheque number, reference…)</span><input id="pn"></label>', 'Save');
  $('sheetGo').onclick = function () {
    api('addPayment', { invoiceId: inv.id, payment: { amount: $('pa').value, date: $('pd').value, method: $('pm').value, note: $('pn').value } }, 'Saving…')
      .then(function (res) {
        closeSheet(); render();
        if (res.queued) return;
        var fresh = S.data.invoices.find(function (x) { return x.id === inv.id; }), p = fresh && fresh.payments[fresh.payments.length - 1];
        if (!p) return toast('Payment recorded.');
        var cleared = invBalance(fresh) <= 0.009;
        if (cleared) celebrate(bal);
        setTimeout(function () { receiptOffer(fresh, p); }, cleared ? 1500 : 0);
      }).catch(function () {});
  };
}
function celebrate(fromAmount) {
  var reduce = (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) || document.body.classList.contains('reduce-motion');
  var host = document.createElement('div'); host.className = 'celebrate' + (reduce ? ' still' : ''); host.setAttribute('aria-hidden', 'true');
  var sparks = ''; for (var k = 0; k < 14; k++) { var a = k / 14 * Math.PI * 2, d = 90 + (k % 3) * 24; sparks += '<i style="--x:' + Math.round(Math.cos(a) * d) + 'px;--y:' + Math.round(Math.sin(a) * d) + 'px;' + (k % 2 ? 'background:#fff' : '') + '"></i>'; }
  host.innerHTML = '<div class="cel-in"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="46"/><path d="M38 61 L54 77 L84 45"/></svg>' + sparks + '<b>Paid in full</b></div>';
  document.body.appendChild(host);
  if (navigator.vibrate) { try { navigator.vibrate([20, 40, 30]); } catch (x) {} }
  var fig = document.querySelector('.inv-hero .fig');
  if (fig && fromAmount > 0 && !reduce) { var t0 = performance.now(); (function step(t) { var q = Math.min(1, (t - t0) / 700); fig.textContent = ec2(fromAmount * (1 - q)); if (q < 1) requestAnimationFrame(step); })(t0); }
  setTimeout(function () { host.classList.add('out'); setTimeout(function () { host.remove(); }, 300); }, 1300);
}
function receiptOffer(fresh, p) {
        openSheet('Payment recorded', '<p>' + ec2(p.amount) + ' received from ' + esc(clientOf(fresh).name) + '. Balance now ' + ec2(invBalance(fresh)) + '.</p>' +
          '<button class="btn gold block" id="sendRcpt">Send a receipt</button><div style="height:10px"></div><button class="btn quiet block" data-close>Not now</button>');
        qa('[data-close]', $('sheet')).forEach(function (b) { b.onclick = closeSheet; });
        $('sendRcpt').onclick = function () { pdfSheet('Receipt for ' + invNo(fresh), function () { return receiptPdf(fresh, p); }, clientOf(fresh)); };
}

/* ---- invoice editor ---- */
function invoiceEditor(inv, presetClient, mode) {
  inv = inv ? JSON.parse(JSON.stringify(inv)) : { issueDate: today(), lines: [] };
  var editing = !!inv.id;
  var origIds = editing ? inv.lines.map(function (l) { return l.id; }) : [];
  var c = inv.clientId ? clientOf(inv) : (presetClient || {});
  if (!inv.lines.length) inv.lines.push(blankLine());
  var allRoutes = uniq(ROUTES.concat(S.data.invoices.reduce(function (a, i) { return a.concat(i.lines.map(function (l) { return l.route; })); }, [])));
  var allLoads = uniq(LOADS.concat(S.data.invoices.reduce(function (a, i) { return a.concat(i.lines.map(function (l) { return l.load; })); }, [])));
  var clients = S.data.clients.slice().sort(function (a, b) { return a.name.localeCompare(b.name); });

  var h = '<div class="card"><h2>Customer</h2><label class="f"><span>Name</span><input id="cName" list="cl" value="' + v(c.name) + '" autocomplete="off"></label>' +
    datalist('cl', clients.map(function (x) { return x.name; })) +
    '<div class="cols"><label class="f"><span>Phone / WhatsApp</span><input id="cPhone" type="tel" value="' + v(c.phone) + '"></label>' +
    '<label class="f"><span>Email</span><input id="cEmail" type="email" value="' + v(c.email) + '"></label></div>' +
    '<label class="f"><span>Address</span><input id="cAddr" value="' + v(c.address) + '"></label></div>' +
    (mode === 'quote'
      ? '<div class="card"><h2>Quote</h2><div class="cols"><label class="f"><span>Quote date</span><input id="iDate" type="date" value="' + inv.issueDate + '"></label>' +
        '<label class="f"><span>Valid until</span><input id="iDue" type="date" value="' + v(inv.validUntil) + '"></label></div>' +
        '<p class="small muted" style="margin-top:-4px">' + (editing ? 'Quote ' + quoteNo(inv) : 'This will be quote Q' + pad3(S.data.nextQuoteNo)) + '. Leave "valid until" blank for ' + (S.data.settings.quoteDays || 30) + ' days. Job dates are set when it becomes an invoice.</p></div>'
      : '<div class="card"><h2>Invoice</h2><div class="cols"><label class="f"><span>Invoice date</span><input id="iDate" type="date" value="' + inv.issueDate + '"></label>' +
        '<label class="f"><span>Payment due</span><input id="iDue" type="date" value="' + v(inv.dueDate) + '"></label></div>' +
        '<p class="small muted" style="margin-top:-4px">' + (editing ? 'Invoice ' + invNo(inv) : 'This will be invoice #' + pad3(S.data.nextInvoiceNo)) + '. Leave the due date blank for ' + S.data.settings.paymentDays + ' days.</p>' +
        (!editing && isAdmin() ? '<label class="f" style="margin-top:6px"><span>Invoice number (only to record a past invoice)</span><input id="iNo" inputmode="numeric" placeholder="Leave blank for #' + pad3(S.data.nextInvoiceNo) + '"></label>' : '') + '</div>') +
    '<div id="lines"></div><button class="btn quiet block" id="addLine">+ Add another job</button>' +
    '<label class="f" style="margin-top:14px"><span>Note printed on the invoice (optional)</span><textarea id="iNotes">' + v(inv.notes) + '</textarea></label>' +
    '<label class="f"><span>Private notes (never printed)</span><textarea id="iPriv">' + v(inv.internalNotes) + '</textarea></label>' +
    '<div class="sbar"><div><span class="small muted">' + (mode === 'quote' ? 'Quote' : 'Invoice') + ' total</span><b class="fig" id="iTotal"></b></div><button class="btn gold" id="sheetGo2">Save ' + (mode === 'quote' ? 'quote' : 'invoice') + '</button></div>' +
    datalist('routes', allRoutes) + datalist('loads', allLoads);
  openSheet(mode === 'quote' ? (editing ? 'Edit ' + quoteNo(inv) : 'New quote') : (editing ? 'Edit ' + invNo(inv) : 'New invoice'), h, 'Save');

  function receiptPick(l, i) {
    return l._fuelFile
      ? '<div class="rc-pick done">' + (l._fuelThumb ? '<img src="' + l._fuelThumb + '" alt="">' : icon('camera', 'gi-inline')) + '<span>Fuel receipt photo added</span><button type="button" class="btn link" data-rcrm="' + i + '" style="color:var(--danger)">Remove</button></div>'
      : '<label class="rc-pick">' + icon('camera', 'gi-inline') + '<span>Add fuel receipt photo</span><input type="file" accept="image/*" capture="environment" data-rcf="' + i + '" hidden></label>';
  }
  function costBox(l, i) {
    var cs = l.costs || {}; l._open = l._open || {};
    var legacy = l.id && l.date && l.date < DRIVER_RULE_FROM && origIds.indexOf(l.id) >= 0;
    var shown = COST_TYPES.slice(1).filter(function (c) { return num(cs[c[0]]) > 0 || l._open[c[0]]; });
    var hidden = COST_TYPES.slice(1).filter(function (c) { return shown.indexOf(c) < 0; });
    return '<div class="costbox"><div class="grp">Job costs · private, never printed</div>' +
      '<div class="cols"><label class="f req"><span>Driver fee (EC$)' + (legacy ? '' : ' <em>required</em>') + '</span><input data-c="driver" inputmode="decimal" value="' + v(cs.driver) + '"' + (l.id || cs.driver ? '' : ' data-auto="1"') + '></label>' +
      '<label class="f"><span>Driver being paid</span>' + (drivers().length ? '<select data-k="driverId">' + driverOpts(l.driverId, l.truck || TRUCKS[0]) + '</select>' : '<button type="button" class="btn quiet" data-adddrv style="width:100%">+ Add drivers</button>') + '</label></div>' +
      (drivers().length && !l.driverId && !legacy ? '<p class="small muted" data-drvhint="' + i + '" style="margin:-6px 0 8px">Choose who drove this job so the fee shows in Drivers &amp; Pay.</p>' : '') +
      shown.map(function (c) { return '<div class="copt"><label class="f"><span>' + c[1] + ' (EC$)</span><input data-c="' + c[0] + '" inputmode="decimal" value="' + v(cs[c[0]]) + '"></label><button type="button" class="btn link copt-rm" data-crm="' + c[0] + '" data-li="' + i + '" aria-label="Remove ' + c[1] + '">Remove</button></div>' +
        (c[0] === 'fuel' && mode !== 'quote' ? receiptPick(l, i) : ''); }).join('') +
      (hidden.length ? '<div class="cadd"><span class="small muted">Add a cost only if the business paid it:</span><div class="chips">' + hidden.map(function (c) { return '<button type="button" class="chip" data-cadd="' + c[0] + '" data-li="' + i + '">+ ' + c[1] + '</button>'; }).join('') + '</div></div>' : '') +
      '<label class="f"><span>Cost note (optional)</span><input data-k="costNote" value="' + v(l.costNote) + '" placeholder="e.g. customer paid the boat"></label>' +
      '<div class="contrib"><span>Job contribution after these costs</span><b data-contrib="' + i + '"></b></div></div>';
  }
  function drawLines() {
    $('lines').innerHTML = inv.lines.map(function (l, i) {
      var cs = l.costs || {};
      return '<div class="line-card" data-i="' + i + '"><div class="line-head"><b class="kicker">Job ' + (i + 1) + '</b>' +
        (inv.lines.length > 1 ? '<button class="btn link" data-rm="' + i + '">Remove</button>' : '') + '</div>' +
        '<div class="grp">When and where</div><div class="cols"><label class="f"><span>Job date</span><input type="date" data-k="date" value="' + v(l.date) + '"></label>' +
        '<label class="f"><span>Truck</span><select data-k="truck">' + truckOpts(l.truck || TRUCKS[0], ['Other']) + '</select></label></div>' +
        '<label class="f"><span>Route</span>' + routeSelect('data-route="sel"', l.route) + '</label>' + routeOther('data-route="other"', l.route) +
        '<label class="check' + (garbageLabel(rateFor(l.route)) ? '' : ' hidden') + '" data-garb-wrap><input type="checkbox" data-garb' + (l.garbage ? ' checked' : '') + '> <span data-garb-label>' + esc(garbageLabel(rateFor(l.route))) + '</span></label>' +
        '<div class="cols"><label class="f"><span>Type of work</span><select data-k="category">' + opts(WORK_TYPES, l.category || 'Building Materials') + '</select></label>' +
        '<label class="f"><span>Load</span>' + loadSelect('data-load="sel"', l.load) + '</label></div>' + loadOther('data-load="other"', l.load) +
        '<div class="grp">Wording on the ' + (mode === 'quote' ? 'quote' : 'invoice') + '</div><label class="f"><span>Line on ' + (mode === 'quote' ? 'quote' : 'invoice') + '</span><input data-k="title" value="' + v(l.title) + '" placeholder="Trucking to Union Island"></label>' +
        '<label class="f"><span>Extra detail on invoice (optional)</span><input data-k="detail" value="' + v(l.detail) + '" placeholder="Household items, St Vincent to Union Island"></label>' +
        '<div class="grp">Price</div><div class="cols"><label class="f"><span>Quantity</span><input data-k="qty" inputmode="decimal" value="' + v(l.qty || 1) + '"></label>' +
        '<label class="f"><span>Price each (EC$)</span><input data-k="price" inputmode="decimal" value="' + v(l.price) + '"' + (l.id ? '' : ' data-auto="1"') + '></label></div>' +
        costBox(l, i) + '</div>';
    }).join('');
    qa('[data-rm]', $('lines')).forEach(function (b) { b.onclick = function () { readLines(); inv.lines.splice(+b.dataset.rm, 1); drawLines(); }; });
    qa('[data-k="truck"]', $('lines')).forEach(function (ts) { ts.addEventListener('change', function () { var card = ts.closest('.line-card'), ds = card && card.querySelector('[data-k="driverId"]'); if (ds && !ds.dataset.picked) { ds.value = truckDriver(ts.value); ds.dispatchEvent(new Event('change')); delete ds.dataset.picked; } }); });
    qa('[data-k="driverId"]', $('lines')).forEach(function (sel) { sel.addEventListener('input', function () { sel.dataset.picked = '1'; }); sel.addEventListener('change', function () { var card = sel.closest('.line-card'), hint = card && card.querySelector('[data-drvhint]'); if (hint) hint.style.display = sel.value ? 'none' : ''; }); });
    qa('[data-adddrv]', $('lines')).forEach(function (b) { b.onclick = function () { if (!confirm('Leave this invoice to add drivers in Business Settings? Anything not saved will be lost.')) return; closeSheet(); S.setCat = 'drivers'; go('settings'); setTimeout(function () { S.setCat = 'drivers'; render(); }, 30); }; });
    qa('[data-cadd]', $('lines')).forEach(function (b) { b.onclick = function () { readLines(); var l = inv.lines[+b.dataset.li]; l._open = l._open || {}; l._open[b.dataset.cadd] = true; drawLines(); var el = $('lines').querySelector('.line-card[data-i="' + b.dataset.li + '"] [data-c="' + b.dataset.cadd + '"]'); if (el) el.focus(); }; });
    qa('[data-crm]', $('lines')).forEach(function (b) { b.onclick = function () { readLines(); var l = inv.lines[+b.dataset.li]; l.costs[b.dataset.crm] = 0; if (l._open) delete l._open[b.dataset.crm]; if (b.dataset.crm === 'fuel') { delete l._fuelFile; delete l._fuelThumb; } drawLines(); }; });
    qa('[data-rcf]', $('lines')).forEach(function (inp) { inp.onchange = function () { var fl = inp.files[0]; if (!fl) return; if (fl.size > 15 * 1048576) return toast('That photo is too large.', true);
      readLines(); var l = inv.lines[+inp.dataset.rcf]; l._fuelFile = fl; shrinkImage(fl).then(function (d) { l._fuelThumb = d; drawLines(); }).catch(function () { drawLines(); }); }; });
    qa('[data-rcrm]', $('lines')).forEach(function (b) { b.onclick = function () { readLines(); var l = inv.lines[+b.dataset.rcrm]; delete l._fuelFile; delete l._fuelThumb; drawLines(); }; });
    qa('input,select', $('lines')).forEach(function (el) { el.addEventListener('input', function () { readLines(); total(); }); });
    qa('[data-k="price"], [data-c="driver"]', $('lines')).forEach(function (el) { el.addEventListener('input', function () { delete el.dataset.auto; }); });
    qa('[data-garb]', $('lines')).forEach(function (el) { el.addEventListener('change', function () {
      var card = el.closest('.line-card'), pr = card.querySelector('[data-k="price"]');
      pr.dataset.auto = '1';
      applyRate(card.querySelector('[data-route="sel"]').value, pr, null, el);
      readLines(); total();
    }); });
    qa('[data-route="sel"]', $('lines')).forEach(function (el) { el.addEventListener('change', function () {
      var card = el.closest('.line-card'), t = card.querySelector('[data-k="title"]');
      card.querySelector('[data-other-wrap]').classList.toggle('hidden', el.value !== 'Other');
      var gw = card.querySelector('[data-garb-wrap]'), gb = card.querySelector('[data-garb]'), gl = garbageLabel(rateFor(el.value));
      gw.classList.toggle('hidden', !gl); card.querySelector('[data-garb-label]').textContent = gl; if (!gl) gb.checked = false;
      applyRate(el.value, card.querySelector('[data-k="price"]'), card.querySelector('[data-c="driver"]'), gb);
      if (rateFor(el.value)) { var det = card.querySelector('details.costs'); if (det) det.open = true; }
      total();
      if (el.value === 'Other') card.querySelector('[data-route="other"]').focus();
      if (!t.value && el.value !== 'Other') t.value = routeTitle(el.value);
      readLines();
    }); });
    qa('[data-load="sel"]', $('lines')).forEach(function (el) { el.addEventListener('change', function () {
      var card = el.closest('.line-card');
      card.querySelector('[data-load-wrap]').classList.toggle('hidden', el.value !== 'Other');
      if (el.value === 'Other') card.querySelector('[data-load="other"]').focus();
      readLines();
    }); });
    qa('[data-route="other"]', $('lines')).forEach(function (el) { el.addEventListener('change', function () {
      var t = el.closest('.line-card').querySelector('[data-k="title"]');
      if (!t.value) t.value = routeTitle(el.value);
      readLines();
    }); });
    total();
  }
  function readLines() {
    qa('.line-card', $('lines')).forEach(function (card) {
      var l = inv.lines[+card.dataset.i]; l.costs = l.costs || {};
      qa('[data-k]', card).forEach(function (el) { l[el.dataset.k] = el.value; });
      qa('[data-c]', card).forEach(function (el) { l.costs[el.dataset.c] = el.value; });
      var rs = card.querySelector('[data-route="sel"]'), ro = card.querySelector('[data-route="other"]');
      if (rs) l.route = rs.value === 'Other' ? ro.value.trim() : rs.value;
      var gbx = card.querySelector('[data-garb]'); if (gbx) l.garbage = gbx.checked;
      var ls = card.querySelector('[data-load="sel"]'), lo = card.querySelector('[data-load="other"]');
      if (ls) l.load = ls.value === 'Other' ? lo.value.trim() : ls.value;
    });
  }
  function total() {
    $('iTotal').textContent = ec2(inv.lines.reduce(function (t, l) { return t + num(l.qty || 1) * num(l.price); }, 0));
    inv.lines.forEach(function (l, i) { var el = $('lines').querySelector('[data-contrib="' + i + '"]'); if (!el) return;
      var rev = num(l.qty || 1) * num(l.price), cost = COST_KEYS.reduce(function (t, k) { return t + num((l.costs || {})[k]); }, 0), c = rev - cost;
      el.textContent = ec2(c) + (rev ? '  (' + Math.round(c / rev * 100) + '%)' : ''); el.className = c < 0 ? 'neg' : ''; });
  }
  drawLines();
  $('sheetGo2').onclick = function () { S.tap = { el: $('sheetGo2'), at: Date.now() }; $('sheetGo').onclick(); };
  $('addLine').onclick = function () { readLines(); var last = inv.lines[inv.lines.length - 1]; var nl = blankLine(); nl.date = last.date; nl.truck = last.truck; inv.lines.push(nl); drawLines(); };
  $('cName').onchange = function () {
    var m = S.data.clients.find(function (x) { return x.name.toLowerCase() === this.value.trim().toLowerCase(); }, this);
    if (m) { if (!$('cPhone').value) $('cPhone').value = m.phone || ''; if (!$('cEmail').value) $('cEmail').value = m.email || ''; if (!$('cAddr').value) $('cAddr').value = m.address || ''; }
  };
  $('sheetGo').onclick = function () {
    readLines();
    var name = $('cName').value.trim();
    var match = S.data.clients.find(function (x) { return x.name.toLowerCase() === name.toLowerCase(); });
    var payload = { id: inv.id || null, no: $('iNo') ? $('iNo').value : '', bookingId: inv.bookingId || null, issueDate: $('iDate').value, dueDate: $('iDue').value, notes: $('iNotes').value, internalNotes: $('iPriv').value,
      client: { id: match ? match.id : (editing && c.name && c.name.toLowerCase() === name.toLowerCase() ? c.id : undefined), name: name, phone: $('cPhone').value, email: $('cEmail').value, address: $('cAddr').value },
      lines: inv.lines.map(function (l) { return { id: l.id, date: l.date, truck: l.truck, route: l.route, category: l.category, load: l.load, title: l.title, detail: l.detail, qty: l.qty, price: l.price, costs: l.costs, costNote: l.costNote, driverId: l.driverId || '', garbage: l.garbage }; }) };
    var missing = -1;
    inv.lines.forEach(function (l, i) { var legacy = l.id && l.date && l.date < DRIVER_RULE_FROM && origIds.indexOf(l.id) >= 0; if (missing < 0 && !legacy && !(num((l.costs || {}).driver) > 0)) missing = i; });
    if (missing >= 0) {
      var din = $('lines').querySelector('.line-card[data-i="' + missing + '"] [data-c="driver"]');
      if (din) { din.classList.add('invalid'); din.scrollIntoView({ block: 'center', behavior: 'smooth' }); din.focus(); }
      toast('Enter the driver fee' + (inv.lines.length > 1 ? ' for job ' + (missing + 1) : '') + '. Every job has a driver fee.', true); return;
    }
    var action = mode === 'quote' ? 'saveQuote' : 'saveInvoice';
    var body = mode === 'quote' ? { quote: Object.assign(payload, { validUntil: payload.dueDate }) } : { invoice: payload };
    api(action, body, 'Saving…').then(function (res) {
      closeSheet();
      if (res.queued) { go(mode === 'quote' ? 'invoices' : 'dashboard'); return; }
      if (mode === 'quote') { toast(editing ? 'Quote updated.' : 'Quote Q' + pad3(res.result.no) + ' created.'); go('quote', res.result.id, editing); return; }
      var pics = inv.lines.map(function (l, k) { return { l: l, k: k }; }).filter(function (x) { return x.l._fuelFile && num((x.l.costs || {}).fuel) > 0; });
      var done = function (n) { toast((editing ? 'Invoice updated' : 'Invoice #' + pad3(res.result.no) + ' created') + (n ? ' with ' + n + ' fuel receipt' + (n === 1 ? '' : 's') + '.' : '.')); go('invoice', res.result.id, editing); };
      if (!pics.length || window.PREVIEW) return done(0);
      pics.reduce(function (p, x) { return p.then(function (n) {
        return (x.l._fuelThumb ? Promise.resolve(x.l._fuelThumb) : shrinkImage(x.l._fuelFile)).then(function (data) {
          return api('uploadFile', { target: { kind: 'invoice', id: res.result.id }, file: { name: 'Fuel receipt ' + (x.l.date || today()) + (pics.length > 1 ? ' job ' + (x.k + 1) : '') + '.jpg', type: 'image/jpeg', data: data, docType: 'Fuel receipt' } }, 'Saving receipt…');
        }).then(function () { return n + 1; });
      }); }, Promise.resolve(0)).then(done).catch(function () { toast('Invoice saved, but a receipt photo did not upload. Add it from the invoice.', true); go('invoice', res.result.id, editing); });
    }).catch(function () {});
  };
}
/* ---- standard route prices ---- */
function rateFor(route) { return ((S.data.settings && S.data.settings.routeRates) || []).find(function (r) { return r.route === route; }) || null; }
function garbageLabel(r) { return r && r.garbagePrice ? 'Return with garbage (EC$' + F0.format(r.garbagePrice) + ')' : ''; }
/** Fill price and driver fee from the rate card, unless someone has typed their own figure. */
function applyRate(route, priceEl, driverEl, garbageEl) {
  var r = rateFor(route);
  if (!r) {
    // No standard price for this route: clear figures the app filled in, so they get typed in.
    if (priceEl && priceEl.dataset.auto === '1') priceEl.value = '';
    if (driverEl && driverEl.dataset.auto === '1') driverEl.value = '';
    return;
  }
  var price = garbageEl && garbageEl.checked && r.garbagePrice ? r.garbagePrice : r.price;
  if (priceEl && price && (priceEl.dataset.auto === '1' || !priceEl.value)) { priceEl.value = price; priceEl.dataset.auto = '1'; }
  if (driverEl && r.driver && (driverEl.dataset.auto === '1' || !driverEl.value)) { driverEl.value = r.driver; driverEl.dataset.auto = '1'; }
}
function blankLine() { return { date: today(), truck: 'DAF Truck 1', route: '', category: 'Building Materials', load: '', title: '', detail: '', qty: 1, price: S.data.settings.defaultPrice || '', costs: {} }; }

/* ---- PDFs: invoice, quote, receipt, statement ---- */
function logoData() {
  if (S.logo) return Promise.resolve(S.logo);
  return fetch('/logo-soft.png').then(function (r) { return r.blob(); }).then(function (b) {
    return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { S.logo = fr.result; res(S.logo); }; fr.readAsDataURL(b); });
  });
}
function safeName(t) { return String(t).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
/**
 * o = { title, number, meta:[lines], stamp, to:{name, lines}, rows:[{title, sub, qty, price, amount}], cols:[4 headings],
 *       totals:[[label, value, strong]], sections:[[heading, [lines]]], filename }
 */
function buildPdf(o) {
  if (!window.jspdf) { toast('The PDF tool is still loading. Try again in a moment.', true); return Promise.reject(new Error('jspdf missing')); }
  return logoData().then(function (logo) {
    var s = S.data.settings;
    var doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' });
    var clean = function (t) { return String(t == null ? '' : t).replace(/→/g, 'to').replace(/·/g, '|').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\x00-\xFF]/g, ''); };
    var rawText = doc.text.bind(doc), rawSplit = doc.splitTextToSize.bind(doc);
    doc.text = function (t, x, y, op) { return rawText(Array.isArray(t) ? t.map(clean) : clean(t), x, y, op); };
    doc.splitTextToSize = function (t, w2) { return rawSplit(clean(t), w2); };
    var W = 595.28, H = 841.89, M = 46;
    var NAVY = [1, 18, 59], GOLD = [245, 166, 35], INK = [27, 35, 51], MUTED = [107, 117, 136], RULE = [221, 226, 234], TINT = [244, 246, 250];
    var fill = function (c) { doc.setFillColor(c[0], c[1], c[2]); }, color = function (c) { doc.setTextColor(c[0], c[1], c[2]); };
    fill(NAVY); doc.rect(0, 0, W, 150, 'F'); fill(GOLD); doc.rect(0, 150, W, 4, 'F');
    if (S.data.settings.docShowLogo !== false) doc.addImage(logo, 'PNG', M - 6, 10, 134, 134);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(o.title.length > 9 ? 24 : 30); doc.setTextColor(255, 255, 255); doc.text(o.title, W - M, 72, { align: 'right' });
    doc.setFontSize(12); color(GOLD); if (o.number) doc.text(o.number, W - M, 94, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(201, 210, 227);
    (o.meta || []).forEach(function (m, i) { doc.text(m, W - M, 112 + i * 14, { align: 'right' }); });
    if (o.stamp) { doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(255, 140, 140); doc.text(o.stamp, W - M, 145, { align: 'right' }); }
    var y = 196;
    function block(x, label, name, lines) {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8); color(MUTED); doc.text(label, x, y);
      doc.setFontSize(12.5); color(INK); doc.text(name, x, y + 20);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
      var yy = y + 38; lines.forEach(function (l) { doc.splitTextToSize(l, 230).forEach(function (t) { doc.text(t, x, yy); yy += 14; }); });
      return yy;
    }
    var fromLines = [s.phone, s.whatsapp ? s.whatsapp + ' (WhatsApp)' : '', s.email, s.website ? String(s.website).replace(/^https?:\/\//, '').replace(/\/$/, '') : ''].concat((s.address || '').split('\n')).filter(Boolean);
    var y1 = block(M, 'FROM', s.businessName, fromLines), y2 = block(W / 2 + 10, o.toLabel || 'BILL TO', o.to.name, o.to.lines.filter(Boolean));
    y = Math.max(y1, y2) + 22;
    var cols = o.cols || ['Description', 'Qty', 'Price (XCD)', 'Amount (XCD)'];
    var cQty = W - M - 215, cPrice = W - M - 85, cAmt = W - M;
    function tableHead() {
      fill(NAVY); doc.rect(M, y, W - 2 * M, 26, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(255, 255, 255);
      doc.text(cols[0], M + 12, y + 17); if (cols[1]) doc.text(cols[1], cQty - 10, y + 17, { align: 'right' });
      if (cols[2]) doc.text(cols[2], cPrice - 10, y + 17, { align: 'right' }); doc.text(cols[3], cAmt - 12, y + 17, { align: 'right' }); y += 26;
    }
    tableHead();
    o.rows.forEach(function (r) {
      var subLines = r.sub ? doc.splitTextToSize(r.sub, cQty - M - 40) : [];
      var noteLines = r.note ? doc.splitTextToSize(r.note, cQty - M - 40) : [];
      var det = r.details || [], perRow = 3, gridRows = Math.ceil(det.length / perRow), panelH = det.length ? 14 + gridRows * 34 : 0;
      var hgt = 30 + subLines.length * 13 + noteLines.length * 13 + (panelH ? panelH + 12 : 0);
      if (y + hgt > H - 200) { doc.addPage(); y = 60; tableHead(); }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); color(INK); doc.text(doc.splitTextToSize(r.title, cQty - M - 40)[0], M + 12, y + 20);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); color(MUTED); if (subLines.length) doc.text(subLines, M + 12, y + 35);
      if (noteLines.length) { doc.setFont('helvetica', 'italic'); doc.text(noteLines, M + 12, y + 35); doc.setFont('helvetica', 'normal'); }
      if (panelH) {
        // Job details as a light panel of labelled fields across the full width of the table
        var px = M + 12, pw = W - 2 * M - 24, py = y + 30 + noteLines.length * 13 + 4, cw = (pw - 24) / perRow;
        fill([244, 246, 250]); doc.roundedRect(px, py, pw, panelH, 5, 5, 'F');
        det.forEach(function (d, k) {
          var cx = px + 12 + (k % perRow) * cw, cy = py + 18 + Math.floor(k / perRow) * 34;
          doc.setFont('helvetica', 'bold'); doc.setFontSize(7); color(MUTED); doc.text(d[0].toUpperCase(), cx, cy, { charSpace: 0.6 });
          doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); color(INK); doc.text(doc.splitTextToSize(d[1], cw - 10)[0], cx, cy + 13);
        });
      }
      doc.setFontSize(10); color(INK);
      if (r.qty != null) doc.text(String(r.qty), cQty - 10, y + 20, { align: 'right' });
      if (r.price != null) doc.text(r.price, cPrice - 10, y + 20, { align: 'right' });
      doc.text(r.amount, cAmt - 12, y + 20, { align: 'right' });
      y += hgt; doc.setDrawColor(RULE[0], RULE[1], RULE[2]); doc.setLineWidth(0.8); doc.line(M, y, W - M, y);
    });
    if (y > H - 230) { doc.addPage(); y = 60; }
    var tx = W - M - 215; y += 26;
    o.totals.forEach(function (t, i) {
      var last = i === o.totals.length - 1;
      if (last) {
        fill(TINT); doc.rect(tx - 10, y - 13, W - M - tx + 10, 32, 'F'); fill(GOLD); doc.rect(tx - 10, y - 13, 3, 32, 'F');
        doc.setFont('helvetica', 'bold'); doc.setFontSize(12); color(NAVY); doc.text(t[0], tx, y + 6); doc.text(t[1], W - M - 12, y + 6, { align: 'right' }); y += 40;
      } else { doc.setFont('helvetica', 'normal'); doc.setFontSize(10); color(t[2] ? INK : MUTED); doc.text(t[0], tx, y); doc.text(t[1], W - M - 12, y, { align: 'right' }); y += 20; }
    });
    y += 20;
    (o.sections || []).forEach(function (sec) {
      if (y > H - 120) { doc.addPage(); y = 60; }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8); color(MUTED); doc.text(sec[0], M, y); y += 18;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); color(INK);
      sec[1].filter(Boolean).forEach(function (t) { doc.splitTextToSize(t, W - 2 * M).forEach(function (ln) { doc.text(ln, M, y); y += 14; }); });
      y += 10;
    });
    if (s.invoiceNote && o.smallPrint !== false) { doc.setFontSize(8.5); color(MUTED); doc.text(doc.splitTextToSize(s.invoiceNote, W - 2 * M), M, y); }
    var pages = doc.getNumberOfPages();
    for (var p = 1; p <= pages; p++) {
      doc.setPage(p); doc.setDrawColor(RULE[0], RULE[1], RULE[2]); doc.line(M, H - 58, W - M, H - 58);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); color(MUTED);
      var ref = (o.footerRef || '') + '   ' + p + ' of ' + pages, refW = doc.getTextWidth(ref), room = W - 2 * M - refW - 28;
      var site = s.website ? String(s.website).replace(/^https?:\/\//, '').replace(/\/$/, '') : '';
      var left = (s.tagline ? doc.splitTextToSize(s.tagline, room) : []).concat(site ? [site] : []);
      doc.text(ref, W - M, H - 44, { align: 'right' });
      left.forEach(function (ln, k) { doc.text(ln, M, H - 44 + k * 11); });
    }
    return new File([doc.output('blob')], o.filename, { type: 'application/pdf' });
  });
}
function payLines(ref) {
  var s = S.data.settings;
  return ['Bank: ' + s.bankName, 'Account name: ' + s.accountName, 'Account number: ' + s.accountNumber, ref ? 'Please use ' + ref + ' as the payment reference.' : ''];
}
function lineRows(lines) {
  return lines.map(function (l) {
    var dn = driverName(l.driverId);
    var sub = [l.detail,
      'Job date ' + longDate(l.date) + (l.route ? '  ·  Route: ' + l.route : '') + (l.garbage ? ' (with garbage return)' : ''),
      [l.load ? 'Load: ' + l.load : '', l.category ? 'Type of work: ' + l.category : ''].filter(Boolean).join('  ·  '),
      [l.truck ? 'Truck: ' + truckName(l.truck) : '', dn ? 'Driver: ' + dn : ''].filter(Boolean).join('  ·  ')];
    var details = [['Job date', longDate(l.date)], ['Route', l.route ? l.route.replace('→', 'to') + (l.garbage ? ' (garbage return)' : '') : ''], ['Truck', l.truck ? truckName(l.truck).replace(' · ', ', ') : ''],
      ['Load', l.load || ''], ['Type of work', l.category || ''], ['Driver', dn || '']].filter(function (d) { return d[1]; });
    return { title: l.title, note: l.detail || '', details: details, qty: l.qty, price: '$' + F2.format(l.price), amount: '$' + F2.format(lineAmount(l)) };
  });
}
function contactLines(c) { return [c.phone, c.email].concat((c.address || '').split('\n')); }
function makePdf(inv) {
  var c = clientOf(inv), total = invTotal(inv), paid = invPaid(inv), bal = invBalance(inv);
  var st0 = S.data.settings;
  return buildPdf({ title: 'INVOICE', number: invNo(inv), meta: ['Issued ' + longDate(inv.issueDate)].concat(st0.docShowTerms !== false ? ['Due ' + longDate(inv.dueDate)] : []), stamp: inv.void ? 'CANCELLED' : (bal <= 0.009 ? 'PAID' : ''),
    to: { name: c.name, lines: contactLines(c) }, rows: lineRows(inv.lines),
    totals: [['Subtotal', '$' + F2.format(total), true], ['Paid', '$' + F2.format(paid)], ['Balance due', 'EC$' + F2.format(inv.void ? 0 : bal)]],
    sections: (st0.docShowBank !== false ? [['PAYMENT INSTRUCTIONS', payLines('invoice number ' + invNo(inv))]] : []).concat(inv.notes ? [['NOTES', [inv.notes]]] : []),
    footerRef: 'Inv. ' + invNo(inv), filename: 'Invoice-' + pad3(inv.no) + '-' + safeName(c.name) + '.pdf' });
}
function quoteNo(q) { return 'Q' + pad3(q.no); }
function quoteTotal(q) { return round2(q.lines.reduce(function (t, l) { return t + lineAmount(l); }, 0)); }
function quotePdf(q) {
  var c = clientOf(q);
  return buildPdf({ title: 'QUOTE', number: quoteNo(q), meta: ['Issued ' + longDate(q.issueDate), 'Valid until ' + longDate(q.validUntil)], toLabel: 'PREPARED FOR',
    to: { name: c.name, lines: contactLines(c) }, rows: q.lines.map(function (l) { return { title: l.title, sub: l.detail, qty: l.qty, price: '$' + F2.format(l.price), amount: '$' + F2.format(lineAmount(l)) }; }),
    totals: [['Quoted total', 'EC$' + F2.format(quoteTotal(q))]],
    sections: [['ABOUT THIS QUOTE', ['Prices are in Eastern Caribbean Dollars and are valid until ' + longDate(q.validUntil) + '.', 'Boat fares and the cost of materials are not included unless listed above.', 'To accept, reply to this message or call ' + S.data.settings.phone + '.']]].concat(q.notes ? [['NOTES', [q.notes]]] : []),
    footerRef: 'Quote ' + quoteNo(q), filename: 'Quote-' + pad3(q.no) + '-' + safeName(c.name) + '.pdf' });
}
function receiptPdf(inv, p) {
  var c = clientOf(inv), bal = invBalance(inv);
  return buildPdf({ title: 'RECEIPT', number: invNo(inv), meta: ['Payment received ' + longDate(p.date), 'Method: ' + p.method], toLabel: 'RECEIVED FROM',
    to: { name: c.name, lines: contactLines(c) }, cols: ['Description', '', '', 'Amount (XCD)'],
    rows: [{ title: 'Payment towards invoice ' + invNo(inv), sub: [p.note, 'Invoice total ' + ec2(invTotal(inv))].filter(Boolean).join('\n'), amount: '$' + F2.format(p.amount) }],
    totals: [['Amount received', '$' + F2.format(p.amount), true], ['Balance remaining', 'EC$' + F2.format(bal)]],
    sections: [['THANK YOU', [bal <= 0.009 ? 'Invoice ' + invNo(inv) + ' is now paid in full.' : 'The remaining balance on invoice ' + invNo(inv) + ' is ' + ec2(bal) + '.']]], smallPrint: false,
    footerRef: 'Receipt ' + invNo(inv), filename: 'Receipt-' + pad3(inv.no) + '-' + p.date + '.pdf' });
}
function openInvoicesFor(clientId) {
  return liveInvoices().filter(function (i) { return i.clientId === clientId && invBalance(i) > 0.009; }).sort(function (a, b) { return a.issueDate < b.issueDate ? -1 : 1; });
}
function statementPdf(c) {
  var open = openInvoicesFor(c.id), total = open.reduce(function (t, i) { return t + invBalance(i); }, 0);
  var aged = { '0-30 days': 0, '31-60 days': 0, '61-90 days': 0, 'Over 90 days': 0 };
  open.forEach(function (i) { var d = daysBetween(i.issueDate, today()); aged[d <= 30 ? '0-30 days' : d <= 60 ? '31-60 days' : d <= 90 ? '61-90 days' : 'Over 90 days'] += invBalance(i); });
  return buildPdf({ title: 'STATEMENT', number: c.name.length > 26 ? '' : '', meta: ['As at ' + longDate(today()), open.length + ' open ' + (open.length === 1 ? 'invoice' : 'invoices')],
    to: { name: c.name, lines: contactLines(c) }, toLabel: 'ACCOUNT', cols: ['Invoice', 'Days', 'Total', 'Balance (XCD)'],
    rows: open.map(function (i) { return { title: 'Invoice ' + invNo(i) + ' - ' + longDate(i.issueDate), sub: i.lines.map(function (l) { return l.title; }).join(', ') + (invPaid(i) ? '\nPaid so far ' + ec2(invPaid(i)) : ''),
      qty: daysBetween(i.issueDate, today()), price: '$' + F2.format(invTotal(i)), amount: '$' + F2.format(invBalance(i)) }; }),
    totals: Object.keys(aged).filter(function (k) { return aged[k] > 0; }).map(function (k) { return [k, '$' + F2.format(aged[k])]; }).concat([['Total owed', 'EC$' + F2.format(total)]]),
    sections: [['PAYMENT INSTRUCTIONS', payLines('the invoice numbers')]], footerRef: 'Statement ' + safeName(c.name),
    filename: 'Statement-' + safeName(c.name) + '-' + today() + '.pdf' });
}
/** Share a file through the phone's share sheet (WhatsApp, Mail, Outlook…), with a fallback. */
function shareFile(file, title, onShared) {
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    return navigator.share({ files: [file], title: title }).then(function () { if (onShared) onShared(); }).catch(function () {});
  }
  var url = URL.createObjectURL(file); var a = document.createElement('a'); a.href = url; a.download = file.name; a.target = '_blank';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
  toast('Sharing is not available here, so the file was downloaded instead.');
}
function pdfSheet(title, maker, contact, onShared) {
  busy('Preparing PDF…');
  maker().then(function (file) {
    busy(null);
    openSheet(title, '<p class="muted">Tap below, then choose WhatsApp, Mail or Outlook. The PDF is attached for you.</p>' +
      (contact && contact.phone ? '<p>WhatsApp: <b>' + esc(contact.phone) + '</b></p>' : '') +
      (contact && contact.email ? '<p>Email: <b>' + esc(contact.email) + '</b> <button class="btn link" id="cpEmail">Copy</button></p>' : '') +
      '<button class="btn gold block" id="shareNow">Share PDF</button>');
    if ($('cpEmail')) $('cpEmail').onclick = function () { navigator.clipboard && navigator.clipboard.writeText(contact.email).then(function () { toast('Email address copied.'); }); };
    $('shareNow').onclick = function () { shareFile(file, title, function () { closeSheet(); if (onShared) onShared(); }); };
  }).catch(function (e) { busy(null); if (e && e.message !== 'jspdf missing') toast('Could not create the PDF.', true); });
}
function sendPdf(inv) {
  pdfSheet('Send ' + invNo(inv), function () { return makePdf(inv); }, clientOf(inv), function () {
    api('markSent', { invoiceId: inv.id, via: 'Shared PDF' }).then(function () { render(); }).catch(function () {});
  });
}
/** Send Reminder: choose WhatsApp or Email, preview and edit the message. Logged as prepared, never as delivered. */
function sendReminder(inv) {
  var c = clientOf(inv), ch = c.phone ? 'wa' : c.email ? 'mail' : 'wa';
  var draw = function () {
    var need = ch === 'wa' ? !c.phone : !c.email;
    openSheet('Send Reminder · ' + invNo(inv),
      '<p class="small muted" style="margin-top:0">' + esc(c.name) + ' · ' + ec2(invBalance(inv)) + ' outstanding</p>' +
      '<div class="seg" style="margin-bottom:10px"><button data-rch="wa" aria-pressed="' + (ch === 'wa') + '">WhatsApp</button><button data-rch="mail" aria-pressed="' + (ch === 'mail') + '">Email</button></div>' +
      (need ? '<div class="alert">No ' + (ch === 'wa' ? 'phone number' : 'email address') + ' is saved for ' + esc(c.name) + '. Add it here and it is saved to the customer.</div><label class="f"><span>' + (ch === 'wa' ? 'WhatsApp number (with country code)' : 'Email address') + '</span><input id="rcC" ' + (ch === 'wa' ? 'inputmode="tel" placeholder="+1 784 …"' : 'type="email"') + '></label>'
        : '<p class="small">To: <b>' + esc(ch === 'wa' ? c.phone : c.email) + '</b></p>') +
      '<label class="f"><span>Message preview (you can edit it)</span><textarea id="rcT" rows="9">' + esc(reminderText(inv)) + '</textarea></label>' +
      '<p class="small muted">This opens ' + (ch === 'wa' ? 'WhatsApp' : 'your email app') + ' with the message ready. The invoice records that a reminder was prepared; the app cannot confirm it was delivered.</p>', ch === 'wa' ? 'Open WhatsApp' : 'Open email');
    qa('[data-rch]').forEach(function (b) { b.onclick = function () { ch = b.dataset.rch; draw(); }; });
    $('sheetGo').onclick = function () {
      var txt = $('rcT').value, go2 = function () {
        if (ch === 'wa') window.open(waLink(c.phone, txt), '_blank');
        else window.location.href = 'mailto:' + encodeURIComponent(c.email) + '?subject=' + encodeURIComponent('Payment reminder: invoice ' + invNo(inv)) + '&body=' + encodeURIComponent(txt);
        api('markSent', { invoiceId: inv.id, via: 'Reminder prepared (' + (ch === 'wa' ? 'WhatsApp' : 'Email') + ')' }).then(function () { closeSheet(); toast('Reminder prepared and logged.'); render(); }).catch(function () {});
      };
      if (need) { var v = $('rcC').value.trim(); if (!v) return toast('Enter the ' + (ch === 'wa' ? 'number' : 'email address') + '.', true);
        var upd = { id: c.id, name: c.name, phone: ch === 'wa' ? v : c.phone, email: ch === 'mail' ? v : c.email, address: c.address, notes: c.notes };
        api('saveClient', { client: upd }, 'Saving contact…').then(function () { c = clientOf(inv); go2(); }).catch(function () {}); }
      else go2();
    };
  };
  draw();
}
function waLink(phone, text) { return 'https://wa.me/' + String(phone || '').replace(/[^0-9]/g, '') + '?text=' + encodeURIComponent(text); }
function reminderText(inv) {
  var c = clientOf(inv), s = S.data.settings, bal = invBalance(inv), days = daysBetween(inv.dueDate, today());
  return 'Good day ' + c.name.split(' ')[0] + ', this is ' + s.businessName + '. A friendly reminder that invoice ' + invNo(inv) + ' (' + nice(inv.issueDate) + ') has ' + ec2(bal) + ' outstanding' +
    (days > 0 ? ', ' + days + (days === 1 ? ' day' : ' days') + ' past its due date' : ', due ' + nice(inv.dueDate)) + '.\n\nPayment details:\n' + s.bankName + '\nAccount name: ' + s.accountName + '\nAccount number: ' + s.accountNumber +
    '\nReference: ' + invNo(inv) + '\n\nThank you.';
}
function statementText(c) {
  var open = openInvoicesFor(c.id), total = open.reduce(function (t, i) { return t + invBalance(i); }, 0), s = S.data.settings;
  return 'Good day ' + c.name.split(' ')[0] + ', this is ' + s.businessName + '. Our records show ' + open.length + (open.length === 1 ? ' invoice' : ' invoices') + ' open on your account, totalling ' + ec2(total) + ':\n' +
    open.map(function (i) { return invNo(i) + ' (' + nice(i.issueDate) + '): ' + ec2(invBalance(i)); }).join('\n') +
    '\n\nPayment details:\n' + s.bankName + '\nAccount name: ' + s.accountName + '\nAccount number: ' + s.accountNumber + '\n\nA statement PDF can be sent on request. Thank you.';
}

/* ==================== log (all jobs and expenses) ==================== */
VIEWS.log = function () {
  var f = facts(), r = periodRange(S.period), q = S.logSearch.toLowerCase();
  var items = [];
  if (S.logFilter !== 'expenses') f.jobs.forEach(function (j) { items.push({ kind: 'job', date: j.date, t: j.title || j.route, m: j.client + ' · ' + [j.route, j.load, j.truck].filter(Boolean).join(' · '), amount: j.amount, net: j.amount - j.cost, truck: j.truck, ref: j.inv.id }); });
  if (S.logFilter !== 'jobs') S.data.expenses.forEach(function (e) { items.push({ kind: 'exp', date: e.date, t: e.description, m: e.category + ' · ' + (e.truck || ''), amount: -e.amount, truck: e.truck, ref: e.id, void: !!e.void }); });
  items = items.filter(function (i) {
    if (!within(i.date, r.from, r.to)) return false;
    if (S.logTruck !== 'all' && i.truck !== S.logTruck) return false;
    return !q || (i.t + ' ' + i.m).toLowerCase().indexOf(q) >= 0;
  }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
  var s = summarise(f, r.from, r.to);
  var h = periodControl(render) +
    '<div class="tiles"><div class="tile"><div class="label">Income</div><div class="fig">' + ec(s.income) + '</div></div><div class="tile"><div class="label">Job costs</div><div class="fig">' + ec(s.jobCosts) + '</div></div>' +
    '<div class="tile"><div class="label">Running expenses</div><div class="fig">' + ec(s.overheads) + '</div></div><div class="tile accent"><div class="label">Net profit</div><div class="fig ' + (s.net < 0 ? 'neg' : '') + '">' + ec(s.net) + '</div></div></div>' +
    '<div class="toolbar"><input type="search" id="lq" placeholder="Search" value="' + esc(S.logSearch) + '"><select id="lt" style="width:auto">' +
    [['all', 'Both trucks']].concat(TRUCKS.map(function (t) { return [t, t]; })).map(function (o) { return '<option value="' + o[0] + '"' + (S.logTruck === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
    '<div class="toolbar">' + [['all', 'Everything'], ['jobs', 'Jobs'], ['expenses', 'Expenses']].map(function (c) { return '<button class="chip" data-lf="' + c[0] + '" aria-pressed="' + (S.logFilter === c[0]) + '">' + c[1] + '</button>'; }).join('') +
    '<button class="chip" id="addExp">+ Expense</button></div>' +
    '<div class="card flush"><ul class="list">' + (items.length ? items.slice(0, 400).map(function (i) {
      return '<li><button class="row-btn" data-kind="' + i.kind + '" data-ref="' + i.ref + '"><span class="t">' + esc(i.t) + (i.void ? ' <span class="pill Cancelled">Cancelled</span>' : '') + '</span>' +
        '<span class="a ' + (i.amount < 0 ? 'neg' : '') + '">' + (i.amount < 0 ? '−' : '+') + ec2(Math.abs(i.amount)).replace('-', '') + '</span>' +
        '<span class="m">' + nice(i.date) + ' · ' + esc(i.m) + '</span><span class="m">' + (i.kind === 'job' ? 'net ' + ec(i.net) : 'expense') + '</span></button></li>'; }).join('') : '<li class="empty">Nothing recorded in this period.</li>') + '</ul></div>';
  $('view').innerHTML = h;
  qa('[data-lf]').forEach(function (b) { b.onclick = function () { S.logFilter = b.dataset.lf; render(); }; });
  $('lt').onchange = function () { S.logTruck = this.value; render(); };
  $('lq').oninput = function () { S.logSearch = this.value; var pos = this.selectionStart; render(); var el = $('lq'); el.focus(); el.setSelectionRange(pos, pos); };
  $('addExp').onclick = function () { expenseEditor(); };
  qa('[data-kind]').forEach(function (b) { b.onclick = function () {
    if (b.dataset.kind === 'job') go('invoice', b.dataset.ref);
    else { var e = S.data.expenses.find(function (x) { return x.id === b.dataset.ref; }); if (e && !e.void) expenseEditor(e); }
  }; });
};

function expenseCats() { var c = S.data.settings.expenseCategories; return c && c.length ? c : EXPENSE_TYPES; }
function expenseEditor(e, onSaved) {
  var epf = pendingFiles('ePF');
  var editing = !!(e && e.id); e = Object.assign({ date: today(), truck: TRUCKS[0], category: 'Fuel', method: 'Cash' }, e || {});
  var elocked = editing && isLocked(e.date);
  openSheet(editing ? 'Edit expense' : 'New expense',
    (elocked ? '<div class="alert">' + icon('lock', 'gi-inline') + ' This expense is in ' + esc(ymName(e.date.slice(0, 7))) + ', which is closed, so it can no longer be changed. Reopen the month under Manage, Month-End if a correction is needed.</div>' : '') +
    '<div class="cols"><label class="f"><span>Date</span><input id="ed" type="date" value="' + v(e.date) + '"></label>' +
    '<label class="f"><span>Truck</span><select id="et">' + truckOpts(e.truck, ['Both trucks']) + '</select></label></div>' +
    '<label class="f"><span>Type of cost</span><select id="ec">' + opts(expenseCats(), e.category) + '</select></label>' +
    '<label class="f"><span>What was it for?</span><input id="ex" value="' + v(e.description) + '" placeholder="Brake discs, 6-month insurance…"></label>' +
    '<label class="f' + (MAINT.indexOf(e.category) >= 0 ? '' : ' hidden') + '" id="eDw"><span>Days the truck was off the road (optional)</span><input id="eD" inputmode="numeric" value="' + v(e.daysOff || '') + '" placeholder="0"></label>' +
    '<div class="cols"><label class="f"><span>Amount (EC$)</span><input id="ea" inputmode="decimal" value="' + v(e.amount) + '"></label>' +
    '<label class="f"><span>Paid by</span><select id="em">' + opts(METHODS, e.method) + '</select></label></div>' +
    '<label class="f"><span>Who paid</span><select id="ep">' + payerOpts(e.paidBy) + '</select></label>' +
    '<label class="f"><span>Notes</span><textarea id="en">' + v(e.notes) + '</textarea></label>' +
    '<p class="small muted">One-off purchases for setting up a truck belong under Start-up costs, so they count towards recovery instead of monthly profit.</p>' +
    fundedFrom(e) + (editing ? attachmentsCard('Receipts and photos', e.attachments, !elocked) + (elocked ? '' : '<button class="btn danger block" id="eVoid">Cancel this expense</button>') : epf.html), 'Save');
  epf.bind(); bindFunded();
  if (editing) bindAttachments({ kind: 'expense', id: e.id }, e.attachments);
  $('ec').addEventListener('change', function () { $('eDw').classList.toggle('hidden', MAINT.indexOf(this.value) < 0); });
  if (elocked) { $('sheetGo').remove(); return; }
  $('sheetGo').onclick = function () {
    api('saveExpense', { expense: { id: e.id, date: $('ed').value, truck: $('et').value, category: $('ec').value, description: $('ex').value, amount: $('ea').value, method: $('em').value, paidBy: $('ep').value, daysOff: $('eD') ? $('eD').value : 0, notes: $('en').value } }, 'Saving…')
      .then(function (res) { var id = e.id || (res && res.result && res.result.id);
        return (id ? epf.upload({ kind: 'expense', id: id }) : Promise.resolve(0)).then(function (n) { closeSheet(); if (onSaved && id && !e.id) return onSaved(id); toast('Expense saved' + (n ? ' with ' + n + (n === 1 ? ' file' : ' files') : '') + '.'); render(); })
          .catch(function () { closeSheet(); toast('Expense saved, but a file did not upload. Open the expense to add it.', true); render(); }); }).catch(function () {});
  };
  if ($('eVoid')) $('eVoid').onclick = function () { reasonPrompt('Cancel expense', 'It stays on record, marked cancelled, and stops counting towards totals.', function (why) {
    return api('voidExpense', { id: e.id, reason: why }, 'Saving…').then(function () { toast('Expense cancelled.'); render(); }); }); };
}

/* ==================== more ==================== */
VIEWS.more = function () {
  var owner = isAdmin(), drv = isDriver(), viewOnly = isViewOnly();
  var groups = drv ? [
    { title: 'Operations', sub: 'Jobs and the trucks', items: [
      ['messages', 'chat', 'Messages' + (msgUnread() ? ' \u00b7 ' + msgUnread() + ' new' : ''), 'Team chat, messages and your jobs'],
      ['bookings', 'calendar', 'Jobs', 'Booked and finished jobs'], ['fuel', 'fuel', 'Fuel & Mileage', 'Fill-ups and odometer'], ['reminders', 'alarm', 'Maintenance & Compliance', 'What is due on each truck']] }
  ] : [
    { title: 'Operations', sub: 'Day-to-day work and the fleet', items: [
      ['cosadmin', 'compass', 'Chief of Staff', 'Chat, Inbox, Autopilot, house rules and permissions'],
      ['messages', 'chat', 'Messages' + (msgUnread() ? ' \u00b7 ' + msgUnread() + ' new' : ''), 'Team chat, direct messages and conversations on each job'],
      ['bookings', 'calendar', 'Bookings & Jobs', 'Upcoming trips and jobs reported by drivers'],
      ['fleet', 'truck', 'Fleet Management', 'Vehicles, servicing, fuel and mileage'],
      ['driverpay', 'users', 'Drivers & Pay', 'Driver fees earned, payments and what is owed']].concat(owner ? [['website', 'globe', 'Website', 'Fleet News, photos and reviews on tranislandlogistics.com']] : []) },
    { title: 'Business Administration', sub: 'Capital, settings, people and records', items: [
      ['startup', 'pie', 'Capital & Investment', 'Start-up spending and investment records']]
      .concat(owner ? [['monthend', 'lock', 'Month-End', 'Check and close each month; reopen one if a correction is needed']] : [])
      .concat(owner ? [['settings', 'sliders', 'Business Settings', 'Company details, invoicing, routes and payment information']].concat(isFull() ? [['users', 'shield', 'Team & Permissions', 'User accounts, roles and access rights']] : []) : [])
      .concat(viewOnly ? [] : [['data', 'archive', 'Data Management', owner ? 'Backups, restore test and export' : 'Export your records']])
      .concat([['activity', 'history', 'Activity Log', 'Business changes and who made them']]) }
  ];
  var acct = '<section class="mgroup acct"><div class="mg-head"><h2>Account &amp; Preferences</h2></div><ul class="list">' +
    [['notify', 'bell', 'Notifications', 'Reminders and alert preferences'], ['security', 'lock', 'Security', 'Face ID, password and account protection'], ['appearance', 'palette', 'Appearance', 'System, light and dark theme']].map(function (i) {
      return '<li><button class="row-btn" data-go="' + i[0] + '">' + tileIcon(i[1]) + '<span><span class="t">' + i[2] + '</span><br><span class="m">' + i[3] + '</span></span><span class="chev">›</span></button></li>'; }).join('') + '</ul>' +
    '<button class="acct-sync" id="syncStat">' + icon('sync', 'gi-inline') + '<span>Data sync status</span><span class="muted">View status</span></button>' +
    '<button class="acct-out" id="mOut">' + icon('signout', 'gi-inline') + ' Sign out</button></section>';
  $('view').innerHTML = groupMenu(groups) + acct;
  bindGo();
  $('mOut').onclick = function () { if (confirm('Sign out of TIL Ops on this device?')) signOutLocal(); };
  $('syncStat').onclick = syncStatusSheet;
};

/* ---- hubs: Fleet Management, Data Management, Account & Security, Appearance ---- */
/** Connection and sync state, with a manual sync. */
function syncStatusSheet() {
  var q = lsGet('til_queue', []) || [], last = S.lastLoad ? new Date(S.lastLoad) : null;
  openSheet('Data sync status',
    '<table><tbody><tr><td>Connection</td><td class="n">' + (S.offline || !navigator.onLine ? '<span class="neg">Offline</span>' : '<span class="pos">Online</span>') + '</td></tr>' +
    '<tr><td>Last updated</td><td class="n">' + (last ? last.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' at ' + last.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : 'This session') + '</td></tr>' +
    '<tr><td>Waiting to send</td><td class="n">' + (q.length ? '<b class="neg">' + q.length + (q.length === 1 ? ' record' : ' records') + '</b>' : 'Nothing') + '</td></tr></tbody></table>' +
    '<p class="small muted">Records saved while offline are kept on this device and sent automatically when the connection returns.</p>', 'Sync now');
  $('sheetGo').onclick = function () { api('load', {}, 'Syncing…').then(function () { S.lastLoad = Date.now(); closeSheet(); toast('Up to date.'); }).catch(function () {}); };
}
/* ==================== Fleet Management (N1 to N6) ==================== */
var DOC_TYPES = ['Insurance certificate', 'Vehicle licence', 'Registration certificate', 'Service invoice', 'Inspection report', 'Other'];
var SERVICE_TYPES = [['Service', 'Maintenance'], ['Repair', 'Repairs'], ['Tyres', 'Tyres'], ['Inspection', 'Maintenance'], ['Other work', 'Maintenance']];
function nextService(truck) {
  var odo = odometerOf(truck), rs = (S.data.reminders || []).filter(function (r) { return r.truck === truck && r.dueKm; }).sort(function (a, b) { return a.dueKm - b.dueKm; });
  return rs.length && odo ? { r: rs[0], left: rs[0].dueKm - odo } : null;
}
function fleetAttention(truck) {
  var t = today(), rem = (S.data.reminders || []).filter(function (r) { return r.truck === truck && ((r.due && r.due <= addDays(t, 14)) || (r.dueKm && odometerOf(truck) && r.dueKm - odometerOf(truck) <= 500)); });
  var inc = (S.data.incidents || []).filter(function (x) { return x.truck === truck && x.status !== 'Resolved'; });
  return rem.length + inc.length;
}
/* ==================== Fleet: performance, forecasts, workshops and replacement ==================== */
/** Profit and use of one truck over a month: revenue, costs, profit, km, cost per km, and days worked, off the road and idle. */
function truckMonth(vid, ym) {
  var from = ym + '-01', end = isoOf(new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0)), to = end < today() ? end : today();
  var sm = summarise(facts(), from, to), jobs = sm.jobs.filter(function (j) { return j.truck === vid; });
  var rev = jobs.reduce(function (a, j) { return a + j.amount; }, 0), jc = jobs.reduce(function (a, j) { return a + j.cost; }, 0);
  var run = sm.exps.filter(function (e) { return e.truck === vid; }).reduce(function (a, e) { return a + e.amount; }, 0);
  var worked = {}, off = 0, days = 0; jobs.forEach(function (j) { worked[j.date] = 1; });
  for (var d = from; d <= to; d = addDays(d, 1)) { days++; if (unavailableOn(vid, d) && !worked[d]) off++; }
  var w = Object.keys(worked).length, km = kmIn(vid, from, to);
  return { rev: rev, jobCosts: jc, running: run, profit: rev - jc - run, km: km, perKm: km ? (jc + run) / km : null, worked: w, off: off, idle: Math.max(0, days - w - off), days: days, trips: jobs.length };
}
/** Km per litre between full fill-ups, oldest first. The preview shows an example when there are too few readings. */
function effSeries(vid) {
  var fs = (S.data.fuel || []).filter(function (x) { return x.truck === vid && x.odometer > 0 && x.litres > 0; }).sort(function (a, b) { return a.odometer - b.odometer; }), out = [];
  for (var i = 1; i < fs.length; i++) { var km = fs[i].odometer - fs[i - 1].odometer; if (km > 0) out.push({ date: fs[i].date, kmL: km / fs[i].litres, odo: fs[i].odometer }); }
  return out;
}
/** Average km a day from the last 120 days of odometer readings. */
function kmPerDay(vid) {
  var since = addDays(today(), -120), fs = (S.data.fuel || []).filter(function (x) { return x.truck === vid && x.odometer > 0 && x.date >= since; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  if (fs.length >= 2) { var dd = Math.max(1, (parseIso(fs[fs.length - 1].date) - parseIso(fs[0].date)) / 864e5); return (fs[fs.length - 1].odometer - fs[0].odometer) / dd; }
  return 0;
}
/** When each mileage-based service is likely to fall due, from how far the truck actually travels. */
function serviceForecast(vid) {
  var odo = odometerOf(vid) || 0, kpd = kmPerDay(vid);
  var rs = (S.data.reminders || []).filter(function (r) { return r.truck === vid && r.dueKm && !r.archived; }).map(function (r) { return { type: r.type, dueKm: r.dueKm, everyKm: r.everyKm || 0 }; });
  return rs.map(function (r) { var left = r.dueKm - odo, daysLeft = kpd > 0 ? Math.round(left / kpd) : null; return { type: r.type, dueKm: r.dueKm, everyKm: r.everyKm, left: left, date: daysLeft == null ? '' : addDays(today(), Math.max(0, daysLeft)), days: daysLeft, demo: r.demo }; })
    .sort(function (a, b) { return a.left - b.left; });
}
/** Service records grouped by workshop, plus parts with warranties. */
function workshopStats(vid) {
  var recs = S.data.expenses.filter(function (e) { return !e.void && MAINT.indexOf(e.category) >= 0 && (!vid || e.truck === vid); }), by = {};
  recs.forEach(function (e) { var w = (e.workshop || '').trim() || 'Workshop not recorded'; var x = by[w] = by[w] || { name: w, visits: 0, spent: 0, labour: 0, hours: 0 }; x.visits++; x.spent += e.amount; x.labour += e.labour || 0; x.hours += e.downtimeHours || 0; });
  var list = Object.values(by).sort(function (a, b) { return b.spent - a.spent; });
  var parts = recs.filter(function (e) { return e.warrantyMonths > 0; }).map(function (e) { return { part: e.description, date: e.date, until: addMonthsKeep(e.date, e.warrantyMonths), workshop: e.workshop || '', truck: e.truck }; });
  return { list: list, parts: parts.filter(function (p) { return !vid || p.truck === vid; }) };
}
function addMonthsKeep(d, n) { var x = parseIso(d); x.setMonth(x.getMonth() + n); return isoOf(x); }
/** Keep or replace: value today, repair costs this year against last, and a plain-English verdict. */
function replacementView(v) {
  var price = v.purchasePrice || 0, bought = v.purchaseDate || '', life = v.lifeYears || 10, resid = v.residualPct != null ? v.residualPct : 20;
  if (!price || !bought) return null;
  var age = Math.max(0, (parseIso(today()) - parseIso(bought)) / (365.25 * 864e5)), value = Math.max(price * resid / 100, price - (price * (1 - resid / 100)) * Math.min(1, age / life));
  var y0 = addDays(today(), -365), y1 = addDays(today(), -730), rep = function (a, b) { return S.data.expenses.filter(function (e) { return !e.void && e.truck === v.id && MAINT.indexOf(e.category) >= 0 && e.date > a && e.date <= b; }).reduce(function (s0, e) { return s0 + e.amount; }, 0); };
  var thisYr = rep(y0, today()), lastYr = rep(y1, y0);
  var ratio = value ? thisYr / value : 0, verdict = ratio >= 0.3 ? ['neg', 'Start planning a replacement', 'Repairs in the last 12 months came to ' + Math.round(ratio * 100) + '% of what the truck is worth. Above about 30%, a newer truck usually costs less to run.'] :
    ratio >= 0.15 ? ['warn', 'Keep, but watch repair costs', 'Repairs are ' + Math.round(ratio * 100) + '% of the truck\u2019s value this year' + (thisYr > lastYr ? ', and rising.' : '.')] : ['ok', 'Keep', 'Repair costs are low compared with what the truck is worth.'];
  return { price: price, bought: bought, life: life, resid: resid, age: age, value: value, thisYr: thisYr, lastYr: lastYr, verdict: verdict };
}
function sparkline(pts, opts) {
  opts = opts || {}; var w = 320, h = 120, pad = 24, xs = pts.length;
  if (!xs) return ''; var vals = pts.map(function (p) { return p.v; }), mx = Math.max.apply(null, vals) * 1.08, mn = Math.min.apply(null, vals) * 0.9;
  var X = function (i) { return pad + (w - 2 * pad) * (xs === 1 ? 0.5 : i / (xs - 1)); }, Y = function (v) { return h - 18 - (h - 34) * (v - mn) / ((mx - mn) || 1); };
  var avg = vals.reduce(function (a, v) { return a + v; }, 0) / xs;
  return '<svg viewBox="0 0 ' + w + ' ' + h + '" class="spark" role="img" aria-label="' + esc(opts.label || 'Chart') + '"><line x1="' + pad + '" x2="' + (w - pad) + '" y1="' + Y(avg) + '" y2="' + Y(avg) + '" class="sp-avg"/>' +
    '<polyline fill="none" class="sp-line" points="' + pts.map(function (p, i) { return X(i) + ',' + Y(p.v); }).join(' ') + '"/>' + pts.map(function (p, i) { return '<circle cx="' + X(i) + '" cy="' + Y(p.v) + '" r="' + (p.bad ? 5 : 3.5) + '" class="' + (p.bad ? 'sp-bad' : 'sp-pt') + '"/>'; }).join('') +
    '<text x="' + (w - pad) + '" y="' + (Y(avg) - 5) + '" text-anchor="end" class="sp-lbl">Average ' + avg.toFixed(2) + '</text></svg>';
}
function truckTone(id) { var i = vehicles().map(function (v) { return v.id; }).indexOf(id); return ['t-gold', 't-ocean', 't-green', 't-rose'][(i < 0 ? 0 : i) % 4]; }
function truckShort(id) { var v = vehicles().find(function (x) { return x.id === id; }); return v && v.nickname ? v.nickname : id; }
/** Efficiency over the last eight fill-ups, and whether the latest one is well below that. */
function effInfo(vid) {
  var es = effSeries(vid); if (!es.length) return null;
  var recent = es.slice(-8), avg = recent.reduce(function (a, x) { return a + x.kmL; }, 0) / recent.length, last = es[es.length - 1];
  return { series: es, avg: avg, last: last, drop: es.length >= 3 && last.kmL < avg * 0.85 };
}
function flStat(n, label, cls) { return '<div class="fl-stat' + (cls ? ' ' + cls : '') + '"><b>' + n + '</b><span>' + label + '</span></div>'; }
function svcBar(x) { var span = x.everyKm || 10000, used = x.left <= 0 ? 1 : Math.max(0.04, Math.min(1, 1 - x.left / span)); return '<div class="fl-bar' + (x.left <= 500 ? ' bad' : x.left <= 1500 ? ' warn' : '') + '"><span style="width:' + Math.round(used * 100) + '%"></span></div>'; }
VIEWS.fleet = function () {
  var vs = vehicles().filter(function (v) { return v.active !== false; }), t = today(), m0 = t.slice(0, 8) + '01';
  var offN = vs.filter(function (v) { return unavailableOn(v.id, t); }).length, att = vs.filter(function (v) { return fleetAttention(v.id); }).length;
  var h = '<div class="fl-hero"><div class="fl-k">Fleet today</div><div class="fl-stats">' + flStat(vs.length, vs.length === 1 ? 'Truck' : 'Trucks') + flStat(vs.length - offN, 'Available', 'ok') +
    flStat(offN, 'Off the road', offN ? 'bad' : '') + flStat(att, 'Need attention', att ? 'warn' : '') + '</div></div>';
  // alerts first: fuel efficiency and services that are close
  vs.forEach(function (v) { var e = effInfo(v.id); if (e && e.drop) h += '<button class="fp-next bad" data-veh="' + esc(v.id) + '" data-perf="1">' + icon('fuel', 'gi-inline') + '<span><b>Fuel efficiency down on ' + esc(truckShort(v.id)) + '</b><br><span class="small muted">' + e.last.kmL.toFixed(2) + ' km/L at the last fill-up against a usual ' + e.avg.toFixed(2) + '</span></span><span class="chev">›</span></button>'; });
  var fc = []; vs.forEach(function (v) { serviceForecast(v.id).forEach(function (x) { fc.push(Object.assign({ truck: v.id }, x)); }); });
  fc.sort(function (a, b) { return a.left - b.left; });
  h += '<div class="fl-trucks">' + vs.map(function (v) {
    var off = unavailableOn(v.id, t), odo = odometerOf(v.id), sf = serviceForecast(v.id)[0], e = effInfo(v.id), n = fleetAttention(v.id),
      fuelM = (S.data.fuel || []).filter(function (x) { return x.truck === v.id && x.date >= m0; }).reduce(function (a, x) { return a + (x.cost || 0); }, 0);
    return '<button class="fl-truck ' + truckTone(v.id) + '" data-veh="' + esc(v.id) + '"><div class="fl-th"><span class="fl-ic">' + icon('truck', 'gi') + '</span><span class="fl-name"><b>' + esc(v.nickname || v.id) + '</b><span>' + esc(v.nickname ? v.id : '') + (v.plate ? (v.nickname ? ' · ' : '') + esc(v.plate) : '') + '</span></span>' +
      '<span class="fl-pill ' + (off ? 'bad' : 'ok') + '">' + (off ? 'Off the road' : 'Available') + '</span></div>' +
      '<div class="fl-nums"><div><span>Odometer</span><b>' + (odo ? F0.format(odo) : '–') + '<small> km</small></b></div><div><span>Fuel ' + MON[parseIso(t).getMonth()] + '</span><b>' + ec(fuelM) + '</b></div><div><span>Efficiency</span><b class="' + (e && e.drop ? 'neg' : '') + '">' + (e ? e.avg.toFixed(2) : '–') + '<small> km/L</small></b></div></div>' +
      (sf ? '<div class="fl-svc"><div class="fl-svc-t"><span>' + esc(sf.type) + '</span><b class="' + (sf.left <= 500 ? 'neg' : '') + '">' + (sf.left > 0 ? F0.format(sf.left) + ' km to go' : F0.format(-sf.left) + ' km overdue') + '</b></div>' + svcBar(sf) +
        (sf.date ? '<div class="fl-svc-d">Due around ' + nice(sf.date) + '</div>' : '') + '</div>' : '<div class="fl-svc none">No mileage service set. Add one in Maintenance & Compliance.</div>') +
      '<div class="fl-foot ' + (n ? 'neg' : '') + '">' + (n ? n + (n === 1 ? ' item needs' : ' items need') + ' attention' : 'Nothing due in the next 14 days') + '<span class="chev">›</span></div></button>'; }).join('') + '</div>';
  if (fc.length) h += '<div class="card fl-card"><div class="fl-h">Services coming up</div>' + fc.slice(0, 4).map(function (x) { var soon = x.left <= 1500;
    return '<button class="sv-line" data-veh="' + esc(x.truck) + '"><span class="fl-dot ' + truckTone(x.truck) + '"></span><span class="sv-mid"><b>' + esc(x.type) + '</b><span>' + esc(truckShort(x.truck)) + ' · ' + (x.left > 0 ? F0.format(x.left) + ' km to go' : F0.format(-x.left) + ' km overdue') + '</span></span><span class="sv-date' + (soon ? ' soon' : '') + '">' + (x.date ? niceShort(x.date) : '') + '</span></button>'; }).join('') +
    '<p class="fl-note">Dates follow how far each truck has really travelled over the last four months.</p></div>';
  var WW = workshopStats(null), wm = Math.max.apply(null, WW.list.map(function (x) { return x.spent / x.visits; }).concat([1]));
  if (WW.list.length) h += '<div class="card fl-card"><div class="fl-h">Workshops by cost per visit</div>' + WW.list.slice(0, 4).map(function (x, k) { var per = x.spent / x.visits; return '<div class="wk-row"><div class="wk-top"><b>' + esc(x.name) + '</b><span>' + ec(per) + '</span></div><div class="wk-bar"><span style="width:' + Math.round(per / wm * 100) + '%"' + (k === 0 && WW.list.length > 1 ? ' class="hi"' : '') + '></span></div><div class="sv-m">' + x.visits + (x.visits === 1 ? ' visit' : ' visits') + ' · ' + ec(x.spent) + ' in total</div></div>'; }).join('') + '</div>';
  h += groupMenu([{ title: 'Fleet', sub: 'Keep the trucks legal, serviced and efficient', items: [
      ['reminders', 'alarm', 'Maintenance & Compliance', 'Renewals by date and services by mileage'],
      ['fuel', 'fuel', 'Fuel & Mileage', 'Fill-ups, receipts, fuel efficiency and odometer'],
      ['trucks', 'chart', 'Fleet Performance', 'Earnings, costs, utilisation and efficiency']] }]);
  // monthly fleet report: each measure side by side, with a bar so the gap between trucks shows at a glance
  var a0 = m0, a1 = t, sm = summarise(facts(), a0, a1), rows = vs.map(function (v) { var km = kmIn(v.id, a0, a1), jobs = sm.jobs.filter(function (j) { return j.truck === v.id; });
      var fuel = (S.data.fuel || []).filter(function (x) { return x.truck === v.id && x.date >= a0 && x.date <= a1; }).reduce(function (a, x) { return a + (x.cost || 0); }, 0);
      var maint = sm.exps.filter(function (e) { return e.truck === v.id && MAINT.indexOf(e.category) >= 0; }).reduce(function (a, e) { return a + e.amount; }, 0), down = 0;
      for (var d = a0; d <= a1; d = addDays(d, 1)) if (unavailableOn(v.id, d)) down++;
      return { v: v, km: km, fuel: fuel, maint: maint, trips: jobs.length, rev: jobs.reduce(function (a, j) { return a + j.amount; }, 0), down: down }; });
  var M = [['Revenue', 'rev', ec], ['Trips completed', 'trips', String], ['Distance', 'km', function (n) { return n ? F0.format(n) + ' km' : '\u2013'; }], ['Fuel', 'fuel', ec],
    ['Fuel per km', null, function (n, x) { return x.km ? ec2(x.fuel / x.km) : '–'; }], ['Maintenance', 'maint', ec], ['Days off the road', 'down', String]];
  h += '<div class="card fl-card"><div class="fl-rep-h"><div class="fl-h" style="margin:0">Fleet report</div><span class="fl-month">' + MONTH[parseIso(t).getMonth()] + ' so far</span></div>' +
        '<div class="fl-rgrid" style="--n:' + rows.length + '"><span class="fl-rh0"></span>' + rows.map(function (x) { return '<span class="fl-rhd"><i class="fl-dot ' + truckTone(x.v.id) + '"></i>' + esc(x.v.nickname || x.v.id) + '</span>'; }).join('') +
    M.map(function (m) { var mx = m[1] ? Math.max.apply(null, rows.map(function (x) { return x[m[1]]; }).concat([0])) : 0;
      return '<span class="fl-rl">' + m[0] + '</span>' + rows.map(function (x) { var val = m[1] ? x[m[1]] : 0;
        return '<span class="fl-rv"><b>' + m[2](val, x) + '</b><span class="fl-rb"><i class="' + truckTone(x.v.id) + '" style="width:' + (m[1] && mx ? Math.round(val / mx * 100) : 0) + '%"></i></span></span>'; }).join(''); }).join('') + '</div>' +
    '<p class="fl-note">Fuel and maintenance come from the same records as the financial reports, so nothing is counted twice. Distance needs at least two odometer readings in the month.</p></div>';
  $('view').innerHTML = h; bindGo();
  qa('[data-veh]').forEach(function (b) { b.onclick = function () { S.vTab = b.dataset.perf ? 'perf' : 'overview'; go('vehicle', b.dataset.veh); }; });
};
S.vTab = 'overview';
VIEWS.vehicle = function () {
  var v = vehicles().find(function (x) { return x.id === S.param; });
  if (!v) { $('view').innerHTML = '<div class="card empty">Vehicle not found.</div>'; return; }
  $('title').textContent = v.id;
  var t = today(), odo = odometerOf(v.id), off = unavailableOn(v.id, t), ro = isViewOnly(), tab = S.vTab, f = facts();
  var h = '<div class="card"><div class="veh-h"><div class="veh-ic">' + icon('truck', 'gi') + '</div><div><b style="font-size:1.15rem">' + esc(truckName(v.id)) + '</b><div class="small muted">' + esc([v.make, v.model, v.year].filter(Boolean).join(' ') || 'DAF') + '</div></div><span class="pill ' + (off ? 'Overdue' : 'Paid') + '">' + (off ? 'Off the road' : 'Available') + '</span></div>' +
    '<div class="ins-chips tabs-row" style="margin-top:12px">' + [['overview', 'Overview'], ['perf', 'Performance'], ['service', 'Maintenance'], ['docs', 'Documents'], ['incidents', 'Incidents'], ['jobs', 'Jobs & Costs'], ['replace', 'Value']].map(function (o) { return '<button class="chip" data-vt="' + o[0] + '" aria-pressed="' + (tab === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div></div>';
  if (tab === 'overview') {
    var days = []; for (var k = 0; k < 14; k++) days.push(addDays(t, k));
    var ns = nextService(v.id), sf0 = serviceForecast(v.id)[0];
    if (sf0 && sf0.date) h += '<button class="fp-next" data-vt="service">' + icon('sliders', 'gi-inline') + '<span><b>' + esc(sf0.type) + '</b> due around ' + nice(sf0.date) + '</span><span class="sv-m">' + F0.format(Math.max(0, sf0.left)) + ' km</span></button>';
    h += '<div class="card"><h2>Identification</h2><table><tbody>' + [['Registration', v.plate || 'To be recorded'], ['Manufacturer', v.make || 'To be recorded'], ['Model', v.model || 'To be recorded'], ['Year', v.year || 'To be recorded'], ['VIN / chassis', v.vin || 'To be recorded'], ['Current odometer', odo ? F0.format(odo) + ' km (latest fuel entry)' : 'Not recorded'], ['Next service', ns ? F0.format(ns.r.dueKm) + ' km · ' + F0.format(ns.left) + ' km to go' : 'Not set']].map(function (r) { return '<tr><td>' + r[0] + '</td><td class="n">' + esc(String(r[1])) + '</td></tr>'; }).join('') + '</tbody></table>' +
      (isAdmin() ? '<p class="small muted">Edit these under Business Settings → Vehicles.</p>' : '') + '</div>' +
      '<div class="card"><h2>Availability · next 14 days</h2><div class="avail">' + days.map(function (d) { var bk = (S.data.bookings || []).filter(function (b) { return b.truck === v.id && b.date === d && bkActive(b); }), u = unavailableOn(v.id, d);
        return '<span class="av av-' + (u ? 'off' : bk.length ? 'busy' : 'free') + '" title="' + nice(d) + '"><b>' + parseIso(d).getDate() + '</b><i>' + (u ? 'Off' : bk.length ? bk.length + ' job' : 'Free') + '</i></span>'; }).join('') + '</div><p class="small muted">From bookings, incidents and repair downtime; not from live tracking.</p></div>' +
      (ro ? '' : '<div class="qa-grid"><button class="qa-btn" id="vSvc">' + icon('sliders', 'gi-qa') + '<span>Add service record</span></button><button class="qa-btn" id="vInc">' + icon('alarm', 'gi-qa') + '<span>Report incident</span></button><button class="qa-btn" id="vFuel">' + icon('fuel', 'gi-qa') + '<span>Log fuel</span></button><button class="qa-btn" id="vDoc">' + icon('file', 'gi-qa') + '<span>Upload document</span></button></div>');
  } else if (tab === 'perf') {
    var hasNow = facts().jobs.some(function (j) { return j.truck === v.id && j.date.slice(0, 7) === today().slice(0, 7); });
    var ym = S.vMonth || (hasNow ? today().slice(0, 7) : isoOf(new Date(+today().slice(0, 4), +today().slice(5, 7) - 2, 1)).slice(0, 7)), months = [];
    for (var mi = 0; mi < 12; mi++) { var dm = parseIso(today().slice(0, 8) + '01'); dm.setMonth(dm.getMonth() - mi); months.push(isoOf(dm).slice(0, 7)); }
    var mLbl = function (m) { var d0 = parseIso(m + '-01'); return MONTH[d0.getMonth()] + ' ' + d0.getFullYear(); }, P = truckMonth(v.id, ym), pm = months[months.indexOf(ym) + 1], prev = pm ? truckMonth(v.id, pm) : null;
    var diff = prev ? P.profit - prev.profit : 0;
    h += '<div class="fp-hero"><div class="fp-top"><span class="fp-k">Profit</span><select id="vMon" class="fp-mon">' + months.map(function (m) { return '<option value="' + m + '"' + (m === ym ? ' selected' : '') + '>' + mLbl(m) + '</option>'; }).join('') + '</select></div>' +
      '<div class="fp-big' + (P.profit < 0 ? ' neg' : '') + '">' + ec(P.profit) + '</div>' +
      (prev ? '<div class="fp-chg ' + (diff >= 0 ? 'up' : 'down') + '">' + (diff >= 0 ? '\u25B2 ' : '\u25BC ') + ec(Math.abs(diff)) + ' <span>vs ' + mLbl(pm).split(' ')[0] + '</span></div>' : '') +
      '<div class="fp-tiles"><div><span>Revenue</span><b>' + ec(P.rev) + '</b></div><div><span>Costs</span><b>' + ec(P.jobCosts + P.running) + '</b></div><div><span>Trips</span><b>' + P.trips + '</b></div><div><span>Per km</span><b>' + (P.perKm != null ? ec2(P.perKm) : '\u2013') + '</b></div></div></div>';
    var pct = function (n) { return Math.round(n / Math.max(1, P.days) * 100); };
    h += '<div class="card"><div class="fp-h">Days on the road</div><div class="use-big"><div><b>' + P.worked + '</b><span><i class="use-work"></i>Worked</span></div><div><b>' + P.off + '</b><span><i class="use-off"></i>Off the road</span></div><div><b>' + P.idle + '</b><span><i class="use-idle"></i>Idle</span></div></div>' +
      '<div class="use-bar">' + (P.worked ? '<span class="use-work" style="flex:' + P.worked + '"></span>' : '') + (P.off ? '<span class="use-off" style="flex:' + P.off + '"></span>' : '') + (P.idle ? '<span class="use-idle" style="flex:' + P.idle + '"></span>' : '') + '</div>' +
      '<div class="fp-note">' + (P.idle >= 8 ? 'Working ' + pct(P.worked) + '% of the time. There is room for more work on this truck.' : 'Working ' + pct(P.worked) + '% of the time.') + '</div></div>';
    var es = effSeries(v.id), avg = es.length ? es.reduce(function (a, x) { return a + x.kmL; }, 0) / es.length : 0, last = es[es.length - 1], drop = last && last.kmL < avg * 0.85;
    h += '<div class="card"><div class="fp-h">Fuel efficiency</div>' + (es.length ?
      '<div class="eff-hero"><div><b>' + last.kmL.toFixed(2) + '</b><span>km per litre, last fill-up</span></div><span class="eff-pill ' + (drop ? 'bad' : 'good') + '">' + (drop ? '\u25BC ' + Math.round((1 - last.kmL / avg) * 100) + '% below usual' : 'Normal') + '</span></div>' +
      sparkline(es.map(function (x) { return { v: x.kmL, bad: x.kmL < avg * 0.85 }; }), { label: 'Kilometres per litre at each fill-up' }) +
      (drop ? '<div class="fp-flag">' + icon('alarm', 'gi-inline') + '<span>Check for a leak, a dragging brake, tyre pressures or how it is being driven.</span></div>' : '')
      : '<p class="fp-note">Appears after a few fill-ups with odometer readings.</p>') + '</div>';
  } else if (tab === 'replace') {
    var R = replacementView(v);
    if (!R) h += '<div class="card empty">Add the price paid and the date bought to see whether to keep or replace this truck.' + (isAdmin() ? '<br><button class="btn quiet" id="vBuy" style="margin-top:10px">Add purchase details</button>' : '') + '</div>';
    else {
      var share = R.value ? R.thisYr / R.value : 0, ang = Math.min(1, share / 0.45);
      var arc = function (a0, a1, cls) { var p0 = Math.PI * (1 - a0), p1 = Math.PI * (1 - a1); return '<path class="' + cls + '" d="M ' + (100 + 80 * Math.cos(p0)) + ' ' + (100 - 80 * Math.sin(p0)) + ' A 80 80 0 0 1 ' + (100 + 80 * Math.cos(p1)) + ' ' + (100 - 80 * Math.sin(p1)) + '"/>'; };
      var nx = 100 + 66 * Math.cos(Math.PI * (1 - ang)), ny = 100 - 66 * Math.sin(Math.PI * (1 - ang));
      h += '<div class="card rp-card"><svg viewBox="0 0 200 118" class="gauge" role="img" aria-label="Repairs as a share of value">' + arc(0, 0.333, 'g-ok') + arc(0.333, 0.666, 'g-warn') + arc(0.666, 1, 'g-bad') +
        '<line x1="100" y1="100" x2="' + nx + '" y2="' + ny + '" class="g-needle"/><circle cx="100" cy="100" r="6" class="g-hub"/></svg>' +
        '<div class="rp-pct">' + Math.round(share * 100) + '%</div><div class="rp-sub">of the truck\u2019s value spent on repairs this year</div>' +
        '<div class="rp-verdict ' + R.verdict[0] + '">' + R.verdict[1] + '</div><p class="fp-note" style="text-align:center">' + R.verdict[2] + '</p></div>' +
        '<div class="fp-tilecard"><div><span>Value today</span><b>' + ec(R.value) + '</b></div><div><span>Age</span><b>' + R.age.toFixed(1) + ' yrs</b></div><div><span>Repairs this year</span><b>' + ec(R.thisYr) + '</b></div><div><span>Year before</span><b>' + ec(R.lastYr) + '</b></div></div>' +
        '<p class="fp-note">Bought ' + nice(R.bought) + ' for ' + ec(R.price) + '. Value falls evenly over a ' + R.life + '-year working life to ' + R.resid + '%.' + '</p>' + (isAdmin() ? '<button class="btn quiet block" id="vBuy">Purchase details</button>' : '');
    }
  } else if (tab === 'service') {
    // what is coming up, from the truck's real mileage
    var sf = serviceForecast(v.id), kpd = kmPerDay(v.id);
    if (sf.length) h += '<div class="card"><div class="fp-h">Coming up</div>' + sf.map(function (x) { var span = Math.max(1, x.left + 0.0001), used = x.left <= 0 ? 1 : Math.max(0.04, 1 - x.left / Math.max(x.left, 10000));
      return '<div class="sv-row"><div class="sv-top"><b>' + esc(x.type) + '</b><span class="sv-date' + (x.days != null && x.days <= 14 ? ' soon' : '') + '">' + (x.date ? nice(x.date) : '\u2013') + '</span></div><div class="sv-bar"><span style="width:' + Math.round(used * 100) + '%"></span></div><div class="sv-m">' + (x.left > 0 ? F0.format(x.left) + ' km to go' : F0.format(-x.left) + ' km overdue') + ' \u00b7 due at ' + F0.format(x.dueKm) + ' km</div></div>'; }).join('') +
      '<p class="fp-note">Dates follow how far this truck really travels, about ' + F0.format(Math.round(kpd)) + ' km a day.</p></div>';
    // which workshops, and what is still under warranty
    var W = workshopStats(v.id), wmax = Math.max.apply(null, W.list.map(function (x) { return x.spent / x.visits; }).concat([1]));
    if (W.list.length) h += '<div class="card"><div class="fp-h">Workshops</div>' + W.list.map(function (x, k) { var per = x.spent / x.visits;
      return '<div class="wk-row"><div class="wk-top"><b>' + esc(x.name) + '</b><span>' + ec(per) + '<small> a visit</small></span></div><div class="wk-bar"><span style="width:' + Math.round(per / wmax * 100) + '%"' + (k === 0 ? ' class="hi"' : '') + '></span></div><div class="sv-m">' + x.visits + (x.visits === 1 ? ' visit' : ' visits') + ' \u00b7 ' + ec(x.spent) + ' in total' + (x.hours ? ' \u00b7 ' + (x.hours / x.visits / 24).toFixed(1) + ' days off the road each time' : '') + '</div></div>'; }).join('') + '</div>';
    if (W.parts.length) h += '<div class="card"><div class="fp-h">Warranties</div><div class="wr-chips">' + W.parts.map(function (x) { var live = x.until >= today(), dl = Math.round((parseIso(x.until) - parseIso(today())) / 864e5);
      return '<div class="wr-chip ' + (live ? 'live' : 'gone') + '">' + icon('shield', 'gi-inline') + '<div><b>' + esc(x.part) + '</b><span>' + (live ? dl + ' days left' : 'Expired ' + nice(x.until)) + ' \u00b7 ' + esc(x.workshop) + '</span></div></div>'; }).join('') + '</div></div>';
    if (sf.length || W.list.length || W.parts.length) h += '<div class="fp-h" style="margin:16px 4px 8px">Service history</div>';
    var svc = S.data.expenses.filter(function (e) { return !e.void && e.truck === v.id && MAINT.indexOf(e.category) >= 0; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    h += (ro ? '' : '<button class="btn gold block" id="vSvc" style="margin-bottom:12px">+ Add service record</button>') + (svc.length ? svc.map(function (e) {
      return '<button class="card svc" data-exp="' + e.id + '"><div class="cu-top"><b>' + esc(e.jobType || e.category) + '</b><b>' + ec2(e.amount) + '</b></div><span class="small muted">' + nice(e.date) + (e.workshop ? ' · ' + esc(e.workshop) : '') + (e.odometer ? ' · ' + F0.format(e.odometer) + ' km' : '') + '</span>' +
        '<span class="small">' + esc(e.description) + '</span><span class="small muted">' + (e.parts || e.labour || e.other ? 'Parts ' + ec(e.parts) + ' · labour ' + ec(e.labour) + (e.other ? ' · other ' + ec(e.other) : '') + ' · ' : '') + (e.offFrom ? 'off the road ' + niceShort(e.offFrom.slice(0, 10)) + (e.offTo ? ' to ' + niceShort(e.offTo.slice(0, 10)) + ' (' + F0.format(e.downtimeHours || 0) + ' hours)' : ', still off') + ' · ' : (e.daysOff ? e.daysOff + ' days off the road · ' : '')) + ((e.attachments || []).length ? (e.attachments.length + ' file(s)') : 'no receipt attached') + (Calc.expenseFunding(S.data, e.id).from.length ? ' · paid from ' + Calc.expenseFunding(S.data, e.id).from.map(function (o) { return invNo(o.inv); }).join(', ') : '') + '</span></button>'; }).join('')
      : '<div class="card empty">No service history recorded yet.</div>') + '<p class="small muted">Service records are ordinary expenses with extra details, so they appear once in the Transaction Ledger and every report.</p>';
  } else if (tab === 'docs') {
    var docs = (v.attachments || []).slice().sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    h += (ro ? '' : '<button class="btn gold block" id="vDoc" style="margin-bottom:12px">+ Upload document</button>') + '<div class="card"><h2>Documents</h2><ul class="list">' + DOC_TYPES.slice(0, 5).map(function (dt) {
      var ds = docs.filter(function (d) { return (d.docType || 'Other') === dt; }), cur = ds[0], st = !cur ? ['Missing', 'Overdue'] : cur.expires && cur.expires < t ? ['Expired', 'Overdue'] : cur.expires && cur.expires <= addDays(t, 30) ? ['Expires soon', 'Unpaid'] : ['Current', 'Paid'];
      return '<li><div class="row-btn" style="cursor:default"><span class="t">' + dt + '</span><span class="a"><span class="pill ' + st[1] + '">' + st[0] + '</span></span><span class="m">' + (cur ? esc(cur.name) + (cur.expires ? ' · expires ' + nice(cur.expires) : '') + (ds.length > 1 ? ' · ' + (ds.length - 1) + ' earlier version(s) kept' : '') : 'Not uploaded') + '</span><span class="m">' + ds.map(function (d) { return '<button class="btn link" data-viewfile="' + d.id + '">' + esc(d.at.slice(0, 10)) + '</button>'; }).join(' ') + '</span></div></li>'; }).join('') + '</ul>' +
      (docs.filter(function (d) { return !d.docType || d.docType === 'Other'; }).length ? '<h3 class="rep-h">Other files</h3><ul class="list">' + docs.filter(function (d) { return !d.docType || d.docType === 'Other'; }).map(function (d) { return '<li><button class="row-btn" data-viewfile="' + d.id + '"><span class="t">' + esc(d.name) + '</span><span class="m">' + nice(d.at.slice(0, 10)) + '</span></button></li>'; }).join('') + '</ul>' : '') +
      '<p class="small muted">Uploading a newer certificate keeps the earlier versions for the record.</p></div>';
  } else if (tab === 'incidents') {
    var incs = (S.data.incidents || []).filter(function (x) { return x.truck === v.id; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    h += (ro ? '' : '<button class="btn gold block" id="vInc" style="margin-bottom:12px">+ Report incident or breakdown</button>') + (incs.length ? '<div class="card flush"><ul class="list">' + incs.map(function (x) { return '<li><button class="row-btn" data-inc="' + x.id + '"><span class="t">' + esc(x.type) + ': ' + esc(x.description.slice(0, 60)) + '</span><span class="a"><span class="pill ' + (x.status === 'Resolved' ? 'Paid' : 'Overdue') + '">' + esc(x.status) + '</span></span><span class="m">' + nice(x.date) + (x.location ? ' · ' + esc(x.location) : '') + (x.estimate ? ' · estimate ' + ec(x.estimate) : '') + (x.offFrom ? ' · off the road ' + niceShort(x.offFrom) + (x.offTo ? ' to ' + niceShort(x.offTo) : ' onwards') : '') + '</span><span></span></button></li>'; }).join('') + '</ul></div>' : '<div class="card empty">No incidents recorded.</div>') +
      '<p class="small muted">' + incs.length + (incs.length === 1 ? ' incident' : ' incidents') + ' recorded in total. While an incident has off-the-road dates, the truck shows as Unavailable on the bookings calendar.</p>';
  } else {
    var js = f.jobs.filter(function (j) { return j.truck === v.id; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }), ex = S.data.expenses.filter(function (e) { return !e.void && e.truck === v.id; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    var byDrv = {}; js.forEach(function (j) { var n = driverName(j.driverId) || 'Driver not recorded'; byDrv[n] = (byDrv[n] || 0) + (Number(j.costs.driver) || 0); });
    h += '<div class="card"><h2>Driver fees on this truck</h2><table><tbody>' + Object.keys(byDrv).map(function (n) { return '<tr><td>' + esc(n) + '</td><td class="n">' + ec2(byDrv[n]) + '</td></tr>'; }).join('') + '</tbody></table><p class="small muted">Payments actually made to each driver are in Drivers & Pay.</p></div>' +
      '<div class="card flush"><h2 style="padding:14px 14px 0">Recent jobs</h2><ul class="list clip" id="vJobs">' + js.map(function (j, k) { return '<li class="' + (k >= 5 ? 'xrow' : '') + '"><button class="row-btn" data-dinv="' + j.inv.id + '"><span class="t">' + esc(j.client) + '</span><span class="a">' + ec(j.amount) + '</span><span class="m">' + nice(j.date) + ' · ' + esc(j.route || '') + '</span><span class="m">Costs ' + ec(j.cost) + '</span></button></li>'; }).join('') + '</ul><div style="padding:0 14px 10px">' + moreBtn('vJobs', js.length, 5, 'jobs') + '</div></div>' +
      '<div class="card flush"><h2 style="padding:14px 14px 0">Expenses</h2><ul class="list clip" id="vExp">' + ex.map(function (e, k) { return '<li class="' + (k >= 5 ? 'xrow' : '') + '"><button class="row-btn" data-exp="' + e.id + '"><span class="t">' + esc(e.category) + '</span><span class="a">' + ec(e.amount) + '</span><span class="m">' + nice(e.date) + ' · ' + esc(e.description) + '</span><span></span></button></li>'; }).join('') + '</ul><div style="padding:0 14px 10px">' + moreBtn('vExp', ex.length, 5, 'expenses') + '</div></div>';
  }
  $('view').innerHTML = h; bindMore(); bindAttachments({ kind: 'vehicle', id: v.id }, v.attachments);
  qa('[data-vt]').forEach(function (b) { b.onclick = function () { S.vTab = b.dataset.vt; render(); }; });
  if ($('vMon')) $('vMon').onchange = function () { S.vMonth = this.value; render(); };
  if ($('vBuy')) $('vBuy').onclick = function () {
    openSheet('Purchase details', '<label class="f"><span>Price paid (EC$)</span><input id="pbP" inputmode="decimal" value="' + esc(v.purchasePrice || '') + '"></label><label class="f"><span>Date bought</span><input id="pbD" type="date" value="' + esc(v.purchaseDate || '') + '"></label>' +
      '<div class="cols"><label class="f"><span>Working life (years)</span><input id="pbL" inputmode="numeric" value="' + esc(v.lifeYears || 10) + '"></label><label class="f"><span>Value left at the end (%)</span><input id="pbR" inputmode="numeric" value="' + esc(v.residualPct != null ? v.residualPct : 20) + '"></label></div>', 'Save');
    $('sheetGo').onclick = function () {
      var p = num($('pbP').value), d = $('pbD').value; if (!p || !d) return toast('Enter the price paid and the date bought.', true);
      var list = vehicles().map(function (x) { return x.id !== v.id ? x : Object.assign({}, x, { purchasePrice: p, purchaseDate: d, lifeYears: $('pbL').value, residualPct: $('pbR').value }); });
      api('saveSettings', { settings: { vehicles: list } }, 'Saving\u2026').then(function () { closeSheet(); toast('Purchase details saved.'); render(); }).catch(function () {}); };
  };
  qa('[data-dinv]').forEach(function (b) { b.onclick = function () { go('invoice', b.dataset.dinv); }; });
  qa('[data-exp]').forEach(function (b) { b.onclick = function () { var e = S.data.expenses.find(function (x) { return x.id === b.dataset.exp; }); if (e) (MAINT.indexOf(e.category) >= 0 ? serviceEditor(v.id, e) : expenseEditor(e)); }; });
  qa('[data-inc]').forEach(function (b) { b.onclick = function () { incidentEditor(v.id, S.data.incidents.find(function (x) { return x.id === b.dataset.inc; })); }; });
  if ($('vSvc')) $('vSvc').onclick = function () { serviceEditor(v.id); };
  if ($('vInc')) $('vInc').onclick = function () { incidentEditor(v.id); };
  if ($('vFuel')) $('vFuel').onclick = function () { fuelEditor({ truck: v.id }); };
  if ($('vDoc')) $('vDoc').onclick = function () { docUpload({ kind: 'vehicle', id: v.id }); };
};
function docUpload(target) {
  openSheet('Upload document', '<label class="f"><span>Document type</span><select id="dT">' + opts(DOC_TYPES, 'Insurance certificate') + '</select></label><label class="f"><span>Expiry date (if it has one)</span><input type="date" id="dX"></label>' +
    '<label class="f"><span>File (photo or PDF)</span><input type="file" id="dF" accept="image/*,application/pdf"></label><p class="small muted">Earlier versions stay on record.</p>', 'Upload');
  $('sheetGo').onclick = function () {
    var fl = $('dF').files[0]; if (!fl) return toast('Choose the file.', true); if (fl.size > 8 * 1048576) return toast('Keep files under 8 MB.', true);
    var img = /^image\//.test(fl.type);
    (img ? shrinkImage(fl) : readAsDataUrl(fl)).then(function (data) {
      return api('uploadFile', { target: target, file: { name: img ? $('dT').value + '.jpg' : fl.name, type: img ? 'image/jpeg' : fl.type, data: data, docType: $('dT').value, expires: $('dX').value } }, 'Uploading…');
    }).then(function () { closeSheet(); toast('Document saved.'); render(); }).catch(function () {});
  };
}
function serviceEditor(truck, e) {
  var spf = pendingFiles('sPF');
  e = e || {};
  // Older records only had a number of days; show them as dates from the record's date
  var offStart = e.offFrom || (e.daysOff ? (e.date || today()) + 'T08:00' : ''), offEnd = e.offTo || (e.daysOff ? addDays(e.date || today(), e.daysOff) + 'T08:00' : '');
  e = e || {}; var editing = !!e.id, rems = (S.data.reminders || []).filter(function (r) { return r.truck === truck && r.everyKm; });
  openSheet(editing ? 'Service record' : 'Add service record · ' + truck,
    '<div class="cols"><label class="f"><span>Date</span><input type="date" id="sD" value="' + v(e.date || today()) + '"></label><label class="f"><span>Type of work</span><select id="sJ">' + opts(SERVICE_TYPES.map(function (x) { return x[0]; }), e.jobType || 'Service') + '</select></label></div>' +
    '<label class="f"><span>Workshop</span><input id="sW" value="' + v(e.workshop) + '" placeholder="e.g. Kingstown Diesel"></label>' +
    '<label class="f"><span>What was done</span><input id="sDesc" value="' + v(e.description) + '" placeholder="Engine oil and filter service"></label>' +
    '<label class="f"><span>Warranty on this work (months, optional)</span><input id="sWar" inputmode="numeric" value="' + v(e.warrantyMonths || '') + '" placeholder="e.g. 12 for a rebuilt gearbox"></label>' +
    '<div class="cols"><label class="f"><span>Parts (EC$)</span><input id="sP" inputmode="decimal" value="' + v(e.parts || '') + '"></label><label class="f"><span>Labour (EC$)</span><input id="sL" inputmode="decimal" value="' + v(e.labour || '') + '"></label></div>' +
    '<div class="cols"><label class="f"><span>Other (EC$)</span><input id="sOt" inputmode="decimal" value="' + v(e.other || '') + '" placeholder="e.g. towing, transport"></label><label class="f"><span>Total cost (EC$)</span><input id="sT" inputmode="decimal" value="' + v(e.amount || '') + '"></label></div>' +
    '<p class="small muted" style="margin-top:-6px">The total adds up parts, labour and other automatically. It is the amount counted in every report.</p>' +
    '<div class="cols"><label class="f"><span>Off the road from</span><input type="datetime-local" id="sOF" value="' + v(offStart) + '"></label><label class="f"><span>Back on the road</span><input type="datetime-local" id="sOB" value="' + v(offEnd) + '"></label></div>' +
    '<div class="downtime" id="sDT"></div>' +
    '<div class="cols"><label class="f"><span>Paid by</span><select id="sPB">' + payerOpts(e.paidBy || 'Business') + '</select></label><label class="f"><span>Paid with</span><select id="sM">' + opts(METHODS, e.method || 'Cash') + '</select></label></div>' +
    (!editing && rems.length && odometerOf(truck) ? '<label class="check"><input type="checkbox" id="sNext"> Update the next service reminder from the latest fuel-log reading, ' + F0.format(odometerOf(truck)) + ' km (' + rems.map(function (r) { return esc(r.type) + ' every ' + F0.format(r.everyKm) + ' km'; }).join(', ') + ')</label>' : '') +
    fundedFrom(e) + (editing ? attachmentsCard('Workshop invoice, receipts and photos', e.attachments, !isLocked(e.date)) : '<h3 class="rep-h" style="margin:6px 0">Workshop invoice and photos</h3>' + spf.html) +
    '<p class="small muted">Saved once as a vehicle expense, so it appears in the Transaction Ledger and reports without being counted twice.</p>', 'Save');
  spf.bind(); bindFunded(); if (editing) bindAttachments({ kind: 'expense', id: e.id }, e.attachments);
  var parts = function () { return round2(num($('sP').value) + num($('sL').value) + num($('sOt').value)); };
  if (editing && e.amount && Math.abs(e.amount - parts()) > 0.005) $('sT').dataset.touched = '1';
  var sum = function () { if (!$('sT').dataset.touched) $('sT').value = parts() || ''; };
  $('sP').oninput = sum; $('sL').oninput = sum; $('sOt').oninput = sum; $('sT').oninput = function () { this.dataset.touched = this.value ? '1' : ''; };
  var dt = { hours: 0, days: 0, bad: false };
  var calcDown = function () {
    var a = $('sOF').value, b = $('sOB').value, box = $('sDT'); dt = { hours: 0, days: 0, bad: false };
    if (!a) { box.innerHTML = '<span class="muted">Leave both blank if the truck kept working.</span>'; return; }
    if (!b) { box.innerHTML = '<b>Still off the road</b><span class="muted">Add the date it went back to work when it does.</span>'; dt.days = 0; return; }
    var h = (new Date(b) - new Date(a)) / 3600000;
    if (!(h >= 0)) { dt.bad = true; box.innerHTML = '<b class="neg">Back on the road is before it went off.</b>'; return; }
    dt.hours = Math.round(h); dt.days = Math.ceil(h / 24);
    var d = Math.floor(h / 24), r = Math.round(h - d * 24);
    box.innerHTML = '<b>Downtime: ' + F0.format(dt.hours) + (dt.hours === 1 ? ' hour' : ' hours') + '</b><span class="muted">' + (d ? d + (d === 1 ? ' day' : ' days') + (r ? ' ' + r + (r === 1 ? ' hour' : ' hours') : '') : r + (r === 1 ? ' hour' : ' hours')) + ' off the road, worked out from the two dates</span>';
  };
  $('sOF').oninput = calcDown; $('sOB').oninput = calcDown; calcDown();
  $('sheetGo').onclick = function () {
    if (dt.bad) return toast('Check the off-the-road dates.', true);
    var br = parts(), tot = num($('sT').value);
    if (!tot && br) { tot = br; $('sT').value = br; }
    if (!tot) return toast('Enter the cost.', true);
    if (br && Math.abs(tot - br) > 0.005 && !confirm('The total (' + ec2(tot) + ') is not the same as parts + labour + other (' + ec2(br) + '). Save the total as entered?')) return;
    var cat = (SERVICE_TYPES.find(function (x) { return x[0] === $('sJ').value; }) || ['', 'Maintenance'])[1];
    api('saveExpense', { expense: { id: e.id, date: $('sD').value, truck: truck, category: cat, description: $('sDesc').value || $('sJ').value, amount: tot, method: $('sM').value, paidBy: $('sPB').value, notes: e.notes || '',
      workshop: $('sW').value, warrantyMonths: $('sWar').value, jobType: $('sJ').value, parts: $('sP').value, labour: $('sL').value, other: $('sOt').value, odometer: e.odometer || '',
      offFrom: $('sOF').value, offTo: $('sOB').value, downtimeHours: dt.hours, daysOff: dt.days } }, 'Saving…')
      .then(function (res) {
        var upd = $('sNext') && $('sNext').checked ? rems.map(function (r) { return api('saveReminder', { reminder: Object.assign({}, r, { dueKm: odometerOf(truck) + r.everyKm }) }); }) : [];
        var id = e.id || (res && res.result && res.result.id);
        return Promise.all(upd).then(function () { return id ? spf.upload({ kind: 'expense', id: id }) : 0; })
          .then(function (n) { closeSheet(); toast((upd.length ? 'Service saved; next service updated' : 'Service record saved') + (n ? ' with ' + n + (n === 1 ? ' file' : ' files') : '') + '.'); render(); })
          .catch(function () { closeSheet(); toast('Service saved, but a file did not upload. Open the record to add it.', true); render(); });
      }).catch(function () {});
  };
}
function incidentEditor(truck, x) {
  x = x || {}; var editing = !!x.id;
  openSheet(editing ? 'Incident · ' + truck : 'Report incident · ' + truck,
    '<div class="cols"><label class="f"><span>Date</span><input type="date" id="nD" value="' + v(x.date || today()) + '"></label><label class="f"><span>Type</span><select id="nT">' + opts(['Mechanical breakdown', 'Accident', 'Tyre damage', 'Electrical fault', 'Other'], x.type || 'Mechanical breakdown') + '</select></label></div>' +
    '<label class="f"><span>Location</span><input id="nL" value="' + v(x.location) + '" placeholder="Kingstown"></label><label class="f"><span>What happened</span><textarea id="nX">' + v(x.description) + '</textarea></label>' +
    '<div class="cols"><label class="f"><span>Repair estimate (EC$)</span><input id="nE" inputmode="decimal" value="' + v(x.estimate || '') + '"></label><label class="f"><span>Status</span><select id="nS">' + opts(['Open', 'Awaiting repair', 'Resolved'], x.status || 'Open') + '</select></label></div>' +
    '<div class="cols"><label class="f"><span>Off the road from</span><input type="date" id="nF" value="' + v(x.offFrom || '') + '"></label><label class="f"><span>Back on the road</span><input type="date" id="nB" value="' + v(x.offTo || '') + '"></label></div>' +
    '<p class="small muted">Off-the-road dates mark the truck Unavailable on the bookings calendar and count as downtime. Record the repair bill as a service record when it is paid, so the cost is counted once.</p>' +
    (editing ? attachmentsCard('Photos', x.attachments, true) : ''), 'Save');
  if (editing) bindAttachments({ kind: 'incident', id: x.id }, x.attachments);
  $('sheetGo').onclick = function () {
    api('saveIncident', { incident: { id: x.id, truck: truck, date: $('nD').value, type: $('nT').value, location: $('nL').value, description: $('nX').value, estimate: $('nE').value, status: $('nS').value, offFrom: $('nF').value, offTo: $('nB').value } }, 'Saving…')
      .then(function () { closeSheet(); toast('Incident saved.'); render(); }).catch(function () {});
  };
}
/* ==================== Data Management (P2) ==================== */
S.dmTab = 'overview';
function dataQuality() {
  var out = [], t = today();
  var g = {}; S.data.clients.forEach(function (c) { var k = normName(c.name); if (k) (g[k] = g[k] || []).push(c); });
  Object.keys(g).filter(function (k) { return g[k].length > 1; }).forEach(function (k) { out.push(['warn', 'Possible duplicate customers', g[k].map(function (c) { return c.name; }).join(' / ') + '. Not merged automatically. Open one, go to Invoices & Quotes and tap Merge into another customer.', 'client:' + g[k][0].id]); });
  var noFee = []; liveInvoices().forEach(function (i) { i.lines.forEach(function (l) { if (l.date >= DRIVER_RULE_FROM && !(Number((l.costs || {}).driver) > 0)) noFee.push(i); }); });
  if (noFee.length) out.push(['neg', noFee.length + ' recent jobs with no driver fee', 'Profit is overstated until the fee is added.', 'inv:' + noFee[0].id]);
  var dupFuel = Calc.jobFuelDuplicates(S.data); if (dupFuel.length) out.push(['neg', dupFuel.length + (dupFuel.length === 1 ? ' fuel cost is' : ' fuel costs are') + ' counted twice', 'Fuel typed into an invoice job that is also a logged fill-up (#' + String(dupFuel[0].no).padStart(3, '0') + '). Open it to fix.', 'inv:' + dupFuel[0].invoiceId]);
  var noContact = S.data.clients.filter(function (c) { return !c.phone && !c.email && liveInvoices().some(function (i) { return i.clientId === c.id && invBalance(i) > 0.009; }); });
  if (noContact.length) out.push(['warn', noContact.length + ' customers who owe money have no phone or email', noContact.map(function (c) { return c.name; }).slice(0, 4).join(', '), 'client:' + noContact[0].id]);
  var noDue = liveInvoices().filter(function (i) { return !i.dueDate; }); if (noDue.length) out.push(['warn', noDue.length + ' invoices without a due date', 'They cannot become overdue or appear in the cash forecast correctly.', 'inv:' + noDue[0].id]);
  var noRoute = facts().jobs.filter(function (j) { return !j.route; }).length; if (noRoute) out.push(['info', noRoute + ' jobs without a route', 'They show as "Not set" in Route Performance.', 'go:log']);
  var noTruckExp = S.data.expenses.filter(function (e) { return !e.void && MAINT.indexOf(e.category) >= 0 && TRUCKS.indexOf(e.truck) < 0; }).length; if (noTruckExp) out.push(['info', noTruckExp + ' repair costs not linked to a truck', 'They are left out of per-truck figures.', 'go:log']);
  var contrib = (S.data.capital || []).filter(function (k) { return k.type === 'contribution'; }).reduce(function (a, k) { return a + k.amount; }, 0), inv = startupTotal();
  if (Math.abs(contrib - inv) > 1) out.push(['info', 'Capital records differ by ' + ec2(Math.abs(contrib - inv)), 'Partner contributions and start-up costs come from separate historical tables; shown as recorded until reviewed.', 'go:startup']);
  vehicles().filter(function (v) { return !v.plate; }).forEach(function (v) { out.push(['info', v.id + ': registration not recorded', 'Add plate, model and year in Business Settings.', 'go:settings']); });
  return out;
}
VIEWS.data = function () {
  var owner = isAdmin(), canImport = isFull(), tab = S.dmTab, d = S.data, chk = d.settings.lastBackupCheck;
  var tabs = [['overview', 'Overview']].concat(owner ? [['backups', 'Backups']] : []).concat([['io', 'Import & Export'], ['quality', 'Data Quality']]).concat(owner ? [['recovery', 'Recovery & History']] : []);
  if (!tabs.some(function (x) { return x[0] === tab; })) tab = S.dmTab = 'overview';
  var h = '<div class="ins-chips tabs-row" style="margin-bottom:12px">' + tabs.map(function (o) { return '<button class="chip" data-dm="' + o[0] + '" aria-pressed="' + (tab === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>';
  if (tab === 'overview') {
    var q = dataQuality();
    h += '<div class="card"><h2>Your Records</h2><div class="mgrid">' + [['Invoices', d.invoices.length], ['Customers', d.clients.length], ['Expenses', d.expenses.length], ['Bookings', (d.bookings || []).length], ['Fuel entries', (d.fuel || []).length], ['Quotes', (d.quotes || []).length]].map(function (x) { return '<div class="mcard"><span class="ml">' + x[0] + '</span><b>' + x[1] + '</b></div>'; }).join('') + '</div></div>' +
      '<div class="card"><h2>Backup Protection</h2><table class="wrap"><tbody><tr><td>Daily copies</td><td>Automatic, kept 180 days</td></tr><tr><td>Monthly copy</td><td>Google Drive on the 1st (email if Drive is not connected)</td></tr>' +
      '<tr><td>Last restore test</td><td>' + (chk ? (chk.ok ? '<span class="pos">Passed</span>' : '<span class="neg">Failed</span>') + ' · ' + nice(chk.at.slice(0, 10)) : '<span class="neg">Not verified</span>') + '</td></tr></tbody></table>' +
      '<p class="small muted">A successful backup and a tested restore are different: the restore test opens the latest copy and checks every record type is readable.</p>' + (owner ? '<button class="btn quiet block" data-dm="recovery">Run a restore test</button>' : '') + '</div>' +
      '<div class="card"><h2>Data Quality</h2><p style="margin:0">' + (q.length ? q.length + ' items to review' : 'No issues found') + '</p><button class="btn link" data-dm="quality">Review ›</button></div>';
  } else if (tab === 'quality') {
    var qs = dataQuality();
    h += '<div class="card"><h2>Data Quality Checks</h2><ul class="obs">' + (qs.length ? qs.map(function (x) { return '<li class="' + x[0] + '">' + icon(x[0] === 'neg' ? 'alarm' : x[0] === 'warn' ? 'clip' : 'info', 'gi-obs') + '<div><b>' + esc(x[1]) + '</b><p>' + esc(x[2]) + '</p><button class="btn link pl-link" data-dq="' + esc(x[3]) + '">Open ›</button></div></li>'; }).join('') : '<li class="pos">' + icon('checkc', 'gi-obs') + '<div><b>All clear</b><p>No duplicates, missing driver fees or missing contact details found.</p></div></li>') + '</ul><p class="small muted">Nothing here is changed automatically.</p></div>';
  } else if (tab === 'io') {
    h += groupMenu([{ title: 'Import & Export', sub: 'Move records in and out', items: [['exportx', 'upload', 'Export to Excel', 'Any period; matches the figures in the app']].concat(canImport ? [['importx', 'download', 'Import from Excel', 'Shows a preview and skips duplicates before anything is saved']] : []).concat([['yearend', 'book', 'Report PDF, Excel and CSV', 'From Financial Reports, for any quarter or year']]) }]);
  } else if (tab === 'backups') { VIEWS.backups(); $('view').insertAdjacentHTML('afterbegin', h); bindDm(); return; }
  else if (tab === 'recovery') {
    h += '<div class="card"><h2>Restore Test</h2><p class="small muted" style="margin-top:0">Opens the most recent daily copy and checks that every type of record can be read, without changing anything.</p>' +
      (chk ? '<table><tbody><tr><td>Last test</td><td class="n">' + nice(chk.at.slice(0, 10)) + ' · ' + (chk.ok ? '<span class="pos">Passed</span>' : '<span class="neg">Failed</span>') + '</td></tr>' + Object.keys(chk.counts || {}).map(function (k) { return '<tr><td>' + k + '</td><td class="n">' + chk.counts[k] + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="neg">Not verified yet.</p>') +
      '<button class="btn gold block" id="rtTest">Run restore test now</button></div>' +
      '<div class="card"><h2>Recovery</h2><p class="small muted" style="margin-top:0">To go back to an earlier copy, open Backups and choose a day. A copy of the current records is kept first.</p><button class="btn quiet block" data-dm="backups">Open backups</button><button class="btn quiet block" style="margin-top:8px" data-go2="activity">Activity Log</button></div>';
  }
  $('view').innerHTML = h; bindDm(); bindGo();
  qa('[data-dq]').forEach(function (b) { b.onclick = function () { var p = b.dataset.dq.split(':'); if (p[0] === 'client') go('client', p[1]); else if (p[0] === 'inv') go('invoice', p[1]); else go(p[1]); }; });
  qa('[data-go2]').forEach(function (b) { b.onclick = function () { go(b.dataset.go2); }; });
  if ($('rtTest')) $('rtTest').onclick = function () { if (window.PREVIEW) return toast('The restore test runs on the server, so it is not available in this preview.', true); api('verifyBackup', {}, 'Testing the latest backup…').then(function (r) { toast(r.result.ok ? 'Restore test passed.' : 'Restore test failed. See details.', !r.result.ok); render(); }).catch(function () {}); };
};
function bindDm() { qa('[data-dm]').forEach(function (b) { b.onclick = function () { S.dmTab = b.dataset.dm; render(); }; }); }
VIEWS.security = function () {
  var me = S.data.me, ss = S.data.mySessions || [], acts = (S.data.audit || []).filter(function (a) { return a.by === me.name && /Signed in|password|Face ID|Signed out|passkey/i.test(a.what); }).slice(0, 8);
  var h = '<div class="card"><div class="cu-top"><div><b style="font-size:1.1rem">' + esc(me.name) + '</b><div class="small muted">@' + esc(me.username) + ' · ' + roleLabel(me.role) + '</div></div><span class="pill ' + (me.passkeys ? 'Paid' : 'Unpaid') + '">' + (me.passkeys ? 'Face ID on' : 'Password only') + '</span></div></div>' +
    groupMenu([{ title: 'Sign-in Methods', sub: 'How you sign in to TIL Ops', items: [['passkeys', 'faceid', 'Face ID & Passkeys', me.passkeys + ' device' + (me.passkeys === 1 ? '' : 's') + ' registered'], ['password', 'key', 'Change Password', 'Choose a new password']] }]) +
    '<div class="card"><h2>Signed-in Devices</h2><ul class="list">' + (ss.length ? ss.map(function (x) { return '<li><div class="row-btn" style="cursor:default"><span class="t">' + esc(x.device) + (x.current ? ' <span class="pill Paid">This device</span>' : '') + '</span><span class="a">' + (x.current ? '' : '<button class="btn link" data-sout="' + x.id + '" style="color:var(--danger)">Sign out</button>') + '</span><span class="m">Signed in ' + nice(x.at.slice(0, 10)) + '</span><span></span></div></li>'; }).join('') : '<li class="empty">Devices appear here from your next sign-in.</li>') + '</ul>' +
    (ss.length > 1 || !ss.some(function (x) { return x.current; }) ? '<button class="btn danger block" id="soutAll">Sign out every other device</button>' : '') +
    '<p class="small muted">Signing a device out ends its session straight away. Removing a Face ID passkey only stops future Face ID sign-ins; it does not sign that device out.</p></div>' +
    '<div class="card"><h2>Security Activity</h2><ul class="list">' + (acts.length ? acts.map(function (a) { return '<li><div class="row-btn" style="cursor:default"><span class="t">' + esc(a.what) + '</span><span class="m">' + esc((a.at || '').slice(0, 16).replace('T', ' ')) + '</span><span></span><span></span></div></li>'; }).join('') : '<li class="empty">No recent sign-in activity recorded.</li>') + '</ul>' +
    '<p class="small muted">Sensitive actions (bank details, closing months, permanent deletes) are limited to partners and admins, and team access to partners. Every one is checked on the server.</p></div>';
  $('view').innerHTML = h; bindGo();
  qa('[data-sout]').forEach(function (b) { b.onclick = function () { if (confirm('Sign that device out?')) api('revokeSession', { id: b.dataset.sout }, 'Signing out…').then(function () { toast('Device signed out.'); render(); }).catch(function () {}); }; });
  if ($('soutAll')) $('soutAll').onclick = function () { if (confirm('Sign out every device except this one?')) api('revokeSession', { others: true }, 'Signing out…').then(function () { toast('Other devices signed out.'); render(); }).catch(function () {}); };
};
VIEWS.appearance = function () {
  var p = prefs(), t = lsGet('til_theme', 'auto'), drv = isDriver();
  var themeTile = function (k, lbl, ic) { return '<button class="th-tile' + (t === k ? ' on' : '') + '" data-theme-set="' + k + '"><span class="th-prev th-' + k + '"><i></i><i></i><i></i></span><span>' + ic + ' ' + lbl + '</span></button>'; };
  var h = '<div class="card"><h2>Colour Theme</h2><div class="th-grid">' + themeTile('auto', 'System', '') + themeTile('light', 'Light', '') + themeTile('dark', 'Dark', '') + '</div><p class="small muted" style="margin:8px 0 0">System follows your device\'s light or dark setting.</p></div>' +
    '<div class="card"><h2>Display Density</h2>' + [['comfortable', 'Comfortable', 'More spacing'], ['compact', 'Compact', 'More information visible']].map(function (d) { return '<label class="radio"><input type="radio" name="dens" value="' + d[0] + '"' + (p.density === d[0] ? ' checked' : '') + '> <b>' + d[1] + '</b> <span class="muted">· ' + d[2] + '</span></label>'; }).join('') +
    '<label class="switch-row"><span><b>Reduce Motion</b><br><span class="small muted">Turn off animations such as the payment celebration.</span></span><input type="checkbox" class="switch" id="rmo"' + (p.reduceMotion ? ' checked' : '') + '></label></div>';
  if (!drv) {
    h += '<div class="card"><h2>Home Sections</h2><p class="small muted" style="margin-top:0">Turn sections on or off and use the arrows to change their order. Changes appear on Home straight away.</p><ul class="sec-list">' +
      p.home2Order.map(function (k, i) { var d = HOME2_SECTIONS.find(function (x) { return x[0] === k; }); return '<li><span><b>' + d[1] + '</b><br><span class="small muted">' + d[2] + '</span></span>' +
        '<button class="arr" data-mv="' + k + '" data-dir="-1" aria-label="Move ' + d[1] + ' up"' + (i === 0 ? ' disabled' : '') + '>↑</button><button class="arr" data-mv="' + k + '" data-dir="1" aria-label="Move ' + d[1] + ' down"' + (i === p.home2Order.length - 1 ? ' disabled' : '') + '>↓</button>' +
        '<input type="checkbox" class="switch" data-sec-on="' + k + '"' + (p.home2Off.indexOf(k) < 0 ? ' checked' : '') + ' aria-label="Show ' + d[1] + '"></li>'; }).join('') + '</ul></div>' +
      '<div class="card"><h2>Quick Actions</h2><p class="small muted" style="margin-top:0">Shortcuts shown in Quick Actions on Home. Messages is always included.</p><ul class="sec-list">' +
      QUICK_ACTIONS.map(function (q) { return '<li><span>' + icon(q[1], 'gi-inline') + ' <b>' + q[2] + '</b></span><input type="checkbox" class="switch" data-qa-on="' + q[0] + '"' + (p.quick.indexOf(q[0]) >= 0 ? ' checked' : '') + ' aria-label="Show ' + q[2] + '"></li>'; }).join('') + '</ul></div>' +
      '<div class="card"><h2>Privacy</h2><label class="switch-row"><span><b>Hide financial amounts by default</b><br><span class="small muted">Amounts on Home start blurred; tap the eye at the top to show them.</span></span><input type="checkbox" class="switch" id="hideDef"' + (p.hideAmounts ? ' checked' : '') + '></label></div>' +
      '<div class="btn-row"><button class="btn gold" id="viewHome">View my Home →</button><button class="btn quiet" id="resetPrefs">Restore defaults</button></div>';
  }
  h += '<p class="small muted">Saved to your account, so the same setup follows you on your phone and Mac.</p>';
  $('view').innerHTML = h;
  qa('[data-theme-set]').forEach(function (b) { b.onclick = function () { lsSet('til_theme', b.dataset.themeSet); applyTheme(b.dataset.themeSet); savePrefs({ theme: b.dataset.themeSet }); render(); }; });
  qa('input[name="dens"]').forEach(function (r) { r.onchange = function () { savePrefs({ density: r.value }); }; });
  $('rmo').onchange = function () { savePrefs({ reduceMotion: this.checked }); };
  qa('[data-mv]').forEach(function (b) { b.onclick = function () { var o = prefs().home2Order.slice(), i = o.indexOf(b.dataset.mv), j = i + (+b.dataset.dir); if (j < 0 || j >= o.length) return; o.splice(j, 0, o.splice(i, 1)[0]); savePrefs({ home2Order: o }); render(); }; });
  qa('[data-sec-on]').forEach(function (c) { c.onchange = function () { var off = prefs().home2Off.filter(function (k) { return k !== c.dataset.secOn; }); if (!c.checked) off.push(c.dataset.secOn); savePrefs({ home2Off: off }); }; });
  qa('[data-qa-on]').forEach(function (c) { c.onchange = function () { var q = prefs().quick.filter(function (k) { return k !== c.dataset.qaOn; }); if (c.checked) q = QUICK_ACTIONS.map(function (x) { return x[0]; }).filter(function (k) { return k === c.dataset.qaOn || q.indexOf(k) >= 0; }); savePrefs({ quick: q }); }; });
  if ($('hideDef')) $('hideDef').onchange = function () { S.mask = this.checked; savePrefs({ hideAmounts: this.checked }); };
  if ($('viewHome')) $('viewHome').onclick = function () { go('dashboard'); };
  if ($('resetPrefs')) $('resetPrefs').onclick = function () { if (!confirm('Restore the default Home layout and settings?')) return; S.mask = false; savePrefs(JSON.parse(JSON.stringify(PREF_DEFAULTS))); lsSet('til_theme', 'auto'); applyTheme('auto'); render(); };
};

/* ---- loads ---- */
/* ==================== Load Performance (F1 to F3) ==================== */
S.ldMetric = 'contrib'; S.ldOpen = {}; S.ldSort = 'contrib'; S.ldDir = -1;
VIEWS.loads = function () {
  var f = facts(), r = periodRange(S.period), s = summarise(f, r.from, r.to), gs = groupStats(s.jobs, 'loadN');
  var h = periodControl(render);
  if (!gs.length) { $('view').innerHTML = h + '<div class="card empty">No completed trips in this period, so there are no averages to show.</div>'; return; }
  var contrib = s.income - s.jobCosts, margin = s.income ? contrib / s.income : NaN;
  var kc = function (lbl, val, sub) { return '<div class="mcard"><span class="ml">' + lbl + '</span><b>' + val + '</b><span class="ms">' + sub + '</span></div>'; };
  h += '<div class="card"><div class="fo-head"><h2 style="margin:0">Load Performance</h2><span class="muted">' + s.trips + ' trips · ' + esc(periodLabel(S.period)) + '</span></div><div class="mgrid" style="margin-top:12px">' +
    kc('Total revenue', ec(s.income), 'Across all load types') + kc('Direct job costs', ec(s.jobCosts), pct(s.jobCosts / s.income) + ' of revenue') +
    kc('Contribution', ec(contrib), 'After direct job costs') + kc('Contribution margin', pct(margin), 'Combined load margin') +
    kc('Average revenue / trip', ec(s.income / s.trips), s.trips + ' completed trips') + kc('Average contribution / trip', ec(contrib / s.trips), 'Before business overhead') + '</div></div>';
  var byTot = gs.slice().sort(function (a, b) { return b.net - a.net; })[0], byMar = gs.slice().sort(function (a, b) { return b.margin - a.margin; })[0], byFreq = gs.slice().sort(function (a, b) { return b.trips - a.trips; })[0];
  var tr = function (n) { return n + (n === 1 ? ' trip' : ' trips'); };
  h += '<div class="lead-grid"><div class="card lead"><span class="small muted">Highest total contribution</span><b>' + esc(byTot.name) + '</b><span>' + ec(byTot.net) + '</span><span class="small muted">' + tr(byTot.trips) + ' · ' + pct(byTot.margin) + ' margin</span></div>' +
    '<div class="card lead"><span class="small muted">Highest margin</span><b>' + esc(byMar.name) + '</b><span>' + pct(byMar.margin) + '</span><span class="small muted">' + ec(byMar.net) + ' from ' + tr(byMar.trips) + (byMar.trips < 3 ? ' · small sample' : '') + '</span></div>' +
    '<div class="card lead"><span class="small muted">Most frequently transported</span><b>' + esc(byFreq.name) + '</b><span>' + byFreq.trips + ' of ' + s.trips + ' trips</span><span class="small muted">' + pct(byFreq.trips / s.trips) + ' of activity</span></div></div>' +
    (byMar.trips < 3 && byMar !== byTot ? '<p class="small muted" style="margin:-4px 4px 12px">' + esc(byMar.name) + ' leads on margin from only ' + tr(byMar.trips) + ', which does not show it is consistently better.</p>' : '');
  var ms = S.ldMetric, ranked = gs.slice().sort(function (a, b) { return rtVal(b, ms) - rtVal(a, ms); }), maxV = Math.max.apply(null, ranked.map(function (g) { return Math.abs(rtVal(g, ms)); }).concat([1]));
  var chartPane = '<div class="chips" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">' + [['contrib', 'Contribution'], ['income', 'Revenue'], ['cost', 'Direct costs'], ['margin', 'Margin %'], ['per', 'Per trip']].map(function (m) { return '<button class="chip" data-ldm="' + m[0] + '" aria-pressed="' + (ms === m[0]) + '">' + m[1] + '</button>'; }).join('') + '</div>' +
    '<div class="rt-bars">' + ranked.map(function (g) { var v = rtVal(g, ms); return '<button class="rt-bar plain" data-ldjobs="' + esc(g.name) + '"><div class="rt-bl"><span>' + esc(g.name) + ' <span class="small muted">· ' + tr(g.trips) + '</span></span><b>' + rtFmt(v, ms) + '</b></div><div class="rt-track"><i class="' + (v < 0 ? 'neg' : '') + '" style="width:' + Math.max(2, Math.abs(v) / maxV * 100) + '%"></i></div></button>'; }).join('') + '</div><p class="small muted">Tap a load to see its jobs.</p>';
  var sk = S.ldSort, sorted = gs.slice().sort(function (a, b) { var va = sk === 'name' ? a.name : sk === 'trips' ? a.trips : sk === 'share' ? a.income : rtVal(a, sk), vb = sk === 'name' ? b.name : sk === 'trips' ? b.trips : sk === 'share' ? b.income : rtVal(b, sk); return (va < vb ? -1 : va > vb ? 1 : 0) * S.ldDir; });
  var th = function (k, l) { return '<th class="' + (k === 'name' ? '' : 'n') + '"><button class="sort-th" data-lds="' + k + '">' + l + (sk === k ? (S.ldDir < 0 ? ' ▾' : ' ▴') : '') + '</button></th>'; };
  var tablePane = '<div class="scroll-x"><table><thead><tr>' + th('name', 'Load') + th('trips', 'Trips') + th('income', 'Revenue') + th('cost', 'Direct costs') + th('contrib', 'Contribution') + th('margin', 'Margin') + th('per', 'Avg contrib.') + th('share', 'Revenue share') + '</tr></thead><tbody>' +
    sorted.map(function (g) { return '<tr><td>' + esc(g.name) + '</td><td class="n">' + g.trips + '</td><td class="n">' + F0.format(g.income) + '</td><td class="n">' + F0.format(g.cost) + '</td><td class="n">' + F0.format(g.net) + '</td><td class="n">' + pct(g.margin) + '</td><td class="n">' + F0.format(g.net / g.trips) + '</td><td class="n">' + pct(g.income / s.income) + '</td></tr>'; }).join('') +
    '<tr class="total"><td>Total</td><td class="n">' + s.trips + '</td><td class="n">' + F0.format(s.income) + '</td><td class="n">' + F0.format(s.jobCosts) + '</td><td class="n">' + F0.format(contrib) + '</td><td class="n">' + pct(margin) + '</td><td class="n">' + F0.format(contrib / s.trips) + '</td><td class="n">100%</td></tr></tbody></table></div><p class="small muted">Full detail table (best on a wider screen). Amounts in EC$.</p>';
  h += swipe('ldSwipe', [['Performance by Load Type', chartPane], ['Detailed Table', tablePane]]);
  h += '<h3 class="rep-h" style="margin:18px 4px 8px">Loads</h3>' + ranked.map(function (g) {
    var o = !!S.ldOpen[g.name];
    return '<div class="card rt-card"><div class="rt-c-head"><div><b class="rt-name">' + esc(g.name) + '</b><span class="small muted">' + tr(g.trips) + ' · ' + pct(g.margin) + ' margin</span></div><div style="text-align:right"><b class="rt-big pos">' + ec(g.net) + '</b><span class="small muted">Contribution</span></div></div>' +
      '<div class="rt-c-row"><div><span class="small muted">Revenue</span><b>' + ec(g.income) + '</b></div><div><span class="small muted">Direct costs</span><b>' + ec(g.cost) + '</b></div><div><span class="small muted">Contrib. / trip</span><b>' + ec(g.net / g.trips) + '</b></div></div>' +
      '<button class="btn quiet block rt-tog" data-ldo="' + esc(g.name) + '" aria-expanded="' + o + '">' + (o ? 'Hide cost breakdown ▴' : 'Show cost breakdown ▾') + '</button>' +
      (o ? '<table class="rt-costs"><tbody>' + COST_TYPES.map(function (c) { return '<tr><td>' + c[1] + '</td><td class="n">' + ec(g[c[0]]) + '</td><td class="n small muted">' + (g.trips ? ec(g[c[0]] / g.trips) + ' / trip' : '') + '</td></tr>'; }).join('') + '<tr class="total"><td>Total direct costs</td><td class="n">' + ec(g.cost) + '</td><td class="n small muted">' + ec(g.cost / g.trips) + ' / trip</td></tr></tbody></table>' : '') +
      '<button class="btn link block" data-ldjobs="' + esc(g.name) + '">View job breakdown →</button></div>'; }).join('');
  $('view').innerHTML = h; bindSwipe('ldSwipe');
  qa('[data-ldm]').forEach(function (b) { b.onclick = function () { S.ldMetric = b.dataset.ldm; render(); }; });
  qa('[data-lds]').forEach(function (b) { b.onclick = function () { var k = b.dataset.lds; if (S.ldSort === k) S.ldDir *= -1; else { S.ldSort = k; S.ldDir = k === 'name' ? 1 : -1; } render(); setTimeout(function () { var t2 = $('ldSwipe') && $('ldSwipe').querySelector('.swp-track'); if (t2) t2.scrollLeft = t2.clientWidth; }, 0); }; });
  qa('[data-ldo]').forEach(function (b) { b.onclick = function () { S.ldOpen[b.dataset.ldo] = !S.ldOpen[b.dataset.ldo]; render(); }; });
  qa('[data-ldjobs]').forEach(function (b) { b.onclick = function () { drill(b.dataset.ldjobs + ' · ' + periodLabel(S.period), s.jobs.filter(function (j) { return j.loadN === b.dataset.ldjobs; }), [], 'Each job shows its revenue and direct costs.'); }; });
};

/* ---- customers ---- */
/* ==================== Customers (H1 to H5) ==================== */
function normName(n) { return String(n || '').toLowerCase().replace(/\b(ltd|limited|inc|co|company|investments?|enterprises?)\b/g, '').replace(/[^a-z0-9]/g, ''); }
/** Everything known about a customer, from the shared records (no separate customer ledger). */
/** Merge one customer record into another, after showing exactly what moves. */
function mergeSheet(from, preset) {
  var others = S.data.clients.filter(function (c) { return c.id !== from.id; }).sort(function (a, b) { return a.name.localeCompare(b.name); });
  var count = function (id, nm) { return { inv: S.data.invoices.filter(function (i) { return i.clientId === id; }).length, q: (S.data.quotes || []).filter(function (x) { return x.clientId === id; }).length, bk: (S.data.bookings || []).filter(function (b) { return (b.client || '').trim().toLowerCase() === nm.trim().toLowerCase(); }).length }; };
  var n = count(from.id, from.name);
  openSheet('Merge ' + from.name,
    '<p>Use this when two records are the same customer. Everything on <b>' + esc(from.name) + '</b> moves to the customer you choose, and the <b>' + esc(from.name) + '</b> record is removed.</p>' +
    '<label class="f"><span>Keep this customer (its name is used everywhere)</span><select id="mgTo">' + others.map(function (c) { return '<option value="' + c.id + '"' + (preset && c.id === preset ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select></label>' +
    '<div class="paybox"><span class="small muted">Moving from ' + esc(from.name) + '</span><b style="font-size:1.1rem">' + n.inv + (n.inv === 1 ? ' invoice' : ' invoices') + ', ' + n.q + (n.q === 1 ? ' quote' : ' quotes') + ', ' + n.bk + (n.bk === 1 ? ' booking' : ' bookings') + '</b></div>' +
    '<p class="small muted">Amounts, dates and payments do not change, including in closed months. Contact details are kept where the chosen customer has none. Invoices downloaded again will show the kept name. The merge is recorded in the Activity Log.</p>', 'Merge');
  $('sheetGo').onclick = function () { var to = S.data.clients.find(function (c) { return c.id === $('mgTo').value; });
    if (!confirm('Merge ' + from.name + ' into ' + to.name + '? This cannot be undone.')) return;
    api('mergeClients', { fromId: from.id, intoId: to.id }, 'Merging…').then(function (r) { closeSheet(); toast(from.name + ' merged into ' + to.name + ' (' + r.result.invoices + ' invoices).'); go('client', to.id, true); }).catch(function () {}); };
}
/**
 * How long a paid invoice took to be paid: days from issue to the final payment, and days early (negative)
 * or late (positive) against the due date. Payments imported from the old spreadsheet have assumed dates,
 * so they are not counted.
 */
function payTiming(inv) {
  if (inv.void || invBalance(inv) > 0.009 || !inv.payments.length) return null;
  var assumed = inv.payments.some(function (p) { return /Imported as paid/.test(p.note || ''); });
  var pd = inv.payments.map(function (p) { return p.date; }).sort().pop();
  return { inv: inv, paidOn: pd, days: Math.max(0, daysBetween(inv.issueDate, pd)), vsDue: inv.dueDate ? daysBetween(inv.dueDate, pd) : null, onTime: !inv.dueDate || pd <= inv.dueDate, counted: !assumed };
}
function vsDueText(v) { return v == null ? '' : v < 0 ? (-v) + (v === -1 ? ' day' : ' days') + ' early' : v === 0 ? 'on the due date' : v + (v === 1 ? ' day' : ' days') + ' late'; }
function median(a) { if (!a.length) return null; var b = a.slice().sort(function (x, y) { return x - y; }), m = Math.floor(b.length / 2); return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }
/**
 * Collected profit: operating profit less the profit on jobs whose invoices are not yet paid.
 * Running expenses are always counted (they have been spent); only the unpaid share of each
 * invoice's job contribution is held back.
 */
function collectedSplit(sum) {
  var held = 0, invs = {};
  sum.jobs.forEach(function (j) {
    var tot = invTotal(j.inv), bal = invBalance(j.inv); if (!(bal > 0.009) || !tot) return;
    held += (j.amount - j.cost) * Math.min(1, bal / tot); invs[j.inv.id] = 1;
  });
  return { held: round2(held), collected: round2(sum.net - held), invoices: Object.keys(invs).length };
}
function custStats(c, f) {
  f = f || facts();
  var invs = S.data.invoices.filter(function (i) { return i.clientId === c.id; }), live = invs.filter(function (i) { return !i.void; });
  var jobs = f.jobs.filter(function (j) { return j.clientId === c.id; }), t = today();
  var billed = live.reduce(function (a, i) { return a + invTotal(i); }, 0), paid = live.reduce(function (a, i) { return a + invPaid(i); }, 0), owed = live.reduce(function (a, i) { return a + invBalance(i); }, 0);
  var od = live.filter(function (i) { return invStatus(i) === 'Overdue'; }), odAmt = od.reduce(function (a, i) { return a + invBalance(i); }, 0);
  var rev = jobs.reduce(function (a, j) { return a + j.amount; }, 0), cost = jobs.reduce(function (a, j) { return a + j.cost; }, 0);
  var last = jobs.map(function (j) { return j.date; }).sort().pop() || '';
  var timely = [], ds = [], vs = [], timings = live.map(payTiming).filter(function (x) { return x && x.counted; }).sort(function (a, b) { return a.paidOn < b.paidOn ? 1 : -1; });
  timings.forEach(function (x) { ds.push(x.days); timely.push(x.onTime); if (x.vsDue != null) vs.push(x.vsDue); });
  var waiting = live.filter(function (i) { return invBalance(i) > 0.009; }).map(function (i) { return daysBetween(i.issueDate, t); });
  var onTime = timely.length ? timely.filter(Boolean).length / timely.length : null;
  // Attention band, from documented indicators only; never a credit score
  var band = 'Strong', why = [];
  if (odAmt > 0 && od.some(function (i) { return daysBetween(i.dueDate, t) > 60; })) { band = 'At Risk'; why.push('an invoice more than 60 days past due'); }
  else if (odAmt > 0) { band = 'Watch'; why.push(od.length + ' overdue ' + (od.length === 1 ? 'invoice' : 'invoices')); }
  if (onTime != null && timely.length >= 3 && onTime < 0.5) { band = band === 'Strong' ? 'Watch' : band; why.push('paid on time ' + pct(onTime) + ' of the time'); }
  if (rev && (rev - cost) / rev < 0.2) { band = band === 'Strong' ? 'Watch' : band; why.push('low contribution margin'); }
  if (last && daysBetween(last, t) > 120) why.push('no job for ' + daysBetween(last, t) + ' days');
  return { c: c, invs: invs, live: live, jobs: jobs, billed: billed, paid: paid, owed: owed, od: od, odAmt: odAmt, rev: rev, cost: cost, contrib: rev - cost, margin: rev ? (rev - cost) / rev : NaN,
    trips: jobs.length, last: last, avgDays: ds.length ? ds.reduce(function (a, b) { return a + b; }, 0) / ds.length : null, onTime: onTime, sample: timely.length, band: band, why: why,
    medDays: median(ds), avgVsDue: vs.length ? vs.reduce(function (a, b) { return a + b; }, 0) / vs.length : null, timings: timings, lastPaid: timings[0] || null,
    waitingAvg: waiting.length ? waiting.reduce(function (a, b) { return a + b; }, 0) / waiting.length : null, waitingN: waiting.length,
    active: !!last && daysBetween(last, t) <= 90 };
}
S.cuQ = ''; S.cuF = 'all'; S.cuSort = 'billed';
VIEWS.clients = function () {
  var f = facts(), all = S.data.clients.map(function (c) { return custStats(c, f); });
  var q = S.cuQ.toLowerCase();
  var list = all.filter(function (x) {
    if (S.cuF === 'outstanding' && !(x.owed > 0.009)) return false; if (S.cuF === 'overdue' && !x.odAmt) return false;
    if (S.cuF === 'active' && !x.active) return false; if (S.cuF === 'inactive' && x.active) return false;
    return !q || (x.c.name + ' ' + (x.c.phone || '') + ' ' + (x.c.email || '') + ' ' + x.c.id).toLowerCase().indexOf(q) >= 0;
  }).sort(function (a, b) { var k = S.cuSort; return k === 'name' ? a.c.name.localeCompare(b.c.name) : k === 'owed' ? b.owed - a.owed : k === 'last' ? (b.last > a.last ? 1 : -1) : k === 'count' ? b.live.length - a.live.length : b.billed - a.billed; });
  var groups = {}; all.forEach(function (x) { var k = normName(x.c.name); if (!k) return; (groups[k] = groups[k] || []).push(x.c.name); });
  var dups = Object.keys(groups).filter(function (k) { return groups[k].length > 1; }).map(function (k) { return groups[k]; });
  var h = '<div class="mgrid" style="margin-bottom:12px">' +
    '<div class="mcard"><span class="ml">Customers</span><b>' + all.length + '</b><span class="ms">' + all.filter(function (x) { return x.active; }).length + ' active in 90 days</span></div>' +
    '<div class="mcard"><span class="ml">Total invoiced</span><b>' + ec(all.reduce(function (a, x) { return a + x.billed; }, 0)) + '</b><span class="ms">All time, not cash</span></div>' +
    '<div class="mcard"><span class="ml">Outstanding</span><b>' + ec(all.reduce(function (a, x) { return a + x.owed; }, 0)) + '</b><span class="ms">Unpaid today</span></div>' +
    '<div class="mcard"><span class="ml">Overdue</span><b class="neg">' + ec(all.reduce(function (a, x) { return a + x.odAmt; }, 0)) + '</b><span class="ms">' + all.filter(function (x) { return x.odAmt; }).length + ' customers</span></div></div>' +
    (dups.length ? '<div class="alert">Possible duplicate customers, not merged automatically: ' + dups.map(function (d) { return esc(d.join(' / ')); }).join('; ') + '. Check whether these are the same account.' + (isAdmin() ? ' Open the one to remove and tap <b>Merge into another customer</b>.' : '') + '</div>' : '') +
    '<div class="toolbar"><input type="search" id="cuq" placeholder="Search name, phone, email or reference" value="' + esc(S.cuQ) + '">' + (isViewOnly() ? '' : '<button class="btn gold" id="addC">+ New</button>') + '</div>' +
    '<div class="toolbar">' + [['all', 'All'], ['outstanding', 'Outstanding'], ['overdue', 'Overdue'], ['active', 'Active'], ['inactive', 'Inactive']].map(function (o) { return '<button class="chip" data-cuf="' + o[0] + '" aria-pressed="' + (S.cuF === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>' +
    '<label class="f" style="max-width:280px"><span>Sort by</span><select id="cus">' + [['billed', 'Total invoiced'], ['owed', 'Outstanding'], ['last', 'Last job'], ['count', 'Invoice count'], ['name', 'Alphabetical']].map(function (o) { return '<option value="' + o[0] + '"' + (S.cuSort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
    '<div class="cu-grid">' + (list.length ? list.map(function (x) {
      return '<button class="card cu-card" data-c="' + x.c.id + '"><div class="cu-top"><b>' + esc(x.c.name) + '</b><span class="pill ' + (x.band === 'Strong' ? 'Paid' : x.band === 'Watch' ? 'Unpaid' : 'Overdue') + '">' + x.band + '</span></div>' +
        '<div class="cu-row"><div><span class="small muted">Total invoiced</span><b>' + ec(x.billed) + '</b></div><div><span class="small muted">Outstanding</span><b class="' + (x.odAmt ? 'neg' : '') + '">' + ec(x.owed) + '</b></div><div><span class="small muted">Last job</span><b>' + (x.last ? niceShort(x.last) : '–') + '</b></div></div>' +
        '<span class="small muted">' + x.live.length + (x.live.length === 1 ? ' invoice' : ' invoices') + ' · ' + x.trips + ' trips' + (x.c.phone ? ' · ' + esc(x.c.phone) : ' · no phone saved') + '</span></button>'; }).join('') : '<div class="card empty">No customers match.</div>') + '</div>';
  $('view').innerHTML = h;
  if ($('addC')) $('addC').onclick = function () { clientEditor(); };
  qa('[data-c]').forEach(function (b) { b.onclick = function () { go('client', b.dataset.c); }; });
  qa('[data-cuf]').forEach(function (b) { b.onclick = function () { S.cuF = b.dataset.cuf; render(); }; });
  $('cus').onchange = function () { S.cuSort = this.value; render(); };
  $('cuq').oninput = function () { S.cuQ = this.value; var p = this.selectionStart; render(); var el = $('cuq'); el.focus(); el.setSelectionRange(p, p); };
};
S.c360 = 'overview';
VIEWS.client = function () {
  var c = S.data.clients.find(function (x) { return x.id === S.param; });
  if (!c) { $('view').innerHTML = '<div class="card empty">Customer not found.</div>'; return; }
  var x = custStats(c), tab = S.c360, ro = isViewOnly();
  $('title').textContent = c.name;
  var bookings = (S.data.bookings || []).filter(function (b) { return b.client === c.name; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  var quotes = (S.data.quotes || []).filter(function (q) { return q.clientId === c.id; }).sort(function (a, b) { return b.no - a.no; });
  var h = '<div class="card c360"><div class="cu-top"><div><h2 style="margin:0">' + esc(c.name) + '</h2><span class="small muted">Customer account' + (x.jobs.length ? ' · since ' + nice(x.jobs.map(function (j) { return j.date; }).sort()[0]) : '') + '</span></div><span class="pill ' + (x.band === 'Strong' ? 'Paid' : x.band === 'Watch' ? 'Unpaid' : 'Overdue') + '">' + x.band + '</span></div>' +
    '<div class="mgrid" style="margin-top:12px"><div class="mcard"><span class="ml">Total invoiced</span><b>' + ec(x.billed) + '</b><span class="ms">Lifetime</span></div><div class="mcard"><span class="ml">Outstanding</span><b class="' + (x.odAmt ? 'neg' : '') + '">' + ec(x.owed) + '</b><span class="ms">' + (x.odAmt ? ec(x.odAmt) + ' overdue' : 'Nothing overdue') + '</span></div>' +
    '<div class="mcard"><span class="ml">Completed trips</span><b>' + x.trips + '</b><span class="ms">' + (x.last ? 'Last ' + nice(x.last) : 'None yet') + '</span></div><div class="mcard"><span class="ml">Direct margin</span><b>' + (isNaN(x.margin) ? '–' : pct(x.margin)) + '</b><span class="ms">' + ec(x.contrib) + ' direct profit</span></div></div>' +
    '<div class="ins-chips tabs-row" style="margin-top:12px">' + [['overview', 'Overview'], ['trips', 'Trips'], ['money', 'Financials'], ['docs', 'Invoices & Quotes']].map(function (o) { return '<button class="chip" data-c3="' + o[0] + '" aria-pressed="' + (tab === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div></div>';
  if (tab === 'overview') {
    h += '<div class="card"><h2>Contact Information</h2><p style="margin:0">' + esc([c.phone, c.email, c.address].filter(Boolean).join(' · ') || 'No contact details saved') + '</p>' + (c.notes ? '<p class="muted small">' + esc(c.notes) + '</p>' : '') +
      (ro ? '' : '<div class="btn-row"><button class="btn quiet" id="editC">Edit details</button><button class="btn gold" id="invC">New invoice</button></div><button class="btn link" id="quoteC">New quote for ' + esc(c.name.split(' ')[0]) + '</button>') + '</div>' +
      (isAdmin() ? '<div class="card"><h2>Online Account</h2><p class="small muted" style="margin:0 0 10px">' + (c.portalKey ? 'A private link is set up. ' : '') + 'Send ' + esc(c.name.split(' ')[0]) + ' a private link to see their invoices, balance and bank details on the website, and download each invoice.</p><button class="btn quiet block" id="plC">' + icon('link', 'gi-inline') + ' ' + (c.portalKey ? 'Share account link' : 'Create account link') + '</button>' +
      (c.emailBounce ? '<div class="mb-flag">' + icon('info', 'gi-inline') + '<span><b>' + (c.emailBounce.kind === 'complained' ? 'They marked our email as spam' : 'Emails to this address are bouncing') + '</b><br>' + esc(c.emailBounce.reason || '') + ' (' + esc(longDate(c.emailBounce.at.slice(0, 10))) + '). Automatic emails are paused. Tap Edit details to correct the address and they resume.</span></div>' : '') +
        (c.email ? (x.owed > 0.009 && !c.emailBounce ? '<div class="st-cu"><span>' + (c.lastStatement ? 'Last statement emailed ' + esc(longDate(c.lastStatement)) : 'No statement emailed yet') + '</span><button class="btn quiet sm" id="stNow">Email now</button></div>' : '') +
        '<label class="check" style="margin:12px 0 0"><input type="checkbox" id="ceOff"' + (c.noCustomerEmails ? ' checked' : '') + '> Don\'t send ' + esc(c.name.split(' ')[0]) + ' automatic emails (statements and review requests)</label>' : '<p class="small muted" style="margin:10px 0 0">Add an email address to include ' + esc(c.name.split(' ')[0]) + ' in monthly statements.</p>') + '</div>' : '') +
      '<div class="card"><h2>Account Insights</h2><ul class="obs">' +
      '<li class="' + (x.band === 'Strong' ? 'pos' : x.band === 'Watch' ? 'warn' : 'neg') + '">' + icon('shield', 'gi-obs') + '<div><b>Payment health: ' + x.band + '</b><p>' + (x.why.length ? 'Because of ' + x.why.join(', ') + '.' : 'No overdue balances, and margin is healthy.') + '</p><span class="small muted">Based on overdue balances, on-time payment (' + (x.sample ? x.sample + ' recorded payments' : 'no recorded payments yet') + '), activity and contribution margin. This is an internal attention flag, not a credit score.</span></div></li>' +
      (x.avgDays != null ? '<li class="info">' + icon('calendar', 'gi-obs') + '<div><b>Pays in ' + Math.round(x.avgDays) + ' days on average</b><p>On time ' + pct(x.onTime) + ' of the time.</p><span class="small muted">From ' + x.sample + ' payments recorded in the app.</span></div></li>' : '<li class="info">' + icon('info', 'gi-obs') + '<div><b>Payment timing</b><p>Insufficient data: payment speed appears once payments are recorded in the app.</p></div></li>') +
      '</ul></div>' +
      (bookings.length ? '<div class="card"><h2>Bookings</h2><ul class="list">' + bookings.slice(0, 5).map(function (b) { return '<li><button class="row-btn" data-bkgo="1"><span class="t">' + nice(b.date) + (b.time ? ' ' + esc(b.time) : '') + '</span><span class="a">' + (b.price ? ec(b.price * (b.qty || 1)) : '') + '</span><span class="m">' + esc(b.route || '') + ' · ' + esc(truckName(b.truck)) + '</span><span><span class="pill">' + bkStatusLabel(b.status) + '</span></span></button></li>'; }).join('') + '</ul></div>' : '');
  } else if (tab === 'trips') {
    var js = x.jobs.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    h += '<div class="card flush"><ul class="list clip" id="c3trips">' + (js.length ? js.map(function (j, k) { return '<li class="' + (k >= 8 ? 'xrow' : '') + '"><button class="row-btn" data-dinv="' + j.inv.id + '"><span class="t">' + esc(j.route || j.title) + '</span><span class="a">' + ec(j.amount) + '</span><span class="m">' + nice(j.date) + ' · ' + esc(truckName(j.truck)) + ' · ' + esc(j.load || '') + '</span><span class="m">' + (j.amount ? pct((j.amount - j.cost) / j.amount) + ' margin' : '') + '</span></button></li>'; }).join('') : '<li class="empty">No trips yet.</li>') + '</ul><div style="padding:0 14px 10px">' + moreBtn('c3trips', js.length, 8, 'trips') + '</div></div>';
  } else if (tab === 'money') {
    h += '<div class="card"><h2>Payment Timing</h2>' + (x.sample ? '<div class="mgrid"><div class="mcard"><span class="ml">Average days to pay</span><b>' + Math.round(x.avgDays) + '</b><span class="ms">Typical ' + Math.round(x.medDays) + ' days</span></div>' +
        '<div class="mcard"><span class="ml">Against the due date</span><b class="' + (x.avgVsDue > 0.5 ? 'neg' : 'pos') + '">' + (x.avgVsDue == null ? '–' : x.avgVsDue > 0.5 ? Math.round(x.avgVsDue) + ' late' : x.avgVsDue < -0.5 ? Math.round(-x.avgVsDue) + ' early' : 'On time') + '</b><span class="ms">Average, in days</span></div>' +
        '<div class="mcard"><span class="ml">Paid on time</span><b>' + pct(x.onTime) + '</b><span class="ms">' + x.sample + (x.sample === 1 ? ' payment' : ' payments') + '</span></div>' +
        '<div class="mcard"><span class="ml">Unpaid now</span><b>' + x.waitingN + '</b><span class="ms">' + (x.waitingN ? 'Waiting ' + Math.round(x.waitingAvg) + ' days on average' : 'Nothing waiting') + '</span></div></div>' +
        '<h3 class="rep-h">Payment history</h3><ul class="list clip" id="ptList">' + x.timings.map(function (p, k) { return '<li class="' + (k >= 5 ? 'xrow' : '') + '"><button class="row-btn" data-pti="' + p.inv.id + '"><span class="t">' + invNo(p.inv) + ' · paid ' + nice(p.paidOn) + '</span><span class="a ' + (p.onTime ? 'pos' : 'neg') + '">' + p.days + 'd</span><span class="m">' + ec2(invTotal(p.inv)) + ' · issued ' + nice(p.inv.issueDate) + (p.vsDue != null ? ' · ' + vsDueText(p.vsDue) : '') + '</span><span></span></button></li>'; }).join('') + '</ul>' + moreBtn('ptList', x.timings.length, 5, 'payments')
      : '<p class="muted" style="margin:0">No payments recorded in the app yet. Each payment recorded from now on adds to this customer\'s record. Invoices imported as paid have assumed dates, so they are not counted.</p>') + '</div>';
    h += '<div class="card"><h2>Account Financial Summary</h2><table><tbody><tr><td>Total invoiced</td><td class="n">' + ec2(x.billed) + '</td></tr><tr><td>Total payments received</td><td class="n">' + ec2(x.paid) + '</td></tr><tr class="total"><td>Outstanding balance</td><td class="n">' + ec2(x.owed) + '</td></tr>' +
      '<tr><td>Revenue from completed trips</td><td class="n">' + ec2(x.rev) + '</td></tr><tr><td>Direct job costs</td><td class="n">' + ec2(-x.cost) + '</td></tr><tr class="total"><td>Direct profit</td><td class="n">' + ec2(x.contrib) + '</td></tr>' +
      '<tr><td>Average days to pay</td><td class="n">' + (x.avgDays != null ? Math.round(x.avgDays) + ' days' : 'No payments recorded yet') + '</td></tr></tbody></table>' +
      (openInvoicesFor(c.id).length && !ro ? '<div class="btn-row"><button class="btn" id="stmtC">Statement PDF</button>' + (c.phone ? '<button class="btn quiet" id="chaseC">WhatsApp balance</button>' : '<span></span>') + '</div>' : '') + '</div>';
  } else {
    h += '<div class="card flush"><h2 style="padding:14px 14px 0">Invoices</h2><ul class="list">' + (x.invs.length ? x.invs.slice().sort(function (a, b) { return b.issueDate > a.issueDate ? 1 : -1; }).map(function (i) { return invoiceRow(i, true); }).join('') : '<li class="empty">No invoices yet.</li>') + '</ul></div>' +
      '<div class="card flush"><h2 style="padding:14px 14px 0">Quotes</h2><ul class="list">' + (quotes.length ? quotes.map(quoteRow).join('') : '<li class="empty">No quotes.</li>') + '</ul></div>' +
      (isAdmin() ? '<button class="btn quiet block" id="mergeC">Merge into another customer…</button><button class="btn link block" id="delC" style="color:var(--danger)">Delete customer</button>' + (x.invs.length ? '<p class="small muted" style="text-align:center;margin-top:-4px">Only possible once the customer has no invoices or quotes.</p>' : '') : '');
  }
  $('view').innerHTML = h; bindInvRows(); bindMore();
  qa('[data-pti]').forEach(function (b) { b.onclick = function () { go('invoice', b.dataset.pti); }; });
  qa('[data-c3]').forEach(function (b) { b.onclick = function () { S.c360 = b.dataset.c3; render(); }; });
  qa('[data-dinv]').forEach(function (b) { b.onclick = function () { go('invoice', b.dataset.dinv); }; });
  qa('[data-quote]').forEach(function (b) { b.onclick = function () { go('quote', b.dataset.quote); }; });
  qa('[data-bkgo]').forEach(function (b) { b.onclick = function () { go('bookings'); }; });
  if ($('editC')) $('editC').onclick = function () { clientEditor(c); };
  if ($('plC')) $('plC').onclick = function () { portalLinkSheet(c); };
  if ($('stNow')) $('stNow').onclick = function () { if (!confirm('Email a statement to ' + c.name + ' now? It goes to ' + c.email + ' from the business email, with a PDF copy and their account link.')) return; (function () { api('sendStatementNow', { clientId: c.id }, 'Sending\u2026').then(function (r) { toast('Statement sent to ' + r.result.to); render(); }).catch(function () {}); })(); };
  if ($('ceOff')) $('ceOff').onchange = function () { var off = this.checked; api('setCustomerEmails', { clientId: c.id, off: off }).then(function () { toast(off ? 'No more automatic emails to this customer.' : 'Automatic emails back on for this customer.'); }).catch(function () {}); };
  if ($('invC')) $('invC').onclick = function () { invoiceEditor(null, c); };
  if ($('quoteC')) $('quoteC').onclick = function () { invoiceEditor(null, c, 'quote'); };
  if ($('stmtC')) $('stmtC').onclick = function () { pdfSheet('Statement for ' + c.name, function () { return statementPdf(c); }, c); };
  if ($('chaseC')) $('chaseC').onclick = function () { window.open(waLink(c.phone, statementText(c)), '_blank'); };
  if ($('mergeC')) $('mergeC').onclick = function () { var twin = S.data.clients.find(function (o) { return o.id !== c.id && normName(o.name) === normName(c.name); }); mergeSheet(c, twin && twin.id); };
  if ($('delC')) $('delC').onclick = function () {
    if (!confirm('Delete ' + c.name + ' permanently? This cannot be undone.')) return;
    api('deleteClient', { clientId: c.id }, 'Deleting…').then(function () { toast(c.name + ' deleted.'); go('clients', null, true); }).catch(function () {});
  };
};
function clientEditor(c) {
  c = c || {};
  openSheet(c.id ? 'Edit customer' : 'New customer',
    '<label class="f"><span>Name</span><input id="kn" value="' + v(c.name) + '"></label><div class="cols"><label class="f"><span>Phone / WhatsApp</span><input id="kp" type="tel" value="' + v(c.phone) + '"></label>' +
    '<label class="f"><span>Email</span><input id="ke" type="email" value="' + v(c.email) + '"></label></div><label class="f"><span>Address</span><input id="ka" value="' + v(c.address) + '"></label>' +
    '<label class="f"><span>Notes</span><textarea id="kx">' + v(c.notes) + '</textarea></label>', 'Save');
  $('sheetGo').onclick = function () {
    api('saveClient', { client: { id: c.id, name: $('kn').value, phone: $('kp').value, email: $('ke').value, address: $('ka').value, notes: $('kx').value } }, 'Saving…')
      .then(function (res) { closeSheet(); toast('Customer saved.'); if (res.queued) return; if (S.view === 'client' || !c.id) go('client', res.result.id, S.view === 'client'); else render(); }).catch(function () {});
  };
}

/* ---- start-up costs ---- */
/* ==================== Capital & Investment (I1 to I3) ==================== */
S.ciTab = 'overview'; S.ciGrain = 'month'; S.ciQ = ''; S.ciTruck = 'all'; S.ciCat = 'all'; S.ciSort = 'date'; S.ciScen = null;
VIEWS.startup = function () {
  var tab = S.ciTab, items = S.data.startup || [], inv = startupTotal(), f = facts(), all = summarise(f, null, null), t = today();
  var ro = isViewOnly();
  var cum = all.net, transfers = (S.data.partnerTx || []).filter(function (x) { return x.type === 'Profit share'; }).reduce(function (a, x) { return a + x.amount; }, 0);
  var contribTotal = (S.data.capital || []).filter(function (k) { return k.type === 'contribution'; }).reduce(function (a, k) { return a + k.amount; }, 0);
  var h = '<div class="seg" style="margin-bottom:12px">' + [['overview', 'Overview'], ['assets', 'Assets'], ['tx', 'Transactions']].map(function (o) { return '<button data-ci="' + o[0] + '" aria-pressed="' + (tab === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>';
  if (tab === 'overview') {
    var s90 = summarise(f, addDays(t, -89), t), pace = s90.net / (90 / 30.44), sc = S.ciScen == null ? Math.max(0, Math.round(pace / 500) * 500) : S.ciScen, left = inv - cum;
    h += '<div class="card cap-hero"><div class="kicker">Capital &amp; Investment · all time</div><div class="mgrid" style="margin-top:8px">' +
      '<div class="mcard"><span class="ml">Total initial investment</span><b>' + ec(inv) + '</b><span class="ms">Recorded capital expenditure</span></div>' +
      '<div class="mcard"><span class="ml">Cumulative operating profit</span><b>' + ec(cum) + '</b><span class="ms">Accounting profit, all time</span></div>' +
      '<div class="mcard"><span class="ml">Profit / investment</span><b>' + (inv ? pct(cum / inv) : '–') + '</b><span class="ms">Not a measure of cash returned</span></div>' +
      '<div class="mcard"><span class="ml">Cash returned, verified</span><b>' + ec(transfers) + '</b><span class="ms">Profit-share transfers recorded</span></div></div>' +
      '<p class="small muted" style="margin:8px 0 0">Cumulative profit is compared with the capital invested for planning only. Cash returned counts only partner transfers actually recorded; profit kept in the business account is not counted as returned.</p></div>';
    if (Math.abs(contribTotal - inv) > 1) h += '<div class="alert">Partner contributions total ' + ec2(contribTotal) + ', but start-up costs total ' + ec2(inv) + ': a difference of ' + ec2(Math.abs(contribTotal - inv)) + '. The two come from separate tables in the old workbook and are shown as recorded, not corrected, until the history is reviewed.</div>';
    h += '<div class="card"><div class="card-head"><h2 style="margin:0">Cumulative Profit against Investment</h2></div><div class="seg mini" style="margin:8px 0">' + [['month', 'Month'], ['quarter', 'Quarter'], ['year', 'Year']].map(function (g) { return '<button data-cig="' + g[0] + '" aria-pressed="' + (S.ciGrain === g[0]) + '">' + g[1] + '</button>'; }).join('') + '</div><div class="chart-box"><canvas id="cCum"></canvas></div></div>';
    var months = sc > 0 && left > 0 ? Math.ceil(left / sc) : null;
    h += '<div class="card"><h2>Profit-Equivalence Scenario</h2><p class="small muted" style="margin-top:0">How long until cumulative operating profit equals the initial investment, if every future month made the profit below. This is a planning scenario, not a cash payback forecast or a guarantee.</p>' +
      '<label class="f"><span>Assumed monthly operating profit: <b id="ciVal">' + ec(sc) + '</b></span><input type="range" id="ciR" min="0" max="25000" step="500" value="' + sc + '"></label>' +
      '<p class="small muted" style="margin-top:-6px">Recent pace: ' + ec(pace) + ' a month (last 90 days).</p>' +
      '<div class="mcard"><span class="ml">Time until cumulative profit equals initial investment</span><b id="ciOut">' + (left <= 0 ? 'Already reached' : months ? months + ' months (' + MONTH[parseIso(addMonths(t, months)).getMonth()] + ' ' + parseIso(addMonths(t, months)).getFullYear() + ')' : 'Not reached at this level') + '</b></div>' +
      '<p class="small muted">Assumes constant monthly profit, no further investment and no change in the accounting basis. Actual cash payback depends on cash actually returned to the partners, future capital spending and any resale value, none of which is assumed here.</p></div>';
  } else if (tab === 'assets') {
    h += TRUCKS.concat(uniq(items.map(function (x) { return x.truck; })).filter(function (x) { return TRUCKS.indexOf(x) < 0; })).map(function (tr) {
      var its = items.filter(function (x) { return x.truck === tr; }), capex = its.reduce(function (a, x) { return a + x.amount; }, 0);
      var js = f.jobs.filter(function (j) { return j.truck === tr; }), rev = js.reduce(function (a, j) { return a + j.amount; }, 0), dir = js.reduce(function (a, j) { return a + j.cost; }, 0), run = f.expenses.filter(function (e) { return e.truck === tr; }).reduce(function (a, e) { return a + e.amount; }, 0);
      var op = rev - dir - run, open = !!(S.ciOpen || {})[tr], byCat = {}; its.forEach(function (x) { byCat[x.category] = (byCat[x.category] || 0) + x.amount; });
      if (!capex && !rev) return '';
      return '<div class="card rt-card"><div class="rt-c-head"><div><b class="rt-name">' + esc(truckName(tr)) + '</b><span class="small muted">' + its.length + ' capital items · ' + (inv ? pct(capex / inv) : '–') + ' of investment</span></div><div style="text-align:right"><b class="rt-big">' + ec(capex) + '</b><span class="small muted">Recorded investment</span></div></div>' +
        '<div class="rt-c-row"><div><span class="small muted">Revenue</span><b>' + ec(rev) + '</b></div><div><span class="small muted">Operating profit</span><b class="' + (op < 0 ? 'neg' : '') + '">' + ec(op) + '</b></div><div><span class="small muted">Profit / cost</span><b>' + (capex ? pct(op / capex) : '–') + '</b></div></div>' +
        '<span class="small muted">Operating profit uses only this truck\'s own jobs and expenses, not an ownership split. Book value and resale estimates are not recorded.</span>' +
        '<button class="btn quiet block rt-tog" data-cio="' + esc(tr) + '">' + (open ? 'Hide capital breakdown ▴' : 'Show capital breakdown ▾') + '</button>' +
        (open ? '<table class="rt-costs"><tbody>' + Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; }).map(function (k) { return '<tr><td>' + esc(k) + '</td><td class="n">' + ec2(byCat[k]) + '</td></tr>'; }).join('') + '<tr class="total"><td>Total</td><td class="n">' + ec2(capex) + '</td></tr></tbody></table>' : '') + '</div>'; }).join('');
    h += '<div class="card"><h2>Investment by Vehicle</h2><div class="chart-box short"><canvas id="cInv"></canvas></div></div>';
  } else {
    var cats = uniq(items.map(function (x) { return x.category; })).sort(), q = S.ciQ.toLowerCase();
    var list = items.filter(function (x) { return (S.ciTruck === 'all' || x.truck === S.ciTruck) && (S.ciCat === 'all' || x.category === S.ciCat) && (!q || (x.category + ' ' + (x.description || '') + ' ' + (x.paidBy || '') + ' ' + (x.original || '')).toLowerCase().indexOf(q) >= 0); })
      .sort(function (a, b) { return S.ciSort === 'amount' ? b.amount - a.amount : S.ciSort === 'cat' ? a.category.localeCompare(b.category) : ((b.date || '') > (a.date || '') ? 1 : -1); });
    h += '<div class="toolbar"><input type="search" id="ciq" placeholder="Search capital expenses" value="' + esc(S.ciQ) + '">' + (ro ? '' : '<button class="btn gold" id="addS">+ Add</button>') + '</div>' +
      '<div class="cols"><label class="f"><span>Vehicle</span><select id="ciT"><option value="all">All trucks</option>' + uniq(items.map(function (x) { return x.truck; })).map(function (tr) { return '<option value="' + esc(tr) + '"' + (S.ciTruck === tr ? ' selected' : '') + '>' + esc(tr) + '</option>'; }).join('') + '</select></label>' +
      '<label class="f"><span>Category</span><select id="ciC"><option value="all">All categories</option>' + cats.map(function (c) { return '<option' + (S.ciCat === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label></div>' +
      '<div class="seg mini" style="margin-bottom:10px">' + [['date', 'Newest first'], ['amount', 'Largest first'], ['cat', 'By category']].map(function (o) { return '<button data-cis="' + o[0] + '" aria-pressed="' + (S.ciSort === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>' +
      '<p class="small muted">' + list.length + ' items · ' + ec2(list.reduce(function (a, x) { return a + x.amount; }, 0)) + '</p>' +
      '<div class="card flush"><ul class="list">' + list.map(function (x) { return '<li><button class="row-btn" data-s="' + x.id + '"><span class="t">' + esc(x.category) + '</span><span class="a">' + ec2(x.amount) + '</span><span class="m">' + esc(x.truck) + (x.paidBy ? ' · paid by ' + esc(x.paidBy) : '') + (x.date ? ' · ' + nice(x.date) : '') + '</span><span class="m">' + (x.gbp ? '£' + F0.format(x.gbp) + ' original' + (x.rate ? ' at ' + x.rate : '') : x.original ? esc(x.original) : '') + (x.description ? ' · ' + esc(x.description) : '') + '</span></button></li>'; }).join('') + '</ul></div>' +
      '<p class="small muted">Original currency and amounts are kept as recorded. Any correction is logged in the Activity Log.</p>';
  }
  $('view').innerHTML = h;
  qa('[data-ci]').forEach(function (b) { b.onclick = function () { S.ciTab = b.dataset.ci; render(); }; });
  qa('[data-cig]').forEach(function (b) { b.onclick = function () { S.ciGrain = b.dataset.cig; render(); }; });
  qa('[data-cio]').forEach(function (b) { b.onclick = function () { S.ciOpen = S.ciOpen || {}; S.ciOpen[b.dataset.cio] = !S.ciOpen[b.dataset.cio]; render(); }; });
  qa('[data-cis]').forEach(function (b) { b.onclick = function () { S.ciSort = b.dataset.cis; render(); }; });
  if ($('ciq')) $('ciq').oninput = function () { S.ciQ = this.value; var p = this.selectionStart; render(); var el = $('ciq'); el.focus(); el.setSelectionRange(p, p); };
  if ($('ciT')) $('ciT').onchange = function () { S.ciTruck = this.value; render(); };
  if ($('ciC')) $('ciC').onchange = function () { S.ciCat = this.value; render(); };
  if ($('addS')) $('addS').onclick = function () { startupEditor(); };
  qa('[data-s]').forEach(function (b) { b.onclick = function () { if (!isViewOnly()) startupEditor(S.data.startup.find(function (x) { return x.id === b.dataset.s; })); }; });
  if ($('ciR')) $('ciR').oninput = function () { S.ciScen = +this.value; var m = this.value > 0 && left > 0 ? Math.ceil(left / this.value) : null;
    $('ciVal').textContent = ec(+this.value); $('ciOut').textContent = left <= 0 ? 'Already reached' : m ? m + ' months (' + MONTH[parseIso(addMonths(t, m)).getMonth()] + ' ' + parseIso(addMonths(t, m)).getFullYear() + ')' : 'Not reached at this level'; };
  if ($('cCum')) { var bs = grainBuckets(f, S.ciGrain === 'month' ? 'all' : S.ciGrain === 'quarter' ? 'qall' : 'year', null), run0 = 0;
    if (S.ciGrain === 'quarter') { bs = []; var ys = yearsWithData(); ys.forEach(function (y) { grainBuckets(f, 'quarter', y).forEach(function (b) { b.label = b.label + ' ' + String(y).slice(2); bs.push(b); }); }); }
    var cumS = bs.map(function (b) { run0 += b.net; return round2(run0); });
    chart('cCum', { data: { labels: bs.map(function (b) { return b.label; }), datasets: [{ type: 'line', label: 'Cumulative operating profit', data: cumS, borderColor: COLORS.gold, backgroundColor: COLORS.gold, tension: 0, pointRadius: 2, borderWidth: 2.5 }, { type: 'line', label: 'Initial investment', data: bs.map(function () { return round2(inv); }), borderColor: COLORS.navy, borderDash: [6, 4], pointRadius: 0, borderWidth: 2 }] },
      options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } }, tooltip: moneyTip() }, scales: { y: { ticks: moneyTicks(), title: { display: true, text: 'EC$' } }, x: { grid: { display: false } } } } }); }
  if ($('cInv')) { var tv = uniq(items.map(function (x) { return x.truck; })); chart('cInv', { type: 'bar', data: { labels: tv, datasets: [{ data: tv.map(function (tr) { return round2(items.filter(function (x) { return x.truck === tr; }).reduce(function (a, x) { return a + x.amount; }, 0)); }), backgroundColor: [COLORS.navy, COLORS.gold, COLORS.ocean], borderRadius: 4 }] },
    options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return ec(c.parsed.x) + ' (' + pct(c.parsed.x / inv) + ')'; } } } }, scales: { x: { ticks: moneyTicks() }, y: { grid: { display: false } } } } }); }
};
function startupEditor(s) {
  var editing = !!(s && s.id); s = s || { truck: 'DAF Truck 1', category: 'Incidentals' };
  openSheet(editing ? 'Edit start-up cost' : 'New start-up cost',
    '<div class="cols"><label class="f"><span>Truck</span><select id="st">' + opts(TRUCKS.concat(['Both trucks']), s.truck) + '</select></label>' +
    '<label class="f"><span>Type</span><select id="sc">' + opts(STARTUP_TYPES, s.category) + '</select></label></div>' +
    '<label class="f"><span>Description</span><input id="sx" value="' + v(s.description) + '"></label>' +
    '<div class="cols"><label class="f"><span>Amount in EC$</span><input id="sa" inputmode="decimal" value="' + v(s.amount) + '"></label>' +
    '<label class="f"><span>Original amount (e.g. £1,720)</span><input id="so" value="' + v(s.original) + '"></label></div>' +
    '<div class="cols"><label class="f"><span>Who paid</span><select id="sp">' + payerOpts(s.paidBy) + '</select></label>' +
    '<label class="f"><span>Date (optional)</span><input id="sd" type="date" value="' + v(s.date) + '"></label></div>' +
    '<label class="f"><span>Notes</span><textarea id="sn">' + v(s.notes) + '</textarea></label>' +
    (editing ? '<button class="btn danger block" id="sDel">Delete this item</button>' : ''), 'Save');
  $('sheetGo').onclick = function () {
    api('saveStartup', { item: { id: s.id, truck: $('st').value, category: $('sc').value, description: $('sx').value, amount: $('sa').value, original: $('so').value, paidBy: $('sp').value, date: $('sd').value, notes: $('sn').value } }, 'Saving…')
      .then(function () { closeSheet(); toast('Saved.'); render(); }).catch(function () {});
  };
  if ($('sDel')) $('sDel').onclick = function () { if (confirm('Delete this start-up cost?')) api('deleteStartup', { id: s.id }, 'Saving…').then(function () { closeSheet(); toast('Deleted.'); render(); }); };
}

/* ---- partner split ---- */
VIEWS.partners = function () {
  var f = facts(), r = periodRange(S.period), ps = S.data.settings.partners || [];
  var bs = buckets(r.from ? r : { from: null, to: null }, f).map(function (b) { var x = summarise(f, b.from, b.to); x.label = b.label + (b.from.slice(0, 4) !== today().slice(0, 4) && S.period.type !== 'year' ? '' : ''); x.from = b.from; return x; });
  var tot = summarise(f, r.from, r.to);
  $('view').innerHTML = periodControl(render) + '<div class="card"><h2>' + esc(periodLabel(S.period)) + '</h2><div class="scroll-x"><table><thead><tr><th>Period</th><th class="n">Net profit</th>' +
    ps.map(function (p) { return '<th class="n">' + esc(p.name) + ' (' + p.share + '%)</th>'; }).join('') + '</tr></thead><tbody>' +
    bs.filter(function (b) { return b.income || b.costs; }).map(function (b) { return '<tr><td>' + esc(b.label) + '</td><td class="n ' + (b.net < 0 ? 'neg' : '') + '">' + ec2(b.net) + '</td>' +
      ps.map(function (p) { return '<td class="n">' + ec2(b.net * p.share / 100) + '</td>'; }).join('') + '</tr>'; }).join('') +
    '<tr class="total"><td>Total</td><td class="n">' + ec2(tot.net) + '</td>' + ps.map(function (p) { return '<td class="n">' + ec2(tot.net * p.share / 100) + '</td>'; }).join('') + '</tr></tbody></table></div></div>' +
    '<p class="small muted">Shares come from Business settings. Net profit is income minus every job cost and running expense.</p>';
};

/* ---- Excel export ---- */
function loadSheetJs() {
  if (window.XLSX) return Promise.resolve();
  return new Promise(function (res, rej) {
    var s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    s.onload = res; s.onerror = function () { rej(new Error('Could not load the Excel tool. Check your connection.')); }; document.head.appendChild(s);
  });
}
VIEWS.exportx = function () {
  $('view').innerHTML = periodControl(render) + '<div class="card"><h2>Download ' + esc(periodLabel(S.period)) + '</h2>' +
    '<p class="muted">An Excel workbook with sheets for monthly summary, jobs, invoices, payments, expenses, start-up costs and customers.</p>' +
    '<button class="btn gold block" id="doExport">Create Excel file</button></div>';
  $('doExport').onclick = function () {
    busy('Building workbook…');
    loadSheetJs().then(function () {
      var f = facts(), r = periodRange(S.period), X = window.XLSX, wb = X.utils.book_new();
      var add = function (name, rows) { X.utils.book_append_sheet(wb, X.utils.json_to_sheet(rows.length ? rows : [{ Note: 'No records in this period' }]), name); };
      add('Monthly summary', buckets(r.from ? r : { from: null, to: null }, f).map(function (b) { var s = summarise(f, b.from, b.to);
        return { From: b.from, To: b.to, Trips: s.trips, Income: round2(s.income), 'Job costs': round2(s.jobCosts), 'Running expenses': round2(s.overheads), 'Net profit': round2(s.net) }; }));
      add('Jobs', f.jobs.filter(function (j) { return within(j.date, r.from, r.to); }).map(function (j) { return { Date: j.date, Invoice: invNo(j.inv), Customer: j.client, Truck: j.truck, Route: j.route,
        'Type of work': j.category, Load: j.load, Description: j.title, Amount: j.amount, 'Driver fee': j.costs.driver || 0, Fuel: j.costs.fuel || 0, 'Boat fare': j.costs.boat || 0, Materials: j.costs.material || 0, Net: round2(j.amount - j.cost) }; }));
      add('Invoices', S.data.invoices.filter(function (i) { return within(i.issueDate, r.from, r.to); }).map(function (i) { return { Invoice: invNo(i), Issued: i.issueDate, Due: i.dueDate, Customer: clientOf(i).name,
        Total: invTotal(i), Paid: invPaid(i), Balance: invBalance(i), Status: invStatus(i), 'Cancelled reason': i.void ? i.void.reason : '' }; }));
      var pays = []; S.data.invoices.forEach(function (i) { i.payments.forEach(function (p) { if (within(p.date, r.from, r.to)) pays.push({ Date: p.date, Invoice: invNo(i), Customer: clientOf(i).name, Amount: p.amount, Method: p.method, Note: p.note, 'Recorded by': p.by }); }); });
      add('Payments', pays);
      add('Expenses', S.data.expenses.filter(function (e) { return within(e.date, r.from, r.to); }).map(function (e) { return { Date: e.date, Truck: e.truck, Type: e.category, Description: e.description,
        Amount: e.amount, Workshop: e.workshop || '', Parts: e.parts || 0, Labour: e.labour || 0, 'Other cost': e.other || 0, Method: e.method, 'Who paid': e.paidBy, Notes: e.notes, Cancelled: e.void ? e.void.reason : '' }; }));
      add('Start-up costs', S.data.startup.map(function (s) { return { Truck: s.truck, Type: s.category, Description: s.description, 'Amount EC$': s.amount, Original: s.original, 'Who paid': s.paidBy, Notes: s.notes }; }));
      add('Customers', S.data.clients.map(function (c) { return { Name: c.name, Phone: c.phone, Email: c.email, Address: c.address }; }));
      var out = X.write(wb, { type: 'array', bookType: 'xlsx' });
      var file = new File([out], 'TIL-' + (r.from ? r.from + '-to-' + r.to : 'all-time') + '.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      busy(null);
      if (navigator.canShare && navigator.canShare({ files: [file] })) navigator.share({ files: [file], title: file.name }).catch(function () {});
      else { var url = URL.createObjectURL(file); var a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); }
    }).catch(function (e) { busy(null); toast(e.message, true); });
  };
};

/* ---- Excel import (owner) ---- */
function serialIso(n) { return typeof n === 'number' ? new Date(Date.UTC(1899, 11, 30) + Math.round(n * 86400000)).toISOString().slice(0, 10) : ''; }
function parseWorkbook(X, wb) {
  var log = wb.Sheets['Transaction Log'];
  if (!log) throw new Error('This workbook has no "Transaction Log" sheet.');
  var rows = X.utils.sheet_to_json(log, { header: 1, raw: true, defval: '' });
  var groups = {}, order = [], expenses = [];
  for (var i = 3; i < rows.length; i++) {
    var r = rows[i];
    if (String(r[0]).trim().toUpperCase() === 'TOTALS') break;
    var date = serialIso(r[0]), type = String(r[5]).trim(), amount = num(r[10]);
    if (!date || !amount) continue;
    if (type === 'Income') {
      var entry = String(r[1]).trim(), client = String(r[7]).trim() || 'Unknown customer', key = entry + '|' + client.toLowerCase();
      var route = String(r[3]).trim(), dest = route.split('→').pop().trim(), cat = String(r[6]).trim();
      var title = route.indexOf('→') > 0 && !/^SVG$/i.test(dest) ? 'Trucking to ' + dest : (/waste|garbage/i.test(cat) ? 'Waste removal to St Vincent' : 'Trucking to St Vincent');
      var boat = r[14], boatNote = typeof boat === 'string' && boat.trim() ? boat.trim() : '';
      if (!groups[key]) { groups[key] = { no: parseInt(entry.replace(/\D/g, ''), 10) || 0, client: client, lines: [], paid: /^paid$/i.test(String(r[9]).trim()), method: String(r[16]).trim(), notes: [] }; order.push(key); }
      var g = groups[key];
      g.lines.push({ date: date, truck: String(r[2]).trim(), route: route, category: cat, load: String(r[8]).trim(), title: title, detail: String(r[8]).trim(), qty: 1, price: amount,
        costs: { material: num(r[11]), driver: num(r[12]), fuel: num(r[13]), boat: typeof boat === 'number' ? boat : 0 }, costNote: boatNote ? 'Boat fare: ' + boatNote : '' });
      if (String(r[18]).trim()) g.notes.push(String(r[18]).trim());
      if (!/^paid$/i.test(String(r[9]).trim())) g.paid = false;
    } else if (type === 'Expense') {
      expenses.push({ date: date, truck: String(r[2]).trim(), category: String(r[6]).trim(), description: String(r[8]).trim() || String(r[6]).trim(), amount: amount, method: String(r[16]).trim(), notes: String(r[18]).trim() });
    }
  }
  var invoices = order.map(function (k) {
    var g = groups[k], dates = g.lines.map(function (l) { return l.date; }).sort(), total = g.lines.reduce(function (t, l) { return t + l.price; }, 0);
    return { no: g.no, client: g.client, issueDate: dates[0], lines: g.lines, internalNotes: g.notes.join(' | '),
      payments: g.paid ? [{ date: dates[dates.length - 1], amount: total, method: g.method || 'Cheque', note: 'Imported as paid (payment date assumed)' }] : [] };
  });
  var startup = [], su = wb.Sheets['Start-Up Costs'];
  if (su) {
    var srows = X.utils.sheet_to_json(su, { header: 1, raw: true, defval: '' });
    for (var j = 6; j < srows.length; j++) {
      var s = srows[j], item = String(s[0]).trim();
      if (!item || /^TOTAL/i.test(item)) break;
      [[2, 1, 'DAF Truck 1'], [4, 3, 'DAF Truck 2']].forEach(function (c) {
        var amt = num(s[c[0]]); if (amt > 0) startup.push({ truck: c[2], category: item, description: item + ' (' + c[2].replace('DAF Truck ', 'DAF ') + ')', amount: amt, original: String(s[c[1]]), notes: String(s[7]).trim() });
      });
    }
  }
  var capital = [], gbpRate = 0;
  if (su) {
    var crows = X.utils.sheet_to_json(su, { header: 1, raw: true, defval: '' }), partner = '';
    var rateRow = crows[3] || []; gbpRate = num(rateRow[2]);
    for (var k = 0; k < crows.length; k++) {
      var cr = crows[k], a = String(cr[0]).trim();
      if (/^CONTRIBUTION SUMMARY/i.test(a)) break;
      if (/^KAREEM$/i.test(a)) partner = 'Kareem';
      else if (/^RAYDON/i.test(a)) partner = 'Raydon';
      else if (partner && /^DAF\s*\d/i.test(String(cr[1]).trim()) && num(cr[4]) > 0) {
        capital.push({ partner: partner, truck: 'DAF Truck ' + String(cr[1]).replace(/\D/g, ''), item: a, original: String(cr[2]).trim(), gbp: num(cr[3]), amount: num(cr[4]), notes: String(cr[6]).trim() });
      }
    }
  }
  var check = {};
  var dashName = wb.SheetNames.find(function (n) { return /Dashboard/i.test(n); });
  if (dashName) { var d = wb.Sheets[dashName]; check = { income: d.A5 && d.A5.v, expenses: d.E5 && d.E5.v, net: d.I5 && d.I5.v, invested: d.A16 && d.A16.v }; }
  return { invoices: invoices, expenses: expenses, startup: startup, capital: capital, gbpRate: gbpRate, check: check };
}
VIEWS.importx = function () {
  var has = S.data.invoices.length || S.data.expenses.length;
  $('view').innerHTML = '<div class="card"><h2>Import your workbook</h2><p class="muted">Choose "Trans Island Logistics V1.1.xlsx". The app reads the Transaction Log and Start-Up Costs sheets, shows you the totals, and only imports when you confirm.</p>' +
    (has ? '<div class="alert">The app already holds records. Importing will replace all invoices, expenses, customers and start-up costs with the workbook\'s contents.</div>' : '') +
    '<input type="file" id="xf" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></div><div id="preview"></div>';
  $('xf').onchange = function () {
    var file = this.files[0]; if (!file) return;
    busy('Reading workbook…');
    loadSheetJs().then(function () { return file.arrayBuffer(); }).then(function (buf) {
      var p = parseWorkbook(window.XLSX, window.XLSX.read(buf, { type: 'array' }));
      busy(null);
      var inc = 0, jc = 0; p.invoices.forEach(function (i) { i.lines.forEach(function (l) { inc += l.price; jc += l.costs.material + l.costs.driver + l.costs.fuel + l.costs.boat; }); });
      var ex = p.expenses.reduce(function (t, e) { return t + e.amount; }, 0), su = p.startup.reduce(function (t, s) { return t + s.amount; }, 0);
      var cmp = function (label, mine, theirs) { var ok = theirs == null || Math.abs(mine - theirs) < 0.05;
        return '<tr><td>' + label + '</td><td class="n">' + ec2(mine) + '</td><td class="n">' + (theirs == null ? '–' : ec2(theirs)) + '</td><td class="n ' + (ok ? 'pos' : 'neg') + '">' + (ok ? '✓' : '✗') + '</td></tr>'; };
      $('preview').innerHTML = '<div class="card"><h2>What was found</h2><p>' + p.invoices.length + ' invoices (' + p.invoices.reduce(function (t, i) { return t + i.lines.length; }, 0) + ' jobs), ' +
        p.expenses.length + ' expenses, ' + p.startup.length + ' start-up items, ' + p.capital.length + ' partner contributions (' + ec2(p.capital.reduce(function (t, k) { return t + k.amount; }, 0)) + ').</p><div class="scroll-x"><table><thead><tr><th></th><th class="n">Read</th><th class="n">Workbook dashboard</th><th></th></tr></thead><tbody>' +
        cmp('Income', inc, p.check.income) + cmp('Costs (all-in)', jc + ex, p.check.expenses) + cmp('Net profit', inc - jc - ex, p.check.net) + cmp('Start-up invested', su, p.check.invested) +
        '</tbody></table></div>' + (has ? '<label class="check"><input type="checkbox" id="xr"> Replace existing records</label>' : '') +
        '<button class="btn gold block" id="xgo">Import these records</button></div>';
      $('xgo').onclick = function () {
        api('importData', { payload: p, replace: has ? $('xr').checked : false }, 'Importing…').then(function (res) {
          toast('Imported ' + res.result.invoices + ' invoices and ' + res.result.expenses + ' expenses.'); go('dashboard');
        }).catch(function () {});
      };
    }).catch(function (e) { busy(null); toast(e.message || 'Could not read that file.', true); });
  };
};

/* ---- settings (owner) ---- */
/* ==================== Business Settings (O1 to O3) ==================== */
var SET_CATS = [['profile', 'user', 'Business Profile', 'Company details, contact and invoice footer'], ['bank', 'wallet', 'Banking & Payments', 'Bank details and payment terms'],
  ['routes', 'route', 'Pricing & Routes', 'Route rates, garbage service and suggested trip costs'], ['docs', 'invoice', 'Invoices & Quotes', 'Numbering, quote validity and document appearance'],
  ['fin', 'chart', 'Financial Settings', 'Targets, ownership, expense categories and closing months'], ['reports', 'bell', 'Reports & Notifications', 'Report emails, test email and backup alerts'],
  ['veh', 'truck', 'Vehicles', 'Registration, model and nicknames'], ['drivers', 'users', 'Drivers', 'Drivers chosen on jobs and paid through Drivers & Pay']];
S.setCat = null;
function settingsLanding() {
  $('view').innerHTML = '<p class="small muted" style="margin-top:0">Manage your company information, financial rules and system preferences.</p>' +
    groupMenu([{ title: 'Business Settings', sub: '', items: SET_CATS.map(function (c) { return ['set:' + c[0], c[1], c[2], c[3]]; }) }]);
  qa('[data-go]').forEach(function (b) { b.onclick = function () { S.setCat = b.dataset.go.slice(4); window.scrollTo(0, 0); render(); }; });
}
function allRouteNames() { return uniq(ROUTES.concat(((S.data.settings.routeRates) || []).map(function (r) { return r.route; }))); }
function routeCard(rt, isNew) {
  var r = rateFor(rt) || {}, f2 = function (k, l) { return '<label class="f"><span>' + l + '</span><input data-rk="' + k + '" inputmode="decimal" value="' + esc(r[k] || '') + '" placeholder="–"></label>'; };
  var exp = (r.price || 0) - (r.driver || 0) - ['fuel', 'boat', 'material', 'loading'].reduce(function (a, k) { return a + (r[k] || 0); }, 0);
  return '<div class="card rt-edit" data-route="' + esc(rt) + '">' + (isNew ? '<label class="f"><span>Route name</span><input data-rname placeholder="SVG → Canouan"></label>' : '<div class="cu-top"><b>' + esc(rt) + '</b><span class="pill ' + (r.price ? 'Paid' : 'muted') + '">' + (r.price ? 'Active' : 'No standard price') + '</span></div>') +
    '<div class="cols">' + f2('price', 'Standard price (EC$)') + f2('garbagePrice', 'With garbage service') + '</div><div class="cols">' + f2('driver', 'Driver fee (always)') + '<span></span></div>' +
    '<details><summary class="small">Suggested optional costs, only when the business pays them</summary><div class="cols">' + f2('fuel', 'Fuel') + f2('boat', 'Boat transport') + '</div><div class="cols">' + f2('material', 'Materials') + f2('loading', 'Loading') + '</div></details>' +
    (r.price ? '<p class="small muted" style="margin:4px 0 0">Expected contribution with the driver fee' + (exp !== r.price - (r.driver || 0) ? ' and suggested costs' : '') + ': <b>' + ec(exp) + '</b> (' + pct(exp / r.price) + ')</p>' : '') + '</div>';
}
VIEWS.settings = function () {
  var s = S.data.settings;
  var fld = function (id, label, val, type) { return '<label class="f"><span>' + label + '</span><input id="' + id + '" ' + (type ? 'type="' + type + '" ' : '') + 'value="' + esc(val == null ? '' : val) + '"></label>'; };
  var cat = S.setCat;
  if (!cat) { settingsLanding(); return; }
  $('view').innerHTML = '<button class="btn link" id="setBack" style="margin:-6px 0 8px">‹ All settings</button><div class="card" data-cat="profile"><h2>Business Profile</h2><p class="small muted" style="margin-top:0">Shown on invoices, quotes and reports. The logo is already in use on every document.</p>' + fld('bn', 'Business name', s.businessName) + '<div class="cols">' + fld('bp', 'Phone', s.phone) + fld('bw', 'WhatsApp', s.whatsapp) + '</div>' +
    fld('be', 'Email', s.email, 'email') + '<label class="f"><span>Address</span><textarea id="ba">' + esc(s.address) + '</textarea></label>' + fld('bt', 'Footer line', s.tagline) + fld('bweb', 'Website', s.website || '') + '</div>' +
    '<div class="card" data-cat="bank"><h2>Banking &amp; Payments</h2>' + fld('kb', 'Bank', s.bankName) + '<div class="cols">' + fld('kn', 'Account name', s.accountName) + fld('ka', 'Account number', s.accountNumber) + '</div>' +
    fld('kx', 'Small print', s.invoiceNote) + '<div class="cols">' + fld('dd', 'Invoice due in (days)', s.paymentDays) + fld('kod', 'Remind me when overdue by (days)', s.overdueReminderDays || 0) + '</div><p class="small muted">Prices and payments are in EC$ (XCD); start-up costs keep their original GBP amounts.</p></div>' +
    '<div class="card" data-cat="docs"><h2>Invoices &amp; Quotes</h2><div class="cols">' + fld('dn', 'Next invoice number', S.data.nextInvoiceNo) + fld('dq', 'Days a quote is valid', s.quoteDays) + '</div>' + fld('dp', 'Default price per trip when no route price (EC$)', s.defaultPrice) +
      '<p class="small muted">Numbering never reuses an existing invoice number. Changes apply to new documents only.</p><h3 class="rep-h">Document appearance</h3>' +
      '<label class="switch-row"><span><b>Link bookings and invoices automatically</b><br><span class="small muted">A confirmed booking raises its invoice, and an invoice adds a booking for each job. Changes on one update the other until the invoice is paid.</span></span><input type="checkbox" class="switch" id="autoLink"' + (S.data.settings.autoLink !== false ? ' checked' : '') + '></label>' +
      [['docShowLogo', 'Show company logo', 'Logo in the document header'], ['docShowBank', 'Show payment instructions', 'Bank name, account name and number'], ['docShowTerms', 'Show payment terms', 'The payment deadline on invoices']].map(function (o) { return '<label class="switch-row"><span><b>' + o[1] + '</b><br><span class="small muted">' + o[2] + '</span></span><input type="checkbox" class="switch" id="' + o[0] + '"' + (s[o[0]] !== false ? ' checked' : '') + '></label>'; }).join('') +
      '<button class="btn quiet block" id="docPrev">Preview with your latest invoice</button></div>' +
    '<div class="card" data-cat="fin"><h2>Financial Settings</h2><p class="small muted" style="margin-top:0">Financial year: <b>January to December</b>. Profit is reported as operating profit (revenue less job costs and running expenses).</p><div class="cols">' + fld('dt', 'Monthly operating profit target (EC$)', s.monthlyTarget || '') + fld('dg', 'GBP to EC$ rate', s.gbpRate) + '</div>' +
      '<label class="f"><span>Running expense categories (comma separated)</span><input id="xcat" value="' + esc((s.expenseCategories && s.expenseCategories.length ? s.expenseCategories : EXPENSE_TYPES).join(', ')) + '"></label><p class="small muted">Categories already used by past expenses are always kept.</p></div>' +
    '<div class="card" data-cat="routes"><h2>Route Pricing</h2><p class="small muted">Filled in automatically on invoices, quotes and bookings. Every job can still use a different price and its own actual costs; issued invoices never change.</p>' +
    '<input type="search" id="rtQ" placeholder="Search routes" style="margin-bottom:10px"><div id="rtCards">' + allRouteNames().map(function (rt) { return routeCard(rt); }).join('') + '</div>' +
    '<button class="btn quiet block" id="rtAdd">+ Add route</button></div>' +
    '<div class="card" data-cat="fin"><h2>Partners and Ownership</h2>' + (s.partners || []).map(function (p, i) { return '<div class="cols"><label class="f"><span>Name</span><input data-pn="' + i + '" value="' + esc(p.name) + '"' + (isFull() ? '' : ' disabled') + '></label><label class="f"><span>Share %</span><input data-ps="' + i + '" inputmode="decimal" value="' + p.share + '"' + (isFull() ? '' : ' disabled') + '></label></div>'; }).join('') + '' + '' + (isFull() ? '' : '<p class="small muted">Only a partner can change partners and shares.</p>') + '</div>' +
    '<div class="card" data-cat="fin"><h2>Partner who holds the business account</h2><p class="small muted">Customer payments go into this partner\'s account; they transfer the other partner\'s share.</p><label class="f"><span>Account holder</span><select id="ah"' + (isFull() ? '' : ' disabled') + '>' + opts((s.partners || []).map(function (p) { return p.name; }), s.accountHolder || 'Raydon') + '</select></label></div>' +
    '<div class="card" data-cat="veh"><h2>Vehicles</h2><p class="small muted">The name on the left is what every job records, so it stays fixed. Nicknames and details show across the app.</p>' +
    vehicles().map(function (vh, i) { return '<div class="vehcard"><div class="cols"><label class="f"><span>Vehicle</span><input value="' + esc(vh.id) + '" disabled></label><label class="f"><span>Nickname</span><input data-vh="' + i + '" data-vk="nickname" value="' + esc(vh.nickname || '') + '"></label></div>' +
      '<label class="f"><span>Usual driver</span><select data-vh="' + i + '" data-vk="defaultDriverId"><option value="">None</option>' + drivers().filter(function (d) { return d.active !== false || d.id === vh.defaultDriverId; }).map(function (d) { return '<option value="' + esc(d.id) + '"' + (d.id === vh.defaultDriverId ? ' selected' : '') + '>' + esc(d.name) + '</option>'; }).join('') + '</select></label>' +
      '<div class="cols"><label class="f"><span>Registration plate</span><input data-vh="' + i + '" data-vk="plate" value="' + esc(vh.plate || '') + '" placeholder="Unconfigured"></label><label class="f"><span>Year</span><input data-vh="' + i + '" data-vk="year" inputmode="numeric" value="' + esc(vh.year || '') + '" placeholder="Unconfigured"></label></div>' +
      '<div class="cols"><label class="f"><span>Make</span><input data-vh="' + i + '" data-vk="make" value="' + esc(vh.make || '') + '"></label><label class="f"><span>Model</span><input data-vh="' + i + '" data-vk="model" value="' + esc(vh.model || '') + '" placeholder="Unconfigured"></label></div>' +
      '<label class="f"><span>VIN / chassis number</span><input data-vh="' + i + '" data-vk="vin" value="' + esc(vh.vin || '') + '" placeholder="Unconfigured"></label>' +
      '<label class="check"><input type="checkbox" data-vh="' + i + '" data-vk="active"' + (vh.active !== false ? ' checked' : '') + '> In service</label></div>'; }).join('') + '</div>' +
    '<div class="card" data-cat="drivers"><h2>Drivers</h2><p class="small muted">Choose the driver on each job to keep the Drivers and Pay ledger.</p><div id="drvList">' +
    drivers().filter(function (d) { return d.active !== false; }).map(function (d, i) { return '<div class="cols drvrow"><label class="f"><span>Name</span><input data-dv="' + i + '" data-dk="name" value="' + esc(d.name) + '"></label><label class="f"><span>Phone</span><input data-dv="' + i + '" data-dk="phone" value="' + esc(d.phone || '') + '"></label><input type="hidden" data-dv="' + i + '" data-dk="id" value="' + esc(d.id) + '"></div>'; }).join('') +
    '</div><button class="btn quiet block" id="drvAdd">+ Add a driver</button><p class="small muted">To retire a driver, clear their name; past jobs keep it.</p>' +
    '<label class="switch-row"><span><b>Drivers are paid when the invoice is paid</b><br><span class="small muted">When a customer pays an invoice in full, each job\'s driver fee counts as paid to its driver on that date. No payment needs recording.</span></span><input type="checkbox" class="switch" id="autoDrvPay"' + (S.data.settings.autoDriverPay !== false ? ' checked' : '') + '></label></div>' +
    '<div class="card" data-cat="fin"><h2>' + icon('lock', 'gi-inline') + ' Closing months</h2><p class="small muted" style="margin-top:0">Months are closed and reopened one at a time on the Month-End screen, with a check of each month first.</p>' +
      '<p class="small">' + (closedList().length ? closedList().length + (closedList().length === 1 ? ' month closed' : ' months closed') + ', most recently ' + esc(ymName(closedList().slice().sort().pop())) + '.' : 'No months closed yet.') + '</p><button class="btn quiet block" data-go="monthend">Open Month-End ›</button></div>' +
    '<div class="card" data-cat="reports"><h2>Reports &amp; Notifications</h2><div id="mailStatus" class="small muted">Checking…</div>' +
    fld('er', 'Year-end pack goes to (1 January each year)', s.reportEmails) + fld('eb', 'Monthly backup goes here only if Google Drive is not connected', s.backupEmails) +
    '<p class="small muted" style="margin-top:-4px">Separate several addresses with commas. Monthly backups normally go to Google Drive: see Backups.</p>' +
    '<label class="switch-row"><span><b>Backup failure alerts</b><br><span class="small muted">Email the backup address if a scheduled backup fails.</span></span><input type="checkbox" class="switch" id="bkAl"' + (s.backupAlerts !== false ? ' checked' : '') + '></label>' +
    '<p class="small muted">Quarterly and annual report schedules are under Reports → Financial Reports. Each person chooses their own phone alerts under Notifications.</p>' +
    '<div class="btn-row" style="margin-top:4px"><button class="btn quiet" id="mTest">Send test email</button><button class="btn quiet" id="goRep">Report schedule ›</button></div></div>' +
    '<div class="set-save"><button class="btn gold block" id="saveS">Save changes</button></div>';
  qa('[data-cat]').forEach(function (c) { if (c.dataset.cat !== cat) c.style.display = 'none'; });
  $('title').textContent = (SET_CATS.find(function (c) { return c[0] === cat; }) || [0, 0, 'Business Settings'])[2];
  $('saveS').onclick = function () {
    var partners = qa('[data-pn]').map(function (el) { return { name: el.value, share: $('view').querySelector('[data-ps="' + el.dataset.pn + '"]').value }; });
    var payload = { businessName: $('bn').value, phone: $('bp').value, whatsapp: $('bw').value, email: $('be').value, address: $('ba').value, tagline: $('bt').value, bankName: $('kb').value,
      accountName: $('kn').value, accountNumber: $('ka').value, invoiceNote: $('kx').value, paymentDays: $('dd').value, defaultPrice: $('dp').value, quoteDays: $('dq').value, gbpRate: $('dg').value, monthlyTarget: $('dt').value, partners: partners,
      backupEmails: $('eb').value, reportEmails: $('er').value, accountHolder: $('ah').value,
      vehicles: vehicles().map(function (vh, i) { var o = { id: vh.id }; qa('[data-vh="' + i + '"]').forEach(function (el) { o[el.dataset.vk] = el.type === 'checkbox' ? el.checked : el.value; }); return o; }),
      autoDriverPay: $('autoDrvPay') ? $('autoDrvPay').checked : undefined,
      drivers: qa('.drvrow').map(function (row) { var o = {}; qa('[data-dk]', row).forEach(function (el) { o[el.dataset.dk] = el.value; }); return o; })
        .map(function (o) { if (o.name.trim()) { o.active = true; return o; } var old = drivers().find(function (d) { return d.id === o.id; }); return old ? Object.assign({}, old, { active: false }) : null; })
        .filter(Boolean).concat(drivers().filter(function (d) { return d.active === false; })),
      routeRates: qa('.rt-edit').map(function (cd) { var o = { route: (cd.querySelector('[data-rname]') || {}).value || cd.dataset.route }; qa('[data-rk]', cd).forEach(function (el) { o[el.dataset.rk] = el.value; }); return o; }),
      website: $('bweb').value, overdueReminderDays: $('kod').value, autoLink: $('autoLink') ? $('autoLink').checked : undefined, docShowLogo: $('docShowLogo').checked, docShowBank: $('docShowBank').checked, docShowTerms: $('docShowTerms').checked, backupAlerts: $('bkAl').checked,
      expenseCategories: uniq($('xcat').value.split(',').map(function (x) { return x.trim(); }).filter(Boolean).concat(uniq(S.data.expenses.map(function (e) { return e.category; })))) };
    if (String($('dn').value) !== String(S.data.nextInvoiceNo)) payload.nextInvoiceNo = $('dn').value;
    api('saveSettings', { settings: payload }, 'Saving…').then(function () { toast('Saved.'); render(); }).catch(function () {});
  };
  if (window.PREVIEW) $('mailStatus').textContent = 'Email is not available in this preview.';
  else api('emailStatus', {}).then(function (r) {
    $('mailStatus').innerHTML = r.configured ? '<span class="pos"><b>Email is set up</b></span>, sending from ' + esc(r.from) + '.' : '<span class="neg"><b>Email is not set up yet.</b></span> Add GMAIL_ADDRESS and GMAIL_APP_PASSWORD in Netlify (see the setup notes), then redeploy.';
  }).catch(function () {});
  $('mTest').onclick = function () { api('sendTestEmail', {}, 'Sending…').then(function (r) { toast('Test email sent to ' + r.to + '.'); }).catch(function () {}); };
  $('goRep').onclick = function () { go('yearend'); };
  qa('[data-go="monthend"]').forEach(function (b) { b.onclick = function () { go('monthend'); }; });
  $('setBack').onclick = function () { S.setCat = null; render(); };
  $('docPrev').onclick = function () { var li = liveInvoices().sort(function (a, b) { return b.no - a.no; })[0]; if (!li) return toast('No invoices yet to preview.', true); pdfSheet('Preview: ' + invNo(li), function () { return makePdf(li); }, clientOf(li)); };
  $('rtQ').oninput = function () { var q = this.value.toLowerCase(); qa('.rt-edit').forEach(function (c) { c.style.display = c.dataset.route.toLowerCase().indexOf(q) >= 0 ? '' : 'none'; }); };
  $('rtAdd').onclick = function () { $('rtCards').insertAdjacentHTML('afterbegin', routeCard('', true)); $('rtCards').querySelector('[data-rname]').focus(); };
  $('drvAdd').onclick = function () { var n = qa('.drvrow').length; $('drvList').insertAdjacentHTML('beforeend', '<div class="cols drvrow"><label class="f"><span>Name</span><input data-dv="' + n + '" data-dk="name"></label><label class="f"><span>Phone</span><input data-dv="' + n + '" data-dk="phone"></label><input type="hidden" data-dv="' + n + '" data-dk="id" value=""></div>'); qa('.drvrow')[n].querySelector('input').focus(); };

};

/* ---- users (owner) ---- */
function roleLabel(r) { return r === 'driver' ? 'Driver' : r === 'other' ? 'Other' : r === 'admin' ? 'Admin' : 'Partner'; }
function roleSelect(attrs, val) { return '<select ' + attrs + '>' + [['member', 'Partner'], ['admin', 'Admin'], ['driver', 'Driver'], ['other', 'Other']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === val ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>'; }
/* ==================== Team & Permissions (P1) ==================== */
function userStatus(u) { return !u.active ? ['Suspended', 'Cancelled'] : (!u.lastLogin || u.mustChange) ? ['Pending', 'Unpaid'] : ['Active', 'Paid']; }
function newCode() { var a = new Uint8Array(24); (window.crypto || window.msCrypto).getRandomValues(a); return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
VIEWS.users = function () {
  var us = S.data.users, inv = S.data.invites || [];
  var acts = function (u) { return (S.data.audit || []).filter(function (a) { return a.by === u.name; }).length; };
  var h = '<div class="cu-top" style="margin-bottom:8px"><span class="small muted">' + us.length + ' accounts · access is checked on the server for every action</span></div>' + us.map(function (u) {
    var me = u.role === 'owner', st = userStatus(u);
    return '<div class="card"><div class="cu-top"><div><b style="font-size:1.05rem">' + esc(u.name) + '</b><div class="small muted">@' + esc(u.username) + '</div></div><span class="pill ' + st[1] + '">' + st[0] + '</span></div>' +
      '<table style="margin-top:6px"><tbody><tr><td>Role</td><td class="n">' + (me ? 'Partner' : roleSelect('class="role-sel" data-role="' + u.id + '"' + (u.active ? '' : ' disabled'), u.role)) + '</td></tr>' +
      '<tr><td>Setup</td><td class="n">' + (u.mustChange ? 'Must choose own password' : u.lastLogin ? 'Complete' : 'Not signed in yet') + (u.passkeys ? ' · Face ID on ' + u.passkeys + ' device' + (u.passkeys === 1 ? '' : 's') : '') + '</td></tr>' +
      '<tr><td>Last sign-in</td><td class="n">' + (u.lastLogin ? nice(u.lastLogin.slice(0, 10)) : 'Never') + '</td></tr><tr><td>Signed-in devices</td><td class="n">' + (u.sessions || 0) + '</td></tr><tr><td>Recorded activity</td><td class="n">' + acts(u) + ' changes</td></tr></tbody></table>' +
      '<div class="btn-row">' + (me && !isOwner() ? '<span class="small muted">Only ' + esc(u.name) + ' can reset this password.</span>' : '<button class="btn quiet" data-reset="' + u.id + '">Reset password</button>') + (me ? '<span></span>' : '<button class="btn ' + (u.active ? 'danger' : 'quiet') + '" data-act="' + u.id + '" data-on="' + (u.active ? '0' : '1') + '">' + (u.active ? 'Suspend access' : 'Restore access') + '</button>') + '</div></div>'; }).join('');
  h += '<div class="card"><h2>Invite a Team Member</h2><p class="small muted" style="margin-top:0">Creates a secure link that works once and expires after 72 hours. They choose their own username and password; no password is shared.</p>' +
    '<label class="f"><span>Full name</span><input id="ivN" placeholder="e.g. Shawn Baptiste"></label><label class="f"><span>Role</span>' + roleSelect('id="ivR"', 'driver') + '</label>' +
    '<p class="small muted"><b>Partner:</b> full access to everything. <b>Admin:</b> everything except team access, partner shares, restoring a backup and importing. <b>Driver:</b> jobs, fuel, reminders and incidents, no prices or profit. <b>Other:</b> view only.</p><button class="btn gold block" id="ivGo">Create invitation link</button></div>' +
    (inv.length ? '<div class="card"><h2>Pending Invitations</h2><ul class="list">' + inv.map(function (x) { return '<li><div class="row-btn" style="cursor:default"><span class="t">' + esc(x.name) + '</span><span class="a"><span class="pill Unpaid">' + roleLabel(x.role) + '</span></span><span class="m">Expires ' + nice(x.expires.slice(0, 10)) + ' · by ' + esc(x.createdBy) + '</span><span><button class="btn link" data-ivx="' + x.id + '" style="color:var(--danger)">Cancel</button></span></div></li>'; }).join('') + '</ul></div>' : '') +
    '<details class="cf-x"><summary>' + icon('key', 'gi-x') + '<span><b>Add with a temporary password instead</b><br><span class="small muted">The older method, if a link cannot be sent</span></span></summary><div class="cf-body">' +
    '<div class="cols"><label class="f"><span>Name</span><input id="nn"></label><label class="f"><span>Username</span><input id="nu" autocapitalize="none"></label></div><label class="f"><span>Access</span>' + roleSelect('id="nr"', 'member') + '</label>' +
    '<label class="f"><span>Temporary password (10+ characters)</span><input id="np" autocomplete="new-password"></label><button class="btn quiet block" id="addU">Give access</button></div></details>';
  $('view').innerHTML = h;
  qa('[data-role]').forEach(function (sel) { var was = sel.value; sel.onchange = function () { var to = sel.value, u = us.find(function (x) { return x.id === sel.dataset.role; });
    if (!confirm('Change ' + u.name + ' to ' + roleLabel(to) + '? They will be signed out on every device to apply it.')) { sel.value = was; return; }
    api('setUserRole', { userId: u.id, role: to }, 'Saving…').then(function () { toast(u.name + ' is now ' + roleLabel(to) + '.'); render(); }).catch(function () { sel.value = was; }); }; });
  $('ivGo').onclick = function () {
    var name = $('ivN').value.trim(), role = $('ivR').value, code = newCode(); if (!name) return toast('Enter their name.', true);
    api('createInvite', { name: name, role: role, code: code }, 'Creating…').then(function () {
      var link = location.origin + '/#/invite/' + code, msg = 'Hi ' + name.split(' ')[0] + ', you have been invited to TIL Ops for ' + S.data.settings.businessName + '. Open this link to choose your username and password (it works once and expires in 72 hours):\n' + link;
      openSheet('Invitation ready', '<p>Send this link to <b>' + esc(name) + '</b>. It works once and expires in 72 hours.</p><textarea rows="5" readonly id="ivL">' + esc(link) + '</textarea>' +
        '<div class="btn-row"><button class="btn gold" id="ivWa">Send on WhatsApp</button><button class="btn quiet" id="ivCp">Copy link</button></div><button class="btn quiet block" id="ivMail" style="margin-top:8px">Send by email</button>');
      $('ivWa').onclick = function () { window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank'); };
      $('ivCp').onclick = function () { (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { toast('Link copied.'); }).catch(function () { $('ivL').select(); }); };
      $('ivMail').onclick = function () { location.href = 'mailto:?subject=' + encodeURIComponent('Your TIL Ops invitation') + '&body=' + encodeURIComponent(msg); };
      render();
    }).catch(function () {});
  };
  qa('[data-ivx]').forEach(function (b) { b.onclick = function () { if (confirm('Cancel this invitation?')) api('cancelInvite', { id: b.dataset.ivx }, 'Saving…').then(function () { render(); }).catch(function () {}); }; });
  $('addU').onclick = function () { api('addUser', { name: $('nn').value, username: $('nu').value, password: $('np').value, role: $('nr').value }, 'Saving…').then(function () { toast('Access given.'); render(); }).catch(function () {}); };
  qa('[data-act]').forEach(function (b) { b.onclick = function () { if (b.dataset.on === '0' && !confirm('Suspend access? They will be signed out on every device.')) return; api('setUserActive', { userId: b.dataset.act, active: b.dataset.on === '1' }, 'Saving…').then(function () { render(); }); }; });
  qa('[data-reset]').forEach(function (b) { b.onclick = function () { var p = prompt('New temporary password (at least 10 characters):'); if (!p) return; api('resetPassword', { userId: b.dataset.reset, password: p }, 'Saving…').then(function () { toast('Password reset. They will be asked to choose a new one.'); render(); }); }; });
};
/** The page an invited person opens: choose a username and password. */
function inviteScreen(code) {
  $('root').innerHTML = '<div class="auth"><img src="/logo.jpg" alt="Trans Island Logistics"><div class="brand">Trans Island <span>Logistics</span></div><div class="sub">Join TIL Ops</div><div class="lane"></div><div class="form" id="ivBody"><p class="sub">Checking your invitation…</p></div></div>';
  fetch('/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'inviteInfo', code: code }) }).then(function (r) { return r.json(); }).then(function (d) {
    if (!d.valid) { $('ivBody').innerHTML = '<div class="alert err">This invitation has expired or has already been used. Ask for a new link.</div><a class="btn quiet block" href="/">Go to sign in</a>'; return; }
    $('ivBody').innerHTML = '<p>Welcome, <b>' + esc(d.name) + '</b>. You are joining ' + esc(d.business) + ' as <b>' + roleLabel(d.role) + '</b>.</p><form id="ivF"><label class="f"><span>Choose a username</span><input id="ivU" autocapitalize="none" autocomplete="username" required></label>' +
      '<label class="f"><span>Choose a password (10+ characters)</span><input id="ivP" type="password" autocomplete="new-password" required minlength="10"></label><button class="btn gold block" type="submit">Create my account</button></form>';
    $('ivF').onsubmit = function (e) { e.preventDefault();
      fetch('/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'acceptInvite', code: code, username: $('ivU').value, password: $('ivP').value }) }).then(function (r) { return r.json(); }).then(function (res) {
        if (!res.ok) return toast(res.error || 'That did not work.', true);
        try { localStorage.setItem('til_token', res.token); } catch (x) {} location.replace('/#/dashboard'); location.reload(); }); };
  }).catch(function () { $('ivBody').innerHTML = '<div class="alert err">Could not reach the server. Check your connection.</div>'; });
}
/* ---- backups (owner) ---- */
VIEWS.backups = function () {
  $('view').innerHTML = '<div class="card"><h2>' + icon('archive', 'gi-inline') + ' Monthly backup to Google Drive</h2><div id="bkStatus" class="small muted">Checking…</div>' +
    '<p class="small">On the 1st of every month, a full copy for the month just ended is saved as <b>“' + esc(monthName(addMonths(today(), -1)) + ' Back Up') + '”</b> (a spreadsheet plus a restore copy) in the <b>TIL Ops Backups</b> folder.</p>' +
    '<label class="f"><span>Share the backups folder with</span><input id="dsh" value="' + esc(S.data.settings.driveShare || '') + '" placeholder="email@example.com"></label>' +
    '<div class="btn-row" style="margin-top:0"><button class="btn quiet" id="dshSave">Save</button><button class="btn gold" id="bkNow">Back up now</button></div>' +
    '<p class="small muted">Back up now saves “' + esc(monthName(today()) + ' Back Up') + '”. It is replaced by the full month on the 1st.</p></div>' +
    '<div class="card"><h2>Daily backups</h2><p class="muted">A copy of every record is saved automatically each day and kept for 180 days. Restoring replaces current records with that day\'s copy. Users and passwords are not affected.</p><div id="bl" class="muted">Loading…</div></div>';
  if (window.PREVIEW) $('bkStatus').textContent = 'Not available in this preview.';
  else api('backupStatus', {}).then(function (r) {
    $('bkStatus').innerHTML = r.drive ? '<span class="pos"><b>Google Drive is connected.</b></span>' : '<span class="neg"><b>Google Drive is not connected yet.</b></span> ' + (r.email ? 'Until it is, monthly backups are emailed.' : 'Follow the Google Drive setup steps, then redeploy.');
  }).catch(function () {});
  $('dshSave').onclick = function () { api('saveSettings', { settings: { driveShare: $('dsh').value } }, 'Saving…').then(function () { toast('Saved. They get access at the next backup.'); }).catch(function () {}); };
  $('bkNow').onclick = function () { api('sendBackupNow', {}, 'Backing up…').then(function (r) { toast('“' + r.label + '” saved to ' + r.where + '.'); }).catch(function () {}); };
  if (window.PREVIEW) return;
  api('listBackups', {}).then(function (res) {
    $('bl').innerHTML = res.backups.length ? '<ul class="list">' + res.backups.map(function (k) { return '<li><div class="row-btn" style="cursor:default"><span class="t">' + nice(k) + '</span><span>' + (isFull() ? '<button class="btn link" data-restore="' + k + '">Restore</button>' : '<span class="small muted">A partner restores</span>') + '</span></div></li>'; }).join('') + '</ul>'
      : 'No backups yet. The first one is made within 24 hours of setup.';
    qa('[data-restore]').forEach(function (b) { b.onclick = function () {
      var t = prompt('Type RESTORE to replace all current records with the copy from ' + nice(b.dataset.restore) + '.');
      if (t !== 'RESTORE') return;
      api('restoreBackup', { key: b.dataset.restore }, 'Restoring…').then(function () { toast('Backup restored.'); go('dashboard'); }); }; });
  }).catch(function () {});
};

/* ---- activity ---- */
/* Activity Log: who did what and when, with the details of each change */
var ACT_GROUPS = [['all', 'Everything'], ['cos', 'Chief of Staff'], ['inv', 'Invoices & payments'], ['exp', 'Expenses & fuel'], ['ops', 'Bookings & fleet'], ['ptn', 'Partners & drivers'], ['adm', 'Settings & team']];
function actGroup(x) {
  var a = x.action || '';
  if (x.kind === 'invoice' || x.kind === 'payment' || /invoice|payment of|quote|reminder for/i.test(a)) return 'inv';
  if (/partner|driver payment|transfer|start-up|capital/i.test(a)) return 'ptn';
  if (/expense|fuel|service|repair/i.test(a)) return 'exp';
  if (/booking|booked|job for|incident|reminder:|completed|truck/i.test(a)) return 'ops';
  return 'adm';
}
function actIcon(g, a) { return /payment of|Recorded payment/i.test(a) ? 'wallet' : /Cancelled|Deleted|Removed/i.test(a) ? 'alarm' : { inv: 'receipt', exp: 'fuel', ops: 'calendar', ptn: 'pie', adm: 'shield' }[g] || 'history'; }
S.actGroup = 'all'; S.actQ = ''; S.actShow = 60;
VIEWS.activity = function () {
  var all = S.data.audit || [], q = S.actQ.toLowerCase();
  var byNo = {}; S.data.invoices.forEach(function (i) { byNo['#' + pad3(i.no)] = i.id; byNo['#' + i.no] = i.id; });
  var list = all.filter(function (x) { return (S.actGroup === 'all' || (S.actGroup === 'cos' ? /\(via Chief of Staff\)/.test(x.by) : actGroup(x) === S.actGroup)) && (!q || (x.action + ' ' + (x.ref || '') + ' ' + x.by + ' ' + (x.details || []).join(' ')).toLowerCase().indexOf(q) >= 0); });
  var h = '<div class="card"><input type="search" id="actQ" placeholder="Search, e.g. #056, JCK, Raydon" value="' + esc(S.actQ) + '">' +
    '<div class="ins-chips tabs-row" style="margin-top:10px">' + ACT_GROUPS.map(function (g) { return '<button class="chip" data-ag="' + g[0] + '" aria-pressed="' + (S.actGroup === g[0]) + '">' + g[1] + '</button>'; }).join('') + '</div>' +
    '<p class="small muted" style="margin:8px 0 0">' + list.length + (list.length === 1 ? ' entry' : ' entries') + '. Tap an entry with a record to open it.</p></div>';
  var day = '';
  h += list.slice(0, S.actShow).map(function (x, k) {
    var d = isoOf(new Date(x.at)), head = '';
    if (d !== day) { day = d; head = '<h3 class="act-day">' + (d === today() ? 'Today' : d === addDays(today(), -1) ? 'Yesterday' : nice(d)) + '</h3>'; }
    var g = actGroup(x), link = x.id || byNo[x.ref] || '';
    var det = x.details || [];
    return head + '<div class="act ' + g + '"' + (link && (g === 'inv') ? ' data-actinv="' + link + '"' : '') + '><div class="act-ic">' + icon(actIcon(g, x.action), 'gi-inline') + '</div><div class="act-body">' +
      '<div class="act-t">' + esc(x.action) + (/\(via Chief of Staff\)/.test(x.by) ? ' <span class="pill cos">Chief of Staff</span>' : '') + '</div><div class="act-m">' + esc(x.by) + ' · ' + new Date(x.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + (x.ref && x.action.indexOf(x.ref) < 0 ? ' · ' + esc(x.ref) : '') + '</div>' +
      (det.length ? '<ul class="act-d">' + det.map(function (d0) { return '<li>' + esc(d0) + '</li>'; }).join('') + '</ul>' : '') + '</div>' + (link && g === 'inv' ? '<span class="chev">›</span>' : '') + '</div>';
  }).join('') + (list.length > S.actShow ? '<button class="btn quiet block" id="actMore">Show older entries</button>' : '') + (list.length ? '' : '<div class="card empty">Nothing matches.</div>');
  h += '<p class="small muted" style="margin:10px 4px">The latest 1,000 changes are kept. Entries made before this update show the action only; new ones also show what changed.</p>';
  $('view').innerHTML = h;
  $('actQ').oninput = function () { S.actQ = this.value; var pos = this.selectionStart; render(); var el = $('actQ'); el.focus(); el.setSelectionRange(pos, pos); };
  qa('[data-ag]').forEach(function (b) { b.onclick = function () { S.actGroup = b.dataset.ag; S.actShow = 60; render(); }; });
  qa('[data-actinv]').forEach(function (b) { b.onclick = function () { go('invoice', b.dataset.actinv); }; });
  if ($('actMore')) $('actMore').onclick = function () { S.actShow += 60; render(); };
};

/* ---- password ---- */
VIEWS.password = function () {
  $('view').innerHTML = '<div class="card"><label class="f"><span>Current password</span><input id="pc" type="password" autocomplete="current-password"></label>' +
    '<label class="f"><span>New password (at least 10 characters)</span><input id="pn" type="password" autocomplete="new-password"></label><button class="btn gold block" id="pgo">Change password</button></div>';
  $('pgo').onclick = function () { api('changePassword', { current: $('pc').value, password: $('pn').value }, 'Saving…').then(function () { toast('Password changed.'); go('more'); }).catch(function () {}); };
};

/* ==================== attachments ==================== */
function fmtSize(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
/** Files chosen on a form before the record exists; uploaded straight after it is saved. */
/** "Paid from invoice #052" line for an expense that an invoice's money covered. */
function fundedFrom(e) {
  if (!e || !e.id) return '';
  var F = Calc.expenseFunding(S.data, e.id); if (!F.from.length) return '';
  return '<div class="funded">' + icon('receipt', 'gi-inline') + '<span>Paid from ' + F.from.map(function (o) { return '<button class="btn link" data-fundinv="' + o.inv.id + '">' + invNo(o.inv) + '</button> (' + ec2(o.amount) + ')'; }).join(', ') + (F.total < e.amount - 0.005 ? '. ' + ec2(e.amount - F.total) + ' not covered by an invoice.' : '') + '</span></div>';
}
function bindFunded() { qa('[data-fundinv]').forEach(function (b) { b.onclick = function () { closeSheet(); go('invoice', b.dataset.fundinv); }; }); }
function pendingFiles(id) {
  var st = { files: [] };
  st.html = '<div class="pf" id="' + id + '"><div class="pf-list"></div><label class="rc-pick">' + icon('camera', 'gi-inline') + '<span>Attach photo or PDF</span><input type="file" accept="image/*,application/pdf" multiple hidden></label></div>';
  st.bind = function () {
    var box = $(id); if (!box) return;
    var draw = function () { box.querySelector('.pf-list').innerHTML = st.files.map(function (f, k) { return '<div class="rc-pick done">' + (f.thumb ? '<img src="' + f.thumb + '" alt="">' : icon('file', 'gi-inline')) + '<span>' + esc(f.file.name) + '</span><button type="button" class="btn link" data-pfrm="' + k + '" style="color:var(--danger)">Remove</button></div>'; }).join('');
      qa('[data-pfrm]', box).forEach(function (b) { b.onclick = function () { st.files.splice(+b.dataset.pfrm, 1); draw(); }; }); };
    box.querySelector('input').onchange = function () {
      Array.prototype.forEach.call(this.files, function (fl) {
        if (fl.size > 15 * 1048576) return toast(fl.name + ' is too large (15 MB maximum).', true);
        if (!/^image\/|^application\/pdf$/.test(fl.type)) return toast('Photos and PDFs only.', true);
        if (st.files.length >= 10) return toast('Up to 10 files per record.', true);
        var item = { file: fl }; st.files.push(item);
        if (/^image\//.test(fl.type)) shrinkImage(fl).then(function (d) { item.thumb = d; draw(); }).catch(draw);
      });
      this.value = ''; draw();
    };
  };
  st.upload = function (target) {
    if (!st.files.length || window.PREVIEW) return Promise.resolve(0);
    return st.files.reduce(function (p, it) { return p.then(function (n) {
      var img = /^image\//.test(it.file.type);
      if (!img && it.file.size > 8 * 1048576) { toast(it.file.name + ' is over 8 MB and was not attached.', true); return n; }
      return (img ? (it.thumb ? Promise.resolve(it.thumb) : shrinkImage(it.file)) : readAsDataUrl(it.file)).then(function (data) {
        return api('uploadFile', { target: target, file: { name: img ? it.file.name.replace(/\.[^.]+$/, '') + '.jpg' : it.file.name, type: img ? 'image/jpeg' : it.file.type, data: data } }, 'Attaching files…');
      }).then(function () { return n + 1; });
    }); }, Promise.resolve(0));
  };
  return st;
}
function attachmentsCard(title, list, editable) {
  list = list || [];
  return '<div class="card"><div class="card-head"><h2>' + esc(title) + '</h2><span class="kicker">' + list.length + '</span></div>' +
    (list.length ? '<ul class="list">' + list.map(function (a) {
      return '<li><div class="row-btn" style="cursor:default"><span class="t">' + icon(/^image/.test(a.type) ? 'camera' : 'file', 'gi-inline') + esc(a.name) + '</span><span class="a att-acts"><button class="btn link" data-viewfile="' + a.id + '">View</button>' +
        (editable ? ' <button class="btn link" data-delfile="' + a.id + '">Remove</button>' : '') + '</span><span class="m">' + fmtSize(a.size) + ' · added by ' + esc(a.by) + ' ' + nice(a.at.slice(0, 10)) + '</span></div></li>'; }).join('') + '</ul>'
      : '<p class="muted small">Delivery photos, signed dockets, receipts. Kept with this record.</p>') +
    (editable ? '<label class="btn quiet block" style="margin-top:8px">+ Add photo or PDF<input type="file" id="attIn" accept="image/*,application/pdf" style="display:none"></label>' : '') + '</div>';
}
function readAsDataUrl(blob) { return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.onerror = rej; fr.readAsDataURL(blob); }); }
function shrinkImage(file) {
  return new Promise(function (res) {
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () {
      var max = 1600, w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
      var cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
      res(cv.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = function () { URL.revokeObjectURL(url); readAsDataUrl(file).then(res); };
    img.src = url;
  });
}
function dataUrlToFile(dataUrl, name) {
  var parts = dataUrl.split(','), type = (parts[0].match(/data:([^;]+)/) || [])[1] || 'application/octet-stream';
  var bin = atob(parts[1]), bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], name, { type: type });
}
function bindAttachments(target, list) {
  if ($('attIn')) $('attIn').onchange = function () {
    var f = this.files[0]; if (!f) return;
    if (f.size > 8 * 1048576) { toast('That file is too large. Keep files under 8 MB.', true); return; }
    busy('Uploading…');
    (/^image\//.test(f.type) ? shrinkImage(f) : readAsDataUrl(f)).then(function (data) {
      var name = /^image\//.test(f.type) ? (f.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg' : f.name;
      return api('uploadFile', { target: target, file: { name: name, type: /^image\//.test(f.type) ? 'image/jpeg' : f.type, data: data } }, 'Uploading…');
    }).then(function () { toast('File added.'); if (!$('sheet-wrap').classList.contains('hidden')) closeSheet(); render(); }).catch(function () { busy(null); });
  };
  qa('[data-viewfile]').forEach(function (b) { b.onclick = function () {
    var meta = (list || []).find(function (a) { return a.id === b.dataset.viewfile; }) || { name: 'file' };
    api('getFile', { id: b.dataset.viewfile }, 'Opening…').then(function (res) {
      var d = res.file.data;
      if (/^data:image/.test(d)) {
        photoViewer(d, meta.name);
      } else shareFile(dataUrlToFile(d, meta.name), meta.name);
    }).catch(function () {});
  }; });
  qa('[data-delfile]').forEach(function (b) { b.onclick = function () {
    if (!confirm('Remove this file?')) return;
    api('deleteFile', { target: target, id: b.dataset.delfile }, 'Removing…').then(function () { toast('File removed.'); if (!$('sheet-wrap').classList.contains('hidden')) closeSheet(); render(); }).catch(function () {});
  }; });
}

/** Full-screen photo viewer: tap the photo to zoom in and out, Share or save it, close with the X. */
function photoViewer(src, name) {
  if (!src) return;
  var ov = document.createElement('div'); ov.className = 'pv'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Photo');
  ov.innerHTML = '<div class="pv-bar"><button class="pv-btn" id="pvClose" aria-label="Close">\u2715</button><button class="pv-btn" id="pvShare">' + icon('send', 'gi-inline') + ' Share or save</button></div><div class="pv-stage"><img src="' + src + '" alt="Photo"></div><div class="pv-hint">Tap to zoom</div>';
  document.body.appendChild(ov); document.body.classList.add('pv-open');
  var img = ov.querySelector('img'), stage = ov.querySelector('.pv-stage');
  var close = function () { ov.remove(); document.body.classList.remove('pv-open'); document.removeEventListener('keydown', onKey); };
  var onKey = function (e) { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  ov.querySelector('#pvClose').onclick = close;
  img.onclick = function (e) { e.stopPropagation(); var z = ov.classList.toggle('zoom'); if (z) { var r = img.getBoundingClientRect(); stage.scrollLeft = (img.scrollWidth - stage.clientWidth) * ((e.clientX - r.left) / r.width); stage.scrollTop = (img.scrollHeight - stage.clientHeight) * ((e.clientY - r.top) / r.height); } };
  ov.querySelector('#pvShare').onclick = function () { try { shareFile(dataUrlToFile(src, (name || 'photo') + (/\.(jpe?g|png)$/i.test(name || '') ? '' : '.jpg')), name || 'Photo'); } catch (e) { toast('Could not share this photo.', true); } };
}

/* ==================== quotes ==================== */
function quoteStatus(q) { if (q.status === 'Open' && q.validUntil < today()) return 'Expired'; return q.status; }
function quoteRow(q) {
  var st = quoteStatus(q), cls = { Open: 'Unpaid', Accepted: 'Paid', Declined: 'Cancelled', Expired: 'Overdue' }[st];
  return '<li><button class="row-btn" data-quote="' + q.id + '"><span class="t">' + esc(clientOf(q).name) + '</span><span class="a">' + ec2(quoteTotal(q)) + '</span><span class="m">' +
    quoteNo(q) + ' · ' + nice(q.issueDate) + ' · valid to ' + nice(q.validUntil) + '</span><span><span class="pill ' + cls + '">' + st + '</span></span></button></li>';
}
VIEWS.quote = function () {
  var q = S.data.quotes.find(function (x) { return x.id === S.param; });
  if (!q) { $('view').innerHTML = '<div class="card empty">Quote not found.</div>'; return; }
  var c = clientOf(q), st = quoteStatus(q), costs = q.lines.reduce(function (t, l) { return t + lineCosts(l); }, 0), total = quoteTotal(q);
  $('title').textContent = 'Quote ' + quoteNo(q);
  var h = '<div class="inv-hero"><div class="inv-top"><div class="no">' + quoteNo(q) + '</div><span class="pill ' + ({ Open: 'Unpaid', Accepted: 'Paid', Declined: 'Cancelled', Expired: 'Overdue' }[st]) + '">' + st + '</span></div>' +
    '<div class="client">' + esc(c.name) + '</div><div class="meta">Issued ' + nice(q.issueDate) + ' · Valid until ' + nice(q.validUntil) + '</div>' +
    '<div class="bal"><span class="meta">Quoted</span><span class="fig">' + ec2(total) + '</span></div></div>';
  if (q.status === 'Accepted') h += '<div class="alert">Accepted and turned into an invoice. <button class="btn link" id="toInv">Open the invoice ›</button></div>';
  if (q.status !== 'Accepted') h += '<div class="btn-row"><button class="btn gold" id="qSend">Send PDF</button><button class="btn" id="qConvert">Accepted: make invoice</button></div>';
  h += '<div class="card"><h2>Work quoted</h2><ul class="list lines">' + q.lines.map(function (l) {
    return '<li><div class="ln"><div><b>' + esc(l.title) + '</b><div class="small muted">' + esc([l.truck, l.route, l.load].filter(Boolean).join(' · ')) + '</div>' + (l.detail ? '<div class="small">' + esc(l.detail) + '</div>' : '') +
      (l.qty !== 1 ? '<div class="small muted">' + l.qty + ' × ' + ec2(l.price) + '</div>' : '') + '</div><div class="num"><b>' + ec2(lineAmount(l)) + '</b></div></div></li>'; }).join('') +
    '</ul><div class="ln total-ln"><b>Total</b><b class="num">' + ec2(total) + '</b></div>' +
    (costs ? '<p class="small muted" style="margin:10px 0 0">Estimated costs: ' + ec2(costs) + '. Expected net: <b>' + ec2(total - costs) + '</b>.</p>' : '') + '</div>';
  if (q.internalNotes) h += '<div class="card small"><b>Private notes:</b> ' + esc(q.internalNotes) + '</div>';
  h += attachmentsCard('Photos and documents', q.attachments, q.status !== 'Accepted');
  if (q.status !== 'Accepted') h += '<div class="stack"><button class="btn quiet block" id="qEdit">Edit quote</button>' +
    (q.status === 'Declined' ? '<button class="btn quiet block" id="qReopen">Reopen quote</button>' : '<button class="btn quiet block" id="qDecline">Customer declined</button>') +
    '<button class="btn danger block" id="qDel">Delete quote</button></div>';
  $('view').innerHTML = h;
  bindAttachments({ kind: 'quote', id: q.id }, q.attachments);
  if ($('toInv')) $('toInv').onclick = function () { go('invoice', q.invoiceId); };
  if ($('qSend')) $('qSend').onclick = function () { pdfSheet('Send ' + quoteNo(q), function () { return quotePdf(q); }, c, function () { api('markQuoteSent', { quoteId: q.id, via: 'Shared PDF' }).catch(function () {}); }); };
  if ($('qConvert')) $('qConvert').onclick = function () {
    openSheet('Make invoice from ' + quoteNo(q), '<p class="muted">Creates invoice #' + pad3(S.data.nextInvoiceNo) + ' with the same lines and prices. You can edit it afterwards.</p>' +
      '<label class="f"><span>Job date</span><input type="date" id="cvDate" value="' + today() + '"></label><button class="btn gold block" id="cvGo">Create invoice</button>');
    $('cvGo').onclick = function () { api('convertQuote', { quoteId: q.id, jobDate: $('cvDate').value }, 'Creating invoice…').then(function (res) { closeSheet(); toast('Invoice #' + pad3(res.result.no) + ' created.'); go('invoice', res.result.id); }).catch(function () {}); };
  };
  if ($('qEdit')) $('qEdit').onclick = function () { invoiceEditor(q, null, 'quote'); };
  if ($('qDecline')) $('qDecline').onclick = function () { api('setQuoteStatus', { quoteId: q.id, status: 'Declined' }, 'Saving…').then(render).catch(function () {}); };
  if ($('qReopen')) $('qReopen').onclick = function () { api('setQuoteStatus', { quoteId: q.id, status: 'Open' }, 'Saving…').then(render).catch(function () {}); };
  if ($('qDel')) $('qDel').onclick = function () { if (confirm('Delete this quote?')) api('deleteQuote', { quoteId: q.id }, 'Deleting…').then(function () { go('invoices'); }).catch(function () {}); };
};

/* ==================== truck reminders ==================== */
var REMINDER_TYPES = ['Insurance renewal', 'Driver licence', 'Vehicle licence / road tax', 'Inspection', 'Service', 'Tyres', 'Brakes', 'Other'];
function kmLeft(r) { if (!r.dueKm) return null; var o = odometerOf(r.truck); return o ? r.dueKm - o : null; }
function remindersDue(days) {
  var limit = addDays(today(), days);
  return (S.data.reminders || []).filter(function (r) { var k = kmLeft(r); return (r.due && r.due <= limit) || (k !== null && k <= 1000); })
    .sort(function (a, b) { return (a.due || '9999') < (b.due || '9999') ? -1 : 1; });
}
function reminderLine(r) {
  var parts = [];
  if (r.due) { var d = daysBetween(today(), r.due); parts.push(d < 0 ? '<span class="neg">' + (-d) + (d === -1 ? ' day' : ' days') + ' overdue</span>' : d === 0 ? '<span class="neg">due today</span>' : 'due in ' + d + (d === 1 ? ' day' : ' days')); }
  var k = kmLeft(r); if (k !== null) parts.push(k <= 0 ? '<span class="neg">' + F0.format(-k) + ' km over</span>' : F0.format(k) + ' km to go');
  else if (r.dueKm) parts.push('at ' + F0.format(r.dueKm) + ' km');
  return '<li><button class="row-btn" data-rem="' + r.id + '"><span class="t">' + esc(r.type) + '</span><span class="a small">' + (r.due ? nice(r.due) : F0.format(r.dueKm) + ' km') + '</span><span class="m">' + esc(r.truck) + (r.note ? ' · ' + esc(r.note) : '') + '</span><span class="m">' + parts.join(' · ') + '</span></button></li>';
}
function bindReminders() { qa('[data-rem]').forEach(function (b) { b.onclick = function () { reminderSheet(S.data.reminders.find(function (r) { return r.id === b.dataset.rem; })); }; }); }
function reminderSheet(r) {
  var drv = isDriver(), odo = odometerOf(r.truck);
  openSheet(r.type, '<p><b>' + esc(r.truck) + '</b>' + (r.due ? ' · due ' + nice(r.due) : '') + (r.dueKm ? ' · due at ' + F0.format(r.dueKm) + ' km' : '') +
    (r.repeatMonths ? ' · every ' + r.repeatMonths + ' months' : '') + (r.everyKm ? ' · every ' + F0.format(r.everyKm) + ' km' : '') + '</p>' +
    (odo ? '<p class="small muted">Latest odometer reading: ' + F0.format(odo) + ' km</p>' : '') + (r.note ? '<p class="muted">' + esc(r.note) + '</p>' : '') +
    (drv ? '<p class="small muted">Tell the office when this has been done.</p>' :
    '<div class="card"><h2>Mark as done</h2><div class="cols"><label class="f"><span>Date done</span><input type="date" id="rdD" value="' + today() + '"></label>' +
    '<label class="f"><span>Cost (EC$, optional)</span><input id="rdC" inputmode="decimal"></label></div><div class="cols"><label class="f"><span>Paid by</span><select id="rdM">' + opts(METHODS, 'Cash') + '</select></label>' +
    '<label class="f"><span>Odometer now (km)</span><input id="rdO" inputmode="numeric" placeholder="' + (odo ? F0.format(odo) : '') + '"></label></div>' +
    '<p class="small muted">A cost is added to Expenses automatically.' + (r.repeatMonths || r.everyKm ? ' The next due point moves forward' + (r.repeatMonths ? ' ' + r.repeatMonths + ' months' : '') + (r.repeatMonths && r.everyKm ? ' and' : '') + (r.everyKm ? ' ' + F0.format(r.everyKm) + ' km' : '') + '.' : ' The reminder is then closed.') + '</p>' +
    '<button class="btn gold block" id="rdGo">Mark done</button></div>') +
    (r.history && r.history.length ? '<div class="card"><h2>History</h2><table><tbody>' + r.history.map(function (h) { return '<tr><td>Done ' + nice(h.done) + ' <span class="muted small">(due ' + nice(h.due) + ', ' + esc(h.by) + ')</span></td><td class="n">' + (h.cost ? ec2(h.cost) : '') + '</td></tr>'; }).join('') + '</tbody></table></div>' : '') +
    (drv ? '' : '<div class="stack"><button class="btn quiet block" id="rdEdit">Edit reminder</button><button class="btn danger block" id="rdDel">Delete reminder</button></div>'));
  if (drv) return;
  $('rdGo').onclick = function () { api('completeReminder', { id: r.id, doneDate: $('rdD').value, cost: $('rdC').value, method: $('rdM').value, odometer: $('rdO').value }, 'Saving…').then(function () { closeSheet(); toast('Marked done.'); render(); }).catch(function () {}); };
  $('rdEdit').onclick = function () { reminderEditor(r); };
  $('rdDel').onclick = function () { if (confirm('Delete this reminder?')) api('deleteReminder', { id: r.id }, 'Deleting…').then(function () { closeSheet(); render(); }).catch(function () {}); };
}
function reminderEditor(r) {
  r = r || { truck: 'DAF Truck 1', type: 'Insurance renewal', repeatMonths: 6, due: addDays(today(), 30) };
  openSheet(r.id ? 'Edit reminder' : 'New reminder',
    '<div class="cols"><label class="f"><span>Truck</span><select id="reT">' + truckOptsCompat(['Both trucks'], r.truck) + '</select></label>' +
    '<label class="f"><span>What</span><select id="reY">' + opts(REMINDER_TYPES, r.type) + '</select></label></div>' +
    '<div class="cols"><label class="f"><span>Due date</span><input type="date" id="reD" value="' + v(r.due) + '"></label>' +
    '<label class="f"><span>Repeats every</span><select id="reR">' + [[0, 'Does not repeat'], [3, '3 months'], [6, '6 months'], [12, '12 months'], [24, '24 months']].map(function (o) { return '<option value="' + o[0] + '"' + (Number(r.repeatMonths) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label></div>' +
    '<div class="cols"><label class="f"><span>Or due at (km)</span><input id="reK" inputmode="numeric" value="' + v(r.dueKm) + '" placeholder="e.g. 250000"></label>' +
    '<label class="f"><span>Repeats every (km)</span><input id="reE" inputmode="numeric" value="' + v(r.everyKm) + '" placeholder="e.g. 15000"></label></div>' +
    '<label class="f"><span>Note</span><input id="reN" value="' + v(r.note) + '" placeholder="Policy number, licence holder, garage…"></label>' +
    '<label class="f"><span>Expected cost (EC$, optional, used in the cash-flow forecast)</span><input id="reC" inputmode="decimal" value="' + v(r.expectedCost) + '"></label>' +
    '<p class="small muted">Shows on Home and in phone alerts before the date (timing set under Maintenance & Compliance), or as the mileage approaches, using odometer readings from the fuel log.</p>', 'Save');
  $('sheetGo').onclick = function () { api('saveReminder', { reminder: { id: r.id, truck: $('reT').value, type: $('reY').value, due: $('reD').value, repeatMonths: $('reR').value, dueKm: $('reK').value, everyKm: $('reE').value, note: $('reN').value, expectedCost: $('reC').value } }, 'Saving…')
    .then(function () { closeSheet(); toast('Reminder saved.'); render(); }).catch(function () {}); };
}
VIEWS.reminders = function () {
  var t = today(), all = (S.data.reminders || []).slice(), set = S.data.settings, ad = (set.alertDays && set.alertDays.length ? set.alertDays : [30, 14, 7]);
  var stat = function (r) {
    var d = r.due ? daysBetween(t, r.due) : null, odo = odometerOf(r.truck), km = r.dueKm && odo ? r.dueKm - odo : null;
    var over = (d != null && d < 0) || (km != null && km < 0), urgent = (d != null && d <= 7) || (km != null && km <= 300), soon = (d != null && d <= ad[0]) || (km != null && km <= 1500);
    return { d: d, km: km, odo: odo, label: over ? 'Overdue' : urgent ? 'Urgent' : soon ? 'Due soon' : 'Scheduled', cls: over ? 'Overdue' : urgent ? 'Overdue' : soon ? 'Unpaid' : 'Paid' };
  };
  var dated = all.filter(function (r) { return r.due; }).sort(function (a, b) { return a.due < b.due ? -1 : 1; }), mileage = all.filter(function (r) { return r.dueKm && !r.due; }).sort(function (a, b) { return (stat(a).km || 0) - (stat(b).km || 0); });
  var card = function (r) { var x = stat(r), iv = r.everyKm || 0, pc = iv && x.km != null ? Math.max(0, Math.min(1, 1 - x.km / iv)) : null;
    return '<button class="card mc-card" data-rem="' + r.id + '"><div class="cu-top"><b>' + esc(r.type) + '</b><span class="pill ' + x.cls + '">' + x.label + '</span></div><span class="small muted">' + esc(truckName(r.truck)) + (r.note ? ' · ' + esc(r.note) : '') + '</span>' +
      (r.due ? '<span>' + (x.d < 0 ? '<b class="neg">' + Math.abs(x.d) + ' days overdue</b>' : '<b>' + x.d + ' days remaining</b>') + ' · ' + nice(r.due) + (r.repeatMonths ? ' · every ' + r.repeatMonths + ' months' : '') + '</span>' : '') +
      (r.dueKm ? '<span>' + (x.km == null ? 'Due at ' + F0.format(r.dueKm) + ' km (no odometer reading yet)' : (x.km < 0 ? '<b class="neg">' + F0.format(-x.km) + ' km overdue</b>' : '<b>' + F0.format(x.km) + ' km remaining</b>') + ' · due at ' + F0.format(r.dueKm) + ' km' + (iv ? ' · every ' + F0.format(iv) + ' km' : '')) + '</span>' : '') +
      (pc != null ? '<div class="meter" style="margin-top:6px"><span style="width:' + (pc * 100) + '%;background:' + (pc > .9 ? 'var(--danger)' : 'var(--gold)') + '"></span></div><span class="small muted">' + Math.round(pc * 100) + '% of the service interval used</span>' : '') +
      (r.expectedCost ? '<span class="small muted">Expected cost ' + ec(r.expectedCost) + '</span>' : '') + '</button>'; };
  var h = (isDriver() ? '' : '<div class="toolbar"><button class="btn gold" id="addRem">+ Add reminder</button></div>') +
    '<div class="mc-key small muted"><span class="pill Paid">Scheduled</span><span class="pill Unpaid">Due soon</span><span class="pill Overdue">Urgent</span><span class="pill Overdue">Overdue</span> Overdue items stay here until marked done.</div>' +
    '<h3 class="rep-h">Renewals and inspections by date</h3>' + (dated.length ? dated.map(card).join('') : '<div class="card empty">No date-based items. Add insurance, vehicle licence and inspection dates.</div>') +
    '<h3 class="rep-h">Servicing by mileage</h3>' + (mileage.length ? mileage.map(card).join('') : '<div class="card empty">No mileage-based services. Add each truck\'s own service interval (from the manufacturer or your mechanic), and the countdown uses odometer readings from the fuel log.</div>') +
    (isAdmin() ? '<div class="card"><h2>Advance alerts</h2><p class="small muted" style="margin-top:0">Phone alerts are sent this many days before each date, plus 3 days, 1 day, on the day and weekly while overdue.</p><div class="ad-row">' +
      [60, 30, 14, 7].map(function (n) { return '<label class="check"><input type="checkbox" data-ad="' + n + '"' + (ad.indexOf(n) >= 0 ? ' checked' : '') + '> ' + n + ' days</label>'; }).join('') + '</div><button class="btn quiet block" id="adSave">Save alert timing</button></div>' : '') +
    '<p class="small muted">Intervals are whatever you enter for each truck; the app does not assume regulatory or manufacturer requirements.</p>';
  $('view').innerHTML = h;
  if ($('addRem')) $('addRem').onclick = function () { reminderEditor(); };
  if ($('adSave')) $('adSave').onclick = function () { var v2 = qa('[data-ad]').filter(function (c) { return c.checked; }).map(function (c) { return +c.dataset.ad; }); if (!v2.length) return toast('Choose at least one.', true);
    api('saveSettings', { settings: { alertDays: v2 } }, 'Saving…').then(function () { toast('Alert timing saved.'); }).catch(function () {}); };
  bindReminders();
};

/* ==================== reports ==================== */
function groupMenu(groups) {
  return groups.filter(function (g) { return g.items.length; }).map(function (g) {
    return '<section class="mgroup"><div class="mg-head"><h2>' + g.title + '</h2>' + (g.sub ? '<p>' + g.sub + '</p>' : '') + '</div><ul class="list">' +
      g.items.map(function (i) { return '<li><button class="row-btn" data-go="' + i[0] + '">' + tileIcon(i[1]) + '<span><span class="t">' + i[2] + '</span>' + (i[3] ? '<br><span class="m">' + i[3] + '</span>' : '') + '</span><span class="chev">›</span></button></li>'; }).join('') +
      '</ul></section>';
  }).join('');
}
function bindGo() { qa('[data-go]').forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; }); }
VIEWS.reports = function () {
  $('view').innerHTML = groupMenu([
    { title: 'Financial Performance', sub: 'Understand revenue, profitability and cash flow', items: [
      ['monthly', 'calendar', 'Financial Overview', 'Revenue, costs, operating profit and monthly trends'],
      ['opcosts', 'wallet', 'Operating Costs', 'Every cost broken down by type, truck, month and who paid'],
      ['yearend', 'book', 'Financial Reports', 'Annual report as a PDF, emailed every January'],
      ['cashflow', 'trend', 'Cash Flow Forecast', 'Expected receipts, payments and upcoming shortfalls']] },
    { title: 'Operations & Profitability', sub: 'Where the business makes and loses money', items: [
      ['routes', 'route', 'Route Performance', 'Revenue, costs and contribution by route'],
      ['loads', 'package', 'Load Performance', 'Profitability by material and load type'],
      ['trucks', 'truck', 'Fleet Performance', 'Truck earnings, operating costs and efficiency'],
      ['custreport', 'users', 'Customer Performance', 'Revenue, profitability and payment behaviour']] },
    { title: 'Ownership & Records', sub: 'Partner interests and financial records', items: [
      ['capital', 'pie', 'Partner Capital & Distributions', 'Contributions, ownership shares and partner transactions'],
      ['log', 'receipt', 'Transaction Ledger', 'Search, filter and export all income and expenses']] },
    { title: 'Insights', sub: 'Decision-ready observations from your records', items: [
      ['insights', 'trend', 'Insights', 'Payback, pricing, customers, fleet and trends']] }
  ]);
  bindGo();
};
VIEWS.reportsOld = function () {
  var items = [['cashflow', 'trend', 'Cash flow', 'Money expected in and out over the coming weeks'], ['yearend', 'book', 'Year-end pack', 'Full-year accounts summary as a PDF'], ['monthly', 'calendar', 'Monthly performance', 'Every month: income, costs, profit, change'], ['routes', 'route', 'Route performance', 'Which routes make the most money'],
    ['loads', 'package', 'Load performance', 'Which materials bring in the most money and profit'],
    ['custreport', 'users', 'Customer performance', 'Profit, prices and how fast each customer pays'], ['trucks', 'truck', 'Trucks', 'Each truck\'s earnings and costs, plus reminders'],
    ['capital', 'pie', 'Partner capital and split', 'Contributions, profit share and payouts'], ['log', 'receipt', 'All transactions', 'Every job and expense, searchable']];
  $('view').innerHTML = '<div class="card flush menu"><ul class="list">' + items.map(function (i) {
    return '<li><button class="row-btn" data-go="' + i[0] + '">' + tileIcon(i[1]) + '<span><span class="t">' + i[2] + '</span><br><span class="m">' + i[3] + '</span></span><span class="chev">›</span></button></li>'; }).join('') + '</ul></div>';
  qa('[data-go]').forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; });
};

/* ---- monthly ---- */
S.year = null;
function yearsWithData() {
  var f = facts(), ys = uniq(f.jobs.map(function (j) { return j.date.slice(0, 4); }).concat(f.expenses.map(function (e) { return e.date.slice(0, 4); }))).sort();
  return ys.length ? ys : [today().slice(0, 4)];
}
function monthStats(f, y, m) {
  var from = y + '-' + String(m + 1).padStart(2, '0') + '-01', to = isoOf(new Date(+y, m + 1, 0));
  var x = summarise(f, from, to); x.from = from; x.to = to; x.m = m; return x;
}
/* ==================== shared report components ==================== */
/** Horizontally swipeable companion views with arrow buttons (charts beside tables). */
function swipe(id, panes) {
  return '<div class="swp card" id="' + id + '"><div class="swp-head"><h2 class="swp-title" style="margin:0">' + panes[0][0] + '</h2><span class="swp-nav"><button class="arr" data-swp="' + id + '" data-d="-1" aria-label="Previous view">‹</button>' +
    '<span class="swp-dots">' + panes.map(function (p, i) { return '<i' + (i ? '' : ' class="on"') + '></i>'; }).join('') + '</span><button class="arr" data-swp="' + id + '" data-d="1" aria-label="Next view">›</button></span></div>' +
    '<div class="swp-track">' + panes.map(function (p) { return '<div class="swp-pane" data-title="' + esc(p[0]) + '">' + p[1] + '</div>'; }).join('') + '</div></div>';
}
function bindSwipe(id) {
  var el = $(id); if (!el) return;
  var tr = el.querySelector('.swp-track'), panes = qa('.swp-pane', el), dots = qa('.swp-dots i', el);
  var idx = function () { return Math.max(0, Math.min(panes.length - 1, Math.round(tr.scrollLeft / Math.max(1, tr.clientWidth)))); };
  var upd = function () { var i = idx(); dots.forEach(function (d, k) { d.classList.toggle('on', k === i); }); el.querySelector('.swp-title').textContent = panes[i].dataset.title;
    qa('[data-swp]', el).forEach(function (b) { b.disabled = +b.dataset.d < 0 ? i === 0 : i === panes.length - 1; }); };
  tr.addEventListener('scroll', function () { clearTimeout(tr._t); tr._t = setTimeout(upd, 60); });
  qa('[data-swp]', el).forEach(function (b) { b.onclick = function () { tr.scrollTo({ left: (idx() + (+b.dataset.d)) * tr.clientWidth, behavior: document.body.classList.contains('reduce-motion') ? 'auto' : 'smooth' }); }; });
  upd();
}
/** "Show all" toggles for long lists and tables. */
function moreBtn(target, total, shown, noun) { return total > shown ? '<button class="btn link more-btn" data-more="' + target + '" data-label="Show all ' + total + ' ' + noun + ' ▾" data-less="Show fewer ▴">Show all ' + total + ' ' + noun + ' ▾</button>' : ''; }
function bindMore() { qa('[data-more]').forEach(function (b) { b.onclick = function () { var o = $(b.dataset.more).classList.toggle('open'); b.textContent = o ? b.dataset.less : b.dataset.label; }; }); }
/** A list of the records behind any figure, each opening its source. */
function drill(title, jobs, exps, note) {
  var rows = (jobs || []).slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).map(function (j) {
    return '<li><button class="row-btn" data-dinv="' + j.inv.id + '"><span class="t">' + esc(j.client) + '</span><span class="a">' + ec2(j.amount) + '</span><span class="m">' + nice(j.date) + ' · ' + esc(j.route || j.title || '') + ' · ' + invNo(j.inv) + '</span><span class="m">Job costs ' + ec2(j.cost) + '</span></button></li>'; })
    .concat((exps || []).slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).map(function (e) {
      return '<li><button class="row-btn" data-dexp="' + e.id + '"><span class="t">' + esc(e.category) + '</span><span class="a">' + ec2(e.amount) + '</span><span class="m">' + nice(e.date) + ' · ' + esc(e.description || '') + (e.truck ? ' · ' + esc(e.truck) : '') + '</span><span></span></button></li>'; }));
  openSheet(title, (note ? '<p class="small muted">' + note + '</p>' : '') + (rows.length ? '<ul class="list">' + rows.join('') + '</ul>' : '<p class="muted">No records.</p>'));
  qa('[data-dinv]').forEach(function (b) { b.onclick = function () { closeSheet(); go('invoice', b.dataset.dinv); }; });
  qa('[data-dexp]').forEach(function (b) { b.onclick = function () { var e = S.data.expenses.find(function (x) { return x.id === b.dataset.dexp; }); closeSheet(); if (e) expenseEditor(e); }; });
}
function shiftYear(d, n) { return d ? (+d.slice(0, 4) + n) + d.slice(4) : d; }
S.cmp = 'prev';
function cmpRange(p) { var r = periodRange(p); if (S.cmp === 'lastyear') return r.from ? { from: shiftYear(r.from, -1), to: shiftYear(r.to, -1) } : null; return previousRange(p); }
function cmpLabel(p) { if (S.cmp === 'lastyear') { var r = periodRange(p); return r.from ? 'same period ' + (+r.from.slice(0, 4) - 1) : ''; } return prevLabel(p); }
function cmpControl() { return '<div class="cmp-row"><span class="small muted">Compare with</span><div class="seg mini">' + [['prev', 'Previous period'], ['lastyear', 'Same period last year']].map(function (o) { return '<button data-cmp="' + o[0] + '" aria-pressed="' + (S.cmp === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div></div>'; }
function bindCmp() { qa('[data-cmp]').forEach(function (b) { b.onclick = function () { S.cmp = b.dataset.cmp; render(); }; }); }
function chg(c, p, opt) {
  opt = opt || {}; if (p == null || !isFinite(c) || !isFinite(p)) return '';
  var d = c - p; if (Math.abs(d) < 0.005) return '<span class="chg-pill flat">No change</span>';
  var good = opt.invert ? d < 0 : d > 0, txt = opt.pts ? (d > 0 ? '+' : '−') + Math.abs(d * 100).toFixed(1) + ' pts' : opt.count ? (d > 0 ? '+' : '−') + Math.abs(d) : (p ? (d > 0 ? '+' : '−') + Math.abs(Math.round(d / Math.abs(p) * 100)) + '%' : (d > 0 ? '+' : '−') + ec(Math.abs(d)));
  return '<span class="chg-pill ' + (good ? 'up' : 'down') + '">' + txt + '</span>';
}
/** Report periods by grain: each month of a year, each quarter, each year, or every month. */
function grainBuckets(f, grain, y) {
  var out = [], t = today(), add = function (label, full, from, to) { var x = summarise(f, from, to); x.label = label; x.full = full; x.from = from; x.to = to; out.push(x); };
  if (grain === 'month') for (var m = 0; m < 12; m++) { var a = y + '-' + String(m + 1).padStart(2, '0') + '-01'; if (a > t) break; add(MON[m], MONTH[m] + ' ' + y, a, isoOf(new Date(+y, m + 1, 0))); }
  else if (grain === 'quarter') for (var q = 0; q < 4; q++) { var qa0 = y + '-' + String(q * 3 + 1).padStart(2, '0') + '-01'; if (qa0 > t) break; add('Q' + (q + 1), 'Q' + (q + 1) + ' ' + y, qa0, isoOf(new Date(+y, q * 3 + 3, 0))); }
  else if (grain === 'year') yearsWithData().forEach(function (yy) { add(yy, yy, yy + '-01-01', yy + '-12-31'); });
  else { var first = (f.jobs.map(function (j) { return j.date; }).concat(f.expenses.map(function (e) { return e.date; })).sort()[0] || t).slice(0, 7);
    for (var d = first + '-01'; d <= t; d = addMonths(d, 1)) { var dd = parseIso(d); add(MON[dd.getMonth()] + ' ' + String(dd.getFullYear()).slice(2), MONTH[dd.getMonth()] + ' ' + dd.getFullYear(), d, isoOf(new Date(dd.getFullYear(), dd.getMonth() + 1, 0))); } }
  while (out.length > 1 && !out[out.length - 1].income && !out[out.length - 1].costs && out[out.length - 1].from > t.slice(0, 8) + '01') out.pop();
  return out;
}

/* ==================== Financial Overview (C1 to C5) ==================== */
S.foGrain = 'month'; S.ftGrain = 'month'; S.ftShow = { rev: true, cost: true, prof: true }; S.ftPrevYear = false;
VIEWS.monthly = function () {
  var f = facts(), r = periodRange(S.period), pr = cmpRange(S.period);
  var cur = summarise(f, r.from, r.to), prev = pr ? summarise(f, pr.from, pr.to) : null, t = today();
  var open = !r.to || r.to >= t, noDriver = cur.jobs.filter(function (j) { return !(Number(j.costs.driver) > 0); }).length;
  var years = yearsWithData(); if (!S.year || years.indexOf(S.year) < 0) S.year = years[years.length - 1];
  var card = function (label, val, sub, c, cls) { return '<div class="mcard"><span class="ml">' + label + '</span><b class="' + (cls || '') + '">' + val + '</b><span class="ms">' + sub + '</span>' + (c || '') + '</div>'; };
  var h = '<div class="card fo"><div class="fo-head"><div><h2 style="margin:0">Financial Overview</h2><p class="muted" style="margin:2px 0 0">Revenue, costs and profitability</p></div>' + icon('trend', 'gi-head') + '</div>' +
    periodControl(render) + '<div class="fo-sub"><b>' + esc(periodLabel(S.period)) + '</b><span class="muted">EC$ · XCD</span></div>' + cmpControl() +
    '<div class="mgrid">' +
      card('Revenue', ec(cur.income), 'Total recorded income', chg(cur.income, prev && prev.income)) +
      '<button class="mcard" id="foCosts">' + '<span class="ml">Recorded costs ›</span><b>' + ec(cur.costs) + '</b><span class="ms">Job costs ' + ec(cur.jobCosts) + ' + running ' + ec(cur.overheads) + '</span>' + chg(cur.costs, prev && prev.costs, { invert: true }) + '</button>' +
      card('Operating profit', ec(cur.net), noDriver ? noDriver + (noDriver === 1 ? ' job has' : ' jobs have') + ' no driver fee recorded' : 'Revenue less all recorded costs', chg(cur.net, prev && prev.net), cur.net < 0 ? 'neg' : '') +
      (function () { var cs = collectedSplit(cur), ps = prev ? collectedSplit(prev) : null; return card('Collected profit', ec(cs.collected), cs.held > 0.5 ? ec(cs.held) + ' awaiting payment on ' + cs.invoices + (cs.invoices === 1 ? ' invoice' : ' invoices') : 'Every invoice in the period is paid', chg(cs.collected, ps && ps.collected), cs.collected < 0 ? 'neg' : ''); })() +
      card('Profit margin', isNaN(cur.margin) ? '–' : pct(cur.margin), 'Operating profit ÷ revenue', prev && !isNaN(prev.margin) && !isNaN(cur.margin) ? chg(cur.margin, prev.margin, { pts: true }) : '') +
      card('Cash received', ec(cur.received), 'Actual collections in the period', chg(cur.received, prev && prev.received)) +
      card('Completed trips', String(cur.trips), 'Recorded jobs', prev ? chg(cur.trips, prev.trips, { count: true }) : '') +
    '</div><p class="small muted" style="margin:10px 0 0">' + (prev ? 'Changes compare with ' + esc(cmpLabel(S.period).toLowerCase()) + '. ' : '') + (open ? '<b>Provisional:</b> this period is still open, so figures will change. ' : '') +
      'Operating profit is before depreciation, finance costs and tax, none of which are recorded in the app.</p></div>';

  // C2: Financial Trends (one interactive chart)
  h += '<div class="card"><div class="card-head"><div><h2 style="margin:0">Financial Trends</h2><p class="small muted" style="margin:2px 0 0">Revenue, costs and profit over time. Tap a point to see that month\'s records.</p></div>' + icon('trend', 'gi-head') + '</div>' +
    '<div class="ft-legend">' + [['rev', 'Revenue', cur.income, 'var(--navy-3)'], ['cost', 'Costs', cur.costs, 'var(--ocean)'], ['prof', 'Profit', cur.net, 'var(--gold)']].map(function (m) {
      return '<button class="ft-key' + (S.ftShow[m[0]] ? ' on' : '') + '" data-ft="' + m[0] + '" aria-pressed="' + !!S.ftShow[m[0]] + '" style="--k:' + m[3] + '"><span>' + m[1] + '</span><b>' + ec(m[2]) + '</b></button>'; }).join('') + '</div>' +
    '<div class="ft-ctrl"><div class="seg mini">' + [['month', 'Monthly'], ['quarter', 'Quarterly'], ['year', 'Yearly']].map(function (g) { return '<button data-ftg="' + g[0] + '" aria-pressed="' + (S.ftGrain === g[0]) + '">' + g[1] + '</button>'; }).join('') + '</div>' +
    (S.ftGrain === 'month' ? '<label class="check" style="margin:0"><input type="checkbox" id="ftPY"' + (S.ftPrevYear ? ' checked' : '') + '> Previous year</label>' : '') + '</div>' +
    '<div class="chart-box tall"><canvas id="cFT" role="img" aria-label="Financial trends chart"></canvas></div></div>';

  // Month by month: grain Month / Quarter / Year / All, collapsible list and table
  var g = S.foGrain, bs = grainBuckets(f, g, S.year), withData = bs.filter(function (x) { return x.income || x.costs; });
  var best = withData.slice().sort(function (a, b) { return b.net - a.net; })[0];
  var gname = { month: 'Month by Month', quarter: 'Quarter by Quarter', year: 'Year by Year', all: 'Every Month' }[g];
  h += '<div class="card"><div class="card-head"><h2 style="margin:0">' + gname + '</h2>' + (best ? '<span class="kicker">Best: ' + esc(best.full) + '</span>' : '') + '</div>' +
    '<div class="seg" style="margin:8px 0">' + [['month', 'Month'], ['quarter', 'Quarter'], ['year', 'Year'], ['all', 'All']].map(function (o) { return '<button data-fog="' + o[0] + '" aria-pressed="' + (g === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>' +
    (g === 'month' || g === 'quarter' ? '<div class="period-nav" style="margin:0 0 8px"><button id="yPrev"' + (years.indexOf(S.year) <= 0 ? ' disabled' : '') + '>‹</button><span class="label">' + S.year + '</span><button id="yNext"' + (years.indexOf(S.year) >= years.length - 1 ? ' disabled' : '') + '>›</button></div>' : '') +
    (withData.length ? '<div class="chart-box tall"><canvas id="cMonths"></canvas></div>' : '<p class="muted">No activity in this range.</p>') + '</div>';
  if (withData.length) {
    var listRows = withData.slice().reverse();
    h += '<div class="card flush"><ul class="list clip" id="foList">' + listRows.map(function (x, k) {
      var pi = bs.indexOf(x) - 1, pv = pi >= 0 ? bs[pi] : null, d = pv && (pv.income || pv.costs) ? x.net - pv.net : null;
      return '<li class="' + (k >= 3 ? 'xrow' : '') + '"><button class="row-btn" data-bucket="' + x.from + '|' + x.to + '|' + g + '"><span class="t">' + esc(x.full) + '</span><span class="a ' + (x.net < 0 ? 'neg' : '') + '">' + ec(x.net) + '</span>' +
        '<span class="m">' + x.trips + (x.trips === 1 ? ' trip' : ' trips') + ' · revenue ' + ec(x.income) + ' · costs ' + ec(x.costs) + '</span><span class="m">' + (x.income ? pct(x.margin) + ' margin' : '') +
        (d != null ? ' · <span class="' + (d >= 0 ? 'pos' : 'neg') + '">' + (d >= 0 ? '▲ ' : '▼ ') + ec(Math.abs(d)) + '</span>' : '') + '</span></button></li>'; }).join('') + '</ul>' +
      '<div style="padding:0 14px 10px">' + moreBtn('foList', listRows.length, 3, g === 'year' ? 'years' : g === 'quarter' ? 'quarters' : 'months') + '</div></div>';
    var tot = summarise(f, withData[0].from, withData[withData.length - 1].to), ct = costSplit(tot), extra = COST_TYPES.slice(4).filter(function (c) { return ct[c[0]]; });
    var cols = [['driver', 'Driver'], ['fuel', 'Fuel'], ['boat', 'Boat'], ['material', 'Materials']].concat(extra.map(function (c) { return [c[0], c[1].split(' ')[0]]; }));
    h += '<div class="card"><h2>Full Table</h2><div class="scroll-x"><table class="clip" id="foTable"><thead><tr><th>Period</th><th class="n">Trips</th><th class="n">Revenue</th>' + cols.map(function (c) { return '<th class="n">' + c[1] + '</th>'; }).join('') + '<th class="n">Running</th><th class="n">Op. profit</th></tr></thead><tbody>' +
      listRows.map(function (x, k) { var c = costSplit(x); return '<tr class="' + (k >= 3 ? 'xrow' : '') + '"><td>' + esc(x.label) + '</td><td class="n">' + x.trips + '</td><td class="n">' + F0.format(x.income) + '</td>' + cols.map(function (cc) { return '<td class="n">' + F0.format(c[cc[0]]) + '</td>'; }).join('') + '<td class="n">' + F0.format(x.overheads) + '</td><td class="n ' + (x.net < 0 ? 'neg' : '') + '">' + F0.format(x.net) + '</td></tr>'; }).join('') +
      '<tr class="total"><td>Total</td><td class="n">' + tot.trips + '</td><td class="n">' + F0.format(tot.income) + '</td>' + cols.map(function (cc) { return '<td class="n">' + F0.format(ct[cc[0]]) + '</td>'; }).join('') + '<td class="n">' + F0.format(tot.overheads) + '</td><td class="n">' + F0.format(tot.net) + '</td></tr>' +
      '</tbody></table></div>' + moreBtn('foTable', listRows.length, 3, 'rows') + '<p class="small muted">All figures in EC$, newest first. "Running" is expenses not tied to a single job.</p></div>';
  }

  // C3: Profit Breakdown
  var cs = costSplit(cur), ex = cur.exps, grp = function (cats) { return ex.filter(function (e) { return cats.indexOf(e.category) >= 0; }); };
  var insL = grp(['Insurance', 'Licensing']), maint = grp(['Maintenance', 'Repairs', 'Tyres']), fuelX = grp(['Fuel']), other = ex.filter(function (e) { return insL.indexOf(e) < 0 && maint.indexOf(e) < 0 && fuelX.indexOf(e) < 0; });
  var sumE = function (l) { return l.reduce(function (a, e) { return a + e.amount; }, 0); };
  var pl = function (label, amt, key, cls) { return '<tr class="' + (cls || '') + '"><td>' + (key ? '<button class="btn link pl-link" data-pl="' + key + '">' + label + '</button>' : label) + '</td><td class="n">' + amt + '</td></tr>'; };
  h += '<div class="card"><div class="card-head"><h2 style="margin:0">Profit Breakdown</h2><span class="kicker">' + esc(periodLabel(S.period)) + '</span></div><p class="small muted" style="margin:2px 0 8px">Tap any line to see the records behind it.</p><table class="pl"><tbody>' +
    pl('Total revenue', ec(cur.income), 'rev', 'pl-strong') + '<tr class="pl-sec"><td colspan="2">Direct job costs</td></tr>' +
    COST_TYPES.map(function (c) { return (c[0] === 'driver' || cs[c[0]] || ['fuel', 'boat', 'material'].indexOf(c[0]) >= 0) ? pl('  ' + c[1], ec(-cs[c[0]]), 'c:' + c[0], 'pl-sub') : ''; }).join('') +
    pl('Gross contribution', ec(cur.income - cur.jobCosts), null, 'pl-strong') + '<tr class="pl-sec"><td colspan="2">Operating expenses <button class="btn link pl-link" data-go="opcosts" style="float:right;text-transform:none;letter-spacing:0">Full breakdown ›</button></td></tr>' +
    pl('  Insurance and licensing', ec(-sumE(insL)), 'x:ins', 'pl-sub') + pl('  Vehicle repairs and maintenance', ec(-sumE(maint)), 'x:maint', 'pl-sub') + pl('  Fuel not tied to a job', ec(-sumE(fuelX)), 'x:fuel', 'pl-sub') + pl('  Other running costs', ec(-sumE(other)), 'x:other', 'pl-sub') +
    pl('Operating profit', ec(cur.net), null, 'pl-total') +
    (function () { var cs = collectedSplit(cur); return cs.held > 0.5 ? pl('  Less profit awaiting payment (' + cs.invoices + (cs.invoices === 1 ? ' invoice)' : ' invoices)'), ec(-cs.held), null, 'pl-sub') + pl('Collected profit', ec(cs.collected), null, 'pl-strong') : ''; })() +
    pl('  Depreciation', 'Not configured', null, 'pl-sub muted') + pl('  Finance costs and tax', 'Not recorded', null, 'pl-sub muted') +
    pl('Net profit', 'Not available', null, 'pl-strong muted') + '</tbody></table><p class="small muted">Operating profit counts every job once it is done, paid or not. Collected profit leaves out the profit on jobs whose invoices are still unpaid; running costs are counted in both. Net profit needs depreciation, finance costs and tax, which the app does not record, so operating profit is the bottom line shown. Start-up capital and partner transfers are never counted as expenses.</p></div>';

  // C4: Expense analysis and efficiency
  var rows4 = COST_TYPES.map(function (c) { var js = cur.jobs.filter(function (j) { return Number(j.costs[c[0]]) > 0; }), pjs = prev ? prev.jobs.filter(function (j) { return Number(j.costs[c[0]]) > 0; }) : [];
      return { label: c[1], kind: 'Direct', amt: cs[c[0]], prev: prev ? costSplit(prev)[c[0]] : null, trips: js.length, per: js.length ? cs[c[0]] / js.length : 0, key: 'c:' + c[0] }; })
    .concat(Object.keys(Calc.expenseSplit(ex)).map(function (k) { var sp = Calc.expenseSplit(ex), pp = prev ? Calc.expenseSplit(prev.exps) : {}; return { label: k, kind: 'Overhead', amt: sp[k], prev: prev ? (pp[k] || 0) : null, key: 'cat:' + k }; }))
    .filter(function (x) { return x.amt || x.prev; }).sort(function (a, b) { return b.amt - a.amt; });
  var totC = cur.costs || 1, avgDays = daysToPay(null);
  var owedNow = liveInvoices().filter(function (i) { return invBalance(i) > 0.009; }), owedT = owedNow.reduce(function (a, i) { return a + invBalance(i); }, 0), byC = {};
  owedNow.forEach(function (i) { var n = clientOf(i).name; byC[n] = (byC[n] || 0) + invBalance(i); }); var topC = Object.keys(byC).sort(function (a, b) { return byC[b] - byC[a]; })[0];
  h += '<div class="card"><h2>Expense Analysis</h2>' + (rows4.length ? '<div class="chart-box short"><canvas id="cExp"></canvas></div><div class="scroll-x"><table class="clip" id="expTable"><thead><tr><th>Category</th><th class="n">Amount</th><th class="n">Share</th><th class="n">Change</th><th class="n">Trips · avg</th></tr></thead><tbody>' +
    rows4.map(function (x, k) { return '<tr class="' + (k >= 5 ? 'xrow' : '') + '"><td><button class="btn link pl-link" data-pl="' + x.key + '">' + esc(x.label) + '</button><br><span class="small muted">' + x.kind + '</span></td><td class="n">' + ec(x.amt) + '</td><td class="n">' + pct(x.amt / totC) + '</td><td class="n">' + (x.prev != null ? chg(x.amt, x.prev, { invert: true }) : '–') + '</td><td class="n">' + (x.kind === 'Direct' ? x.trips + ' · ' + ec(x.per) : '–') + '</td></tr>'; }).join('') +
    '</tbody></table></div>' + moreBtn('expTable', rows4.length, 5, 'categories') : '<p class="muted">No costs recorded in this period.</p>') +
    '<p class="small muted">Direct costs ' + ec(cur.jobCosts) + ' (' + pct(cur.jobCosts / totC) + ') · overhead ' + ec(cur.overheads) + ' (' + pct(cur.overheads / totC) + '). "Trips · avg" shows how many jobs had that cost and the average on those jobs.</p></div>';
  var eff = [['Revenue per trip', cur.trips ? ec(cur.income / cur.trips) : 'Insufficient data', prev && prev.trips && cur.trips ? chg(cur.income / cur.trips, prev.income / prev.trips) : ''],
    ['Direct cost per trip', cur.trips ? ec(cur.jobCosts / cur.trips) : 'Insufficient data', prev && prev.trips && cur.trips ? chg(cur.jobCosts / cur.trips, prev.jobCosts / prev.trips, { invert: true }) : ''],
    ['Contribution per trip', cur.trips ? ec((cur.income - cur.jobCosts) / cur.trips) : 'Insufficient data', ''],
    ['Operating margin', isNaN(cur.margin) ? 'Insufficient data' : pct(cur.margin), ''],
    ['Revenue growth', prev && prev.income ? pct((cur.income - prev.income) / prev.income) : 'Insufficient data', ''],
    ['Average days to payment', avgDays != null ? Math.round(avgDays) + ' days' : 'Insufficient data', ''],
    ['Receivables concentration', owedT ? pct(byC[topC] / owedT) : 'Nothing owed', owedT ? '<span class="small muted">' + esc(topC) + '</span>' : '']];
  h += '<div class="card"><h2>Financial Efficiency</h2><div class="eff-grid">' + eff.map(function (e) { return '<div class="eff"><span class="small muted">' + e[0] + '</span><b>' + e[1] + '</b>' + e[2] + '</div>'; }).join('') + '</div>' +
    (avgDays == null ? '<p class="small muted">Average days to payment appears once payments are recorded in the app (imported invoices have no real payment dates).</p>' : '') + '</div>';

  // C5: Financial Observations
  var obs = [];
  if (prev && (prev.trips || prev.costs)) {
    if (prev.net < 0 && cur.net > 0) obs.push(['trend', 'pos', 'Profitability improvement', esc(periodLabel(S.period)) + ' shows a move from a recorded loss of ' + ec(Math.abs(prev.net)) + ' (' + esc(cmpLabel(S.period).toLowerCase()) + ') to a profit of ' + ec(cur.net) + '.' + (open ? ' This period is still open.' : ''), 'Revenue and every recorded cost in both periods.']);
    else if (Math.abs(cur.net - prev.net) > Math.max(500, Math.abs(prev.net) * 0.2)) obs.push(['trend', cur.net > prev.net ? 'pos' : 'neg', cur.net > prev.net ? 'Profit up' : 'Profit down', 'Operating profit ' + (cur.net > prev.net ? 'rose' : 'fell') + ' from ' + ec(prev.net) + ' to ' + ec(cur.net) + ' against ' + esc(cmpLabel(S.period).toLowerCase()) + '.' + (open ? ' This period is still open, so the gap may narrow.' : ''), cur.trips + ' trips now against ' + prev.trips + ' before.']);
    if (!isNaN(cur.margin) && !isNaN(prev.margin) && Math.abs(cur.margin - prev.margin) >= 0.1) obs.push(['chart', cur.margin > prev.margin ? 'pos' : 'warn', 'Margin ' + (cur.margin > prev.margin ? 'improved' : 'narrowed'), 'Operating margin moved from ' + pct(prev.margin) + ' to ' + pct(cur.margin) + '.', 'Operating profit ÷ revenue in each period.']);
    rows4.filter(function (x) { return x.prev && x.amt > x.prev * 1.5 && x.amt - x.prev > 300; }).slice(0, 1).forEach(function (x) { obs.push(['alarm', 'warn', esc(x.label) + ' costs rose', esc(x.label) + ' rose from ' + ec(x.prev) + ' to ' + ec(x.amt) + (x.kind === 'Direct' ? ', across ' + x.trips + (x.trips === 1 ? ' job' : ' jobs') : '') + '. One-off jobs can explain this, so check the records before acting.', 'Recorded ' + x.kind.toLowerCase() + ' costs.']); });
  }
  if (owedT && byC[topC] / owedT >= 0.5) obs.push(['alarm', 'neg', 'Receivables concentration', esc(topC) + ' accounts for ' + pct(byC[topC] / owedT) + ' of the ' + ec(owedT) + ' currently outstanding.', owedNow.length + ' unpaid invoices today.']);
  obs.push(noDriver ? ['clip', 'warn', 'Data completeness', noDriver + (noDriver === 1 ? ' job in this period has' : ' jobs in this period have') + ' no driver fee recorded, so profit is overstated until costs are added.', 'Job cost fields on each invoice line.']
    : ['clip', 'info', 'Data completeness', 'Every job in this period has its driver fee recorded. ' + (open ? 'The period is still open, so treat the result as provisional until the month is closed.' : 'Close the month in Business Settings to make the result final.'), cur.trips + ' jobs and ' + cur.exps.length + ' running expenses.']);
  if (cur.trips && cur.trips < 5) obs.push(['info', 'info', 'Limited history', 'Only ' + cur.trips + (cur.trips === 1 ? ' trip is' : ' trips are') + ' recorded in this period, too few to establish a trend.', 'Completed trips in the selected period.']);
  h += '<div class="card"><h2>' + icon('bulb', 'gi-inline') + ' Financial Observations</h2><ul class="obs">' + obs.map(function (o) { return '<li class="' + o[1] + '">' + icon(o[0], 'gi-obs') + '<div><b>' + o[2] + '</b><p>' + o[3] + '</p><span class="small muted">Based on: ' + o[4] + '</span></div></li>'; }).join('') + '</ul></div>';

  $('view').innerHTML = h; bindYear(); bindCmp(); bindMore(); bindGo();
  if ($('foCosts')) $('foCosts').onclick = function () { go('opcosts'); };
  qa('[data-ft]').forEach(function (b) { b.onclick = function () { S.ftShow[b.dataset.ft] = !S.ftShow[b.dataset.ft]; if (!S.ftShow.rev && !S.ftShow.cost && !S.ftShow.prof) S.ftShow[b.dataset.ft] = true; render(); }; });
  qa('[data-ftg]').forEach(function (b) { b.onclick = function () { S.ftGrain = b.dataset.ftg; render(); }; });
  if ($('ftPY')) $('ftPY').onchange = function () { S.ftPrevYear = this.checked; render(); };
  qa('[data-fog]').forEach(function (b) { b.onclick = function () { S.foGrain = b.dataset.fog; render(); }; });
  qa('[data-bucket]').forEach(function (b) { b.onclick = function () { var p = b.dataset.bucket.split('|'); if (p[2] === 'month' || p[2] === 'all') go('month', p[0]); else { S.period = { type: p[2] === 'quarter' ? 'quarter' : 'year', anchor: p[0] }; window.scrollTo(0, 0); render(); } }; });
  qa('[data-pl]').forEach(function (b) { b.onclick = function () {
    var k = b.dataset.pl, lbl = b.textContent.trim();
    if (k === 'rev') return drill('Revenue · ' + periodLabel(S.period), cur.jobs, []);
    if (k.indexOf('c:') === 0) { var ck = k.slice(2); return drill(lbl + ' · ' + periodLabel(S.period), cur.jobs.filter(function (j) { return Number(j.costs[ck]) > 0; }), [], 'Jobs where the business paid this cost.'); }
    if (k.indexOf('cat:') === 0) return drill(lbl, [], ex.filter(function (e) { return (e.category || 'Other') === k.slice(4); }));
    drill(lbl, [], { 'x:ins': insL, 'x:maint': maint, 'x:fuel': fuelX, 'x:other': other }[k]);
  }; });
  // charts
  var tb = trendBuckets(f, S.ftGrain, r.to && r.to < t ? r.to : t);
  var ds = [], col = { rev: COLORS.navy, cost: COLORS.ocean, prof: COLORS.gold };
  [['rev', 'Revenue', 'income'], ['cost', 'Costs', 'costs'], ['prof', 'Profit', 'net']].forEach(function (m) {
    if (!S.ftShow[m[0]]) return;
    ds.push({ label: m[1], data: tb.map(function (x) { return round2(x[m[2]]); }), borderColor: col[m[0]], backgroundColor: col[m[0]], borderWidth: 2.5, pointRadius: 3.5, pointHoverRadius: 6, tension: 0, fill: false });
    if (S.ftPrevYear && S.ftGrain === 'month') ds.push({ label: m[1] + ' (previous year)', data: tb.map(function (x) { return round2(summarise(f, shiftYear(x.from, -1), shiftYear(x.to, -1))[m[2]]); }), borderColor: col[m[0]], borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, tension: 0, fill: false });
  });
  chart('cFT', { type: 'line', data: { labels: tb.map(function (x) { return x.label; }), datasets: ds },
    options: { maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { display: S.ftPrevYear, position: 'bottom', labels: { boxWidth: 12 } }, tooltip: moneyTip() },
      scales: { y: { ticks: { callback: function (v) { return 'EC$' + (Math.abs(v) >= 1000 ? (v / 1000) + 'K' : v); } }, title: { display: true, text: 'EC$' } }, x: { grid: { display: false }, title: { display: true, text: { month: 'Month', quarter: 'Quarter', year: 'Year' }[S.ftGrain] } } },
      onClick: function (e, els) { if (els && els.length && S.ftGrain === 'month') go('month', tb[els[0].index].from); } } });
  if (withData.length) chart('cMonths', { data: { labels: withData.map(function (x) { return x.label; }), datasets: [
    { type: 'bar', label: 'Revenue', data: withData.map(function (x) { return round2(x.income); }), backgroundColor: COLORS.navy, borderRadius: 4, order: 2 },
    { type: 'bar', label: 'Costs', data: withData.map(function (x) { return round2(x.costs); }), backgroundColor: COLORS.grey, borderRadius: 4, order: 3 },
    { type: 'line', label: 'Operating profit', data: withData.map(function (x) { return round2(x.net); }), borderColor: COLORS.gold, backgroundColor: COLORS.gold, borderWidth: 3, pointRadius: 3, tension: 0, order: 1 }] },
    options: { maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } }, tooltip: moneyTip() }, scales: { y: { ticks: moneyTicks() }, x: { grid: { display: false } } },
      onClick: function (e, els) { if (els && els.length) { var x = withData[els[0].index]; if (g === 'month' || g === 'all') go('month', x.from); } } } });
  if ($('cExp')) { var top8 = rows4.slice(0, 8); var el = $('cExp'); el.parentNode.style.height = Math.max(150, 30 * top8.length + 40) + 'px';
    chart('cExp', { type: 'bar', data: { labels: top8.map(function (x) { return x.label; }), datasets: [{ data: top8.map(function (x) { return round2(x.amt); }), backgroundColor: top8.map(function (x) { return x.kind === 'Direct' ? COLORS.navy : COLORS.gold; }), borderRadius: 4 }] },
      options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return ec(c.parsed.x) + ' (' + pct(c.parsed.x / totC) + ')'; } } } }, scales: { x: { ticks: moneyTicks() }, y: { grid: { display: false } } } } }); }
};
/** Rolling series for the trends chart: 12 months, 8 quarters or every year, ending at the selected period. */
function trendBuckets(f, grain, end) {
  var out = [], e = parseIso(end), add = function (label, from, to) { var x = summarise(f, from, to); x.label = label; x.from = from; x.to = to; out.push(x); };
  if (grain === 'month') for (var k = 11; k >= 0; k--) { var d = new Date(e.getFullYear(), e.getMonth() - k, 1); add(MON[d.getMonth()] + (d.getMonth() === 0 || k === 11 ? ' ' + String(d.getFullYear()).slice(2) : ''), isoOf(d), isoOf(new Date(d.getFullYear(), d.getMonth() + 1, 0))); }
  else if (grain === 'quarter') { var q0 = Math.floor(e.getMonth() / 3); for (var k2 = 7; k2 >= 0; k2--) { var d2 = new Date(e.getFullYear(), (q0 - k2) * 3, 1); add('Q' + (Math.floor(d2.getMonth() / 3) + 1) + ' ' + String(d2.getFullYear()).slice(2), isoOf(d2), isoOf(new Date(d2.getFullYear(), d2.getMonth() + 3, 0))); } }
  else yearsWithData().forEach(function (y) { add(y, y + '-01-01', y + '-12-31'); });
  return out;
}
function bindYear() {
  var years = yearsWithData();
  if ($('yPrev')) $('yPrev').onclick = function () { S.year = years[years.indexOf(S.year) - 1]; render(); };
  if ($('yNext')) $('yNext').onclick = function () { S.year = years[years.indexOf(S.year) + 1]; render(); };
}
function costSplit(x) { return Calc.costSplit(x.jobs); }
VIEWS.month = function () {
  var from = S.param || today().slice(0, 8) + '01', d = parseIso(from), f = facts();
  var x = monthStats(f, String(d.getFullYear()), d.getMonth()), prev = monthStats(f, String(new Date(d.getFullYear(), d.getMonth() - 1, 1).getFullYear()), (d.getMonth() + 11) % 12);
  var c = costSplit(x);
  $('title').textContent = MONTH[d.getMonth()] + ' ' + d.getFullYear();
  var rows = [['Trips', x.trips, prev.trips, 'count'], ['Income', x.income, prev.income], ['Driver fees', c.driver, costSplit(prev).driver, 0, true], ['Fuel', c.fuel, costSplit(prev).fuel, 0, true],
    ['Boat fares', c.boat, costSplit(prev).boat, 0, true], ['Materials', c.material, costSplit(prev).material, 0, true]].concat(
    (c.loading || costSplit(prev).loading) ? [['Loading', c.loading, costSplit(prev).loading, 0, true]] : [], (c.other || costSplit(prev).other) ? [['Other direct costs', c.other, costSplit(prev).other, 0, true]] : [], [['Running expenses', x.overheads, prev.overheads, 0, true], ['Net profit', x.net, prev.net], ['Margin', x.margin, prev.margin, 'pct']]);
  var h = '<div class="card"><div class="card-head"><h2>' + MONTH[d.getMonth()] + ' ' + d.getFullYear() + '</h2><span class="kicker">vs ' + MON[(d.getMonth() + 11) % 12] + '</span></div><div class="scroll-x"><table class="kpi-table"><thead><tr><th></th><th class="n">Before</th><th class="n">Now</th><th class="n">Change</th></tr></thead><tbody>' +
    rows.map(function (r) { var fmt = r[3] === 'pct' ? pct : r[3] === 'count' ? String : ec;
      return '<tr><td>' + r[0] + '</td><td class="n muted">' + fmt(r[2]) + '</td><td class="n"><b>' + fmt(r[1]) + '</b></td>' + (r[3] === 'count' ? changeCountCell(r[1], r[2]) : changeCell(r[1], r[2], r[3] === 'pct', r[4])) + '</tr>'; }).join('') + '</tbody></table></div></div>';
  h += '<div class="grid2"><div class="card"><h2>Routes this month</h2>' + miniTable(groupStats(x.jobs, 'route')) + '</div><div class="card"><h2>Customers this month</h2>' + miniTable(groupStats(x.jobs, 'client')) + '</div></div>';
  h += '<div class="card flush"><ul class="list">' + x.jobs.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).map(function (j) {
    return '<li><button class="row-btn" data-inv="' + j.inv.id + '"><span class="t">' + esc(j.title) + '</span><span class="a">' + ec2(j.amount) + '</span><span class="m">' + nice(j.date) + ' · ' + esc(j.client) + ' · ' + invNo(j.inv) + '</span><span class="m">net ' + ec(j.amount - j.cost) + '</span></button></li>'; }).join('') +
    x.exps.map(function (e) { return '<li><div class="row-btn" style="cursor:default"><span class="t">' + esc(e.description) + '</span><span class="a neg">−' + ec2(e.amount) + '</span><span class="m">' + nice(e.date) + ' · ' + esc(e.category) + '</span><span></span></div></li>'; }).join('') +
    (!x.jobs.length && !x.exps.length ? '<li class="empty">Nothing recorded this month.</li>' : '') + '</ul></div>';
  $('view').innerHTML = h; bindInvRows();
};
function groupStats(jobs, key) {
  var m = {};
  jobs.forEach(function (j) { var k = (j[key] || 'Not set').trim(); var g = m[k] || (m[k] = { name: k, trips: 0, income: 0, cost: 0, boat: 0, fuel: 0, driver: 0, material: 0, loading: 0, other: 0 });
    g.trips++; g.income += j.amount; g.cost += j.cost; COST_KEYS.forEach(function (ck) { g[ck] += Number(j.costs[ck]) || 0; }); });
  return Object.keys(m).map(function (k) { var g = m[k]; g.net = g.income - g.cost; g.margin = g.income ? g.net / g.income : NaN; g.avg = g.income / g.trips; return g; }).sort(function (a, b) { return b.net - a.net; });
}
function miniTable(gs) {
  if (!gs.length) return '<p class="muted">None.</p>';
  return '<table><thead><tr><th></th><th class="n">Trips</th><th class="n">Income</th><th class="n">Net</th></tr></thead><tbody>' + gs.map(function (g) {
    return '<tr><td>' + esc(g.name) + '</td><td class="n">' + g.trips + '</td><td class="n">' + ec(g.income) + '</td><td class="n">' + ec(g.net) + '</td></tr>'; }).join('') + '</tbody></table>';
}

/* ---- routes ---- */
/* ==================== Route Performance (E1 to E3) ==================== */
S.rtMetric = 'contrib'; S.rtSort = 'contrib'; S.rtSortDir = -1; S.rtOpen = {};
var RT_METRICS = [['contrib', 'Direct profit'], ['income', 'Revenue'], ['cost', 'Direct costs'], ['margin', 'Direct margin'], ['per', 'Per trip']];
function rtVal(g, k) { return k === 'contrib' ? g.net : k === 'income' ? g.income : k === 'cost' ? g.cost : k === 'margin' ? g.margin : g.net / g.trips; }
function rtFmt(v, k) { return k === 'margin' ? pct(v) : ec(v); }
VIEWS.routes = function () {
  var f = facts(), r = periodRange(S.period), s = summarise(f, r.from, r.to), pr = previousRange(S.period), ps = pr ? summarise(f, pr.from, pr.to) : null;
  var gs = groupStats(s.jobs, 'route').filter(function (g) { return g.trips; });
  var h = periodControl(render);
  if (!gs.length) { $('view').innerHTML = h + '<div class="card empty">No completed trips in this period.</div>'; return; }
  var contrib = s.income - s.jobCosts, margin = s.income ? contrib / s.income : NaN, perTrip = contrib / s.trips;
  var reliable = ps && ps.trips >= 3, pc = reliable ? ps.income - ps.jobCosts : null;
  var topTot = gs.slice().sort(function (a, b) { return b.net - a.net; })[0], topPer = gs.slice().sort(function (a, b) { return b.net / b.trips - a.net / a.trips; })[0];
  var kc = function (lbl, val, sub, c) { return '<div class="mcard"><span class="ml">' + lbl + '</span><b>' + val + '</b><span class="ms">' + sub + '</span>' + (c || '') + '</div>'; };
  h += '<div class="card"><div class="fo-head"><h2 style="margin:0">Route Performance Overview</h2><span class="muted">' + esc(periodLabel(S.period)) + '</span></div><div class="mgrid" style="margin-top:12px">' +
    kc('Route revenue', ec(s.income), s.trips + ' completed trips', reliable ? chg(s.income, ps.income) : '') +
    kc('Direct profit', ec(contrib), 'Before business overhead', reliable ? chg(contrib, pc) : '') +
    kc('Direct margin', isNaN(margin) ? '–' : pct(margin), 'Across all routes', reliable && ps.income ? chg(margin, pc / ps.income, { pts: true }) : '') +
    kc('Average profit / trip', ec(perTrip), s.trips + ' trips across ' + gs.length + (gs.length === 1 ? ' route' : ' routes')) + '</div>' +
    '<div class="rt-top"><div><span class="small muted">Highest total direct profit</span><b>' + esc(topTot.name) + '</b><span>' + ec(topTot.net) + ' from ' + topTot.trips + (topTot.trips === 1 ? ' trip' : ' trips') + '</span></div>' + icon('trophy', 'gi-head') + '</div>' +
    (topPer !== topTot ? '<div class="rt-top second"><div><span class="small muted">Highest direct profit per trip</span><b>' + esc(topPer.name) + '</b><span>' + ec(topPer.net / topPer.trips) + ' a trip, from ' + topPer.trips + (topPer.trips === 1 ? ' trip' : ' trips') + '</span></div></div>' : '') +
    '<p class="small muted" style="margin:10px 0 0">Direct profit is revenue less each job\'s own costs (driver fee and any fuel, boat, materials, loading or other costs the business paid), before running costs such as insurance. ' + (reliable ? 'Changes compare with ' + esc(prevLabel(S.period).toLowerCase()) + '.' : 'No comparison shown: the previous period has too few trips to be reliable.') + '</p></div>';
  // E2: chart and sortable table, side by side on a swipe panel
  var ms = S.rtMetric, byM = gs.slice().sort(function (a, b) { return rtVal(b, ms) - rtVal(a, ms); }), maxV = Math.max.apply(null, byM.map(function (g) { return Math.abs(rtVal(g, ms)); }).concat([1]));
  var chartPane = '<p class="small muted" style="margin:0 0 6px">Choose what to compare</p><div class="chips" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">' + RT_METRICS.map(function (m) { return '<button class="chip" data-rtm="' + m[0] + '" aria-pressed="' + (ms === m[0]) + '">' + m[1] + '</button>'; }).join('') + '</div>' +
    '<div class="rt-bars">' + byM.map(function (g) { var v = rtVal(g, ms); return '<div class="rt-bar"><div class="rt-bl"><span>' + esc(g.name) + '</span><b>' + rtFmt(v, ms) + '</b></div><div class="rt-track"><i class="' + (v < 0 ? 'neg' : '') + '" style="width:' + Math.max(2, Math.abs(v) / maxV * 100) + '%"></i></div></div>'; }).join('') + '</div>' +
    '<p class="small muted">' + esc(periodLabel(S.period)) + ' · based on recorded jobs.</p>';
  var sk = S.rtSort, sorted = gs.slice().sort(function (a, b) { var va = sk === 'name' ? a.name : sk === 'trips' ? a.trips : rtVal(a, sk), vb = sk === 'name' ? b.name : sk === 'trips' ? b.trips : rtVal(b, sk); return (va < vb ? -1 : va > vb ? 1 : 0) * S.rtSortDir; });
  var th = function (k, l) { return '<th class="' + (k === 'name' ? '' : 'n') + '"><button class="sort-th" data-rts="' + k + '">' + l + (sk === k ? (S.rtSortDir < 0 ? ' ▾' : ' ▴') : '') + '</button></th>'; };
  var tablePane = '<div class="scroll-x"><table class="rt-table"><thead><tr>' + th('name', 'Route') + th('trips', 'Trips') + th('income', 'Revenue') + th('cost', 'Direct costs') + th('contrib', 'Direct profit') + th('per', 'Per trip') + th('margin', 'Margin') + '</tr></thead><tbody>' +
    sorted.map(function (g) { return '<tr><td>' + esc(g.name.replace('SVG → ', '')) + '</td><td class="n">' + g.trips + '</td><td class="n">' + F0.format(g.income) + '</td><td class="n">' + F0.format(g.cost) + '</td><td class="n">' + F0.format(g.net) + '</td><td class="n">' + F0.format(g.net / g.trips) + '</td><td class="n">' + pct(g.margin) + '</td></tr>'; }).join('') +
    '<tr class="total"><td>Total</td><td class="n">' + s.trips + '</td><td class="n">' + F0.format(s.income) + '</td><td class="n">' + F0.format(s.jobCosts) + '</td><td class="n">' + F0.format(contrib) + '</td><td class="n">' + F0.format(perTrip) + '</td><td class="n">' + pct(margin) + '</td></tr></tbody></table></div><p class="small muted">Amounts in EC$. Tap a heading to sort.</p>';
  h += swipe('rtSwipe', [['Route Comparison', chartPane], ['Comparison Table', tablePane]]);
  // E3: compact expandable cards
  h += '<h3 class="rep-h" style="margin:18px 4px 8px">Routes</h3>' + gs.map(function (g, i) {
    var openC = !!S.rtOpen[g.name];
    return '<div class="card rt-card"><div class="rt-c-head"><div><b class="rt-name">' + esc(g.name) + '</b><span class="small muted">' + g.trips + (g.trips === 1 ? ' completed trip' : ' completed trips') + '</span></div><div style="text-align:right"><b class="rt-big ' + (g.net < 0 ? 'neg' : 'pos') + '">' + ec(g.net) + '</b><span class="small muted">Direct profit</span></div></div>' +
      '<div class="rt-c-row"><div><span class="small muted">Revenue</span><b>' + ec(g.income) + '</b></div><div><span class="small muted">Margin</span><b>' + pct(g.margin) + '</b></div><div><span class="small muted">Profit / trip</span><b>' + ec(g.net / g.trips) + '</b></div></div>' +
      '<button class="btn quiet block rt-tog" data-rto="' + esc(g.name) + '" aria-expanded="' + openC + '">' + (openC ? 'Hide cost breakdown ▴' : 'Show cost breakdown ▾') + '</button>' +
      (openC ? '<table class="rt-costs"><tbody>' + COST_TYPES.map(function (c) { return (c[0] === 'loading' || c[0] === 'other') && !g[c[0]] ? '' : '<tr><td>' + c[1] + '</td><td class="n">' + ec(g[c[0]]) + '</td></tr>'; }).join('') +
        '<tr class="total"><td>Total direct costs</td><td class="n">' + ec(g.cost) + '</td></tr></tbody></table>' : '') +
      '<button class="btn link block" data-routejobs="' + esc(g.name) + '">View associated jobs →</button></div>'; }).join('');
  // insights: worked out from this period's jobs every time the page opens, phrased cautiously
  var ins = [], sample = s.trips, avgPer = perTrip, nm = function (g) { return esc(g.name.replace('SVG → ', '')); };
  var byPer = gs.slice().sort(function (a, b) { return b.net / b.trips - a.net / a.trips; }), bestPer = byPer[0];
  if (gs.length > 1) {
    var ties = byPer.filter(function (g) { return Math.abs(g.net / g.trips - bestPer.net / bestPer.trips) < 0.5; });
    if (ties.length > 1) ins.push(['trend', 'pos', 'Joint best profit per trip', ties.map(nm).join(' and ') + ' each made ' + ec(bestPer.net / bestPer.trips) + ' per trip, against ' + ec(avgPer) + ' across all routes.']);
    else { var nxt = byPer[1], gap = (bestPer.net / bestPer.trips) - (nxt.net / nxt.trips);
      ins.push(['trend', 'pos', 'Best profit per trip: ' + nm(bestPer), nm(bestPer) + ' made ' + ec(bestPer.net / bestPer.trips) + ' per trip, ' + ec(gap) + ' more than ' + nm(nxt) + ' (' + ec(nxt.net / nxt.trips) + ') and ' + ec(bestPer.net / bestPer.trips - avgPer) + ' above the average of ' + ec(avgPer) + '.' + (bestPer.trips < 3 ? ' This is from ' + bestPer.trips + (bestPer.trips === 1 ? ' trip' : ' trips') + ', so treat it as an early sign.' : '')]); }
    var busiest = gs.slice().sort(function (a, b) { return b.trips - a.trips; })[0];
    if (busiest.trips > 1 && busiest.trips / s.trips >= 0.4) ins.push(['route', 'info', 'Busiest route: ' + nm(busiest), busiest.trips + ' of ' + s.trips + ' trips (' + pct(busiest.trips / s.trips) + ') and ' + pct(busiest.income / s.income) + ' of route revenue.']);
  }
  gs.forEach(function (g) {
    var per = g.net / g.trips, biggest = COST_TYPES.map(function (c) { return [c[1], g[c[0]] || 0]; }).sort(function (a, b) { return b[1] - a[1]; })[0];
    var lowMargin = !isNaN(margin) && g.margin < margin - 0.15, lowPer = per < avgPer * 0.85;
    if (lowMargin && lowPer) ins.push(['alarm', 'warn', 'Review ' + nm(g) + ' pricing', nm(g) + ' made ' + ec(per) + ' per trip, below the ' + ec(avgPer) + ' average, at a ' + pct(g.margin) + ' margin.' + (biggest[1] ? ' Its largest cost was ' + biggest[0].toLowerCase() + ' at ' + ec(biggest[1]) + (g.trips === 1 ? ' on a single job' : ' over ' + g.trips + ' jobs') + '.' : '') + ' A one-off job can explain this, so check the jobs before changing prices.']);
    else if (lowMargin && biggest[1]) ins.push(['info', 'info', nm(g) + ': lower margin, still pays its way', nm(g) + '\'s margin was ' + pct(g.margin) + ' against ' + pct(margin) + ' overall, because ' + ec(biggest[1]) + ' of ' + biggest[0].toLowerCase() + ' is included in its price. It still made ' + ec(per) + ' per trip' + (per >= avgPer ? ', at or above the average,' : '') + ' so the price covers the cost.']);
    var rate = rateFor(g.name), avgPrice = g.income / g.trips;
    if (rate && rate.price && g.trips >= 2 && avgPrice < rate.price * 0.95) ins.push(['alarm', 'warn', nm(g) + ' charged below the standard price', 'The average charge was ' + ec(avgPrice) + ' against today\'s standard ' + ec(rate.price) + ' over ' + g.trips + ' trips. Some may have been agreed before the current price, so check recent jobs first.']);
  });
  if (reliable) {
    var pg = {}; groupStats(ps.jobs, 'route').forEach(function (g) { pg[g.name] = g; });
    gs.forEach(function (g) { var p0 = pg[g.name]; if (p0 && p0.trips >= 2 && g.trips >= 2 && Math.abs(g.trips - p0.trips) >= 2) ins.push(['chart', g.trips > p0.trips ? 'pos' : 'warn', nm(g) + ' trips ' + (g.trips > p0.trips ? 'up' : 'down'), g.trips + ' trips against ' + p0.trips + ' in ' + esc(prevLabel(S.period).toLowerCase()) + '.']); });
    Object.keys(pg).filter(function (k) { return pg[k].trips >= 2 && !gs.some(function (g) { return g.name === k; }); }).forEach(function (k) { ins.push(['info', 'info', 'No ' + esc(k.replace('SVG → ', '')) + ' trips this period', pg[k].trips + ' trips in ' + esc(prevLabel(S.period).toLowerCase()) + '.']); });
  }
  if (sample < 10) ins.push(['info', 'info', 'Limited sample', 'Only ' + sample + (sample === 1 ? ' trip is' : ' trips are') + ' recorded in this period, so these are early signs rather than reliable trends.']);
  h += '<div class="card"><h2>' + icon('bulb', 'gi-inline') + ' Route Insights</h2><ul class="obs">' + ins.map(function (o) { return '<li class="' + o[1] + '">' + icon(o[0], 'gi-obs') + '<div><b>' + o[2] + '</b><p>' + o[3] + '</p></div></li>'; }).join('') + '</ul></div>';
  $('view').innerHTML = h; bindSwipe('rtSwipe');
  qa('[data-rtm]').forEach(function (b) { b.onclick = function () { S.rtMetric = b.dataset.rtm; render(); }; });
  qa('[data-rts]').forEach(function (b) { b.onclick = function () { var k = b.dataset.rts; if (S.rtSort === k) S.rtSortDir *= -1; else { S.rtSort = k; S.rtSortDir = k === 'name' ? 1 : -1; } render(); setTimeout(function () { var tr = $('rtSwipe') && $('rtSwipe').querySelector('.swp-track'); if (tr) tr.scrollLeft = tr.clientWidth; }, 0); }; });
  qa('[data-rto]').forEach(function (b) { b.onclick = function () { S.rtOpen[b.dataset.rto] = !S.rtOpen[b.dataset.rto]; render(); }; });
  qa('[data-routejobs]').forEach(function (b) { b.onclick = function () { drill(b.dataset.routejobs + ' · ' + periodLabel(S.period), s.jobs.filter(function (j) { return (j.route || 'Not set').trim() === b.dataset.routejobs; }), []); }; });
};

/* ---- customers ---- */
function daysToPay(clientId) {
  var ds = [];
  liveInvoices().forEach(function (i) {
    if (clientId && i.clientId !== clientId) return;
    if (invBalance(i) > 0.009 || !i.payments.length) return;
    if (i.payments.some(function (p) { return /Imported as paid/.test(p.note || ''); })) return;
    var last = i.payments.map(function (p) { return p.date; }).sort().pop();
    ds.push(Math.max(0, daysBetween(i.issueDate, last)));
  });
  return ds.length ? ds.reduce(function (a, b) { return a + b; }, 0) / ds.length : null;
}
VIEWS.custreport = function () {
  var f = facts(), r = periodRange(S.period), s0 = summarise(f, r.from, r.to), all = S.data.clients.map(function (c) { return custStats(c, f); });
  var per = groupStats(s0.jobs, 'client'), byName = {}; per.forEach(function (g) { byName[g.name] = g; });
  var rows = all.map(function (x) { var g = byName[x.c.name] || { trips: 0, income: 0, net: 0 }; return { x: x, trips: g.trips, rev: g.income, gp: g.net, margin: g.income ? g.net / g.income : NaN }; }).filter(function (r0) { return r0.trips || r0.x.owed > 0.009; });
  var sk = S.crSort || 'rev', dir = S.crDir || -1;
  rows.sort(function (a, b) { var va = sk === 'name' ? a.x.c.name : sk === 'owed' ? a.x.owed : sk === 'rel' ? (a.x.onTime == null ? -1 : a.x.onTime) : sk === 'avg' ? (a.trips ? a.rev / a.trips : 0) : a[sk], vb = sk === 'name' ? b.x.c.name : sk === 'owed' ? b.x.owed : sk === 'rel' ? (b.x.onTime == null ? -1 : b.x.onTime) : sk === 'avg' ? (b.trips ? b.rev / b.trips : 0) : b[sk]; return (va < vb ? -1 : va > vb ? 1 : 0) * dir; });
  var activeN = rows.filter(function (r0) { return r0.trips; }).length, owed = all.reduce(function (a, x) { return a + x.owed; }, 0), od = all.reduce(function (a, x) { return a + x.odAmt; }, 0);
  var h = periodControl(render) + '<div class="card"><h2>Customer Performance</h2><div class="mgrid" style="margin-top:10px">' +
    '<div class="mcard"><span class="ml">Active customers</span><b>' + activeN + '</b><span class="ms">With trips in ' + esc(periodLabel(S.period)) + '</span></div>' +
    '<div class="mcard"><span class="ml">Customer revenue</span><b>' + ec(s0.income) + '</b><span class="ms">' + ec(s0.income - s0.jobCosts) + ' direct profit</span></div>' +
    '<div class="mcard"><span class="ml">Outstanding</span><b>' + ec(owed) + '</b><span class="ms">Today, all periods</span></div>' +
    '<div class="mcard"><span class="ml">Overdue</span><b class="neg">' + ec(od) + '</b><span class="ms">Today</span></div></div>' +
    '<p class="small muted" style="margin:8px 0 0">Gross profit here means direct profit: revenue less each job\'s own costs. Tap a customer for their full account.</p></div>';
  var th = function (k, l) { return '<th class="' + (k === 'name' ? '' : 'n') + '"><button class="sort-th" data-crs="' + k + '">' + l + (sk === k ? (dir < 0 ? ' ▾' : ' ▴') : '') + '</button></th>'; };
  var table = '<div class="scroll-x"><table><thead><tr>' + th('name', 'Customer') + th('rev', 'Revenue') + th('gp', 'Direct profit') + th('margin', 'Margin') + th('trips', 'Trips') + th('avg', 'Avg / trip') + th('owed', 'Outstanding') + th('rel', 'On time') + '</tr></thead><tbody>' +
    rows.map(function (r0) { return '<tr><td><button class="btn link pl-link" data-c="' + r0.x.c.id + '">' + esc(r0.x.c.name) + '</button></td><td class="n">' + F0.format(r0.rev) + '</td><td class="n">' + F0.format(r0.gp) + '</td><td class="n">' + (isNaN(r0.margin) ? '–' : pct(r0.margin)) + '</td><td class="n">' + r0.trips + '</td><td class="n">' + (r0.trips ? F0.format(r0.rev / r0.trips) : '–') + '</td><td class="n ' + (r0.x.odAmt ? 'neg' : '') + '">' + F0.format(r0.x.owed) + '</td><td class="n">' + (r0.x.onTime == null ? 'n/a' : pct(r0.x.onTime) + ' (' + r0.x.sample + ')') + '</td></tr>'; }).join('') + '</tbody></table></div><p class="small muted">Amounts in EC$. "On time" shows the share of recorded payments made by the due date, with the number of payments.</p>';
  h += swipe('crSwipe', [['Customer Ranking', table], ['Revenue against Margin', '<div class="chart-box"><canvas id="cScat"></canvas></div><p class="small muted">Each dot is a customer: further right is more revenue, higher is a better direct margin. Tap a dot to open the customer.</p>']]);
  var bands = { 'Strong': [], 'Watch': [], 'At Risk': [] }; all.filter(function (x) { return x.trips || x.owed > 0.009; }).forEach(function (x) { bands[x.band].push(x); });
  var age = { a: 0, b: 0, c: 0, d: 0 }; liveInvoices().forEach(function (i) { var b = invBalance(i); if (b <= 0.009) return; var dd = daysBetween(i.dueDate, today()); if (dd <= 0) age.a += b; else if (dd <= 30) age.b += b; else if (dd <= 60) age.c += b; else age.d += b; });
  // Payment speed: from payments recorded in the app, issue date to final payment
  var timed = all.filter(function (x) { return x.sample; }).sort(function (a, b) { return a.avgDays - b.avgDays; });
  var allT = []; all.forEach(function (x) { allT = allT.concat(x.timings); });
  var excluded = S.data.invoices.filter(function (i) { var p = payTiming(i); return p && !p.counted; }).length;
  var avgAll = allT.length ? allT.reduce(function (a, p) { return a + p.days; }, 0) / allT.length : null, onAll = allT.length ? allT.filter(function (p) { return p.onTime; }).length / allT.length : null;
  var maxD = Math.max.apply(null, timed.map(function (x) { return x.avgDays; }).concat([1]));
  h += '<div class="card"><h2>Payment Speed</h2>' + (allT.length ? '<div class="mgrid"><div class="mcard"><span class="ml">Average days to be paid</span><b>' + Math.round(avgAll) + '</b><span class="ms">Typical ' + Math.round(median(allT.map(function (p) { return p.days; }))) + ' days, all customers</span></div>' +
      '<div class="mcard"><span class="ml">Paid on time</span><b>' + pct(onAll) + '</b><span class="ms">' + allT.length + (allT.length === 1 ? ' payment' : ' payments') + ' recorded</span></div></div>' +
      '<p class="small muted">Fastest to slowest. The bar shows average days from invoice to payment; the colour shows whether they usually pay by the due date. Tap a customer for their payment history.</p>' +
      timed.map(function (x) { var late = x.avgVsDue != null && x.avgVsDue > 0.5;
        return '<button class="ps-row" data-c="' + x.c.id + '"><div class="rt-bl"><span>' + esc(x.c.name) + ' <span class="small muted">· ' + x.sample + (x.sample === 1 ? ' payment' : ' payments') + '</span></span><b>' + Math.round(x.avgDays) + ' days</b></div>' +
          '<div class="rt-track"><i style="width:' + Math.max(3, x.avgDays / maxD * 100) + '%;background:' + (late ? 'var(--danger)' : 'var(--ok, #2d7a2d)') + '"></i></div>' +
          '<div class="small ' + (late ? 'neg' : 'muted') + '">' + (x.avgVsDue == null ? '' : x.avgVsDue > 0.5 ? 'Usually ' + Math.round(x.avgVsDue) + ' days late' : x.avgVsDue < -0.5 ? 'Usually ' + Math.round(-x.avgVsDue) + ' days early' : 'Usually on the due date') + ' · on time ' + pct(x.onTime) + (x.sample < 3 ? ' · early sign, few payments' : '') + '</div></button>'; }).join('')
    : '<p class="muted" style="margin:0">No payments have been recorded in the app yet. From now on, every payment recorded is timed from the invoice date and shows here by customer.</p>') +
    (excluded ? '<p class="small muted" style="margin-top:8px">' + excluded + (excluded === 1 ? ' invoice' : ' invoices') + ' imported as paid from the old spreadsheet are left out, because their payment dates were assumed.</p>' : '') + '</div>';
  h += '<div class="card"><h2>Customer Payment Health</h2>' + vStack([{ label: 'Not overdue', value: age.a, color: 'var(--ocean)' }, { label: '1–30 days overdue', value: age.b, color: 'var(--gold)' }, { label: '31–60 days', value: age.c, color: '#e07a2b' }, { label: '61+ days', value: age.d, color: 'var(--danger)' }]) +
    ['At Risk', 'Watch', 'Strong'].map(function (k) { return bands[k].length ? '<h3 class="rep-h">' + k + ' · ' + bands[k].length + '</h3><ul class="list">' + bands[k].map(function (x) { return '<li><button class="row-btn" data-c="' + x.c.id + '"><span class="t">' + esc(x.c.name) + '</span><span class="a ' + (x.odAmt ? 'neg' : '') + '">' + ec(x.owed) + '</span><span class="m">' + esc(x.why.join(', ') || 'No overdue balance, healthy margin') + '</span><span></span></button></li>'; }).join('') + '</ul>' : ''; }).join('') +
    '<p class="small muted"><b>How bands work:</b> At Risk has an invoice more than 60 days past due. Watch has any overdue invoice, on-time payment below 50% over 3 or more recorded payments, or a direct margin below 20%. Everyone else is Strong. These are internal attention flags, not credit scores, and late payment does not mean a customer will not pay.</p></div>';
  $('view').innerHTML = h; bindSwipe('crSwipe');
  qa('[data-c]').forEach(function (b) { b.onclick = function () { go('client', b.dataset.c); }; });
  qa('[data-pti]').forEach(function (b) { b.onclick = function () { go('invoice', b.dataset.pti); }; }); bindMore();
  qa('[data-crs]').forEach(function (b) { b.onclick = function () { var k = b.dataset.crs; if (S.crSort === k) S.crDir = -(S.crDir || -1); else { S.crSort = k; S.crDir = k === 'name' ? 1 : -1; } render(); }; });
  var pts = rows.filter(function (r0) { return r0.trips && !isNaN(r0.margin); });
  chart('cScat', { type: 'scatter', data: { datasets: [{ data: pts.map(function (r0) { return { x: round2(r0.rev), y: Math.round(r0.margin * 1000) / 10, n: r0.x.c.name, id: r0.x.c.id }; }), backgroundColor: COLORS.gold, borderColor: COLORS.navy, pointRadius: 7, pointHoverRadius: 9 }] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return c.raw.n + ': ' + ec(c.raw.x) + ', ' + c.raw.y + '% margin'; } } } },
      scales: { x: { title: { display: true, text: 'Revenue (EC$)' }, ticks: moneyTicks() }, y: { title: { display: true, text: 'Direct margin (%)' } } },
      onClick: function (e, els) { if (els && els.length) go('client', pts[els[0].index].x.c.id); } } });
};

/* ---- trucks ---- */
/** Kilometres driven in a period, from the first and last fuel odometer readings. */
function kmIn(truck, from, to) {
  var logs = (S.data.fuel || []).filter(function (x) { return x.truck === truck && x.date >= from && x.date <= to && x.odometer; }).sort(function (a, b) { return a.odometer - b.odometer; });
  return logs.length >= 2 ? logs[logs.length - 1].odometer - logs[0].odometer : 0;
}
function truckStats(r, s) {
  var from = r.from || (s.jobs.concat(s.exps).map(function (x) { return x.date; }).sort()[0]) || addDays(today(), -89), to = r.to && r.to < today() ? r.to : today();
  var span = Math.max(1, daysBetween(from, to) + 1);
  return TRUCKS.map(function (t) {
    var jobs = s.jobs.filter(function (j) { return j.truck === t; }), exps = s.exps.filter(function (e) { return e.truck === t; });
    var maint = exps.filter(function (e) { return MAINT.indexOf(e.category) >= 0; });
    var work = uniq(jobs.map(function (j) { return j.date; })).length, offDays = 0;
    for (var dd = from; dd <= to; dd = addDays(dd, 1)) if (unavailableOn(t, dd)) offDays++;
    var off = Math.min(span - work, offDays);
    var c = costSplit({ jobs: jobs }), inc = jobs.reduce(function (a, j) { return a + j.amount; }, 0), jc = jobs.reduce(function (a, j) { return a + j.cost; }, 0), ov = exps.reduce(function (a, e) { return a + e.amount; }, 0);
    return { t: t, short: t.replace('DAF Truck ', 'DAF '), trips: jobs.length, income: inc, jobCosts: jc, running: ov, net: inc - jc - ov, c: c, maint: maint, maintCost: maint.reduce(function (a, e) { return a + e.amount; }, 0),
      work: work, off: off, idle: Math.max(0, span - work - off), span: span };
  });
}
VIEWS.trucks = function () {
  var f = facts(), r = periodRange(S.period), s = summarise(f, r.from, r.to);
  var h = periodControl(render);
  var ts = truckStats(r, s);
  var tRev = ts.reduce(function (a, x) { return a + x.income; }, 0), tDir = ts.reduce(function (a, x) { return a + x.jobCosts; }, 0), tRun = ts.reduce(function (a, x) { return a + x.running; }, 0);
  var tWork = ts.reduce(function (a, x) { return a + x.work; }, 0), tAvail = ts.reduce(function (a, x) { return a + x.span - x.off; }, 0);
  h += '<div class="card"><div class="fo-head"><div><h2 style="margin:0">Fleet Performance</h2><p class="muted" style="margin:2px 0 0">Truck earnings, operating costs and efficiency</p></div><span class="muted">' + esc(periodLabel(S.period)) + '</span></div><div class="mgrid" style="margin-top:12px">' +
    '<div class="mcard"><span class="ml">Earned revenue</span><b>' + ec(tRev) + '</b><span class="ms">' + s.trips + ' completed loads</span></div>' +
    '<div class="mcard"><span class="ml">Direct operating costs</span><b>' + ec(tDir + tRun) + '</b><span class="ms">Job costs and truck expenses</span></div>' +
    '<div class="mcard"><span class="ml">Fleet contribution</span><b>' + ec(tRev - tDir - tRun) + '</b><span class="ms">' + (tRev ? pct((tRev - tDir - tRun) / tRev) + ' margin' : '–') + '</span></div>' +
    '<div class="mcard"><span class="ml">Truck utilisation</span><b>' + (tAvail ? pct(tWork / tAvail) : '–') + '</b><span class="ms">' + tWork + ' of ' + tAvail + ' available truck-days</span></div></div>' +
    '<p class="small muted" style="margin:8px 0 0">Utilisation counts days with at least one recorded job against days each truck was not recorded as off the road. Days with no recorded work are shown as unknown, not idle, because the app has no vehicle tracking.</p></div>';
  h += swipe('flSwipe', [['Earnings and Costs', '<div class="chart-box"><canvas id="cTrk1"></canvas></div>'], ['Revenue against Operating Costs', '<div class="chart-box"><canvas id="cTrk6"></canvas></div><p class="small muted">Last six months, all trucks.</p>']]);
  var pm0 = previousRange(S.period), pts0 = pm0 ? truckStats(pm0, summarise(f, pm0.from, pm0.to)) : null;
  h += ts.map(function (x) {
    var o = !!(S.flOpen || {})[x.t], km = kmIn(x.t, r.from || addDays(today(), -365), r.to || today()), prevX = pts0 ? pts0.find(function (y) { return y.t === x.t; }) : null, off = unavailableOn(x.t, today());
    return '<div class="card rt-card"><div class="rt-c-head"><div><b class="rt-name">' + esc(truckName(x.t)) + '</b><span class="small muted">' + x.trips + (x.trips === 1 ? ' completed trip' : ' completed trips') + '</span></div><div style="text-align:right"><b class="rt-big ' + (x.net < 0 ? 'neg' : 'pos') + '">' + ec(x.net) + '</b><span class="small muted">Recorded contribution</span></div></div>' +
      '<div class="rt-c-row"><div><span class="small muted">Revenue</span><b>' + ec(x.income) + '</b></div><div><span class="small muted">Cost / trip</span><b>' + (x.trips ? ec((x.jobCosts + x.running) / x.trips) : '–') + '</b></div><div><span class="small muted">Status today</span><b class="' + (off ? 'neg' : '') + '">' + (off ? 'Off the road' : 'Available') + '</b></div></div>' +
      '<button class="btn quiet block rt-tog" data-flo="' + esc(x.t) + '">' + (o ? 'Hide vehicle details ▴' : 'Show vehicle details ▾') + '</button>' +
      (o ? '<table class="rt-costs"><tbody>' +
        [['Revenue per trip', x.trips ? ec(x.income / x.trips) : '–'], ['Contribution per trip', x.trips ? ec(x.net / x.trips) : '–'], ['Revenue per working day', x.work ? ec(x.income / x.work) : '–'], ['Contribution per working day', x.work ? ec(x.net / x.work) : '–'],
         ['Direct job costs', ec(x.jobCosts)], ['Truck operating costs', ec(x.running)], ['Operating cost ratio', x.income ? pct((x.jobCosts + x.running) / x.income) : '–'],
         ['Working days', x.work + ' of ' + (x.span - x.off) + ' available' + (x.span - x.off ? ' (' + pct(x.work / (x.span - x.off)) + ')' : '')], ['Downtime recorded', x.off + (x.off === 1 ? ' day' : ' days')],
         ['Maintenance and repairs', ec(x.maintCost)], ['Maintenance cost per km', km ? ec(x.maintCost / km) + ' over ' + F0.format(km) + ' km' : 'Unknown (needs two fuel odometer readings)'],
         ['Change against previous period', prevX ? (x.net - prevX.net >= 0 ? '+' : '−') + ec(Math.abs(x.net - prevX.net)) : '–']].map(function (rw) { return '<tr><td>' + rw[0] + '</td><td class="n">' + rw[1] + '</td></tr>'; }).join('') +
        '</tbody></table><p class="small muted">A formal return on investment is not shown until depreciation and attributable capital are agreed.</p>' : '') +
      '<button class="btn link block" data-veh="' + esc(x.t) + '">Open vehicle profile →</button></div>'; }).join('');
  h += '<div class="card"><h2>Days on the road</h2><div class="chart-box short"><canvas id="cTrk2"></canvas></div><p class="small muted">Working days have at least one job. Off the road comes from incidents and from days entered on repair, maintenance and tyre expenses. The rest is no recorded work: status unknown, possibly spare capacity.</p></div>';
  h += '<div class="card"><h2>Maintenance and repairs</h2>' + (ts.some(function (x) { return x.maintCost; }) ? '<div class="chart-box short"><canvas id="cTrk3"></canvas></div>' : '') +
    '<table><tbody>' + ts.map(function (x) { return '<tr><td>' + esc(x.t) + '</td><td class="n">' + ec(x.maintCost) + '</td><td class="n">' + x.off + (x.off === 1 ? ' day' : ' days') + ' off the road</td></tr>'; }).join('') + '</tbody></table></div>';
  h += '<div class="card"><h2>Cost per trip</h2><div class="chart-box short"><canvas id="cTrk4"></canvas></div></div>';
  var fuelSeries = TRUCKS.map(function (t) { var logs = (S.data.fuel || []).filter(function (x) { return x.truck === t; }).sort(function (a, b) { return a.odometer - b.odometer; }), pts = [];
    for (var i = 1; i < logs.length; i++) { var d = logs[i].odometer - logs[i - 1].odometer; if (d > 0 && logs[i].full !== false && logs[i].litres) pts.push({ x: logs[i].date, y: round2(d / logs[i].litres) }); } return pts; });
  if (fuelSeries.some(function (p) { return p.length > 1; })) h += '<div class="card"><h2>Fuel efficiency</h2><div class="chart-box short"><canvas id="cTrk5"></canvas></div><p class="small muted">Kilometres per litre at each full fill-up. A falling line can mean a fault, a heavy load or a fuel issue worth checking.</p></div>';
  var due = remindersDue(30);
  h += '<div class="card"><div class="card-head"><h2 style="margin:0">Reminders</h2><button class="btn link" id="allRem">All reminders ›</button></div>' +
    (due.length ? '<ul class="list">' + due.map(reminderLine).join('') + '</ul>' : '<p class="muted small">Nothing due in the next 30 days.</p>') + '</div>';
  var invest = {}; S.data.startup.forEach(function (x) { invest[x.truck] = (invest[x.truck] || 0) + x.amount; });
  h += TRUCKS.map(function (t) {
    var jobs = s.jobs.filter(function (j) { return j.truck === t; }), exps = s.exps.filter(function (e) { return e.truck === t; });
    var inc = jobs.reduce(function (a, j) { return a + j.amount; }, 0), jc = jobs.reduce(function (a, j) { return a + j.cost; }, 0), ov = exps.reduce(function (a, e) { return a + e.amount; }, 0);
    var c = costSplit({ jobs: jobs }), net = inc - jc - ov, n = jobs.length, fs = fuelStats(t, r.from, r.to);
    return '<div class="card"><div class="card-head"><h2 style="margin:0">' + esc(t) + '</h2><span class="fig ' + (net < 0 ? 'neg' : '') + '" style="font-size:1.2rem">' + ec(net) + '</span></div>' +
      '<table><tbody><tr><td>Trips</td><td class="n">' + n + '</td><td>Income</td><td class="n">' + ec(inc) + '</td></tr>' +
      '<tr><td>Fuel per trip</td><td class="n">' + (n ? ec(c.fuel / n) : '–') + '</td><td>Driver per trip</td><td class="n">' + (n ? ec(c.driver / n) : '–') + '</td></tr>' +
      '<tr><td>Job costs</td><td class="n">' + ec(jc) + '</td><td>Running costs</td><td class="n">' + ec(ov) + '</td></tr>' +
      '<tr><td><b>Cost per trip</b></td><td class="n"><b>' + (n ? ec((jc + ov) / n) : '–') + '</b></td><td><b>Net per trip</b></td><td class="n"><b>' + (n ? ec(net / n) : '–') + '</b></td></tr>' +
      '<tr><td>Capital invested</td><td class="n">' + ec(invest[t] || 0) + '</td><td>Odometer</td><td class="n">' + (fs.odometer ? F0.format(fs.odometer) + ' km' : '–') + '</td></tr>' +
      '<tr><td>Fuel efficiency</td><td class="n">' + (fs.kmPerL ? fs.kmPerL.toFixed(2) + ' km/L' : '–') + '</td><td>Distance</td><td class="n">' + (fs.km ? F0.format(fs.km) + ' km' : '–') + '</td></tr></tbody></table></div>'; }).join('');
  var shared = s.exps.filter(function (e) { return TRUCKS.indexOf(e.truck) < 0; }).reduce(function (a, e) { return a + e.amount; }, 0);
  if (shared) h += '<p class="small muted">' + ec(shared) + ' of running costs in this period were not assigned to a single truck and are left out above.</p>';
  $('view').innerHTML = h; bindSwipe('flSwipe');
  qa('[data-flo]').forEach(function (b) { b.onclick = function () { S.flOpen = S.flOpen || {}; S.flOpen[b.dataset.flo] = !S.flOpen[b.dataset.flo]; render(); }; });
  qa('[data-veh]').forEach(function (b) { b.onclick = function () { go('vehicle', b.dataset.veh); }; });
  var m6 = []; for (var mi = 5; mi >= 0; mi--) { var md = parseIso(today()); var a0 = isoOf(new Date(md.getFullYear(), md.getMonth() - mi, 1)), a1 = isoOf(new Date(md.getFullYear(), md.getMonth() - mi + 1, 0)), sm = summarise(f, a0, a1); m6.push({ l: MON[parseIso(a0).getMonth()], rev: sm.income, cost: sm.jobCosts + sm.exps.filter(function (e) { return TRUCKS.indexOf(e.truck) >= 0; }).reduce(function (a, e) { return a + e.amount; }, 0) }); }
  chart('cTrk6', { type: 'line', data: { labels: m6.map(function (x) { return x.l; }), datasets: [{ label: 'Revenue', data: m6.map(function (x) { return round2(x.rev); }), borderColor: COLORS.navy, backgroundColor: COLORS.navy, tension: 0, pointRadius: 3 }, { label: 'Operating costs', data: m6.map(function (x) { return round2(x.cost); }), borderColor: COLORS.gold, backgroundColor: COLORS.gold, tension: 0, pointRadius: 3 }] },
    options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } }, tooltip: moneyTip() }, scales: { y: { ticks: moneyTicks(), title: { display: true, text: 'EC$' } }, x: { grid: { display: false } } } } });
  if ($('allRem')) $('allRem').onclick = function () { go('reminders'); };
  bindReminders();
  var leg = { position: 'bottom', labels: { boxWidth: 12 } };
  chart('cTrk1', { type: 'bar', data: { labels: ts.map(function (x) { return x.short; }), datasets: [
    { label: 'Income', data: ts.map(function (x) { return round2(x.income); }), backgroundColor: COLORS.navy, borderRadius: 4 },
    { label: 'Job costs', data: ts.map(function (x) { return round2(x.jobCosts); }), backgroundColor: COLORS.grey, borderRadius: 4 },
    { label: 'Running costs', data: ts.map(function (x) { return round2(x.running); }), backgroundColor: COLORS.ocean, borderRadius: 4 },
    { label: 'Net', data: ts.map(function (x) { return round2(x.net); }), backgroundColor: COLORS.gold, borderRadius: 4 }] },
    options: { maintainAspectRatio: false, plugins: { legend: leg, tooltip: moneyTip() }, scales: { y: { ticks: moneyTicks() }, x: { grid: { display: false } } } } });
  chart('cTrk2', { type: 'bar', data: { labels: ts.map(function (x) { return x.short; }), datasets: [
    { label: 'Working', data: ts.map(function (x) { return x.work; }), backgroundColor: COLORS.green, borderRadius: 4 },
    { label: 'Off the road', data: ts.map(function (x) { return x.off; }), backgroundColor: COLORS.red, borderRadius: 4 },
    { label: 'No recorded work', data: ts.map(function (x) { return x.idle; }), backgroundColor: COLORS.grey, borderRadius: 4 }] },
    options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: leg, tooltip: { callbacks: { label: function (c) { return c.dataset.label + ': ' + c.parsed.x + ' days'; } } } }, scales: { x: { stacked: true, ticks: { precision: 0 } }, y: { stacked: true, grid: { display: false } } } } });
  if ($('cTrk3')) {
    var months = []; var mEnd = (r.to && r.to < today() ? r.to : today()).slice(0, 7), mStart = r.from ? r.from.slice(0, 7) : addMonths(today(), -11).slice(0, 7);
    for (var m = mStart; m <= mEnd && months.length < 24; m = addMonths(m + '-01', 1).slice(0, 7)) months.push(m);
    chart('cTrk3', { type: 'bar', data: { labels: months.map(function (mm) { return MONTH[+mm.slice(5) - 1].slice(0, 3); }), datasets: ts.map(function (x, i) {
      return { label: x.short, data: months.map(function (mm) { return round2(x.maint.filter(function (e) { return e.date.slice(0, 7) === mm; }).reduce(function (a, e) { return a + e.amount; }, 0)); }), backgroundColor: i ? COLORS.gold : COLORS.navy, borderRadius: 3 }; }) },
      options: { maintainAspectRatio: false, plugins: { legend: leg, tooltip: moneyTip() }, scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, ticks: moneyTicks() } } } });
  }
  var per = function (x, v) { return x.trips ? round2(v / x.trips) : 0; };
  chart('cTrk4', { type: 'bar', data: { labels: ts.map(function (x) { return x.short; }), datasets: [
    ['Driver', COLORS.navy, function (x) { return x.c.driver; }], ['Fuel', COLORS.gold, function (x) { return x.c.fuel; }], ['Boat', COLORS.ocean, function (x) { return x.c.boat; }],
    ['Materials', COLORS.palette[4], function (x) { return x.c.material; }], ['Loading', COLORS.palette[5] || '#8e6bbf', function (x) { return x.c.loading; }], ['Other direct', COLORS.palette[6] || '#5aa', function (x) { return x.c.other; }],
    ['Running', COLORS.grey, function (x) { return x.running; }]].filter(function (d) { return ts.some(function (x) { return d[2](x); }) || d[0] === 'Driver'; }).map(function (d) {
      return { label: d[0], data: ts.map(function (x) { return per(x, d[2](x)); }), backgroundColor: d[1], borderRadius: 3 }; }) },
    options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: leg, tooltip: moneyTip() }, scales: { x: { stacked: true, ticks: moneyTicks() }, y: { stacked: true, grid: { display: false } } } } });
  if ($('cTrk5')) {
    var dates = uniq([].concat.apply([], fuelSeries.map(function (p) { return p.map(function (q) { return q.x; }); }))).sort();
    chart('cTrk5', { type: 'line', data: { labels: dates.map(niceShort), datasets: fuelSeries.map(function (p, i) {
      return { label: TRUCKS[i].replace('DAF Truck ', 'DAF '), data: dates.map(function (d) { var q = p.find(function (z) { return z.x === d; }); return q ? q.y : null; }), spanGaps: true,
        borderColor: i ? COLORS.gold : COLORS.navy, backgroundColor: i ? COLORS.gold : COLORS.navy, tension: .3, pointRadius: 3 }; }) },
      options: { maintainAspectRatio: false, plugins: { legend: leg }, scales: { y: { title: { display: true, text: 'km per litre' } }, x: { grid: { display: false } } } } });
  }
};

/* ---- partner capital ---- */
function capTabs() { S.capTab = S.capTab || 'overview'; return '<div class="seg" style="margin-bottom:14px"><button data-ctab="overview" aria-pressed="' + (S.capTab === 'overview') + '">Capital</button><button data-ctab="tx" aria-pressed="' + (S.capTab === 'tx') + '">Partner Transactions</button></div>'; }
function bindCapTabs() { qa('[data-ctab]').forEach(function (b) { b.onclick = function () { S.capTab = b.dataset.ctab; render(); }; }); }
S.ptxType = 'all';
function partnerTxView() {
  var all = (S.data.partnerTx || []).slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
  var list = all.filter(function (t) { return S.ptxType === 'all' || t.type === S.ptxType; });
  var h = capTabs() + '<p class="small muted" style="margin-top:0">Money moved between the partners: profit shares paid when customers pay, and settlements for expenses one partner paid personally. These records never count as business costs.</p>' +
    (isViewOnly() ? '' : '<div class="toolbar"><button class="btn gold" id="ptAdd">+ Record a transaction</button></div>') +
    '<div class="toolbar">' + [['all', 'All'], ['Profit share', 'Profit shares'], ['Expense settlement', 'Expense settlements'], ['Other', 'Other']].map(function (o) { return '<button class="chip" data-ptt="' + o[0] + '" aria-pressed="' + (S.ptxType === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>' +
    '<div class="card flush"><ul class="list">' + (list.length ? list.map(function (t) {
      var inv = t.invoiceId ? S.data.invoices.find(function (i) { return i.id === t.invoiceId; }) : null;
      return '<li><button class="row-btn" data-ptx="' + t.id + '"><span class="t">' + esc(t.from) + ' → ' + esc(t.to) + '</span><span class="a">' + ec2(t.amount) + '</span><span class="m">' + nice(t.date) + ' · ' + esc(t.type) + (inv ? ' · ' + invNo(inv) + ' ' + esc(clientOf(inv).name) : '') + (t.reference ? ' · ' + esc(t.reference) : '') + '</span><span class="m">' + esc(t.note || '') + '</span></button></li>'; }).join('')
      : '<li class="empty">No partner transactions recorded yet. Profit-share transfers are recorded from a paid invoice, using “Record transfer to …”.</li>') + '</ul></div>';
  $('view').innerHTML = h; bindCapTabs();
  qa('[data-ptt]').forEach(function (b) { b.onclick = function () { S.ptxType = b.dataset.ptt; render(); }; });
  if ($('ptAdd')) $('ptAdd').onclick = function () { partnerTxEditor({}); };
  qa('[data-ptx]').forEach(function (b) { b.onclick = function () { var t = all.find(function (x) { return x.id === b.dataset.ptx; }); partnerTxEditor(t, t.invoiceId ? S.data.invoices.find(function (i) { return i.id === t.invoiceId; }) : null); }; });
}
VIEWS.capital = function () {
  if ((S.capTab || 'overview') === 'tx') { partnerTxView(); return; }
  var ps = partners(), cap = S.data.capital || [], contrib = cap.filter(function (k) { return k.type === 'contribution'; }), ro = isViewOnly();
  var total = contrib.reduce(function (a, k) { return a + k.amount; }, 0), trucks = uniq(TRUCKS.concat(contrib.map(function (k) { return k.truck; }))).filter(function (tr) { return contrib.some(function (k) { return k.truck === tr; }); });
  var txs = S.data.partnerTx || [], rate = S.data.settings.gbpRate || 0;
  var h = capTabs() + '<div class="card"><div class="kicker">Partner Accounts &amp; Distributions · all time</div><div class="mgrid" style="margin-top:8px">' +
    '<div class="mcard"><span class="ml">Capital contributed</span><b>' + ec2(total) + '</b><span class="ms">' + contrib.length + ' recorded contributions</span></div>' +
    '<div class="mcard"><span class="ml">Ownership and profit share</span><b>' + ps.map(function (p) { return p.share + '%'; }).join(' / ') + '</b><span class="ms">' + ps.map(function (p) { return esc(p.name); }).join(' and ') + '</span></div></div>' +
    '<div class="cap-trucks">' + trucks.map(function (tr) { var v2 = contrib.filter(function (k) { return k.truck === tr; }).reduce(function (a, k) { return a + k.amount; }, 0); return '<div><span class="small muted">' + esc(truckName(tr)) + '</span><b>' + ec(v2) + '</b><span class="small muted">' + pct(v2 / total) + '</span></div>'; }).join('') + '</div>' +
    '<p class="small muted" style="margin:8px 0 0">Each partner\'s share of profit is transferred when customer invoices are paid and recorded under Partner Transactions, so no running payout balance is shown here.</p></div>';
  h += '<h3 class="rep-h" style="margin:16px 4px 8px">Partner Accounts</h3><div class="veh-grid">' + ps.map(function (p) {
    var mine = contrib.filter(function (k) { return k.partner === p.name; }), amt = mine.reduce(function (a, k) { return a + k.amount; }, 0);
    var tIn = txs.filter(function (x) { return x.to === p.name; }), tOut = txs.filter(function (x) { return x.from === p.name; });
    return '<div class="card"><div class="cu-top"><b style="font-size:1.1rem">' + esc(p.name) + '</b><span class="pill Paid">' + p.share + '% partner</span></div>' +
      '<table><tbody><tr><td>Capital contributed</td><td class="n">' + ec2(amt) + '</td></tr><tr><td>Share of contributions</td><td class="n">' + (total ? pct(amt / total) : '–') + '</td></tr><tr><td>Agreed profit share</td><td class="n">' + p.share + '%</td></tr>' +
      '<tr><td>Transfers received</td><td class="n">' + tIn.length + (tIn.length ? ' · ' + ec(tIn.reduce(function (a, x) { return a + x.amount; }, 0)) : '') + '</td></tr><tr><td>Transfers made</td><td class="n">' + tOut.length + (tOut.length ? ' · ' + ec(tOut.reduce(function (a, x) { return a + x.amount; }, 0)) : '') + '</td></tr></tbody></table>' +
      (tIn.concat(tOut).length ? '<p class="small muted">Latest reference: ' + esc(tIn.concat(tOut).sort(function (a, b) { return a.date < b.date ? 1 : -1; })[0].reference || 'none entered') + '</p>' : '') + '</div>'; }).join('') + '</div>';
  h += '<h3 class="rep-h" style="margin:16px 4px 8px">Capital Contributions by Vehicle</h3>' + trucks.map(function (tr) {
    var its = contrib.filter(function (k) { return k.truck === tr; }), o = !!(S.pcOpen || {})[tr], sum = its.reduce(function (a, k) { return a + k.amount; }, 0);
    return '<div class="card rt-card"><div class="rt-c-head"><div><b class="rt-name">' + esc(truckName(tr)) + '</b><span class="small muted">' + ps.map(function (p) { return esc(p.name) + ' ' + ec(its.filter(function (k) { return k.partner === p.name; }).reduce(function (a, k) { return a + k.amount; }, 0)); }).join(' · ') + '</span></div><b class="rt-big">' + ec(sum) + '</b></div>' +
      '<button class="btn quiet block rt-tog" data-pco="' + esc(tr) + '">' + (o ? 'Hide items ▴' : 'Show purchase, shipping, customs and other items ▾') + '</button>' +
      (o ? ps.map(function (p) { var mine = its.filter(function (k) { return k.partner === p.name; }); return mine.length ? '<h3 class="rep-h">' + esc(p.name) + '</h3><ul class="list">' + mine.map(function (k) {
          return '<li><button class="row-btn" data-cap="' + k.id + '"><span class="t">' + esc(k.item) + '</span><span class="a">' + ec2(k.amount) + '</span><span class="m">' + (k.gbp ? '£' + F0.format(k.gbp) + ' original' : k.original ? 'Original ' + esc(k.original) : '') + (k.date ? ' · ' + nice(k.date) : '') + '</span><span></span></button></li>'; }).join('') + '</ul>' : ''; }).join('') : '') + '</div>'; }).join('') +
    (ro ? '' : '<button class="btn quiet block" id="addContrib">+ Add contribution</button>') +
    '<p class="small muted">GBP amounts keep their original value; EC$ uses the rate recorded at the time (current default £1 = EC$' + rate + '). Corrections are logged in the Activity Log.</p>';
  $('view').innerHTML = h; bindCapTabs();
  qa('[data-pco]').forEach(function (b) { b.onclick = function () { S.pcOpen = S.pcOpen || {}; S.pcOpen[b.dataset.pco] = !S.pcOpen[b.dataset.pco]; render(); }; });
  qa('[data-cap]').forEach(function (b) { b.onclick = function () { if (!ro) capitalEditor(cap.find(function (k) { return k.id === b.dataset.cap; })); }; });
  if ($('addContrib')) $('addContrib').onclick = function () { capitalEditor({ type: 'contribution' }); };
};
function capitalEditor(k) {
  var ps = (S.data.settings.partners || []).map(function (p) { return p.name; }), draw = k.type === 'drawing', rate = S.data.settings.gbpRate || 0;
  openSheet((k.id ? 'Edit ' : 'New ') + (draw ? 'payout' : 'contribution'),
    '<div class="cols"><label class="f"><span>Partner</span><select id="kP">' + opts(ps, k.partner || ps[0]) + '</select></label>' +
    (draw ? '<label class="f"><span>Date</span><input type="date" id="kD" value="' + v(k.date) + '"></label>' : '<label class="f"><span>Truck</span><select id="kT">' + opts(TRUCKS, k.truck || TRUCKS[0]) + '</select></label>') + '</div>' +
    '<label class="f"><span>' + (draw ? 'Description' : 'Item') + '</span><input id="kI" value="' + v(k.item) + '" placeholder="' + (draw ? 'Profit paid out' : 'Customs duties') + '"></label>' +
    (draw ? '' : '<div class="cols"><label class="f"><span>Amount in £ (if paid in pounds)</span><input id="kG" inputmode="decimal" value="' + v(k.gbp) + '"></label><label class="f"><span>Original as written</span><input id="kO" value="' + v(k.original) + '" placeholder="£1,720 or EC$8,000"></label></div>') +
    '<label class="f"><span>Value in EC$</span><input id="kA" inputmode="decimal" value="' + v(k.amount) + '"></label>' +
    (draw ? '' : '<p class="small muted" style="margin-top:-6px">Fill in pounds and the EC$ value is worked out at £1 = EC$' + rate + ' if left blank.</p>') +
    '<label class="f"><span>Notes</span><textarea id="kN">' + v(k.notes) + '</textarea></label>' + (k.id ? '<button class="btn danger block" id="kDel">Delete</button>' : ''), 'Save');
  if ($('kG')) $('kG').oninput = function () { if (!$('kA').dataset.touched && rate) $('kA').value = (num(this.value) * rate).toFixed(2); };
  $('kA').oninput = function () { this.dataset.touched = '1'; };
  $('sheetGo').onclick = function () {
    api('saveCapital', { entry: { id: k.id, type: k.type, partner: $('kP').value, truck: $('kT') ? $('kT').value : '', date: $('kD') ? $('kD').value : '', item: $('kI').value,
      gbp: $('kG') ? $('kG').value : 0, original: $('kO') ? $('kO').value : '', amount: $('kA').value, notes: $('kN').value } }, 'Saving…').then(function () { closeSheet(); toast('Saved.'); render(); }).catch(function () {});
  };
  if ($('kDel')) $('kDel').onclick = function () { if (confirm('Delete this record?')) api('deleteCapital', { id: k.id }, 'Deleting…').then(function () { closeSheet(); render(); }).catch(function () {}); };
}

/* ==================== bookings ==================== */
S.bkFilter = 'upcoming'; S.calView = 'week'; S.calAnchor = null;
function bkStatusLabel(st) { return { Tentative: 'Tentative', Booked: 'Confirmed', Done: isDriver() ? 'Done' : 'To invoice', Invoiced: 'Invoiced', Cancelled: 'Cancelled' }[st] || st; }
function bkActive(b) { return b.status === 'Booked' || b.status === 'Tentative'; }
/** Days a truck is off the road, from incidents and repair expenses with recorded downtime. */
function unavailableOn(truck, d) {
  var inc = (S.data.incidents || []).some(function (x) { return x.truck === truck && x.offFrom && d >= x.offFrom && d <= (x.offTo || x.offFrom) && x.status !== 'Resolved' || (x.truck === truck && x.offFrom && x.offTo && d >= x.offFrom && d <= x.offTo); });
  var exp = S.data.expenses.some(function (e) {
    if (e.void || e.truck !== truck) return false;
    if (e.offFrom) { var a = e.offFrom.slice(0, 10), b = e.offTo ? e.offTo.slice(0, 10) : null; return d >= a && (b == null ? d <= today() : (a === b ? d === a : d < b)); }
    return e.daysOff > 0 && d >= e.date && d < addDays(e.date, e.daysOff);
  });
  return inc || exp;
}
function bookingConflicts(b) {
  var same = (S.data.bookings || []).filter(function (x) { return x.id !== b.id && bkActive(x) && bkActive(b) && x.date === b.date && x.truck === b.truck; }).length;
  return same + (bkActive(b) && unavailableOn(b.truck, b.date) ? 1 : 0);
}
function bookingRow(b) {
  var cls = { Tentative: 'muted', Booked: 'Unpaid', Done: 'Part-paid', Invoiced: 'Paid', Cancelled: 'Cancelled' }[b.status];
  var clash = bookingConflicts(b), off = bkActive(b) && unavailableOn(b.truck, b.date), canDone = b.status === 'Booked';
  var inv = b.invoiceId ? S.data.invoices.find(function (i) { return i.id === b.invoiceId; }) : null;
  return '<li' + (canDone ? ' class="srow"' : '') + '>' + (canDone ? '<div class="sw-acts"><button class="sw-pay" data-sw="done" data-id="' + b.id + '">' + icon('checkc', 'gi-sw') + 'Done</button></div>' : '') +
    '<button class="row-btn bk-card" data-bk="' + b.id + '"><span class="t">' + esc(b.client || 'Customer') + '</span><span class="a"><span class="pill ' + cls + '">' + (b.source === 'website' && b.status === 'Tentative' ? 'Website request' : bkStatusLabel(b.status)) + '</span></span>' +
    '<span class="m">' + (b.time ? esc(b.time) + ' · ' : '') + esc([b.route, b.load].filter(Boolean).join(' · ')) + (b.sailing ? ' · ' + icon('ferry', 'gi-inline') + esc(b.sailing) : '') + '</span>' +
    '<span class="m">' + (!isDriver() && b.price ? '<b>' + ec(b.price * (b.qty || 1)) + '</b>' : '') + '</span>' +
    '<span class="m">' + icon('truck', 'gi-inline') + esc(truckName(b.truck)) + (b.driverId && driverName(b.driverId) ? ' · ' + icon('user', 'gi-inline') + esc(driverName(b.driverId)) : ' · driver not set') + '</span>' +
    '<span class="m">' + (inv ? 'Invoice ' + invNo(inv) + ' · ' + invStatus(inv) : b.status === 'Done' ? 'Awaiting invoice' : '') + '</span>' +
    (clash ? '<span class="m neg" style="grid-column:1/-1">' + (off ? truckName(b.truck) + ' is recorded as off the road this day' : 'Same truck booked twice this day') + '</span>' : '') + '</button></li>';
}
function calRange() {
  var a = S.calAnchor || today(), d = parseIso(a);
  if (S.calView === 'day') return { from: a, to: a, days: [a] };
  if (S.calView === 'week') { var st = addDays(a, -((d.getDay() + 6) % 7)), days = []; for (var k = 0; k < 7; k++) days.push(addDays(st, k)); return { from: st, to: days[6], days: days }; }
  var m1 = isoOf(new Date(d.getFullYear(), d.getMonth(), 1)), m2 = isoOf(new Date(d.getFullYear(), d.getMonth() + 1, 0)), lead = (parseIso(m1).getDay() + 6) % 7, ds = [];
  for (var x = addDays(m1, -lead); x <= m2 || ds.length % 7; x = addDays(x, 1)) ds.push(x);
  return { from: m1, to: m2, days: ds };
}
VIEWS.bookings = function () {
  if (isDriver()) $('title').textContent = 'Jobs';
  var all = (S.data.bookings || []).slice(), t = today(), cr = calRange(), ac = S.calAnchor || t;
  var upcoming = all.filter(function (b) { return bkActive(b) && b.date >= t; }), toInv = all.filter(function (b) { return b.status === 'Done' || (b.status === 'Booked' && b.date < t); });
  var completed = all.filter(function (b) { return b.status === 'Invoiced' || b.status === 'Done'; });
  var availToday = TRUCKS.filter(function (tr) { return !unavailableOn(tr, t) && !all.some(function (b) { return b.truck === tr && b.date === t && bkActive(b); }); });
  var h = (isDriver() ? faceIdHint() : '') + '<div class="mgrid" style="margin-bottom:12px">' +
    '<button class="mcard" data-bf="upcoming"><span class="ml">Upcoming</span><b>' + upcoming.length + '</b><span class="ms">' + upcoming.filter(function (b) { return b.status === 'Tentative'; }).length + ' tentative</span></button>' +
    '<button class="mcard" data-bf="toinvoice"><span class="ml">' + (isDriver() ? 'Past jobs' : 'To invoice') + '</span><b class="' + (toInv.length ? 'neg' : '') + '">' + toInv.length + '</b><span class="ms">Finished, not invoiced</span></button>' +
    '<button class="mcard" data-bf="done"><span class="ml">Completed</span><b>' + completed.length + '</b><span class="ms">All time</span></button>' +
    '<div class="mcard"><span class="ml">Trucks free today</span><b>' + availToday.length + ' of ' + TRUCKS.length + '</b><span class="ms">' + esc(TRUCKS.filter(function (tr) { return availToday.indexOf(tr) < 0; }).map(function (tr) { return tr.replace('DAF Truck ', 'DAF ') + (unavailableOn(tr, t) ? ' off road' : ' busy'); }).join(', ') || 'Both available') + '</span></div></div>';
  // calendar
  var dn = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var head = S.calView === 'month' ? MONTH[parseIso(cr.from).getMonth()] + ' ' + parseIso(cr.from).getFullYear() : S.calView === 'week' ? niceShort(cr.from) + ' – ' + niceShort(cr.to) : longDate(ac);
  var cell = function (d) {
    var day = all.filter(function (b) { return b.date === d && b.status !== 'Cancelled'; }), inMonth = S.calView !== 'month' || (d >= cr.from && d <= cr.to);
    var marks = TRUCKS.map(function (tr, ti) { var off = unavailableOn(tr, d), bs = day.filter(function (b) { return b.truck === tr; });
      var cl = off ? 'off' : bs.some(function (b) { return b.status === 'Booked' || b.status === 'Done' || b.status === 'Invoiced'; }) ? 'conf' : bs.length ? 'tent' : ''; return '<i class="cm t' + (ti + 1) + ' ' + cl + '" title="' + esc(truckName(tr)) + '"></i>'; }).join('');
    var pd = parseIso(d);
    return '<button class="cal-d' + (d === t ? ' today' : '') + (d === ac ? ' sel' : '') + (inMonth ? '' : ' out') + '" data-cal="' + d + '"><span class="cdn">' + (S.calView === 'month' ? '' : dn[(pd.getDay() + 6) % 7] + ' ') + pd.getDate() + '</span>' + (day.length ? '<span class="ccount">' + day.length + '</span>' : '<span class="ccount empty"></span>') + '<span class="cmarks">' + marks + '</span></button>';
  };
  h += '<div class="card cal"><div class="cal-top"><div class="seg mini">' + [['day', 'Day'], ['week', 'Week'], ['month', 'Month']].map(function (o) { return '<button data-cv="' + o[0] + '" aria-pressed="' + (S.calView === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>' +
    '<div class="cal-nav"><button class="arr" id="calPrev" aria-label="Previous">‹</button><button class="btn quiet" id="calToday">Today</button><button class="arr" id="calNext" aria-label="Next">›</button></div></div>' +
    '<div class="cal-head">' + esc(head) + '</div>' + (S.calView === 'month' ? '<div class="cal-grid wd">' + dn.map(function (x) { return '<span>' + x.charAt(0) + '</span>'; }).join('') + '</div>' : '') +
    (S.calView === 'day' ? '' : '<div class="cal-grid ' + S.calView + '">' + cr.days.map(cell).join('') + '</div>') +
    '<div class="cal-key small muted"><span><i class="cm conf"></i>Confirmed</span><span><i class="cm tent"></i>Tentative</span><span><i class="cm off"></i>Unavailable</span><span>Dots: ' + TRUCKS.map(function (tr, ti) { return (ti ? ', ' : '') + 'DAF ' + (ti + 1); }).join('') + ' (left to right)</span></div></div>';
  // jobs for the selected day (or the list filter)
  var dayJobs = all.filter(function (b) { return b.date === ac; }).sort(function (a, b) { return (a.time || '') < (b.time || '') ? -1 : 1; });
  var dayOff = TRUCKS.filter(function (tr) { return unavailableOn(tr, ac); });
  h += '<div class="kicker" style="margin:14px 0 6px">' + (ac === t ? 'Today · ' : '') + longDate(ac) + '</div>' + (dayOff.length ? '<div class="alert">' + dayOff.map(truckName).map(esc).join(', ') + ' recorded as unavailable (repairs or incident).</div>' : '') +
    '<div class="card flush"><ul class="list">' + (dayJobs.length ? dayJobs.map(bookingRow).join('') : '<li class="empty">No jobs on this day.' + (TRUCKS.length - dayOff.length ? ' ' + (TRUCKS.length - dayOff.length) + ' truck' + (TRUCKS.length - dayOff.length === 1 ? '' : 's') + ' available.' : '') + '</li>') + '</ul></div>';
  var list = all.filter(function (b) {
    if (S.bkFilter === 'upcoming') return bkActive(b) && b.date >= addDays(t, -1);
    if (S.bkFilter === 'toinvoice') return b.status === 'Done' || (b.status === 'Booked' && b.date < t);
    if (S.bkFilter === 'done') return b.status === 'Invoiced' || b.status === 'Done';
    return true;
  }).sort(function (a, b) { var k = S.bkFilter === 'upcoming' ? 1 : -1; return (a.date + (a.time || '')) < (b.date + (b.time || '')) ? -k : k; });
  var chips = [['upcoming', 'Coming up'], ['toinvoice', (isDriver() ? 'Past jobs' : 'To invoice') + (toInv.length ? ' (' + toInv.length + ')' : '')], ['done', 'Completed'], ['all', 'All']];
  var groups = {}, order = []; list.forEach(function (b) { if (!groups[b.date]) { groups[b.date] = []; order.push(b.date); } groups[b.date].push(b); });
  h += '<div class="toolbar" style="margin-top:16px"><button class="btn gold" id="newBk">+ ' + (isDriver() ? 'Report or book a job' : 'New booking') + '</button></div><div class="toolbar">' +
    chips.map(function (c) { return '<button class="chip" data-bf="' + c[0] + '" aria-pressed="' + (S.bkFilter === c[0]) + '">' + c[1] + '</button>'; }).join('') + '</div>' +
    (order.length ? order.slice(0, 40).map(function (d) { var rel = daysBetween(t, d), lab = rel === 0 ? 'Today' : rel === 1 ? 'Tomorrow' : rel === -1 ? 'Yesterday' : '';
      return '<div class="kicker" style="margin:14px 0 6px">' + (lab ? lab + ' · ' : '') + longDate(d) + '</div><div class="card flush"><ul class="list">' + groups[d].map(bookingRow).join('') + '</ul></div>'; }).join('')
      : '<div class="card empty">' + (S.bkFilter === 'upcoming' ? 'Nothing booked yet.' : 'Nothing here.') + '</div>');
  $('view').innerHTML = h;
  qa('[data-bf]').forEach(function (b) { b.onclick = function () { S.bkFilter = b.dataset.bf; render(); }; });
  qa('[data-cv]').forEach(function (b) { b.onclick = function () { S.calView = b.dataset.cv; render(); }; });
  qa('[data-cal]').forEach(function (b) { b.onclick = function () { S.calAnchor = b.dataset.cal; if (S.calView === 'month') S.calView = 'month'; render(); }; });
  var step = function (n) { var d = parseIso(ac); S.calAnchor = S.calView === 'day' ? addDays(ac, n) : S.calView === 'week' ? addDays(ac, 7 * n) : isoOf(new Date(d.getFullYear(), d.getMonth() + n, 1)); render(); };
  $('calPrev').onclick = function () { step(-1); }; $('calNext').onclick = function () { step(1); }; $('calToday').onclick = function () { S.calAnchor = t; render(); };
  bindFaceIdHint();
  $('newBk').onclick = function () { isDriver() ? newMenu() : bookingEditor(); };
  qa('[data-bk]').forEach(function (b) { b.onclick = function () { if (b._swiped) { b._swiped = false; return; } bookingSheet(S.data.bookings.find(function (x) { return x.id === b.dataset.bk; })); }; });
  bindSwipes();
};
function bookingSheet(b) {
  var drv = isDriver(), clash = bookingConflicts(b);
  var h = '<div class="card"><p style="margin:0"><b>' + esc(b.client) + '</b>' + (b.phone ? ' · <a href="tel:' + esc(b.phone) + '">' + esc(b.phone) + '</a>' : '') + '</p>' +
    '<p class="muted" style="margin:4px 0 0">' + longDate(b.date) + (b.time ? ' at ' + esc(b.time) : '') + ' · ' + esc(b.truck) + '</p>' +
    (b.route ? '<p style="margin:6px 0 0">' + esc(b.route) + (b.load ? ' · ' + esc(b.load) : '') + '</p>' : '') +
    (b.sailing ? '<p style="margin:6px 0 0">' + icon('ferry', 'gi-inline') + esc(b.sailing) + '</p>' : '') +
    (!drv && b.price ? '<p style="margin:6px 0 0">Agreed price: <b>' + ec2(b.price * (b.qty || 1)) + '</b></p>' : '') +
    (b.notes ? '<p class="small" style="white-space:pre-wrap;margin:8px 0 0">' + esc(b.notes) + '</p>' : '') +
    (b.reportedBy ? '<p class="small muted" style="margin:8px 0 0">Marked done by ' + esc(b.reportedBy) + (b.doneAt ? ' on ' + nice(b.doneAt.slice(0, 10)) : '') + '</p>' : '') +
    (clash ? '<div class="alert" style="margin:10px 0 0">' + esc(b.truck) + ' has another job booked on this day.</div>' : '') + '</div>';
  h += attachmentsCard('Photos and dockets', b.attachments, b.status !== 'Invoiced' && b.status !== 'Cancelled');
  if (b.status === 'Invoiced') h += '<button class="btn block" id="bkInv">Open the invoice</button>';
  else {
    if (b.status === 'Tentative' && !drv) h += '<button class="btn gold block" id="bkConf">Confirm booking</button><div style="height:10px"></div>';
    if (b.status === 'Booked') h += '<button class="btn gold block" id="bkDone">Mark job done</button><div style="height:10px"></div>';
    var bInv = b.invoiceId && S.data.invoices.find(function (i) { return i.id === b.invoiceId; });
    if (!drv && bInv) h += '<button class="btn quiet block" id="bkInv">' + icon('receipt', 'gi-inline') + ' Invoice ' + invNo(bInv) + (bInv.void ? ' (cancelled)' : ' · ' + invStatus(bInv)) + ' ›</button><div style="height:10px"></div>';
    else if (!drv && b.invoiceProblem && b.status !== 'Cancelled') h += '<div class="alert">' + icon('alarm', 'gi-inline') + ' Invoice not raised yet: ' + esc(b.invoiceProblem) + ' Edit the job to fix it.</div>';
    if (!drv && !bInv && b.status !== 'Cancelled') h += '<button class="btn ' + (b.status === 'Done' ? 'gold' : '') + ' block" id="bkMake">Create invoice from this job</button><div style="height:10px"></div>';
    h += '<button class="btn quiet block" id="bkMsg">' + icon('chat', 'gi-inline') + ' Messages about this job</button><div style="height:10px"></div>';
    if (b.status !== 'Cancelled') h += '<button class="btn quiet block" id="bkEdit">Edit</button><div style="height:10px"></div>';
    if (!drv) h += b.status === 'Cancelled' ? '<button class="btn quiet block" id="bkReopen">Reopen booking</button><div style="height:10px"></div><button class="btn danger block" id="bkDel">Delete booking</button>'
      : '<button class="btn danger block" id="bkCancel">Cancel booking</button>';
  }
  openSheet(b.status === 'Done' && !drv ? 'Job to invoice' : 'Job', h);
  bindAttachments({ kind: 'booking', id: b.id }, b.attachments);
  if ($('bkInv')) $('bkInv').onclick = function () { closeSheet(); go('invoice', b.invoiceId); };
  if ($('bkMsg')) $('bkMsg').onclick = function () { closeSheet(); S.thread = null; go('thread', 'job:booking:' + b.id); };
  if ($('bkConf')) $('bkConf').onclick = function () { api('setBookingStatus', { id: b.id, status: 'Booked' }, 'Saving…').then(function (r) { closeSheet(); toast('Booking confirmed.' + (r.result && r.result.linked ? ' ' + r.result.linked + '.' : '')); render(); }).catch(function () {}); };
  if ($('bkDone')) $('bkDone').onclick = function () {
    openSheet('Mark job done', '<p class="muted">' + esc(b.client) + ' · ' + esc(b.route || '') + '</p><label class="f"><span>Note (optional)</span><textarea id="bdN" placeholder="Delivered, signed by…"></textarea></label>' +
      '<p class="small muted">You can attach the delivery photo or signed docket afterwards.</p><button class="btn gold block" id="bdGo">Mark done</button>');
    $('bdGo').onclick = function () { api('setBookingStatus', { id: b.id, status: 'Done', note: $('bdN').value }, 'Saving…').then(function () { closeSheet(); toast('Job marked done.'); render(); }).catch(function () {}); };
  };
  if ($('bkMake')) $('bkMake').onclick = function () {
    var c = S.data.clients.find(function (x) { return x.name.toLowerCase() === (b.client || '').toLowerCase(); }) || { name: b.client, phone: b.phone };
    var dest = (b.route || '').split('→').pop().trim();
    invoiceEditor({ issueDate: today(), bookingId: b.id, lines: [{ date: b.date, truck: b.truck, route: b.route, category: b.category || 'Building Materials', load: b.load,
      title: b.title || (dest && b.route.indexOf('→') > 0 ? (/SVG/i.test(dest) ? 'Trucking to St Vincent' : 'Trucking to ' + dest) : ''), detail: '', qty: b.qty || 1, price: b.price || S.data.settings.defaultPrice, costs: b.costs || {} }],
      internalNotes: b.notes || '' }, c);
  };
  if ($('bkEdit')) $('bkEdit').onclick = function () { bookingEditor(b); };
  if ($('bkCancel')) $('bkCancel').onclick = function () { api('setBookingStatus', { id: b.id, status: 'Cancelled' }, 'Saving…').then(function () { closeSheet(); render(); }).catch(function () {}); };
  if ($('bkReopen')) $('bkReopen').onclick = function () { api('setBookingStatus', { id: b.id, status: 'Booked' }, 'Saving…').then(function () { closeSheet(); render(); }).catch(function () {}); };
  if ($('bkDel')) $('bkDel').onclick = function () { if (confirm('Delete this booking?')) api('deleteBooking', { id: b.id }, 'Deleting…').then(function () { closeSheet(); render(); }).catch(function () {}); };
}
function bookingEditor(b) {
  b = b || { date: today(), truck: 'DAF Truck 1' };
  var drv = isDriver(), editing = !!b.id, reporting = !editing && b.status === 'Done';
  var clients = S.data.clients.slice().sort(function (x, y) { return x.name.localeCompare(y.name); });
  var allRoutes = uniq(ROUTES.concat((S.data.bookings || []).map(function (x) { return x.route; })));
  var cs = b.costs || {};
  openSheet(editing ? 'Edit job' : reporting ? 'Report a finished job' : 'New booking',
    '<label class="f"><span>Customer</span><input id="bC" list="bcl" value="' + v(b.client) + '" autocomplete="off"></label>' + datalist('bcl', clients.map(function (x) { return x.name; })) +
    '<label class="f"><span>Customer phone</span><input id="bP" type="tel" value="' + v(b.phone) + '"></label>' +
    '<div class="cols"><label class="f"><span>Date</span><input type="date" id="bD" value="' + v(b.date) + '"></label><label class="f"><span>Time</span><input type="time" id="bT" value="' + v(b.time) + '"></label></div>' +
    '<div class="cols"><label class="f"><span>Truck</span><select id="bTr">' + truckOpts(b.truck) + '</select></label><label class="f"><span>Load</span>' + loadSelect('id="bLs"', b.load) + '</label></div>' + loadOther('id="bLo"', b.load) +
    '<label class="f"><span>Route</span>' + routeSelect('id="bRs"', b.route) + '</label>' + routeOther('id="bRo"', b.route) +
    (drv ? '' : '<label class="check' + (garbageLabel(rateFor(b.route)) ? '' : ' hidden') + '" id="bGw"><input type="checkbox" id="bG"> <span id="bGl">' + esc(garbageLabel(rateFor(b.route))) + '</span></label>') +
    '<label class="f"><span>Ferry / sailing</span><input id="bS" value="' + v(b.sailing) + '" placeholder="Boat name and departure time"></label>' +
    (drv ? '<div class="cols"><label class="f"><span>Fuel spent (EC$)</span><input id="bFu" inputmode="decimal" value="' + v(cs.fuel) + '"></label><label class="f"><span>Boat fare paid (EC$)</span><input id="bBo" inputmode="decimal" value="' + v(cs.boat) + '"></label></div>'
      : '<div class="cols"><label class="f"><span>Agreed price each (EC$)</span><input id="bPr" inputmode="decimal" value="' + v(b.price || (editing ? '' : S.data.settings.defaultPrice)) + '"' + (editing ? '' : ' data-auto="1"') + '></label><label class="f"><span>Quantity</span><input id="bQ" inputmode="decimal" value="' + v(b.qty || 1) + '"></label></div>' +
        '<label class="f"><span>Type of work</span><select id="bCat">' + opts(WORK_TYPES, b.category || 'Building Materials') + '</select></label>' +
        '<details class="costs"' + (lineCosts(b) ? ' open' : '') + '><summary>Expected costs (private)</summary><div class="cols">' +
        '<label class="f"><span>Driver fee</span><input id="bcD" inputmode="decimal" value="' + v(cs.driver) + '"' + (cs.driver ? '' : ' data-auto="1"') + '></label><label class="f"><span>Fuel</span><input id="bcF" inputmode="decimal" value="' + v(cs.fuel) + '"></label>' +
        '<label class="f"><span>Boat fare</span><input id="bcB" inputmode="decimal" value="' + v(cs.boat) + '"></label><label class="f"><span>Materials</span><input id="bcM" inputmode="decimal" value="' + v(cs.material) + '"></label>' +
        '<label class="f"><span>Loading</span><input id="bcL" inputmode="decimal" value="' + v(cs.loading) + '"></label><label class="f"><span>Other direct</span><input id="bcO" inputmode="decimal" value="' + v(cs.other) + '"></label></div>' +
        '<p class="small muted">Only the driver fee is always needed. Leave the others blank when the customer pays them.</p></details>' +
        (drivers().length ? '<label class="f"><span>Driver</span><select id="bDrv">' + driverOpts(b.driverId, b.truck || TRUCKS[0]) + '</select></label>' : '')) +
    (!drv && !reporting && (!editing || b.status === 'Booked' || b.status === 'Tentative') ? '<label class="f"><span>Status</span><select id="bSt"><option value="Booked"' + (b.status !== 'Tentative' ? ' selected' : '') + '>Confirmed</option><option value="Tentative"' + (b.status === 'Tentative' ? ' selected' : '') + '>Tentative</option></select></label>' : '') +
    '<label class="f"><span>Notes</span><textarea id="bN">' + v(b.notes) + '</textarea></label>' +
    (reporting ? '<p class="small muted">Saved as done. The office then turns it into an invoice. Attach the delivery photo once it is saved.</p>' : ''), 'Save');
  $('bLs').onchange = function () { $('bLo').closest('[data-load-wrap]').classList.toggle('hidden', this.value !== 'Other'); if (this.value === 'Other') $('bLo').focus(); };
  $('bRs').onchange = function () {
    $('bRo').closest('[data-other-wrap]').classList.toggle('hidden', this.value !== 'Other'); if (this.value === 'Other') $('bRo').focus();
    if ($('bGw')) { var gl = garbageLabel(rateFor(this.value)); $('bGw').classList.toggle('hidden', !gl); $('bGl').textContent = gl; if (!gl) $('bG').checked = false; }
    if ($('bPr')) applyRate(this.value, $('bPr'), $('bcD'), $('bG'));
  };
  if ($('bG')) $('bG').onchange = function () { $('bPr').dataset.auto = '1'; applyRate($('bRs').value, $('bPr'), null, this); };
  if ($('bPr')) { $('bPr').addEventListener('input', function () { delete this.dataset.auto; }); $('bcD').addEventListener('input', function () { delete this.dataset.auto; }); }
  $('bC').onchange = function () { var m = S.data.clients.find(function (x) { return x.name.toLowerCase() === this.value.trim().toLowerCase(); }, this); if (m && !$('bP').value) $('bP').value = m.phone || ''; };
  $('sheetGo').onclick = function () {
    var out = { id: b.id, status: b.status, client: $('bC').value, phone: $('bP').value, date: $('bD').value, time: $('bT').value, truck: $('bTr').value, load: $('bLs').value === 'Other' ? $('bLo').value.trim() : $('bLs').value, route: $('bRs').value === 'Other' ? $('bRo').value.trim() : $('bRs').value, sailing: $('bS').value, notes: $('bN').value, title: b.title };
    if (drv) out.costs = { fuel: $('bFu').value, boat: $('bBo').value };
    else Object.assign(out, { price: $('bPr').value, qty: $('bQ').value, category: $('bCat').value, costs: { driver: $('bcD').value, fuel: $('bcF').value, boat: $('bcB').value, material: $('bcM').value, loading: $('bcL').value, other: $('bcO').value }, driverId: $('bDrv') ? $('bDrv').value : '' });
    if ($('bSt')) out.status = $('bSt').value;
    api('saveBooking', { booking: out }, 'Saving…').then(function (res) {
      closeSheet(); var lk = res && res.result && res.result.linked; toast((reporting ? 'Job reported.' : 'Booking saved.') + (lk ? ' ' + lk + '.' : ''));
      if (!res.queued && S.view !== 'bookings') go('bookings'); else render();
    }).catch(function () {});
  };
}

/* ==================== fuel and mileage ==================== */
function fuelStats(truck, from, to) {
  var logs = (S.data.fuel || []).filter(function (f) { return f.truck === truck; }).sort(function (a, b) { return a.odometer - b.odometer; });
  var inRange = logs.filter(function (f) { return within(f.date, from, to); });
  // Full-tank method: distance since the previous fill divided by the litres of this fill.
  var km = 0, litres = 0, cost = 0;
  for (var i = 1; i < logs.length; i++) {
    if (!within(logs[i].date, from, to) || logs[i].full === false) continue;
    var d = logs[i].odometer - logs[i - 1].odometer; if (d <= 0) continue;
    km += d; litres += logs[i].litres; cost += logs[i].cost || 0;
  }
  return { logs: logs, inRange: inRange, km: km, kmPerL: litres ? km / litres : null, costPerKm: km && cost ? cost / km : null,
    litresTotal: inRange.reduce(function (t, f) { return t + f.litres; }, 0), costTotal: inRange.reduce(function (t, f) { return t + (f.cost || 0); }, 0),
    odometer: logs.length ? logs[logs.length - 1].odometer : null };
}
function odometerOf(truck) { var s = fuelStats(truck, null, null); return s.odometer; }
S.fuelTruck = 'all';
/** Km per litre for one fill-up: distance since the truck's previous fill divided by these litres (full fills only). */
function fillKmL(f) {
  if (f.full === false || !f.odometer || !f.litres) return null;
  var prev = (S.data.fuel || []).filter(function (x) { return x.truck === f.truck && x.odometer > 0 && x.odometer < f.odometer; }).sort(function (a, b) { return b.odometer - a.odometer; })[0];
  return prev ? (f.odometer - prev.odometer) / f.litres : null;
}
VIEWS.fuel = function () {
  var r = periodRange(S.period), vs = vehicles().filter(function (v) { return v.active !== false; }), sel = S.fuelTruck;
  if (sel !== 'all' && !vs.some(function (v) { return v.id === sel; })) sel = S.fuelTruck = 'all';
  var ids = sel === 'all' ? vs.map(function (v) { return v.id; }) : [sel], st = ids.map(function (id) { return { id: id, s: fuelStats(id, r.from, r.to) }; });
  var tot = st.reduce(function (a, x) { a.cost += x.s.costTotal; a.l += x.s.litresTotal; a.n += x.s.inRange.length; a.km += x.s.km; a.effL += x.s.kmPerL ? x.s.km / x.s.kmPerL : 0; return a; }, { cost: 0, l: 0, n: 0, km: 0, effL: 0 });
  var h = periodControl(render);
  if (vs.length > 1) h += '<div class="fu-filter">' + [['all', 'All trucks']].concat(vs.map(function (v) { return [v.id, v.nickname || v.id]; })).map(function (o) {
    return '<button data-fsel="' + esc(o[0]) + '" aria-pressed="' + (sel === o[0]) + '">' + (o[0] !== 'all' ? '<i class="fl-dot ' + truckTone(o[0]) + '"></i>' : '') + esc(o[1]) + '</button>'; }).join('') + '</div>';
  h += '<div class="fu-hero"><div class="fu-top"><span class="fl-k">' + (sel === 'all' ? 'Fuel bought' : esc(truckShort(sel))) + ' · ' + esc(periodLabel(S.period)) + '</span></div>' +
    '<div class="fu-big">' + ec(tot.cost) + '</div>' +
    '<div class="fu-tiles"><div><span>Litres</span><b>' + F0.format(tot.l) + '</b></div><div><span>Fill-ups</span><b>' + tot.n + '</b></div><div><span>km / L</span><b>' + (tot.effL ? (tot.km / tot.effL).toFixed(2) : '–') + '</b></div><div><span>Per litre</span><b>' + (tot.l ? ec2(tot.cost / tot.l) : '–') + '</b></div></div>' +
    '<button class="btn gold block fu-add" id="addFuel">+ Log a fill-up</button></div>';
  if (sel === 'all' && vs.length > 1) h += '<div class="fu-trucks">' + st.map(function (x) { var s = x.s, v = vehicles().find(function (y) { return y.id === x.id; }) || {};
    return '<button class="fu-truck ' + truckTone(x.id) + '" data-fsel="' + esc(x.id) + '"><div class="fu-th"><b>' + esc(v.nickname || x.id) + '</b><span>' + esc(v.nickname ? x.id : '') + '</span></div>' +
      '<div class="fu-amt">' + ec(s.costTotal) + '</div><div class="fu-sub">' + F0.format(s.litresTotal) + ' L · ' + s.inRange.length + (s.inRange.length === 1 ? ' fill-up' : ' fill-ups') + '</div>' +
      '<div class="fu-mini"><div><span>km/L</span><b>' + (s.kmPerL ? s.kmPerL.toFixed(2) : '–') + '</b></div><div><span>Per km</span><b>' + (s.costPerKm ? ec2(s.costPerKm) : '–') + '</b></div></div>' +
      '<div class="fu-odo">' + (s.odometer ? F0.format(s.odometer) + ' km on the clock' : 'No readings yet') + '</div></button>'; }).join('') + '</div>';
  if (sel !== 'all') { var e = effInfo(sel), s1 = st[0].s;
    h += '<div class="card fl-card"><div class="fl-h">Fuel efficiency</div>' + (e && e.series.length >= 2 ? '<div class="eff-hero"><div><b>' + e.last.kmL.toFixed(2) + '</b><span>km per litre, last fill-up</span></div><span class="eff-pill ' + (e.drop ? 'bad' : 'good') + '">' + (e.drop ? '▼ ' + Math.round((1 - e.last.kmL / e.avg) * 100) + '% below usual' : 'Normal') + '</span></div>' +
      sparkline(e.series.slice(-12).map(function (x) { return { v: x.kmL, bad: x.kmL < e.avg * 0.85 }; }), { label: 'Kilometres per litre at each fill-up' }) : '<p class="fl-note">The chart appears after two fill-ups with odometer readings.</p>') +
      '<div class="fu-mini wide"><div><span>Distance</span><b>' + (s1.km ? F0.format(s1.km) + ' km' : '–') + '</b></div><div><span>Cost per km</span><b>' + (s1.costPerKm ? ec2(s1.costPerKm) : '–') + '</b></div><div><span>Odometer</span><b>' + (s1.odometer ? F0.format(s1.odometer) : '–') + '</b></div></div></div>'; }
  var logs = (S.data.fuel || []).filter(function (f) { return within(f.date, r.from, r.to) && ids.indexOf(f.truck) >= 0; }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b.odometer - a.odometer; });
  h += '<div class="fu-lh"><span class="fl-h" style="margin:0">Fill-ups</span><span>' + logs.length + '</span></div>';
  if (!logs.length) h += '<div class="card empty">No fill-ups logged in this period. Log each fill-up with the odometer reading to track efficiency and mileage-based servicing.</div>';
  var groups = []; logs.forEach(function (f) { var k = f.date.slice(0, 7), g = groups[groups.length - 1]; if (!g || g.k !== k) groups.push(g = { k: k, rows: [], cost: 0, l: 0 }); g.rows.push(f); g.cost += f.cost || 0; g.l += f.litres || 0; });
  h += groups.map(function (g) { var d0 = parseIso(g.k + '-01');
    return '<div class="fu-mh"><b>' + MONTH[d0.getMonth()] + ' ' + d0.getFullYear() + '</b><span>' + ec(g.cost) + ' · ' + F0.format(g.l) + ' L</span></div><div class="card flush fu-list">' + g.rows.map(function (f) { var d = parseIso(f.date), k = fillKmL(f);
      return '<button class="fu-row" data-fu="' + f.id + '"><span class="fu-date ' + truckTone(f.truck) + '"><b>' + d.getDate() + '</b><i>' + MON[d.getMonth()] + '</i></span>' +
        '<span class="fu-mid"><b>' + esc(truckShort(f.truck)) + '<em>' + f.litres + ' L</em></b><span>' + F0.format(f.odometer) + ' km' + (f.station ? ' · ' + esc(f.station) : '') + (f.full === false ? ' · part fill' : '') + ((f.attachments || []).length ? ' · receipt' : '') + '</span></span>' +
        '<span class="fu-r"><b>' + (f.cost ? ec(f.cost) : '–') + '</b><span>' + (k ? k.toFixed(2) + ' km/L' : f.cost && f.litres ? ec2(f.cost / f.litres) + '/L' : '') + '</span></span></button>'; }).join('') + '</div>'; }).join('');
  h += '<p class="fl-note">Efficiency uses the full-tank method: the distance since the last fill-up divided by the litres needed to fill up again. Fuel logged here is for tracking; its cost still goes on each job or as a running expense, so it is not counted twice.</p>';
  $('view').innerHTML = h;
  $('addFuel').onclick = function () { fuelEditor(sel !== 'all' ? { truck: sel } : null); };
  qa('[data-fsel]').forEach(function (b) { b.onclick = function () { S.fuelTruck = b.dataset.fsel; render(); window.scrollTo(0, 0); }; });
  qa('[data-fu]').forEach(function (b) { b.onclick = function () { fuelEditor(S.data.fuel.find(function (f) { return f.id === b.dataset.fu; })); }; });
};
function fuelEditor(f) {
  var editing = !!(f && f.id); f = Object.assign({ date: today(), truck: TRUCKS[0], full: true }, f || {});
  var last = odometerOf(f.truck);
  openSheet(editing ? 'Edit fill-up' : 'Fuel fill-up',
    '<div class="cols"><label class="f"><span>Date</span><input type="date" id="fD" value="' + v(f.date) + '"></label><label class="f"><span>Truck</span><select id="fT">' + truckOpts(f.truck) + '</select></label></div>' +
    '<div class="cols"><label class="f"><span>Litres</span><input id="fL" inputmode="decimal" value="' + v(f.litres) + '"></label><label class="f"><span>Cost (EC$)</span><input id="fC" inputmode="decimal" value="' + v(f.cost) + '"></label></div>' +
    '<label class="f"><span>Odometer (km)</span><input id="fO" inputmode="numeric" value="' + v(f.odometer) + '" placeholder="' + (last ? 'Last reading ' + F0.format(last) : '') + '"></label>' +
    '<label class="check"><input type="checkbox" id="fF"' + (f.full !== false ? ' checked' : '') + '> Filled the tank to full</label>' +
    '<label class="f"><span>Station (optional)</span><input id="fS" value="' + v(f.station) + '"></label>' +
    (drivers().length ? '<label class="f"><span>Driver</span><select id="fDr">' + driverOpts(f.driverId, f.truck || TRUCKS[0]) + '</select></label>' : '') +
    '<div id="fWarn"></div><label class="f"><span>Receipt photo (optional)</span><input type="file" id="fR" accept="image/*" capture="environment"></label>' +
    (editing ? attachmentsCard('Receipt', f.attachments, true) : '') +
    '<p class="small muted">Fuel is a cost only when the business pays for it; customer-funded fuel is not entered here.</p>' +
    (!editing && !isDriver() ? '<label class="check"><input type="checkbox" id="fX"> Also record the cost as a running expense</label><p class="small muted" style="margin-top:-8px">Leave unticked if this fuel is already entered as a cost on the jobs it was used for.</p>' : '') +
    (editing ? '<button class="btn danger block" id="fDel">Delete entry</button>' : ''), 'Save');
  if (editing) bindAttachments({ kind: 'fuel', id: f.id }, f.attachments);
  var chk = function () { var o = odometerOf($('fT').value), val = num($('fO').value), l = num($('fL').value), c = num($('fC').value), w = [], bad = false;
    if (val && o && val < o && !editing) { w.push('Odometer is below the last reading for this truck (' + F0.format(o) + ' km).'); bad = true; }
    if (val && o && val - o > 3000) { w.push('That is ' + F0.format(val - o) + ' km since the last fill-up. Check the reading.'); bad = true; }
    if (l > 600) { w.push('More litres than a truck tank normally holds.'); bad = true; }
    if (l && c) w.push('Works out at ' + ec2(c / l) + ' a litre.');
    $('fWarn').innerHTML = w.length ? '<p class="small ' + (bad ? 'neg' : 'muted') + '">' + w.join(' ') + '</p>' : ''; };
  ['fO', 'fL', 'fC'].forEach(function (id) { $(id).addEventListener('input', chk); });
  $('fT').onchange = function () { var o = odometerOf(this.value); $('fO').placeholder = o ? 'Last reading ' + F0.format(o) : ''; chk(); };
  $('sheetGo').onclick = function () {
    api('saveFuel', { entry: { id: f.id, date: $('fD').value, truck: $('fT').value, litres: $('fL').value, cost: $('fC').value, odometer: $('fO').value, full: $('fF').checked, station: $('fS').value, driverId: $('fDr') ? $('fDr').value : '', asExpense: $('fX') ? $('fX').checked : false } }, 'Saving…')
      .then(function (res) {
        var fl = $('fR') && $('fR').files[0], id = f.id || (res && res.result && res.result.id);
        if (!fl || !id) { closeSheet(); toast('Fill-up saved.'); render(); return; }
        return shrinkImage(fl).then(function (data) { return api('uploadFile', { target: { kind: 'fuel', id: id }, file: { name: 'Fuel receipt ' + $('fD').value + '.jpg', type: 'image/jpeg', data: data, docType: 'Receipt' } }, 'Saving receipt…'); })
          .then(function () { closeSheet(); toast('Fill-up and receipt saved.'); render(); });
      }).catch(function () {});
  };
  if ($('fDel')) $('fDel').onclick = function () { if (confirm('Delete this entry?')) api('deleteFuel', { id: f.id }, 'Deleting…').then(function () { closeSheet(); render(); }).catch(function () {}); };
}

/* ==================== forecast and targets ==================== */
function forecast() {
  var f = facts(), t = today(), from = addDays(t, -90);
  var s = summarise(f, from, t), months = 90 / 30.44;
  var pace = s.net / months, perTrip = s.trips ? (s.income - s.jobCosts) / s.trips : 0, runPerMonth = s.overheads / months;
  var inv = startupTotal(), done = summarise(f, null, null).net, left = inv - done;
  var out = { pace: pace, perTrip: perTrip, runPerMonth: runPerMonth, left: left, trips: s.trips };
  function dateIn(monthsAhead) { var d = parseIso(t); d.setDate(d.getDate() + Math.round(monthsAhead * 30.44)); return MONTH[d.getMonth()] + ' ' + d.getFullYear(); }
  if (left > 0 && pace > 0) { out.months = left / pace; out.when = dateIn(out.months); }
  var extra = perTrip * 52 / 12;
  if (left > 0 && pace + extra > 0 && perTrip > 0) { out.monthsExtra = left / (pace + extra); out.whenExtra = dateIn(out.monthsExtra); }
  out.breakEven = perTrip > 0 ? Math.ceil(runPerMonth / perTrip) : null;
  return out;
}
function forecastCard() {
  if (!startupTotal()) return '';
  var fc = forecast();
  if (fc.left <= 0) return '';
  var body = fc.when
    ? 'At your pace over the last 90 days (' + ec(fc.pace) + ' net a month), start-up costs are paid back by <b>' + fc.when + '</b>' + (fc.months > 1 ? ', about ' + Math.round(fc.months) + ' months away' : '') + '.' +
      (fc.whenExtra ? ' One extra trip a week would bring that forward to <b>' + fc.whenExtra + '</b>.' : '')
    : 'Over the last 90 days the business has not made a net profit, so there is no payback date at the current pace.';
  return '<div class="card forecast"><div class="kicker">Payback forecast</div><p style="margin:6px 0 0">' + body + '</p>' +
    (fc.breakEven != null ? '<p class="small muted" style="margin:8px 0 0">Running costs average ' + ec(fc.runPerMonth) + ' a month; covering them takes about ' + fc.breakEven + (fc.breakEven === 1 ? ' trip' : ' trips') + ' a month at ' + ec(fc.perTrip) + ' net per trip.</p>' : '') + '</div>';
}
function targetTile() {
  var tgt = S.data.settings.monthlyTarget || 0;
  if (!tgt) return '';
  var m1 = today().slice(0, 8) + '01', s = summarise(facts(), m1, today()), p = Math.max(0, Math.min(1, s.net / tgt));
  var d = parseIso(today()), dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(), expected = d.getDate() / dim;
  return '<div class="card"><div class="card-head"><h2 style="margin:0">' + MONTH[d.getMonth()] + ' target</h2><span class="kicker">' + ec(s.net) + ' of ' + ec(tgt) + '</span></div>' +
    '<div class="meter"><span style="width:' + (p * 100) + '%"></span><i style="left:' + (expected * 100) + '%"></i></div>' +
    '<p class="small muted" style="margin:8px 0 0">' + (s.net >= tgt ? 'Target reached.' : ec(tgt - s.net) + ' to go with ' + (dim - d.getDate()) + ' days left. The marker shows where you would be on an even pace.') + '</p></div>';
}


/* ==================== Insights: six screens (K1 to K6) ==================== */
S.insTab = null; S.rollN = 6; S.tfSc = { vol: 0, fuel: 0, delay: 0, avail: 100 }; S.expo = 35; S.hlX = { trips: 1, contrib: null };
var INS_TABS = [['exec', 'Executive Overview', 'Key metrics and priority insights'], ['health', 'Financial Health', 'Profitability, capital recovery and cash flow'], ['rev', 'Revenue & Customers', 'Customer concentration, pricing and collections'],
  ['ops', 'Operations & Fleet', 'Truck utilisation, route performance and costs'], ['trends', 'Trends & Forecasts', 'Monthly performance and future scenarios'], ['actions', 'Action Centre', 'What to do next, each linked to the record']];
function legacyCards() { insightsLegacy(); var m = {}; qa('#view .card').forEach(function (c) { var k = c.querySelector('.kicker'); if (k) m[k.textContent.trim().toLowerCase()] = c.outerHTML; }); return m; }
function insActions() {
  var t = today(), out = [];
  liveInvoices().filter(function (i) { return invStatus(i) === 'Overdue'; }).sort(function (a, b) { return a.dueDate < b.dueDate ? -1 : 1; }).forEach(function (i) { var d = daysBetween(i.dueDate, t); out.push([d > 60 ? 3 : 2, 'money', 'Chase ' + esc(clientOf(i).name) + ' for ' + invNo(i), ec2(invBalance(i)) + ', ' + d + ' days past due', 'inv:' + i.id]); });
  var toInv = (S.data.bookings || []).filter(function (b) { return b.status === 'Done' || (b.status === 'Booked' && b.date < t); }); if (toInv.length) out.push([2, 'calendar', 'Invoice ' + toInv.length + ' finished ' + (toInv.length === 1 ? 'job' : 'jobs'), 'Done or past bookings with no invoice yet', 'go:bookings']);
  (S.data.reminders || []).forEach(function (r) { var d = r.due ? daysBetween(t, r.due) : null, km = r.dueKm && odometerOf(r.truck) ? r.dueKm - odometerOf(r.truck) : null; if ((d != null && d <= 14) || (km != null && km <= 500)) out.push([d != null && d < 0 || km != null && km < 0 ? 3 : 2, 'alarm', esc(r.type) + ' · ' + esc(truckName(r.truck)), d != null ? (d < 0 ? Math.abs(d) + ' days overdue' : 'due in ' + d + ' days') : F0.format(km) + ' km left', 'go:reminders']); });
  (S.data.incidents || []).filter(function (x) { return x.status !== 'Resolved'; }).forEach(function (x) { out.push([2, 'truck', 'Open incident: ' + esc(x.type) + ' (' + esc(x.truck) + ')', esc(x.status), 'veh:' + x.truck]); });
  (S.data.quotes || []).filter(function (q) { return q.status === 'Open' && daysBetween(q.issueDate, t) >= 5; }).forEach(function (q) { out.push([1, 'quote', 'Follow up quote ' + quoteNo(q), esc(clientOf(q).name) + ', open ' + daysBetween(q.issueDate, t) + ' days', 'quote:' + q.id]); });
  var lastMonthEnd = isoOf(new Date(parseIso(t).getFullYear(), parseIso(t).getMonth(), 0)).slice(0, 7);
  if (closedList().indexOf(lastMonthEnd) < 0) out.push([1, 'lock', 'Close ' + ymName(lastMonthEnd), 'Check its records, then close it so reports become final', 'go:monthend']);
  if (fcSettings().openingBalance == null) out.push([1, 'wallet', 'Confirm today\'s bank balance', 'Needed for the projected cash balance', 'go:cashflow']);
  vehicles().filter(function (v) { return !v.plate; }).forEach(function (v) { out.push([1, 'clip', 'Add ' + esc(v.id) + ' registration details', 'Plate, model and year are unconfigured', 'go:settings']); });
  return out.sort(function (a, b) { return b[0] - a[0]; });
}
VIEWS.insights = function () {
  var tab = S.insTab, f = facts(), t = today();
  if (!tab) {
    $('view').innerHTML = '<div class="ins-grid">' + INS_TABS.map(function (x, k) { return '<button class="card ins-tile" data-it="' + x[0] + '"><span class="ins-n">0' + (k + 1) + '</span><b>' + x[1] + '</b><span class="small muted">' + x[2] + '</span></button>'; }).join('') + '</div><p class="small muted">Every figure links to the records it comes from and uses the same calculations as the reports.</p>';
    qa('[data-it]').forEach(function (b) { b.onclick = function () { S.insTab = b.dataset.it; window.scrollTo(0, 0); render(); }; }); return;
  }
  var L = legacyCards(), pick = function (k) { return L[k] || ''; }, h = '<div class="ins-nav"><button class="btn link" id="insBack">‹ All insights</button><div class="ins-chips">' + INS_TABS.map(function (x) { return '<button class="chip" data-it="' + x[0] + '" aria-pressed="' + (tab === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div></div>';
  var r = periodRange(S.period), pr = previousRange(S.period), cur = summarise(f, r.from, r.to), prev = pr ? summarise(f, pr.from, pr.to) : null;
  if (tab === 'exec') {
    var obs = [];
    var od = liveInvoices().filter(function (i) { return invStatus(i) === 'Overdue'; }), odAmt = od.reduce(function (a, i) { return a + invBalance(i); }, 0);
    if (odAmt) obs.push([3, 'money', 'neg', ec(odAmt) + ' overdue', od.length + ' invoices past due; oldest ' + daysBetween(od.map(function (i) { return i.dueDate; }).sort()[0], t) + ' days. Period: today.', 'odinv']);
    if (prev && (prev.trips || prev.costs)) { var dn = cur.net - prev.net; if (Math.abs(dn) > 500) obs.push([2, 'trend', dn > 0 ? 'pos' : 'neg', 'Operating profit ' + (dn > 0 ? 'up ' : 'down ') + ec(Math.abs(dn)), esc(periodLabel(S.period)) + ' against ' + esc(prevLabel(S.period).toLowerCase()) + ': ' + ec(prev.net) + ' to ' + ec(cur.net) + '.', 'monthly']);
      if (!isNaN(cur.margin) && !isNaN(prev.margin) && Math.abs(cur.margin - prev.margin) >= 0.1) obs.push([2, 'chart', cur.margin > prev.margin ? 'pos' : 'warn', 'Margin ' + pct(cur.margin), 'From ' + pct(prev.margin) + ' in ' + esc(prevLabel(S.period).toLowerCase()) + '.', 'monthly']); }
    var s365 = summarise(f, addDays(t, -364), t), cs = groupStats(s365.jobs, 'client').sort(function (a, b) { return b.income - a.income; });
    if (cs.length && s365.income && cs[0].income / s365.income > 0.35) obs.push([2, 'users', 'warn', esc(cs[0].name) + ': ' + pct(cs[0].income / s365.income) + ' of revenue', 'Largest customer over the last 12 months.', 'custreport']);
    TRUCKS.forEach(function (tr) { if (!summarise(f, addDays(t, -89), t).jobs.some(function (j) { return j.truck === tr; })) obs.push([2, 'truck', 'warn', 'No trips recorded for ' + esc(truckName(tr)), 'In the most recent 90 days. Review fleet records.', 'fleet']); });
    insActions().filter(function (a) { return a[0] >= 3; }).slice(0, 2).forEach(function (a) { if (a[4].indexOf('inv:') !== 0) obs.push([3, a[1], 'neg', a[2], a[3], a[4].replace('go:', '')]); });
    h += periodControl(render) + '<div class="mgrid" style="margin-bottom:12px"><div class="mcard"><span class="ml">Revenue</span><b>' + ec(cur.income) + '</b>' + (prev ? chg(cur.income, prev.income) : '') + '</div><div class="mcard"><span class="ml">Operating profit</span><b>' + ec(cur.net) + '</b>' + (prev ? chg(cur.net, prev.net) : '') + '</div>' +
      '<div class="mcard"><span class="ml">Owed to you</span><b>' + ec(liveInvoices().reduce(function (a, i) { return a + invBalance(i); }, 0)) + '</b></div><div class="mcard"><span class="ml">Trips</span><b>' + cur.trips + '</b>' + (prev ? chg(cur.trips, prev.trips, { count: true }) : '') + '</div></div>' +
      '<div class="card"><h2>What Matters Now</h2><ul class="obs">' + (obs.length ? obs.sort(function (a, b) { return b[0] - a[0]; }).map(function (o) { return '<li class="' + o[2] + '">' + icon(o[1], 'gi-obs') + '<div><b>' + o[3] + '</b><p>' + o[4] + '</p><button class="btn link pl-link" data-ig="' + o[5] + '">Review records ›</button></div></li>'; }).join('') : '<li class="info">' + icon('checkc', 'gi-obs') + '<div><b>Nothing urgent</b><p>No overdue money, fleet exceptions or big swings in this period.</p></div></li>') + '</ul></div>';
  } else if (tab === 'health') {
    var s90 = summarise(f, addDays(t, -89), t), p90 = summarise(f, addDays(t, -179), addDays(t, -90)), inv0 = startupTotal(), cum = summarise(f, null, null).net, per = s90.trips ? (s90.income - s90.jobCosts) / s90.trips : 0;
    if (S.hlX.contrib == null) S.hlX.contrib = Math.round(per);
    var monthly = s90.net / (90 / 30.44), extra = S.hlX.trips * 4.33 * S.hlX.contrib, mLeft = inv0 - cum > 0 && monthly + extra > 0 ? Math.ceil((inv0 - cum) / (monthly + extra)) : null;
    h += '<div class="card cap-hero"><div class="kicker">Capital performance</div><div class="mgrid" style="margin-top:8px"><div class="mcard"><span class="ml">Initial investment</span><b>' + ec(inv0) + '</b></div><div class="mcard"><span class="ml">Cumulative profit</span><b>' + ec(cum) + '</b></div><div class="mcard"><span class="ml">Profit / investment</span><b>' + pct(cum / inv0) + '</b><span class="ms">Not evidence that cash has been returned</span></div>' +
      '<div class="mcard"><span class="ml">Profit margin</span><b>' + pct(s90.margin) + '</b>' + (!isNaN(p90.margin) ? chg(s90.margin, p90.margin, { pts: true }) : '') + '<span class="ms">Last 90 days vs the 90 before</span></div></div></div>' +
      pick('payback forecast') + pick('costs') +
      '<div class="card"><h2>Investment Scenario</h2><p class="small muted" style="margin-top:0">Adjust the assumptions. Straight-line accounting-profit scenario only; not a cash payback forecast.</p>' +
      '<label class="f"><span>Extra trips per week: <b id="hxT">' + S.hlX.trips + '</b></span><input type="range" id="hxTr" min="0" max="10" step="1" value="' + S.hlX.trips + '"></label>' +
      '<label class="f"><span>Contribution per additional trip: <b id="hxC">' + ec(S.hlX.contrib) + '</b></span><input type="range" id="hxCr" min="0" max="3000" step="50" value="' + S.hlX.contrib + '"></label>' +
      '<div class="mgrid"><div class="mcard"><span class="ml">Monthly profit assumption</span><b id="hxM">' + ec(monthly + extra) + '</b></div><div class="mcard"><span class="ml">Estimated months remaining</span><b id="hxL">' + (inv0 - cum <= 0 ? 'Reached' : mLeft || 'Not reached') + '</b></div></div><p class="small muted">Excludes additional costs, taxes and further investment.</p></div>' +
      '<div class="card"><h2>Profit, Receipts and Cash</h2><table><tbody><tr><td>Operating profit, last 90 days</td><td class="n">' + ec(s90.net) + '</td></tr><tr><td>Cash received from customers</td><td class="n">' + ec(s90.received) + '</td></tr><tr><td>Owed to you now</td><td class="n">' + ec(liveInvoices().reduce(function (a, i) { return a + invBalance(i); }, 0)) + '</td></tr><tr><td>Bank balance confirmed</td><td class="n">' + (fcSettings().openingBalance != null ? ec(fcSettings().openingBalance) + ' on ' + nice(fcSettings().openingDate) : 'Not confirmed') + '</td></tr><tr><td>Forecast net movement, 30 days (base)</td><td class="n">' + ec(cashflowData(30, 'base').tin - cashflowData(30, 'base').tout) + '</td></tr></tbody></table><p class="small muted">Profit, cash received, cash in the bank and forecasts are different things and are kept separate.</p></div>';
  } else if (tab === 'rev') {
    var s365b = summarise(f, addDays(t, -364), t), csb = groupStats(s365b.jobs, 'client').sort(function (a, b) { return b.income - a.income; }), top = csb[0];
    var cut = top ? top.income * S.expo / 100 : 0;
    h += pick('customers') + (top ? '<div class="card"><h2>Revenue Exposure Scenario</h2><label class="f"><span>Reduction in ' + esc(top.name) + ' work: <b id="exV">' + S.expo + '%</b></span><input type="range" id="exR" min="0" max="100" step="5" value="' + S.expo + '"></label>' +
      '<div class="mcard"><span class="ml">Potential total revenue reduction</span><b id="exO">' + pct(cut / s365b.income) + '</b><span class="ms" id="exA">' + ec(cut) + ' a year</span></div><p class="small muted">Assumes other customers\' revenue stays the same. Last 12 months.</p></div>' : '') +
      pick('getting paid') + pick('pricing');
    var hist = []; groupStats(s365b.jobs, 'client').forEach(function (g) { var js = s365b.jobs.filter(function (j) { return j.client === g.name && j.route; });
      uniq(js.map(function (j) { return j.route; })).forEach(function (rt) { var rj = js.filter(function (j) { return j.route === rt; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }); if (rj.length < 3) return; var last = rj[rj.length - 1].price, avg = rj.slice(0, -1).reduce(function (a, j) { return a + j.price; }, 0) / (rj.length - 1); if (Math.abs(last - avg) > 50) hist.push([g, rt, last, avg, rj.length]); }); });
    h += '<div class="card"><h2>Agreed Price Changes</h2>' + (hist.length ? '<ul class="obs">' + hist.map(function (x) { return '<li class="' + (x[2] < x[3] ? 'warn' : 'pos') + '">' + icon('route', 'gi-obs') + '<div><b>' + esc(x[0].name) + ' · ' + esc(x[1].replace('SVG → ', '')) + '</b><p>Latest price ' + ec(x[2]) + ' against an earlier average of ' + ec(x[3]) + ' (' + x[4] + ' jobs). Check whether the change was agreed.</p></div></li>'; }).join('') + '</ul>' : '<p class="muted">No customer\'s price on a route has changed from their own earlier average.</p>') +
      '<p class="small muted">Compares each customer\'s own historical prices, not just today\'s standard route prices.</p></div>' +
      '<div class="card"><h2>Customers</h2><ul class="list">' + csb.slice(0, 8).map(function (g) { var c = S.data.clients.find(function (x) { return x.name === g.name; }); return '<li><button class="row-btn" data-c="' + (c ? c.id : '') + '"><span class="t">' + esc(g.name) + '</span><span class="a">' + ec(g.income) + '</span><span class="m">' + g.trips + ' trips · ' + pct(g.margin) + ' margin</span><span></span></button></li>'; }).join('') + '</ul></div>';
  } else if (tab === 'ops') {
    var r90 = { from: addDays(t, -89), to: t }, s9 = summarise(f, r90.from, r90.to), ts = truckStats(r90, s9);
    h += '<div class="card"><h2>Fleet Comparison · last 90 days</h2><div class="scroll-x"><table><thead><tr><th>Measure</th>' + ts.map(function (x) { return '<th class="n">' + esc(x.short) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      [['Recorded trips', function (x) { return x.trips; }], ['Reported net result', function (x) { return ec(x.net); }], ['Working days', function (x) { return x.work; }], ['Off the road', function (x) { return x.off + ' days'; }], ['No recorded work (unknown)', function (x) { return x.idle + ' days'; }],
       ['Revenue per available truck-day', function (x) { return x.span - x.off ? ec(x.income / (x.span - x.off)) : '–'; }], ['Contribution per working day', function (x) { return x.work ? ec(x.net / x.work) : '–'; }],
       ['Maintenance cost / km', function (x) { var km = kmIn(x.t, r90.from, r90.to); return km ? ec(x.maintCost / km) : 'Unknown'; }], ['Breakdowns and incidents', function (x) { return (S.data.incidents || []).filter(function (i) { return i.truck === x.t && i.date >= r90.from; }).length; }],
       ['Fuel efficiency', function (x) { var st = fuelStats(x.t, r90.from, r90.to); return st && st.kmPerL ? st.kmPerL.toFixed(2) + ' km/L' : 'Unknown'; }]].map(function (m) { return '<tr><td>' + m[0] + '</td>' + ts.map(function (x) { return '<td class="n">' + m[1](x) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' +
      '<p class="small muted">No recorded work does not establish whether a truck was available, so it is shown as unknown rather than idle.</p></div>' + pick('trucks') + pick('routes');
  } else if (tab === 'trends') {
    var n = S.rollN, endM = isoOf(new Date(parseIso(t).getFullYear(), parseIso(t).getMonth() + 1, 0)), stM = addMonths(t.slice(0, 8) + '01', -(n - 1));
    var curW = summarise(f, stM, endM), prvW = summarise(f, addMonths(stM, -n), addDays(stM, -1)), yoy = summarise(f, shiftYear(stM, -1), shiftYear(endM, -1));
    var sc = S.tfSc, s90c = summarise(f, addDays(t, -89), t), mRev = s90c.income / 3, mDir = s90c.jobCosts / 3, mRun = s90c.overheads / 3, fuelShare = (Calc.costSplit(s90c.jobs).fuel / 3) + (Calc.expenseSplit(s90c.exps).Fuel || 0) / 3;
    var vol = (1 + sc.vol / 100) * (sc.avail / 100), pRev = mRev * vol, pDir = (mDir - Calc.costSplit(s90c.jobs).fuel / 3) * vol + (Calc.costSplit(s90c.jobs).fuel / 3) * vol * (1 + sc.fuel / 100), pRun = mRun + ((Calc.expenseSplit(s90c.exps).Fuel || 0) / 3) * (sc.fuel / 100);
    h += '<div class="card"><h2>Performance Trends</h2><div class="seg mini" style="margin-bottom:10px">' + [3, 6, 12].map(function (k) { return '<button data-roll="' + k + '" aria-pressed="' + (n === k) + '">Rolling ' + k + ' months</button>'; }).join('') + '</div><div class="mgrid">' +
      '<div class="mcard"><span class="ml">Revenue</span><b>' + ec(curW.income) + '</b>' + chg(curW.income, prvW.income) + '<span class="ms">vs previous ' + n + ' months</span></div><div class="mcard"><span class="ml">Operating profit</span><b>' + ec(curW.net) + '</b>' + chg(curW.net, prvW.net) + '</div>' +
      '<div class="mcard"><span class="ml">Costs</span><b>' + ec(curW.costs) + '</b>' + chg(curW.costs, prvW.costs, { invert: true }) + '</div><div class="mcard"><span class="ml">Same months last year</span><b>' + (yoy.trips ? ec(yoy.income) : 'No data') + '</b><span class="ms">' + (yoy.trips ? 'Revenue' : 'Year-on-year needs a full prior year') + '</span></div></div><div class="chart-box" style="margin-top:10px"><canvas id="cRoll"></canvas></div></div>' +
      '<div class="card"><h2>Projections · next 3 months</h2><p class="small muted" style="margin-top:0">Starts from the last 90 days. Move the sliders to test realistic changes; nothing here is a promise.</p>' +
      [['vol', 'Trip volume and demand', -50, 50, 5, '%'], ['fuel', 'Fuel price', -30, 50, 5, '%'], ['delay', 'Customer payment delay', 0, 60, 5, ' days'], ['avail', 'Truck availability', 50, 100, 5, '%']].map(function (x) { return '<label class="f"><span>' + x[1] + ': <b>' + (x[0] !== 'avail' && x[0] !== 'delay' && sc[x[0]] > 0 ? '+' : '') + sc[x[0]] + x[5] + '</b></span><input type="range" data-tf="' + x[0] + '" min="' + x[2] + '" max="' + x[3] + '" step="' + x[4] + '" value="' + sc[x[0]] + '"></label>'; }).join('') +
      '<div class="scroll-x"><table><thead><tr><th>Projection</th><th class="n">Per month</th><th class="n">3 months</th></tr></thead><tbody>' +
      [['Revenue', pRev], ['Costs', pDir + pRun], ['Operating profit', pRev - pDir - pRun], ['Cash collected', pRev * Math.max(0, 1 - sc.delay / 90)]].map(function (x) { return '<tr><td>' + x[0] + '</td><td class="n">' + ec(x[1]) + '</td><td class="n">' + ec(x[1] * 3) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      '<p class="small muted">Cash collected assumes payment delays push part of the revenue past the 3-month window. Fuel price applies to fuel the business pays for.</p></div>' + pick('seasons');
  } else {
    var acts = insActions();
    h += '<div class="card"><h2>Action Centre</h2><p class="small muted" style="margin-top:0">Ranked by urgency. Tap to open the record.</p><ul class="list">' + (acts.length ? acts.map(function (a) { return '<li><button class="row-btn" data-act="' + esc(a[4]) + '">' + tileIcon(a[1]) + '<span><span class="t">' + a[2] + '</span><br><span class="m">' + a[3] + '</span></span><span class="pill ' + (a[0] >= 3 ? 'Overdue' : a[0] === 2 ? 'Unpaid' : 'muted') + '">' + (a[0] >= 3 ? 'Urgent' : a[0] === 2 ? 'Soon' : 'Tidy-up') + '</span></button></li>'; }).join('') : '<li class="empty">Nothing needs doing right now.</li>') + '</ul></div>';
  }
  $('view').innerHTML = h;
  $('insBack').onclick = function () { S.insTab = null; render(); };
  qa('[data-it]').forEach(function (b) { b.onclick = function () { S.insTab = b.dataset.it; render(); }; });
  qa('[data-ig]').forEach(function (b) { b.onclick = function () { var k = b.dataset.ig; if (k === 'odinv') { S.invFilter = 'overdue'; go('invoices'); } else go(k); }; });
  qa('[data-igo]').forEach(function (b) { b.onclick = function () { go(b.dataset.igo); }; });
  qa('[data-c]').forEach(function (b) { b.onclick = function () { if (b.dataset.c) go('client', b.dataset.c); }; });
  qa('[data-roll]').forEach(function (b) { b.onclick = function () { S.rollN = +b.dataset.roll; render(); }; });
  qa('[data-tf]').forEach(function (b) { b.onchange = function () { S.tfSc[b.dataset.tf] = +b.value; render(); }; });
  qa('[data-act]').forEach(function (b) { b.onclick = function () { var a = b.dataset.act, p = a.split(':'); if (p[0] === 'inv') go('invoice', p[1]); else if (p[0] === 'quote') go('quote', p[1]); else if (p[0] === 'veh') go('vehicle', p.slice(1).join(':')); else go(p[1]); }; });
  if ($('exR')) $('exR').oninput = function () { S.expo = +this.value; var s3 = summarise(f, addDays(t, -364), t), tp = groupStats(s3.jobs, 'client').sort(function (a, b) { return b.income - a.income; })[0], c2 = tp.income * S.expo / 100; $('exV').textContent = S.expo + '%'; $('exO').textContent = pct(c2 / s3.income); $('exA').textContent = ec(c2) + ' a year'; };
  var upd = function () { var s9 = summarise(f, addDays(t, -89), t), inv1 = startupTotal(), cm = summarise(f, null, null).net, mo = s9.net / (90 / 30.44) + S.hlX.trips * 4.33 * S.hlX.contrib;
    $('hxT').textContent = S.hlX.trips; $('hxC').textContent = ec(S.hlX.contrib); $('hxM').textContent = ec(mo); $('hxL').textContent = inv1 - cm <= 0 ? 'Reached' : mo > 0 ? Math.ceil((inv1 - cm) / mo) : 'Not reached'; };
  if ($('hxTr')) { $('hxTr').oninput = function () { S.hlX.trips = +this.value; upd(); }; $('hxCr').oninput = function () { S.hlX.contrib = +this.value; upd(); }; }
  if ($('cRoll')) { var mb = []; for (var k = S.rollN - 1; k >= 0; k--) { var a0 = addMonths(t.slice(0, 8) + '01', -k), a1 = isoOf(new Date(parseIso(a0).getFullYear(), parseIso(a0).getMonth() + 1, 0)), sm = summarise(f, a0, a1), ly = summarise(f, shiftYear(a0, -1), shiftYear(a1, -1)); mb.push({ l: MON[parseIso(a0).getMonth()], rev: sm.income, net: sm.net, ly: ly.income }); }
    chart('cRoll', { data: { labels: mb.map(function (x) { return x.l; }), datasets: [{ type: 'bar', label: 'Revenue', data: mb.map(function (x) { return round2(x.rev); }), backgroundColor: COLORS.navy, borderRadius: 4 }, { type: 'line', label: 'Operating profit', data: mb.map(function (x) { return round2(x.net); }), borderColor: COLORS.gold, backgroundColor: COLORS.gold, tension: 0 }].concat(mb.some(function (x) { return x.ly; }) ? [{ type: 'line', label: 'Revenue last year', data: mb.map(function (x) { return round2(x.ly); }), borderColor: COLORS.grey, borderDash: [5, 4], pointRadius: 0, tension: 0 }] : []) },
      options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } }, tooltip: moneyTip() }, scales: { y: { ticks: moneyTicks() }, x: { grid: { display: false } } } } }); }
};

/* ==================== drivers and pay ==================== */
VIEWS.driverpay = function () {
  var f = facts(), ds = drivers(), pays = Calc.driverPayments(S.data), ro = isViewOnly(), autoPay = S.data.settings.autoDriverPay !== false;
  var unJobs = f.jobs.filter(function (j) { return (Number(j.costs.driver) || 0) > 0 && (!j.driverId || !ds.some(function (d) { return d.id === j.driverId; })); }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  var unassigned = unJobs.reduce(function (a, j) { return a + (Number(j.costs.driver) || 0); }, 0);
  var totFees = 0, totPaid = 0;
  var cards = ds.filter(function (d) { return d.active !== false || f.jobs.some(function (j) { return j.driverId === d.id; }); }).map(function (d) {
    var jobs = f.jobs.filter(function (j) { return j.driverId === d.id; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }), fees = jobs.reduce(function (a, j) { return a + (Number(j.costs.driver) || 0); }, 0);
    var mine = pays.filter(function (p) { return p.driverId === d.id; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }), paid = mine.reduce(function (a, p) { return a + p.amount; }, 0);
    totFees += fees; totPaid += paid; var first = esc(d.name.split(' ')[0]), open = !!(S.dpOpen || {})[d.id];
    return '<div class="card"><div class="card-head"><h2 style="margin:0">' + esc(d.name) + (d.active === false ? ' <span class="pill muted">Retired</span>' : '') + '</h2><span class="kicker">' + jobs.length + (jobs.length === 1 ? ' job' : ' jobs') + '</span></div>' +
      '<table><tbody><tr><td>Driver fees earned</td><td class="n">' + ec2(fees) + '</td></tr><tr><td>Paid to ' + first + '</td><td class="n">' + ec2(paid) + '</td></tr>' +
      '<tr class="total"><td>' + (fees - paid >= 0 ? (autoPay ? 'Due when customers pay' : 'Still owed') : 'Paid in advance') + '</td><td class="n ' + (fees - paid > 0.004 ? 'neg' : '') + '">' + ec2(Math.abs(fees - paid)) + '</td></tr></tbody></table>' +
      '<button class="btn quiet block rt-tog" data-dpo="' + d.id + '">' + (open ? 'Hide jobs and payments ▴' : 'Show jobs and payments ▾') + '</button>' +
      (open ? '<h3 class="rep-h">Jobs</h3>' + (jobs.length ? '<ul class="list">' + jobs.map(function (j) { return '<li><button class="row-btn" data-dpinv="' + j.inv.id + '"><span class="t">' + esc(j.route || j.title) + '</span><span class="a">' + ec2(Number(j.costs.driver) || 0) + '</span><span class="m">' + nice(j.date) + ' · ' + invNo(j.inv) + ' · ' + esc(j.client) + ' · ' + esc(truckName(j.truck)) + '</span><span></span></button></li>'; }).join('') + '</ul>' : '<p class="muted">No jobs with ' + first + ' chosen yet.</p>') +
        '<h3 class="rep-h">Payments</h3>' + (mine.length ? '<ul class="list">' + mine.map(function (p) { return '<li><button class="row-btn" ' + (p.auto ? 'data-dpinv="' + p.invoiceId + '"' : 'data-dp="' + p.id + '"') + '><span class="t">' + nice(p.date) + '</span><span class="a">' + ec2(p.amount) + '</span><span class="m">' + (p.auto ? 'With invoice #' + String(p.invoiceNo).padStart(3, '0') + (p.method ? ' · ' + esc(p.method) : '') : esc(p.method) + (p.paidBy ? ' · paid by ' + esc(p.paidBy) : '') + (p.note ? ' · ' + esc(p.note) : '')) + '</span><span></span></button></li>'; }).join('') + '</ul>' : '<p class="muted">No payments recorded yet.</p>') : '') +
      (ro ? '' : '<button class="btn ' + (autoPay ? 'link' : 'gold') + ' block" data-dpnew="' + d.id + '"' + (fees - paid > 0.004 ? ' data-owed="' + round2(fees - paid) + '"' : '') + '>' + (autoPay ? 'Record an advance or extra payment' : 'Record payment to ' + first) + '</button>') + '</div>';
  }).join('');
  // Driver pay for one month: fees earned on that month's jobs, and money actually paid to drivers in it
  var withData = uniq(f.jobs.filter(function (j) { return (Number(j.costs.driver) || 0) > 0; }).map(function (j) { return String(j.date).slice(0, 7); }).concat(pays.map(function (p) { return String(p.date).slice(0, 7); }))).filter(Boolean).sort().reverse();
  var months = uniq([today().slice(0, 7)].concat(withData)).sort().reverse();
  // Opens on this month, or the latest month with driver pay if this month has none yet
  var ym = S.dpMonth || (withData.indexOf(today().slice(0, 7)) >= 0 || !withData.length ? today().slice(0, 7) : withData[0]), mFrom = ym + '-01', mTo = isoOf(new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0));
  var mLabel = function (m) { var d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 1); return MONTH[d.getMonth()] + ' ' + d.getFullYear(); };
  var mJobs = f.jobs.filter(function (j) { return j.date >= mFrom && j.date <= mTo && (Number(j.costs.driver) || 0) > 0; }), mPays = pays.filter(function (p) { return p.date >= mFrom && p.date <= mTo; });
  var feeOf = function (js) { return js.reduce(function (a, j) { return a + (Number(j.costs.driver) || 0); }, 0); }, paidOf = function (ps) { return ps.reduce(function (a, p) { return a + p.amount; }, 0); };
  var mRows = ds.map(function (d) { var js = mJobs.filter(function (j) { return j.driverId === d.id; }), ps = mPays.filter(function (p) { return p.driverId === d.id; }); return { name: d.name, jobs: js.length, fees: feeOf(js), paid: paidOf(ps) }; }).filter(function (r) { return r.jobs || r.paid; });
  var mNo = mJobs.filter(function (j) { return !j.driverId || !ds.some(function (d) { return d.id === j.driverId; }); });
  if (mNo.length) mRows.push({ name: 'No driver chosen', jobs: mNo.length, fees: feeOf(mNo), paid: 0, none: true });
  var mFees = feeOf(mJobs), mPaid = paidOf(mPays);
  var h = '<div class="card"><div class="card-head"><h2 style="margin:0">Driver pay by month</h2><select id="dpMon" aria-label="Month">' + months.map(function (m) { return '<option value="' + m + '"' + (m === ym ? ' selected' : '') + '>' + mLabel(m) + '</option>'; }).join('') + '</select></div>' +
    '<div class="mgrid" style="margin-top:10px"><div class="mcard"><span class="ml">Driver fees for ' + esc(mLabel(ym)) + '</span><b>' + ec(mFees) + '</b><span class="ms">' + mJobs.length + (mJobs.length === 1 ? ' job' : ' jobs') + ' in the month</span></div>' +
    '<div class="mcard"><span class="ml">Paid to drivers in ' + esc(mLabel(ym)) + '</span><b>' + ec(mPaid) + '</b><span class="ms">' + mPays.length + (mPays.length === 1 ? ' payment recorded' : ' payments recorded') + '</span></div></div>' +
    (mRows.length ? '<table style="margin-top:10px"><thead><tr><th>Driver</th><th class="n">Jobs</th><th class="n">Fees</th><th class="n">Paid</th></tr></thead><tbody>' + mRows.map(function (r) { return '<tr' + (r.none ? ' class="muted"' : '') + '><td>' + esc(r.name) + '</td><td class="n">' + r.jobs + '</td><td class="n">' + ec2(r.fees) + '</td><td class="n">' + (r.none ? '' : ec2(r.paid)) + '</td></tr>'; }).join('') + '<tr class="total"><td>Total</td><td class="n">' + mJobs.length + '</td><td class="n">' + ec2(mFees) + '</td><td class="n">' + ec2(mPaid) + '</td></tr></tbody></table>' : '<p class="small muted">No driver fees or payments in this month.</p>') +
    '<p class="small muted" style="margin:8px 0 0">Fees are what drivers earned on the month\'s jobs; paid is ' + (autoPay ? 'the driver fees on invoices customers paid during the month, plus any payments recorded by hand.' : 'money recorded as paid to them during the month.') + (mNo.length ? ' Choose the driver on those invoices to see who earned the fees with no driver chosen.' : '') + '</p></div>';
  h += '<h3 class="rep-h" style="margin:16px 4px 8px">All time</h3>';
  h += '<div class="card"><div class="mgrid"><div class="mcard"><span class="ml">Driver fees earned</span><b>' + ec(totFees) + '</b><span class="ms">On jobs with a named driver</span></div><div class="mcard"><span class="ml">Still owed to drivers</span><b class="' + (totFees - totPaid > 0.004 ? 'neg' : '') + '">' + ec(Math.max(0, totFees - totPaid)) + '</b><span class="ms">Fees less payments</span></div></div>' +
    '<p class="small muted" style="margin:8px 0 0">Each job\'s driver fee is counted against the driver chosen beside it on the invoice.' + (autoPay ? ' Drivers are paid when the customer pays, so a paid invoice counts as their payment.' : ' Payments are what was actually paid to them.') + '</p>' +
    (isAdmin() ? '<button class="btn quiet block" id="dpEdit" style="margin-top:10px">' + (ds.length ? 'Add or edit drivers' : '+ Add your drivers') + '</button>' : '') + '</div>' +
    (ds.length ? cards : '<div class="card empty">No drivers added yet. Add them under Business Settings, Drivers, then choose the driver beside the driver fee on each job.</div>');
  if (unJobs.length) h += '<div class="card"><h2>Fees with no driver chosen</h2><p class="small muted" style="margin-top:0">' + ec2(unassigned) + ' on ' + unJobs.length + (unJobs.length === 1 ? ' job' : ' jobs') + ', including older ones. Open a job to choose its driver; jobs in closed months stay as they are.</p>' +
    '<ul class="list clip" id="dpUn">' + unJobs.map(function (j, k) { return '<li class="' + (k >= 5 ? 'xrow' : '') + '"><button class="row-btn" data-dpinv="' + j.inv.id + '"><span class="t">' + esc(j.route || j.title) + '</span><span class="a">' + ec2(Number(j.costs.driver) || 0) + '</span><span class="m">' + nice(j.date) + ' · ' + invNo(j.inv) + ' · ' + esc(j.client) + (isLocked(j.date) ? ' · closed month' : '') + '</span><span></span></button></li>'; }).join('') + '</ul>' + moreBtn('dpUn', unJobs.length, 5, 'jobs') + '</div>';
  $('view').innerHTML = h; bindMore();
  if ($('dpMon')) $('dpMon').onchange = function () { S.dpMonth = this.value; render(); };
  if ($('dpEdit')) $('dpEdit').onclick = function () { S.setCat = 'drivers'; go('settings'); setTimeout(function () { S.setCat = 'drivers'; render(); }, 30); };
  qa('[data-dpo]').forEach(function (b) { b.onclick = function () { S.dpOpen = S.dpOpen || {}; S.dpOpen[b.dataset.dpo] = !S.dpOpen[b.dataset.dpo]; render(); }; });
  qa('[data-dpinv]').forEach(function (b) { b.onclick = function () { go('invoice', b.dataset.dpinv); }; });
  qa('[data-dpnew]').forEach(function (b) { b.onclick = function () { driverPayEditor({ driverId: b.dataset.dpnew, amount: b.dataset.owed || '' }); }; });
  qa('[data-dp]').forEach(function (b) { b.onclick = function () { driverPayEditor(pays.find(function (p) { return p.id === b.dataset.dp; })); }; });
};
function driverPayEditor(p) {
  var editing = !!p.id;
  openSheet((editing ? 'Payment to ' : 'Pay ') + driverName(p.driverId),
    '<div class="cols"><label class="f"><span>Amount (EC$)</span><input id="dpA" inputmode="decimal" value="' + v(p.amount) + '"></label><label class="f"><span>Date</span><input id="dpD" type="date" value="' + v(p.date || today()) + '"></label></div>' +
    '<div class="cols"><label class="f"><span>Method</span><select id="dpM">' + opts(METHODS, p.method || 'Cash') + '</select></label><label class="f"><span>Paid by</span><select id="dpB">' + payerOpts(p.paidBy) + '</select></label></div>' +
    '<label class="f"><span>Note (optional)</span><input id="dpN" value="' + v(p.note) + '" placeholder="e.g. jobs 12 to 18 Oct"></label>' +
    (editing && isAdmin() ? '<button class="btn link block" id="dpDel" style="color:var(--danger)">Delete this payment</button>' : ''), 'Save');
  $('sheetGo').onclick = function () { api('saveDriverPay', { pay: { id: p.id, driverId: p.driverId, amount: $('dpA').value, date: $('dpD').value, method: $('dpM').value, paidBy: $('dpB').value, note: $('dpN').value } }, 'Saving…').then(function () { closeSheet(); toast('Driver payment recorded.'); render(); }).catch(function () {}); };
  if ($('dpDel')) $('dpDel').onclick = function () { if (confirm('Delete this payment?')) api('deleteDriverPay', { id: p.id }, 'Deleting…').then(function () { closeSheet(); render(); }).catch(function () {}); };
}

/* ==================== insights ==================== */
function insightCard(title, headline, body, link, linkLabel, visual) {
  return '<div class="card insight"><div class="kicker">' + title + '</div><p class="ins-head">' + headline + '</p>' + (visual || '') + (body ? '<div class="small muted">' + body + '</div>' : '') +
    (link ? '<button class="btn link" data-igo="' + link + '">' + (linkLabel || 'See the report') + ' ›</button>' : '') + '</div>';
}
/* Small visuals drawn with plain HTML/SVG so the screen stays light and quick. */
function vBars(rows, max) {
  max = max || Math.max.apply(null, rows.map(function (r) { return Math.max(r.value, r.marker || 0); }).concat([1]));
  return '<div class="vbars">' + rows.map(function (r) {
    return '<div class="vb"><span class="vb-l">' + esc(r.label) + '</span><span class="vb-t"><i style="width:' + Math.max(1.5, r.value / max * 100) + '%;background:' + (r.color || 'var(--navy-3)') + '"></i>' +
      (r.marker ? '<b style="left:' + (r.marker / max * 100) + '%" title="Standard"></b>' : '') + '</span><span class="vb-r">' + r.right + '</span></div>'; }).join('') + '</div>';
}
function vDonut(frac, mid, sub) {
  var r = 38, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac));
  return '<svg class="vdonut" viewBox="0 0 100 100" role="img" aria-label="' + Math.round(f * 100) + '%"><circle cx="50" cy="50" r="' + r + '" class="vd-bg"/><circle cx="50" cy="50" r="' + r + '" class="vd-fg" stroke-dasharray="' + (c * f).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 50 50)"/>' +
    '<text x="50" y="50" class="vd-mid">' + mid + '</text>' + (sub ? '<text x="50" y="64" class="vd-sub">' + sub + '</text>' : '') + '</svg>';
}
function vSpark(vals, labels) {
  var pts = vals.map(function (v, i) { return v == null ? null : [i, v]; }).filter(Boolean); if (pts.length < 2) return '';
  var lo = Math.min.apply(null, pts.map(function (p) { return p[1]; })), hi = Math.max.apply(null, pts.map(function (p) { return p[1]; })); if (hi === lo) { hi += 1; lo -= 1; }
  var W = 300, H = 70, X = function (i) { return 8 + i * (W - 16) / (vals.length - 1); }, Y = function (v) { return 10 + (hi - v) / (hi - lo) * (H - 22); };
  return '<svg class="vspark" viewBox="0 0 ' + W + ' ' + (H + 14) + '" preserveAspectRatio="none"><polyline points="' + pts.map(function (p) { return X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1); }).join(' ') + '"/>' +
    pts.map(function (p, k) { return '<circle cx="' + X(p[0]).toFixed(1) + '" cy="' + Y(p[1]).toFixed(1) + '" r="' + (k === pts.length - 1 ? 4.5 : 3) + '"/>'; }).join('') +
    labels.map(function (l, i) { return '<text x="' + X(i).toFixed(1) + '" y="' + (H + 10) + '">' + l + '</text>'; }).join('') + '</svg>';
}
function vCols(vals, labels, hi, lo) {
  var max = Math.max.apply(null, vals.concat([1]));
  return '<div class="vcols">' + vals.map(function (v, i) { return '<div class="vc"><i class="' + (i === hi ? 'hi' : i === lo ? 'lo' : '') + '" style="height:' + Math.max(3, v / max * 80) + '%"></i><span>' + labels[i] + '</span></div>'; }).join('') + '</div>';
}
function vStack(parts) {
  var tot = parts.reduce(function (a, p) { return a + p.value; }, 0) || 1;
  return '<div class="vstack">' + parts.map(function (p) { return p.value ? '<i style="width:' + (p.value / tot * 100) + '%;background:' + p.color + '"></i>' : ''; }).join('') + '</div>' +
    '<div class="vlegend">' + parts.map(function (p) { return '<span><i style="background:' + p.color + '"></i>' + esc(p.label) + ' <b>' + ec(p.value) + '</b></span>'; }).join('') + '</div>';
}
function insightsLegacy() {
  var f = facts(), t = today(), from90 = addDays(t, -89), prev90 = addDays(t, -179), from365 = addDays(t, -364);
  var s90 = summarise(f, from90, t), p90 = summarise(f, prev90, addDays(from90, -1)), s365 = summarise(f, from365, t);
  var h = '<p class="muted small" style="margin-top:0">Worked out from your own records. “Recent” means the last 90 days.</p>';
  // 1. Payback forecast with a progress ring
  var inv = startupTotal(), rec = summarise(f, null, null).net;
  if (inv) { var fc = forecastCard(); var ring = '<div class="ins-row">' + vDonut(rec / inv, pct(Math.max(0, rec / inv)), 'recovered') + '<div class="small">Invested <b>' + ec(inv) + '</b><br>Recovered <b>' + ec(Math.max(0, rec)) + '</b><br>To go <b>' + ec(Math.max(0, inv - rec)) + '</b></div></div>';
    h += fc.replace('<div class="kicker">Payback forecast</div>', '<div class="kicker">Payback forecast</div>' + ring); }
  // 2. Pricing against the standard route prices
  var gaps = {}, lost = 0;
  s90.jobs.forEach(function (j) { var r = rateFor(j.route); if (!r || !r.price) return; var g = gaps[j.route] || (gaps[j.route] = { route: j.route, trips: 0, charged: 0, std: r.price }); var q = j.amount && j.price ? j.amount / j.price : 1; g.trips++; g.charged += j.price || j.amount; if ((j.price || j.amount) < r.price - 0.5) lost += (r.price - (j.price || j.amount)) * q; });
  var gl = Object.keys(gaps).map(function (k) { var g = gaps[k]; g.avg = g.charged / g.trips; return g; }).sort(function (a, b) { return (a.avg - a.std) - (b.avg - b.std); });
  if (gl.length) h += insightCard('Pricing', lost > 0.5 ? 'Jobs priced below the standard route price cost <b>' + ec(lost) + '</b> in the last 90 days.' : 'Every recent job was charged at or above the standard route price.',
    'Bar: average charged. Line: your standard price. Red means charged below it.', 'routes', 'Route performance',
    vBars(gl.map(function (g) { return { label: g.route.replace('SVG → ', ''), value: g.avg, marker: g.std, color: g.avg < g.std - 0.5 ? 'var(--danger)' : 'var(--green)', right: ec(g.avg) + ' · ' + g.trips + (g.trips === 1 ? ' trip' : ' trips') }; })));
  // 3. Customer concentration
  var cs = groupStats(s365.jobs, 'client').sort(function (a, b) { return b.income - a.income; });
  if (cs.length && s365.income) { var top = cs[0], share = top.income / s365.income;
    h += insightCard('Customers', '<b>' + esc(top.name) + '</b> brought in <b>' + pct(share) + '</b> of income over the last 12 months.',
      share > 0.35 ? 'That is a lot to depend on one customer: a delay or price cut from them would hit the business hard. Winning two or three more regular customers spreads the risk.' : 'Income is reasonably spread across customers.', 'custreport', 'Customer performance',
      '<div class="ins-row">' + vDonut(share, pct(share), 'top customer') + '<div class="vlegend col">' + cs.slice(0, 4).map(function (c, i) { return '<span><i style="background:' + (i ? 'var(--rule)' : 'var(--gold)') + '"></i>' + esc(c.name) + ' <b>' + pct(c.income / s365.income) + '</b></span>'; }).join('') + '</div></div>'); }
  // 4. Getting paid, with an ageing bar
  var avgPay = daysToPay(null), owed = liveInvoices().filter(function (i) { return invBalance(i) > 0.009; });
  var age = { a: 0, b: 0, c: 0, d: 0 }; owed.forEach(function (i) { var od = daysBetween(i.dueDate, t), v = invBalance(i); if (od <= 0) age.a += v; else if (od <= 30) age.b += v; else if (od <= 60) age.c += v; else age.d += v; });
  var owedAmt = age.a + age.b + age.c + age.d;
  var slow = S.data.clients.map(function (c) { return { c: c, d: daysToPay(c.id) }; }).filter(function (x) { return x.d != null; }).sort(function (a, b) { return b.d - a.d; })[0];
  h += insightCard('Getting paid', avgPay != null ? 'Customers take <b>' + Math.round(avgPay) + ' days</b> on average to pay.' : (owedAmt ? '<b>' + ec(owedAmt) + '</b> is owed to you right now.' : 'Nothing is owed right now.'),
    (avgPay != null && owedAmt ? ec(owedAmt) + ' is owed now. ' : '') + (avgPay == null ? 'Average days to pay will show once payments are recorded in the app. ' : '') + (slow ? 'Slowest payer: ' + esc(slow.c.name) + ', ' + Math.round(slow.d) + ' days.' : ''), 'invoices', 'Who owes what',
    owedAmt ? vStack([{ label: 'Not yet due', value: age.a, color: 'var(--ocean)' }, { label: '1–30 days late', value: age.b, color: 'var(--gold)' }, { label: '31–60', value: age.c, color: '#e07a2b' }, { label: '60+', value: age.d, color: 'var(--danger)' }]) : '');
  // 5. Routes
  var rs = groupStats(s90.jobs, 'route').filter(function (g) { return g.name !== 'Not set' && g.trips >= 2; }).sort(function (a, b) { return b.net / b.trips - a.net / a.trips; });
  if (rs.length >= 2) { var best = rs[0], worst = rs[rs.length - 1];
    h += insightCard('Routes', 'Best recent route: <b>' + esc(best.name) + '</b>, ' + ec(best.net / best.trips) + ' net a trip.', 'Weakest: ' + esc(worst.name) + ', ' + ec(worst.net / worst.trips) + ' net a trip over ' + worst.trips + ' trips.', 'routes', 'Route performance',
      vBars(rs.slice(0, 6).map(function (g, i) { return { label: g.name.replace('SVG → ', 'to ').replace(' → SVG', ' back'), value: Math.max(0, g.net / g.trips), color: i === 0 ? 'var(--gold)' : 'var(--navy-3)', right: ec(g.net / g.trips) }; }))); }
  // 6. Trucks
  var ts = truckStats({ from: from90, to: t }, s90);
  h += insightCard('Trucks', ts.map(function (x) { return '<b>' + esc(x.t) + '</b>: ' + x.trips + ' trips, ' + ec(x.net) + ' net'; }).join('<br>'),
    'Days in the last 90: working, off the road for repairs, or no recorded work (status unknown).', 'trucks', 'Trucks',
    ts.map(function (x) { return '<div class="vt"><span>' + esc(x.short) + '</span>' + '<div class="vstack thin">' + [['work', x.work, 'var(--green)'], ['off', x.off, 'var(--danger)'], ['unknown', x.idle, 'var(--rule)']].map(function (p) { return p[1] ? '<i style="width:' + (p[1] / x.span * 100) + '%;background:' + p[2] + '"></i>' : ''; }).join('') + '</div><b>' + x.work + ' days</b></div>'; }).join('') +
    '<div class="vlegend"><span><i style="background:var(--green)"></i>Working</span><span><i style="background:var(--danger)"></i>Off the road</span><span><i style="background:var(--rule)"></i>No recorded work</span></div>');
  // 7. Costs and margin trend (last 6 months)
  var mL = [], mV = []; for (var k = 5; k >= 0; k--) { var m0 = addMonths(t.slice(0, 8) + '01', -k), m1 = addDays(addMonths(m0, 1), -1), sm = summarise(f, m0, m1); mL.push(MONTH[+m0.slice(5, 7) - 1].slice(0, 3)); mV.push(sm.income ? Math.round(sm.margin * 100) : null); }
  var fuelNow = s90.trips ? s90.jobs.reduce(function (a, j) { return a + (j.costs.fuel || 0); }, 0) / s90.trips : 0, fuelPrev = p90.trips ? p90.jobs.reduce(function (a, j) { return a + (j.costs.fuel || 0); }, 0) / p90.trips : 0;
  h += insightCard('Costs', 'Profit margin ' + (isNaN(s90.margin) ? 'not yet measurable' : '<b>' + pct(s90.margin) + '</b>') + (isNaN(p90.margin) ? '' : ' recently, against ' + pct(p90.margin) + ' in the 90 days before.'),
    'Margin each month, in %. ' + (fuelNow || fuelPrev ? 'Fuel per trip: ' + ec(fuelNow) + (fuelPrev ? ' (previously ' + ec(fuelPrev) + ')' : '') + '. ' : '') + 'Running costs: ' + ec(s90.overheads / 3) + ' a month on average.', 'monthly', 'Monthly performance', vSpark(mV, mL));
  // 8. Seasons: the last 12 months
  var sL = [], sV = []; for (var q = 11; q >= 0; q--) { var a0 = addMonths(t.slice(0, 8) + '01', -q), a1 = addDays(addMonths(a0, 1), -1); sL.push(MONTH[+a0.slice(5, 7) - 1].charAt(0)); sV.push(summarise(f, a0, a1).income); }
  var withData = sV.map(function (v, i) { return [v, i]; }).filter(function (p) { return p[0] > 0; });
  if (withData.length >= 3) { var hiI = withData.slice().sort(function (a, b) { return b[0] - a[0]; })[0][1], loI = withData.slice().sort(function (a, b) { return a[0] - b[0]; })[0][1];
    var monthOf = function (i) { return monthName(addMonths(t.slice(0, 8) + '01', i - 11)); };
    h += insightCard('Seasons', 'Best month in the last year: <b>' + monthOf(hiI) + '</b>, ' + ec(sV[hiI]) + ' income.', 'Quietest: ' + monthOf(loI) + ', ' + ec(sV[loI]) + '. Plan maintenance and time off for the quiet months.', 'monthly', 'Monthly performance', vCols(sV, sL, hiI, loI)); }
  $('view').innerHTML = h;
  qa('[data-igo]').forEach(function (b) { b.onclick = function () { go(b.dataset.igo); }; });
}

/* ==================== notifications ==================== */
function b64ToUint8(b64) { var p = '='.repeat((4 - b64.length % 4) % 4), raw = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, function (c) { return c.charCodeAt(0); }); }
VIEWS.notify = function () {
  var supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  var standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  var h = '<div class="card"><h2>Alerts on this phone</h2><p class="muted">Short notifications each morning at 8am St Vincent time, only when there is something to tell you:</p><ul class="small">' +
    (isDriver() ? '' : '<li>an invoice becomes overdue</li>') + '<li>truck admin due in 7 days, tomorrow or today</li><li>jobs booked for tomorrow</li><li>straight away, when someone messages you or the team</li>' + (isDriver() ? '' : '<li>every Monday, a summary of last week</li>') + '</ul>';
  if (window.PREVIEW) h += '<div class="alert">Notifications cannot be switched on in this preview. On the installed app this screen turns them on with one tap.</div>';
  else if (!supported) h += '<div class="alert">' + (/iPhone|iPad/.test(navigator.userAgent) && !standalone ? 'On iPhone, notifications only work in the installed app. Add TIL Ops to your Home Screen from Safari, open it from the icon, then come back here.' : 'This browser does not support notifications.') + '</div>';
  h += '<div id="pushState" class="muted">Checking…</div></div>';
  var np = Object.assign({ collections: true, bookings: true, maintenance: true, reports: true, security: true, summary: true, summaryFreq: 'weekly' }, S.data.me.notify || {});
  var cats = (isDriver() ? [] : [['collections', 'Invoice collection', 'When an invoice becomes overdue']]).concat([['bookings', 'Bookings', 'Jobs booked for tomorrow'], ['maintenance', 'Maintenance & compliance', 'Truck admin and services coming due']]).concat(isDriver() ? [] : [['summary', 'Business summaries', 'Trips, revenue and costs'], ['reports', 'Reports', 'When quarterly and annual reports are ready (by email)']]).concat([['security', 'Security notices', 'New sign-ins on your account (shown in Account & Security)']]);
  h += '<div class="card"><h2>Your Notification Choices</h2><p class="small muted" style="margin-top:0">Saved for ' + esc(S.data.me.name) + ' on every device. Alerts arrive as phone notifications; reports and backup alerts arrive by email. No other channels are used.</p>' +
    cats.map(function (c) { return '<label class="switch-row"><span><b>' + c[1] + '</b><br><span class="small muted">' + c[2] + '</span></span><input type="checkbox" class="switch" data-np="' + c[0] + '"' + (np[c[0]] !== false ? ' checked' : '') + '></label>'; }).join('') +
    (isDriver() ? '' : '<label class="f" style="margin-top:8px"><span>Business summary frequency</span><select id="npF">' + [['weekly', 'Weekly (Monday)'], ['monthly', 'Monthly (1st)'], ['both', 'Weekly and monthly']].map(function (o) { return '<option value="' + o[0] + '"' + ((np.summaryFreq || 'weekly') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>') +
    '<p class="small muted">Reminder lead times for truck admin are set under Maintenance & Compliance.</p><button class="btn gold block" id="npSave">Save my choices</button></div>';
  $('view').innerHTML = h;
  $('npSave').onclick = function () { var o = {}; qa('[data-np]').forEach(function (c) { o[c.dataset.np] = c.checked; }); o.summaryFreq = $('npF') ? $('npF').value : 'weekly';
    api('saveNotify', { notify: o }, 'Saving…').then(function () { toast('Notification choices saved.'); }).catch(function () {}); };
  if (window.PREVIEW || !supported) { $('pushState').textContent = ''; return; }
  navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription().then(function (sub) { drawPush(reg, sub); }); }).catch(function () { $('pushState').textContent = 'Notifications are not available on this device.'; });
};
/** Ask for permission and register this phone for notifications. Resolves with the subscription. */
function enablePush(reg) {
  return Notification.requestPermission().then(function (perm) {
    if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Notifications are blocked for TIL Ops. Allow them in the phone\'s Settings, then try again.' : 'Notifications were not allowed.');
    return api('pushKey', {});
  }).then(function (res) { return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(res.key) }); })
    .then(function (s2) { var tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) {}
      return api('savePushSub', { sub: s2.toJSON(), tz: tz }, 'Switching on\u2026').then(function () { S.pushOn = true; return s2; }); });
}
/** Is this phone set up for notifications? Resolves 'on', 'off', 'blocked', 'install' (iPhone not on the Home Screen) or 'unsupported'. */
function pushStatus() {
  var standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (window.PREVIEW) return Promise.resolve('off');
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) return Promise.resolve(/iPhone|iPad/.test(navigator.userAgent) && !standalone ? 'install' : 'unsupported');
  if (Notification.permission === 'denied') return Promise.resolve('blocked');
  return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (sub) { return sub ? 'on' : 'off'; }).catch(function () { return 'unsupported'; });
}
function drawPush(reg, sub) {
  var el = $('pushState'); if (!el) return;
  if (!sub) {
    el.innerHTML = (Notification.permission === 'denied' ? '<div class="alert err">Notifications are blocked for TIL Ops in this phone\'s settings. Allow them there, then return here.</div>' : '') +
      '<button class="btn gold block" id="pushOn">Turn on notifications</button>';
    if ($('pushOn')) $('pushOn').onclick = function () {
      enablePush(reg).then(function (s2) { toast('Notifications are on.'); drawPush(reg, s2); }).catch(function (e) { toast((e && e.message) || 'Could not switch on notifications.', true); VIEWS.notify(); });
    };
    return;
  }
  el.innerHTML = '<p class="pos"><b>On for this device.</b></p>' +
    [['messages', 'New messages and replies'], ['overdue', 'Overdue invoices'], ['reminders', 'Truck admin due'], ['bookings', 'Tomorrow\'s bookings'], ['weekly', 'Monday summary']]
      .filter(function (o) { return !isDriver() || ['messages', 'reminders', 'bookings'].indexOf(o[0]) >= 0; })
      .map(function (o) { return '<label class="check"><input type="checkbox" data-pref="' + o[0] + '" checked> ' + o[1] + '</label>'; }).join('') +
    '<button class="btn quiet block" id="pushTest">Send a test notification</button><div style="height:10px"></div><button class="btn danger block" id="pushOff">Turn off on this device</button>';
  qa('[data-pref]').forEach(function (cb) { cb.onchange = function () { var p = {}; p[cb.dataset.pref] = cb.checked; api('updatePushPrefs', { endpoint: sub.endpoint, prefs: p }).catch(function () {}); }; });
  $('pushTest').onclick = function () { api('testPush', {}, 'Sending…').then(function (r) { toast(r.sent ? 'Test sent. It should appear in a few seconds.' : 'Nothing was sent. Try turning notifications off and on again.', !r.sent); }).catch(function () {}); };
  $('pushOff').onclick = function () { api('removePushSub', { endpoint: sub.endpoint }, 'Switching off…').then(function () { return sub.unsubscribe(); }).then(function () { toast('Notifications are off.'); drawPush(reg, null); }).catch(function () {}); };
}

/* ==================== Face ID / fingerprint sign-in (passkeys) ==================== */
function b64uToBuf(x) { x = String(x).replace(/-/g, '+').replace(/_/g, '/'); while (x.length % 4) x += '='; var b = atob(x), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a.buffer; }
function bufToB64u(buf) { var a = new Uint8Array(buf), t = ''; for (var i = 0; i < a.length; i++) t += String.fromCharCode(a[i]); return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function passkeysSupported() { return !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create) && !window.PREVIEW; }
function deviceName() { var u = navigator.userAgent; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android phone' : /Macintosh/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows computer' : 'This device'; }
function passkeyRegister() {
  return api('passkeyRegStart', {}, 'Preparing…').then(function (res) {
    var o = res.options;
    var pk = Object.assign({}, o, { challenge: b64uToBuf(o.challenge), user: Object.assign({}, o.user, { id: b64uToBuf(o.user.id) }),
      excludeCredentials: (o.excludeCredentials || []).map(function (c) { return Object.assign({}, c, { id: b64uToBuf(c.id) }); }) });
    return navigator.credentials.create({ publicKey: pk }).then(function (c) {
      var resp = { id: c.id, rawId: bufToB64u(c.rawId), type: c.type, authenticatorAttachment: c.authenticatorAttachment || undefined,
        response: { clientDataJSON: bufToB64u(c.response.clientDataJSON), attestationObject: bufToB64u(c.response.attestationObject), transports: c.response.getTransports ? c.response.getTransports() : [] },
        clientExtensionResults: c.getClientExtensionResults ? c.getClientExtensionResults() : {} };
      return api('passkeyRegFinish', { note: res.note, response: resp, name: deviceName() }, 'Saving…');
    });
  });
}
function passkeySignIn() {
  return rawApi('passkeyLoginStart', {}).then(function (res) {
    if (!res.ok) throw new Error(res.error || 'Face ID sign-in is not available.');
    var o = res.options;
    var pk = Object.assign({}, o, { challenge: b64uToBuf(o.challenge), allowCredentials: (o.allowCredentials || []).map(function (c) { return Object.assign({}, c, { id: b64uToBuf(c.id) }); }) });
    return navigator.credentials.get({ publicKey: pk }).then(function (c) {
      var resp = { id: c.id, rawId: bufToB64u(c.rawId), type: c.type, authenticatorAttachment: c.authenticatorAttachment || undefined,
        response: { clientDataJSON: bufToB64u(c.response.clientDataJSON), authenticatorData: bufToB64u(c.response.authenticatorData), signature: bufToB64u(c.response.signature),
          userHandle: c.response.userHandle ? bufToB64u(c.response.userHandle) : undefined },
        clientExtensionResults: c.getClientExtensionResults ? c.getClientExtensionResults() : {} };
      return api('passkeyLoginFinish', { note: res.note, response: resp }, 'Signing in…');
    });
  });
}
function faceIdHint() {
  if (!passkeysSupported() || !S.data || S.data.me.passkeys || lsGet('til_pk_hint', 0)) return '';
  return '<div class="alert hint"><div style="display:flex;gap:12px;align-items:center">' + icon('faceid', 'gi-hint') + '<div style="flex:1"><b>Sign in with Face ID or fingerprint</b><br><span class="small">Faster than a password, and it works only on your own device.</span></div></div>' +
    '<div style="display:flex;gap:10px;margin-top:10px"><button class="btn gold" id="pkHintGo">Set up now</button><button class="btn quiet" id="pkHintNo">Not now</button></div></div>';
}
function bindFaceIdHint() {
  if ($('pkHintNo')) $('pkHintNo').onclick = function () { lsSet('til_pk_hint', 1); render(); };
  if ($('pkHintGo')) $('pkHintGo').onclick = function () { passkeyRegister().then(function () { toast('Face ID sign-in is set up on this device.'); render(); }).catch(pkError); };
}
function pkError(e) { if (e && (e.name === 'NotAllowedError' || e.name === 'AbortError')) return; if (e && e.name === 'InvalidStateError') return toast('This device is already set up.', true); if (e && e.message && !/^(Failed|Load)/.test(e.message)) toast(e.message, true); }
VIEWS.passkeys = function () {
  var h = '<div class="card"><h2>Face ID or fingerprint</h2><p class="muted">Sign in with your face or fingerprint instead of typing your password. Nothing about your face or fingerprint leaves the device; the phone simply confirms it is you.</p>';
  if (window.PREVIEW) h += '<div class="alert">Face ID sign-in cannot be set up in this preview. On the installed app this screen sets it up in one tap.</div>';
  else if (!passkeysSupported()) h += '<div class="alert">This browser cannot use Face ID or fingerprint sign-in. On iPhone, use Safari or the installed app.</div>';
  else h += '<button class="btn gold block" id="pkAdd">Set up on this ' + esc(deviceName()) + '</button>';
  h += '</div><div class="card"><h2>Devices set up</h2><div id="pkList" class="muted">Loading…</div><p class="small muted" style="margin-top:10px">Your password still works. Remove a device here if it is lost or sold.</p></div>';
  $('view').innerHTML = h;
  if ($('pkAdd')) $('pkAdd').onclick = function () { passkeyRegister().then(function () { toast('Face ID sign-in is set up on this device.'); render(); }).catch(pkError); };
  if (window.PREVIEW) { $('pkList').textContent = 'None yet.'; return; }
  api('passkeyList', {}).then(function (res) { drawPk(res.passkeys); }).catch(function () {});
  function drawPk(list) {
    $('pkList').innerHTML = list.length ? '<ul class="list">' + list.map(function (k) { return '<li><div class="row-btn" style="cursor:default"><span class="t">' + esc(k.name) + '</span><span class="a"><button class="btn link" data-pkrm="' + esc(k.id) + '" style="color:var(--danger)">Remove</button></span><span class="m">Added ' + nice(k.at.slice(0, 10)) + (k.lastUsed ? ' · last used ' + nice(k.lastUsed.slice(0, 10)) : '') + '</span><span></span></div></li>'; }).join('') + '</ul>' : 'None yet.';
    qa('[data-pkrm]').forEach(function (b) { b.onclick = function () { if (confirm('Remove Face ID sign-in for this device?')) api('passkeyRemove', { id: b.dataset.pkrm }, 'Removing…').then(function (r) { drawPk(r.passkeys); toast('Removed.'); }).catch(function () {}); }; });
  }
};

/* ==================== locked months ==================== */
function closedList() { return (S.data && S.data.settings && S.data.settings.closedMonths) || []; }
function isLocked(d) { return !!(d && closedList().indexOf(String(d).slice(0, 7)) >= 0); }
function ymName(ym) { return MONTH[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4); }

/* ==================== cash flow ==================== */
S.cfDays = 30;
/* ==================== Cash Flow Forecast (D3, D4) ==================== */
var FC_DEFAULTS = { openingBalance: null, openingDate: '', confirmedBy: '', baseDelay: 0, cautiousDelay: 14, optimisticRecovery: 50, partnerTransfers: true, runningCosts: true };
function fcSettings() { return Object.assign({}, FC_DEFAULTS, (S.data.settings && S.data.settings.forecast) || {}); }
/** How late a customer usually pays, from payments recorded in the app (needs 3 or more). */
function clientLateness(clientId) {
  var ds = [];
  liveInvoices().forEach(function (i) {
    if (i.clientId !== clientId || invBalance(i) > 0.009 || !i.payments.length || !i.dueDate) return;
    if (i.payments.some(function (p) { return /Imported as paid/.test(p.note || ''); })) return;
    ds.push(daysBetween(i.dueDate, i.payments.map(function (p) { return p.date; }).sort().pop()));
  });
  return ds.length >= 3 ? { days: Math.max(0, Math.round(ds.reduce(function (a, b) { return a + b; }, 0) / ds.length)), n: ds.length } : null;
}
/**
 * Scenario forecast. Receipts are never assumed before they are due:
 *   Base: on the due date, plus the customer's observed lateness (3+ recorded payments) or the base delay.
 *   Cautious: base timing plus the cautious delay; nothing overdue is assumed to arrive.
 *   Optimistic: on the due date, and a share of the overdue balance arrives in the first week.
 * When a receipt arrives, the other partner's share of that invoice's job profit is transferred out (agreed workflow).
 */
function cashflowData(days, scen) {
  scen = scen || 'base';
  var t = today(), end = addDays(t, days - 1), set = S.data.settings, fc = fcSettings(), holderName = holder();
  var others = partners().filter(function (p) { return p.name !== holderName; }), otherPct = others.reduce(function (a, p) { return a + Number(p.share || 0); }, 0);
  var weeks = []; for (var d = t; d <= end; d = addDays(d, 7)) weeks.push({ from: d, to: addDays(d, 6) > end ? end : addDays(d, 6), inv: 0, book: 0, jobCost: 0, admin: 0, running: 0, partner: 0 });
  var wk = function (d) { return weeks.find(function (w) { return d >= w.from && d <= w.to; }); };
  var overdue = [], ins = [], outs = [];
  var delayFor = function (clientId) { var o = clientLateness(clientId), base = o ? o.days : Number(fc.baseDelay) || 0; return { d: scen === 'optimistic' ? 0 : base + (scen === 'cautious' ? Number(fc.cautiousDelay) || 0 : 0), observed: o }; };
  var addIn = function (date, label, amount, kind, profit, note) {
    var w = wk(date < t ? t : date); if (!w || !amount) return;
    if (kind === 'Booked job') w.book += amount; else w.inv += amount;
    ins.push({ date: date < t ? t : date, label: label, amount: amount, kind: kind, note: note || '' });
    if (fc.partnerTransfers && otherPct && profit > 0) { var tr = round2(profit * otherPct / 100); w.partner += tr; outs.push({ date: date < t ? t : date, label: 'Transfer to ' + others.map(function (p) { return p.name; }).join(', ') + ' (' + label + ')', amount: tr, kind: 'Partner share' }); }
  };
  liveInvoices().forEach(function (i) {
    var b = invBalance(i); if (b <= 0.009) return;
    var share = invTotal(i) ? b / invTotal(i) : 1, profit = Calc.invJobProfit(i) * share;
    if (i.dueDate < t) {
      overdue.push({ i: i, amount: b });
      if (scen === 'optimistic' && fc.optimisticRecovery > 0) addIn(t, clientOf(i).name + ', ' + invNo(i) + ' (' + fc.optimisticRecovery + '% of overdue)', round2(b * fc.optimisticRecovery / 100), 'Overdue recovery', profit * fc.optimisticRecovery / 100);
      return;
    }
    var dl = delayFor(i.clientId);
    addIn(addDays(i.dueDate, dl.d), clientOf(i).name + ', ' + invNo(i), b, 'Invoice due', profit, dl.observed ? 'usually pays ' + dl.observed.days + ' days late (' + dl.observed.n + ' payments)' : dl.d ? dl.d + '-day assumed delay' : 'on due date');
  });
  (S.data.bookings || []).forEach(function (bk) {
    if (bk.status !== 'Booked' && bk.status !== 'Done' && bk.status !== 'Tentative') return;
    if (bk.status === 'Tentative' && scen !== 'optimistic') return;
    var val = (bk.price || 0) * (bk.qty || 1), cost = lineCosts(bk), jd = bk.date < t ? t : bk.date;
    var cl = (S.data.clients || []).find(function (c) { return c.name === bk.client; }), dl = delayFor(cl ? cl.id : null);
    addIn(addDays(jd, (set.paymentDays || 14) + dl.d), (bk.client || 'Customer') + ' (job ' + niceShort(bk.date) + ')', val, 'Booked job', val - cost);
    var wc = wk(jd); if (wc && cost) { wc.jobCost += cost; outs.push({ date: jd, label: 'Job costs: ' + (bk.client || '') + ' ' + niceShort(bk.date), amount: cost, kind: 'Job costs' }); }
  });
  (S.data.reminders || []).forEach(function (r) {
    if (!r.due) return; var cost = r.expectedCost || (r.history && r.history[0] && r.history[0].cost) || 0, w = wk(r.due < t ? t : r.due);
    if (w && cost) { w.admin += cost; outs.push({ date: r.due < t ? t : r.due, label: r.type + ' (' + r.truck + ')', amount: cost, kind: 'Truck admin' }); }
  });
  var from90 = addDays(t, -90), runAvg = fc.runningCosts ? S.data.expenses.filter(function (e) { return !e.void && e.date >= from90 && e.date < t; }).reduce(function (a, e) { return a + e.amount; }, 0) / (90 / 7) : 0;
  var bal = fc.openingBalance != null && fc.openingBalance !== '' ? Number(fc.openingBalance) : null;
  weeks.forEach(function (w) { w.running = runAvg * ((daysBetween(w.from, w.to) + 1) / 7); w.in = w.inv + w.book; w.out = w.jobCost + w.admin + w.running + w.partner; w.net = w.in - w.out; if (bal != null) { bal += w.net; w.balance = bal; } });
  var tin = weeks.reduce(function (a, w) { return a + w.in; }, 0), tout = weeks.reduce(function (a, w) { return a + w.out; }, 0);
  return { weeks: weeks, overdue: overdue, ins: ins.sort(function (a, b) { return a.date < b.date ? -1 : 1; }), outs: outs.sort(function (a, b) { return a.date < b.date ? -1 : 1; }), runAvg: runAvg, tin: tin, tout: tout, opening: bal != null ? Number(fc.openingBalance) : null, closing: bal, fc: fc };
}
S.cfDays = 30; S.cfScen = 'base'; S.cfOpen = '';
VIEWS.cashflow = function () {
  var cf = cashflowData(S.cfDays, S.cfScen), fc = cf.fc, od = cf.overdue.reduce(function (a, o) { return a + o.amount; }, 0), net = cf.tin - cf.tout;
  var scenTxt = { cautious: 'Receipts arrive ' + fc.cautiousDelay + ' days after their expected date; nothing overdue is assumed to arrive; tentative jobs excluded.', base: 'Receipts arrive on their due dates' + (fc.baseDelay ? ' plus ' + fc.baseDelay + ' days' : '') + ', or later for customers whose recorded payments show they usually pay late. Overdue invoices excluded.', optimistic: 'Receipts arrive on their due dates, tentative jobs go ahead, and ' + fc.optimisticRecovery + '% of the ' + ec(od) + ' overdue balance is recovered in the first week.' }[S.cfScen];
  var h = '<div class="card"><div class="fo-head"><h2 style="margin:0">Cash Flow Forecast</h2>' + icon('calendar', 'gi-head') + '</div>' +
    '<div class="seg" style="margin:10px 0 8px">' + [30, 60, 90].map(function (d) { return '<button data-cfd="' + d + '" aria-pressed="' + (S.cfDays === d) + '">' + d + ' days</button>'; }).join('') + '</div>' +
    '<div class="seg mini" style="margin-bottom:12px">' + [['cautious', 'Cautious'], ['base', 'Base'], ['optimistic', 'Optimistic']].map(function (o) { return '<button data-scen="' + o[0] + '" aria-pressed="' + (S.cfScen === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>' +
    '<div class="cf-net"><span class="small muted">Projected net cash movement</span><b class="' + (net < 0 ? 'neg' : 'pos') + '">' + (net >= 0 ? '+' : '−') + ec(Math.abs(net)) + '</b><span class="small muted">' + (S.cfScen === 'optimistic' ? 'Includes ' + fc.optimisticRecovery + '% of overdue receivables' : 'Excludes ' + ec(od) + ' overdue receivables') + '</span></div>' +
    '<div class="cols cf-io"><div class="cf-box"><span class="small muted">Expected in</span><b class="pos">' + ec(cf.tin) + '</b></div><div class="cf-box"><span class="small muted">Expected out</span><b class="neg">' + ec(cf.tout) + '</b></div></div>' +
    (cf.opening != null ? '<div class="cols cf-io"><div class="cf-box"><span class="small muted">Opening balance (' + nice(fc.openingDate) + ')</span><b>' + ec(cf.opening) + '</b></div><div class="cf-box"><span class="small muted">Closing balance, day ' + S.cfDays + '</span><b class="' + (cf.closing < 0 ? 'neg' : '') + '">' + ec(cf.closing) + '</b></div></div>' : '') +
    '<p class="small muted" style="margin:8px 0 0"><b>' + { cautious: 'Cautious', base: 'Base', optimistic: 'Optimistic' }[S.cfScen] + ' assumptions:</b> ' + scenTxt + (fc.partnerTransfers ? ' When money arrives, the partner share of that job\'s profit is transferred out, as agreed.' : '') + ' Dates are estimates, not promises.</p>' +
    (cf.overdue.length ? '<div class="cf-alert"><div><b>Collection alerts</b><br><span class="small muted">Outstanding invoices past due: follow-up required</span></div><div style="text-align:right"><span class="pill Overdue">' + cf.overdue.length + ' overdue</span><br><b class="neg">' + ec(od) + '</b></div></div>' : '') + '</div>';
  // companion charts (D3)
  h += swipe('cfSwipe', [['Money in and out by week', '<div class="chart-box"><canvas id="cCash"></canvas></div>'],
    ['Projected cash balance', cf.opening != null ? '<div class="chart-box"><canvas id="cBal"></canvas></div><p class="small muted">Starts from the opening balance confirmed on ' + nice(fc.openingDate) + (fc.confirmedBy ? ' by ' + esc(fc.confirmedBy) : '') + '.</p>' : '<div class="empty" style="padding:24px 10px">Confirm today\'s bank and cash balance under Forecast settings to see the projected balance. It is never worked out from profit.</div>']]);
  // explore (expandable)
  var sec = function (id, ic, title, sub, body) { return '<details class="cf-x" id="' + id + '"' + (S.cfOpen === id ? ' open' : '') + '><summary>' + icon(ic, 'gi-x') + '<span><b>' + title + '</b><br><span class="small muted">' + sub + '</span></span></summary><div class="cf-body">' + body + '</div></details>'; };
  var lst = function (rows, sign) { return rows.length ? '<ul class="list">' + rows.map(function (r) { return '<li><div class="row-btn" style="cursor:default"><span class="t">' + esc(r.label) + '</span><span class="a ' + (sign > 0 ? 'pos' : 'neg') + '">' + ec(r.amount) + '</span><span class="m">' + niceShort(r.date) + ' · ' + esc(r.kind) + (r.note ? ' · ' + esc(r.note) : '') + '</span><span></span></div></li>'; }).join('') + '</ul>' : '<p class="muted">None in this window.</p>'; };
  var wkTable = '<div class="scroll-x"><table><thead><tr><th>Week of</th><th class="n">In</th><th class="n">Out</th><th class="n">Net</th>' + (cf.opening != null ? '<th class="n">Balance</th>' : '') + '</tr></thead><tbody>' +
    cf.weeks.map(function (w) { return '<tr><td>' + niceShort(w.from) + '</td><td class="n">' + ec(w.in) + '</td><td class="n">' + ec(w.out) + '</td><td class="n ' + (w.net < 0 ? 'neg' : 'pos') + '">' + ec(w.net) + '</td>' + (cf.opening != null ? '<td class="n">' + ec(w.balance) + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table></div>';
  var canEdit = !isViewOnly();
  h += '<div class="card"><h2>Explore the Forecast</h2>' +
    sec('cfW', 'chart', 'Weekly forecast', 'Cash position and trends', wkTable) +
    sec('cfR', 'arrin', 'Expected receipts', 'Invoices and collections', lst(cf.ins, 1) + (cf.overdue.length ? '<h3 class="rep-h">Overdue, chase these</h3><ul class="list">' + cf.overdue.sort(function (a, b) { return b.amount - a.amount; }).map(function (o) { return '<li><button class="row-btn" data-inv="' + o.i.id + '"><span class="t">' + esc(clientOf(o.i).name) + '</span><span class="a neg">' + ec(o.amount) + '</span><span class="m">' + invNo(o.i) + ' · ' + daysBetween(o.i.dueDate, today()) + ' days past due</span><span></span></button></li>'; }).join('') + '</ul>' : '')) +
    sec('cfP', 'arrout', 'Expected payments', 'Costs and commitments', lst(cf.outs, -1) + (cf.runAvg ? '<p class="small muted">Plus typical running costs of ' + ec(cf.runAvg) + ' a week (the average of the last 90 days), included in the weekly totals.</p>' : '')) +
    sec('cfS', 'sliders', 'Forecast settings', 'Assumptions and scenarios',
      '<label class="f"><span>Bank and cash balance today (EC$), confirmed from the bank</span><input id="fcOB" inputmode="decimal" value="' + (fc.openingBalance != null ? esc(fc.openingBalance) : '') + '" placeholder="Not confirmed"' + (canEdit ? '' : ' disabled') + '></label>' +
      '<div class="cols"><label class="f"><span>Base delay (days)</span><input id="fcBD" inputmode="numeric" value="' + esc(fc.baseDelay) + '"' + (canEdit ? '' : ' disabled') + '></label><label class="f"><span>Cautious extra delay (days)</span><input id="fcCD" inputmode="numeric" value="' + esc(fc.cautiousDelay) + '"' + (canEdit ? '' : ' disabled') + '></label></div>' +
      '<label class="f"><span>Optimistic: share of overdue recovered (%)</span><input id="fcOR" inputmode="numeric" value="' + esc(fc.optimisticRecovery) + '"' + (canEdit ? '' : ' disabled') + '></label>' +
      '<label class="switch-row"><span><b>Partner share transfers</b><br><span class="small muted">Model the transfer of the other partner\'s share when each payment arrives.</span></span><input type="checkbox" class="switch" id="fcPT"' + (fc.partnerTransfers ? ' checked' : '') + (canEdit ? '' : ' disabled') + '></label>' +
      '<label class="switch-row"><span><b>Typical running costs</b><br><span class="small muted">Include the 90-day average of running expenses.</span></span><input type="checkbox" class="switch" id="fcRC"' + (fc.runningCosts ? ' checked' : '') + (canEdit ? '' : ' disabled') + '></label>' +
      (canEdit ? '<button class="btn gold block" id="fcSave">Save forecast settings</button>' : '') + '<p class="small muted">Customer-specific timing is used automatically once a customer has 3 or more payments recorded in the app.</p>') + '</div>';
  $('view').innerHTML = h; bindInvRows(); bindSwipe('cfSwipe');
  qa('details.cf-x').forEach(function (d) { d.addEventListener('toggle', function () { if (d.open) { S.cfOpen = d.id; qa('details.cf-x').forEach(function (o) { if (o !== d) o.open = false; }); } }); });
  qa('[data-cfd]').forEach(function (b) { b.onclick = function () { S.cfDays = +b.dataset.cfd; render(); }; });
  qa('[data-scen]').forEach(function (b) { b.onclick = function () { S.cfScen = b.dataset.scen; render(); }; });
  if ($('fcSave')) $('fcSave').onclick = function () {
    var ob = $('fcOB').value.trim();
    api('saveForecast', { forecast: { openingBalance: ob === '' ? null : ob, baseDelay: $('fcBD').value, cautiousDelay: $('fcCD').value, optimisticRecovery: $('fcOR').value, partnerTransfers: $('fcPT').checked, runningCosts: $('fcRC').checked } }, 'Saving…')
      .then(function () { S.cfOpen = ''; toast('Forecast settings saved.'); render(); }).catch(function () {});
  };
  chart('cCash', { type: 'bar', data: { labels: cf.weeks.map(function (w) { return niceShort(w.from); }), datasets: [
    { label: 'In', data: cf.weeks.map(function (w) { return round2(w.in); }), backgroundColor: COLORS.green, borderRadius: 4 },
    { label: 'Out', data: cf.weeks.map(function (w) { return round2(w.out); }), backgroundColor: COLORS.grey, borderRadius: 4 }] },
    options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } }, tooltip: moneyTip() }, scales: { y: { ticks: moneyTicks(), title: { display: true, text: 'EC$' } }, x: { grid: { display: false }, title: { display: true, text: 'Week starting' } } } } });
  if ($('cBal')) chart('cBal', { type: 'line', data: { labels: [nice(today()).replace(/ \d{4}$/, '')].concat(cf.weeks.map(function (w) { return niceShort(w.to); })), datasets: [
    { label: 'Projected balance', data: [round2(cf.opening)].concat(cf.weeks.map(function (w) { return round2(w.balance); })), borderColor: COLORS.navy, backgroundColor: COLORS.navy, borderWidth: 2.5, pointRadius: 3, tension: 0, fill: false }] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: moneyTip() }, scales: { y: { ticks: moneyTicks(), title: { display: true, text: 'Projected cash balance (EC$)' } }, x: { grid: { display: false } } } } });
};
function cashCard() {
  if (isDriver()) return '';
  var cf = cashflowData(30, 'base'), tin = cf.tin, tout = cf.tout;
  return '<button class="card" id="cashCard" style="display:block;width:100%;text-align:left;cursor:pointer"><div class="card-head"><h2 style="margin:0">Next 30 days</h2><span class="btn link">Cash flow ›</span></div>' +
    '<div style="display:flex;gap:18px;flex-wrap:wrap"><span>In <b class="pos">' + ec(tin) + '</b></span><span>Out <b class="neg">' + ec(tout) + '</b></span><span>Difference <b>' + ec(tin - tout) + '</b></span></div></button>';
}

/* ==================== Autopilot: work the Chief of Staff prepares for approval ==================== */
var AUTOPILOT = [['brief', 'Morning brief', 'A short note each morning: overdue money, today\'s jobs, trucks, renewals', ['off', 'auto'], 'auto'],
  ['invoice', 'Invoice finished jobs', 'A drafted invoice as soon as a job is marked done', ['off', 'approve'], 'approve'],
  ['collect', 'Collections', 'Reminders drafted at 7, 14 and 30 days overdue, firmer each time', ['off', 'approve', 'auto'], 'approve'],
  ['transfer', 'Partner transfers', 'The transfer to Kareem prepared when a payment is recorded', ['off', 'approve'], 'approve'],
  ['receipt', 'Receipt photos', 'Read a receipt photo and propose the expense or fuel entry', ['off', 'approve'], 'approve']];
var AP_MODE = { off: 'Off', approve: 'Ask me', auto: 'Automatic' };
function clientName(id) { return (S.data.clients.find(function (c) { return c.id === id; }) || { name: 'Unknown customer' }).name; }
function apSettings() { var s0 = (S.data.settings.autopilot || {}); var o = {}; AUTOPILOT.forEach(function (a) { o[a[0]] = s0[a[0]] || a[4]; }); o.briefTime = s0.briefTime || '07:00'; return o; }
/** The morning note. In the live app the Chief of Staff writes it; here it is built from the same figures. */
function morningBrief() {
  if (S.data.brief && S.data.brief.date === today()) { var d0 = parseIso(S.data.brief.date); return { day: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d0.getDay()] + ' ' + d0.getDate() + ' ' + MONTH[d0.getMonth()], headline: S.data.brief.headline, lines: S.data.brief.lines }; }
  var t = today(), open = liveInvoices().filter(function (i) { return invBalance(i) > 0.009; }), od = open.filter(function (i) { return invStatus(i) === 'Overdue'; });
  var odAmt = od.reduce(function (a, i) { return a + invBalance(i); }, 0), jobs = (S.data.bookings || []).filter(function (b) { return b.date === t && b.status !== 'Cancelled'; });
  var due = (S.data.reminders || []).filter(function (r) { return r.due && r.due <= addDays(t, 14) && !r.archived; }), worst = od.slice().sort(function (a, b) { return a.dueDate < b.dueDate ? -1 : 1; })[0];
  var d = parseIso(t), lines = [];
  lines.push(od.length ? '<b>' + ec(odAmt) + '</b> overdue on ' + od.length + (od.length === 1 ? ' invoice' : ' invoices') + (worst ? '; the oldest is ' + esc(invNo(worst)) + ' (' + esc(clientName(worst.clientId)) + ', ' + daysBetween(worst.dueDate, t) + ' days late)' : '') + '.' : 'Nothing is overdue.');
  lines.push(jobs.length ? '<b>' + jobs.length + (jobs.length === 1 ? ' job' : ' jobs') + '</b> booked today: ' + jobs.map(function (b) { return esc((b.route || '').replace('SVG → ', '')) + ' for ' + esc(b.client || ''); }).join(', ') + '.' : 'No jobs booked for today.');
  lines.push(due.length ? due.map(function (r) { return esc(r.type) + ' for ' + esc(truckName(r.truck)) + ' due ' + nice(r.due); }).join('; ') + '.' : 'No truck renewals due in the next two weeks.');
  return { day: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()] + ' ' + d.getDate() + ' ' + MONTH[d.getMonth()], headline: od.length ? 'Collections need attention today' : 'All quiet on payments', lines: lines };
}
/** Work waiting for approval. The live app keeps these on the server; the preview builds examples from the records. */
function inboxItems() {
  if (!window.PREVIEW) return (S.data.inbox || []).map(function (x) { return Object.assign({}, x, { done: x.status === 'open' ? false : x.status }); });
  if (!S.demoInbox) {
    var items = [], t = today(), c0 = S.data.clients[0] || { name: 'JCK Investments Ltd', id: '' };
    var od = liveInvoices().filter(function (i) { return invStatus(i) === 'Overdue'; }).slice(0, 2);
    var paid = liveInvoices().filter(function (i) { return invStatus(i) === 'Paid'; }).slice(-1)[0];
    items.push({ id: 'd1', kind: 'invoice', at: t, title: 'Invoice ready: ' + c0.name, sub: 'Job marked done by the driver yesterday', lines: [['Job', nice(addDays(t, -1)) + ' · SVG → PSV · Stone'], ['Truck and driver', 'DAF Truck 1 · White Knight · ' + ((drivers()[0] || {}).name || 'Charles Joseph')], ['Price', 'EC$1,700.00'], ['Driver fee (private)', 'EC$250.00']] });
    od.forEach(function (i, k) { var late = daysBetween(i.dueDate, t), stage = late >= 30 ? 3 : late >= 14 ? 2 : 1;
      items.push({ id: 'c' + k, kind: 'collect', at: t, title: 'Reminder for ' + clientName(i.clientId), sub: invNo(i) + ' · ' + ec2(invBalance(i)) + ' · ' + late + ' days late · ' + ['first', 'second', 'final'][stage - 1] + ' reminder',
        message: stage === 3 ? 'Dear ' + clientName(i.clientId) + ', invoice ' + invNo(i) + ' for ' + ec2(invBalance(i)) + ' is now ' + late + ' days overdue. Please arrange payment this week, or call us on ' + S.data.settings.phone + ' to agree a date.'
          : 'Hello ' + clientName(i.clientId) + ', a friendly reminder that invoice ' + invNo(i) + ' for ' + ec2(invBalance(i)) + ' was due on ' + nice(i.dueDate) + '. Payment can be made to ' + S.data.settings.bankName + ', account ' + S.data.settings.accountNumber + ', quoting ' + invNo(i) + '. Thank you!' }); });
    if (paid) items.push({ id: 'p1', kind: 'transfer', at: t, title: 'Transfer to Kareem for ' + invNo(paid), sub: 'Payment recorded · ' + clientName(paid.clientId), lines: [['Job profit', ec2(Calc.invJobProfit(paid))], ['Kareem\'s share (50%)', ec2(Calc.transferDue(paid, S.data, 50))]], needsRef: true });
    items.push({ id: 'r1', kind: 'receipt', at: t, title: 'Receipt: Rubis Kingstown', sub: 'Read from a photo taken this morning', photo: true,
      lines: [['Type', 'Fuel (fuel log)'], ['Date', nice(t)], ['Truck', 'DAF Truck 2 · Big Blue'], ['Litres', '150'], ['Amount', 'EC$470.00'], ['Odometer', '64,980 km']] });
    S.demoInbox = items;
  }
  return S.demoInbox;
}
var INBOX_KIND = { website: ['calendar', 'Website'], invoice: ['receipt', 'Invoice'], collect: ['alarm', 'Collections'], transfer: ['wallet', 'Transfer'], receipt: ['camera', 'Receipt'] };
VIEWS.inbox = function () {
  var items = inboxItems(), live = items.filter(function (x) { return !x.done; }), done = items.filter(function (x) { return x.done; }), f = S.inboxF || 'all';
  var shown = live.filter(function (x) { return f === 'all' || x.kind === f; });
  var h = '<div class="ins-chips tabs-row" style="margin-bottom:10px">' + [['all', 'All']].concat(Object.keys(INBOX_KIND).map(function (k) { return [k, INBOX_KIND[k][1]]; })).map(function (o) {
      var n = live.filter(function (x) { return o[0] === 'all' || x.kind === o[0]; }).length; return '<button class="chip" data-if="' + o[0] + '" aria-pressed="' + (f === o[0]) + '">' + o[1] + (n ? ' · ' + n : '') + '</button>'; }).join('') + '</div>';
  if (!shown.length) h += '<div class="card empty">' + icon('checkc', 'gi-inline') + ' Nothing waiting. Your Chief of Staff will leave work here as it comes up.</div>';
  h += shown.map(function (x) {
    var k = INBOX_KIND[x.kind], f0 = x.fields || {};
    var rcForm = x.kind === 'receipt' && !window.PREVIEW ? '<div class="cols"><label class="f"><span>Type</span><select data-rf="type">' + opts([['expense', 'Expense'], ['fuel', 'Fuel (fuel log)']].map(function (o) { return o[0]; }), f0.type).replace('>expense<', '>Expense<').replace('>fuel<', '>Fuel (fuel log)<') + '</select></label><label class="f"><span>Date</span><input type="date" data-rf="date" value="' + esc(f0.date || today()) + '"></label></div>' +
      '<div class="cols"><label class="f"><span>Amount (EC$)</span><input inputmode="decimal" data-rf="amount" value="' + esc(f0.amount) + '"></label><label class="f"><span>Truck</span><select data-rf="truck">' + truckOpts(f0.truck || TRUCKS[0], ['Both trucks']) + '</select></label></div>' +
      '<div class="cols"><label class="f"><span>Litres</span><input inputmode="decimal" data-rf="litres" value="' + esc(f0.litres) + '"></label><label class="f"><span>Odometer (km)</span><input inputmode="numeric" data-rf="odometer" value="' + esc(f0.odometer) + '"></label></div>' +
      '<label class="f"><span>Supplier and description</span><input data-rf="description" value="' + esc(f0.description || f0.supplier || '') + '"></label>' +
      '<label class="f"><span>Category (expenses)</span><select data-rf="category">' + opts(expenseCats(), f0.category || 'Other') + '</select></label>' : '';
    var body = (x.photo ? '<div class="rc-photo"><div class="rc-paper"><b>RUBIS</b><span>KINGSTOWN</span><span>DIESEL 150.00 L</span><span>TOTAL EC$ 470.00</span></div><span class="small muted">Photo of the receipt</span></div>' : '') +
      (x.photoId ? '<div class="rc-photo"><img class="rc-img" data-rcimg="' + x.photoId + '" alt="Receipt photo"><span class="small muted">Photo of the receipt. Tap to enlarge.</span></div>' : '') +
      (x.lines && !rcForm ? '<table class="cos-args"><tbody>' + x.lines.map(function (l) { return '<tr><td>' + esc(l[0]) + '</td><td>' + esc(l[1]) + '</td></tr>'; }).join('') + '</tbody></table>' : '') + rcForm +
      (x.message ? '<label class="f" style="margin-top:8px"><span>Message (edit before sending)</span><textarea rows="5" data-imsg="' + x.id + '">' + esc(x.message) + '</textarea></label>' : '') +
      (x.kind === 'collect' && !window.PREVIEW && !x.email ? '<label class="f"><span>Customer email (to send by email)</span><input type="email" data-imail="' + x.id + '" placeholder="name@example.com"></label>' : '') +
      (x.needsRef ? '<label class="f" style="margin-top:8px"><span>Bank reference</span><input data-iref="' + x.id + '" placeholder="e.g. TRF 9921"></label>' : '');
    var acts = x.kind === 'website' ? '<button class="btn quiet" data-idis="' + x.id + '">Decline</button><button class="btn quiet" data-iwr="' + x.id + '">WhatsApp</button><button class="btn gold" data-iwb="' + x.id + '">Open booking</button>'
      : x.kind === 'collect' ? '<button class="btn quiet" data-idis="' + x.id + '">Dismiss</button><button class="btn quiet" data-iwa="' + x.id + '">WhatsApp</button><button class="btn gold" data-iem="' + x.id + '">Email</button>'
      : '<button class="btn quiet" data-idis="' + x.id + '">Dismiss</button>' + (x.kind === 'invoice' ? '<button class="btn quiet" data-iedit="' + x.id + '">Edit</button>' : '<span></span>') + '<button class="btn gold" data-iok="' + x.id + '">Approve</button>';
    return '<div class="card ibox ' + x.kind + '" data-ib="' + x.id + '"><div class="ibox-h"><span class="ibox-ic">' + icon(k[0], 'gi-inline') + '</span><div><div class="ibox-k">' + k[1] + '</div><div class="ibox-t">' + esc(x.title) + '</div><div class="small muted">' + esc(x.sub || '') + '</div></div></div>' + body + '<div class="btn-row ibox-a">' + acts + '</div></div>';
  }).join('');
  if (done.length) h += '<h3 class="rep-h" style="margin:18px 4px 8px">Recently done</h3>' + done.slice(0, 12).map(function (x) { return '<div class="act"><div class="act-ic">' + icon(x.done === 'dismissed' ? 'alarm' : 'checkc', 'gi-inline') + '</div><div class="act-body"><div class="act-t">' + esc(x.title) + '</div><div class="act-m">' + (x.done === 'dismissed' ? 'Dismissed' : esc(x.note || 'Approved')) + (x.doneBy ? ' · ' + esc(x.doneBy) : '') + '</div></div></div>'; }).join('');
  h += '<button class="btn link block" data-go="autopilot" style="margin-top:12px">' + icon('sliders', 'gi-inline') + ' Autopilot settings</button>';
  $('view').innerHTML = h; bindGo();
  var get = function (id) { return items.find(function (i) { return i.id === id; }); };
  var decide = function (id, decision, edits, msg) {
    if (window.PREVIEW) { get(id).done = decision === 'approve' ? 'approved' : 'dismissed'; toast(msg + ' (preview: nothing was saved)'); render(); return Promise.resolve(); }
    return api('inboxDecide', { id: id, decision: decision, edits: edits || {} }, decision === 'approve' ? 'Saving…' : null).then(function (r) { toast((r.result && r.result.note) || msg); render(); }).catch(function () {});
  };
  qa('[data-if]').forEach(function (b) { b.onclick = function () { S.inboxF = b.dataset.if; render(); }; });
  qa('[data-iok]').forEach(function (b) { b.onclick = function () { var x = get(b.dataset.iok), edits = {};
    if (x.kind === 'transfer') { var ref = document.querySelector('[data-iref="' + x.id + '"]'); edits.reference = ref ? ref.value : ''; }
    if (x.kind === 'receipt') qa('[data-ib="' + x.id + '"] [data-rf]').forEach(function (el) { edits[el.dataset.rf] = el.value; });
    if (x.kind === 'receipt' && !window.PREVIEW && !(num(edits.amount) > 0)) return toast('Enter the amount.', true);
    decide(x.id, 'approve', edits, { invoice: 'Invoice raised', transfer: 'Transfer recorded', receipt: 'Saved with the photo' }[x.kind] || 'Done'); }; });
  qa('[data-idis]').forEach(function (b) { b.onclick = function () { var x = get(b.dataset.idis);
    if (x && x.kind === 'website') { if (window.PREVIEW || confirm('Decline this request? The tentative booking is cancelled. Let the customer know by WhatsApp or a call.')) decide(x.id, 'dismiss', {}, 'Request declined'); return; }
    decide(b.dataset.idis, 'dismiss', {}, 'Dismissed'); }; });
  qa('[data-iwb]').forEach(function (b) { b.onclick = function () { var x = get(b.dataset.iwb); if (window.PREVIEW) return toast('Opens the booking so you can set the truck, driver and price, then confirm it.'); var bk = (S.data.bookings || []).find(function (z) { return z.id === x.bookingId; }); if (!bk) return toast('That booking no longer exists.', true); bookingSheet(bk); }; });
  qa('[data-iwr]').forEach(function (b) { b.onclick = function () { var x = get(b.dataset.iwr), ph = String(x.phone || '').replace(/[^\d]/g, ''), nm = String(x.title || '').replace(/^Website booking: /, '').split(' ')[0];
    if (ph.length === 7) ph = '1784' + ph;
    var msg = 'Hello ' + nm + ', thank you for your booking request with Trans Island Logistics. ';
    if (!window.PREVIEW) window.open('https://wa.me/' + ph + '?text=' + encodeURIComponent(msg), '_blank'); else toast('Opens WhatsApp with ' + esc(nm)); }; });
  qa('[data-iwa]').forEach(function (b) { b.onclick = function () { var x = get(b.dataset.iwa), m = document.querySelector('[data-imsg="' + x.id + '"]'), msg = m ? m.value : x.message;
    var ph = String(x.phone || '').replace(/[^\d]/g, ''); if (!window.PREVIEW) window.open('https://wa.me/' + ph + '?text=' + encodeURIComponent(msg), '_blank');
    decide(x.id, 'approve', { channel: 'whatsapp' }, 'WhatsApp opened with the message'); }; });
  qa('[data-iem]').forEach(function (b) { b.onclick = function () { var x = get(b.dataset.iem), m = document.querySelector('[data-imsg="' + x.id + '"]'), em = document.querySelector('[data-imail="' + x.id + '"]');
    if (window.PREVIEW) return decide(x.id, 'approve', {}, 'Reminder emailed');
    api('inboxEmail', { id: x.id, message: m ? m.value : x.message, to: em ? em.value : '' }, 'Sending…').then(function () { toast('Reminder emailed.'); render(); }).catch(function () {}); }; });
  qa('[data-iedit]').forEach(function (b) { b.onclick = function () { var x = get(b.dataset.iedit); if (window.PREVIEW) return toast('Opens the job with Create invoice ready, so you can change anything first.'); var bk = (S.data.bookings || []).find(function (z) { return z.id === x.bookingId; }); if (!bk) return toast('That job no longer exists.', true); bookingSheet(bk); }; });
  qa('[data-rcimg]').forEach(function (img) { api('getFile', { id: img.dataset.rcimg }).then(function (r) { img.src = r.file.data; img.onclick = function () { photoViewer(r.file.data, 'Receipt'); }; }).catch(function () {}); });
};
/* ==================== website (content on tranislandlogistics.com) ==================== */
var WEB_SITE = 'https://tranislandlogistics.com';
var WEB_CATS = [['materials', 'Building Materials'], ['garbage', 'Waste Removal'], ['islands', 'The Islands']];
var WEB_TABS = [['news', 'Fleet News'], ['gallery', 'Gallery'], ['reviews', 'Reviews'], ['emails', 'Customer emails']];
function webPhotoSrc(it, el) {
  if (it.photoId) { api('getFile', { id: it.photoId }).then(function (r) { el.src = r.file.data; }).catch(function () {}); return ''; }
  return it.img || '';
}
VIEWS.website = function () {
  var w = S.data.website;
  if (!w) {
    $('view').innerHTML = '<div class="card empty">Loading what is on the website…</div>';
    if (!window.PREVIEW) api('webInit', {}).then(function () { render(); }).catch(function () {});
    return;
  }
  var tab = S.webTab || 'news', list = w[tab] || [];
  var h = '<div class="card"><h2 style="margin-top:0">Website</h2><p class="small muted" style="margin:0">What you change here shows on <b>tranislandlogistics.com</b> within a minute. Hidden items stay saved but are not shown.</p>' +
    '<div class="btn-row" style="margin-top:10px"><a class="btn quiet" href="' + WEB_SITE + '" target="_blank" rel="noopener">' + icon('globe', 'gi-inline') + ' Open the website</a><span></span></div>' +
    '<div class="ins-chips tabs-row" style="margin-top:12px">' + WEB_TABS.map(function (t) { return '<button class="chip" data-wt="' + t[0] + '" aria-pressed="' + (tab === t[0]) + '">' + t[1] + (t[0] === 'emails' ? '' : ' · ' + ((w[t[0]] || []).filter(function (x) { return !x.hidden; }).length)) + '</button>'; }).join('') + '</div></div>';
  if (tab === 'emails') { $('view').innerHTML = h + webEmailsHtml(); webEmailsWire(); qa('[data-wt]').forEach(function (b) { b.onclick = function () { S.webTab = b.dataset.wt; render(); }; }); return; }
  if (tab === 'reviews') h += '<div class="card"><div class="cols"><label class="f"><span>Star rating shown</span><input id="wRate" inputmode="decimal" value="' + esc(w.rating || '5.0') + '"></label><div style="align-self:end"><button class="btn quiet block" id="wRateGo">Save rating</button></div></div></div>';
  h += '<button class="btn gold block" id="wAdd">' + { news: 'Add a news item', gallery: 'Add a photo', reviews: 'Add a review' }[tab] + '</button>';
  h += '<div class="card flush"><ul class="list web-list">' + (list.length ? list.map(function (it, k) {
    var t = tab === 'news' ? it.title : tab === 'gallery' ? (it.cap || 'Photo') : it.name;
    var m = tab === 'news' ? [it.date, it.kind, it.featured ? 'Featured' : ''].filter(Boolean).join(' · ') : tab === 'gallery' ? [(WEB_CATS.find(function (c) { return c[0] === it.cat; }) || [0, ''])[1], it.home ? 'On the home page' : ''].filter(Boolean).join(' · ') : '★'.repeat(it.stars || 5) + ' · ' + String(it.text || '').slice(0, 60) + (String(it.text || '').length > 60 ? '…' : '');
    var hasImg = tab !== 'reviews' && (it.photoId || it.img);
    return '<li class="web-row' + (it.hidden ? ' web-hidden' : '') + '">' + (hasImg ? '<img class="web-thumb" data-wimg="' + k + '" alt="">' : '<span class="web-thumb web-noimg">' + icon(tab === 'reviews' ? 'chat' : 'file', 'gi-inline') + '</span>') +
      '<button class="web-main" data-wedit="' + it.id + '"><b>' + esc(t) + '</b><span class="small muted">' + (it.hidden ? 'Hidden · ' : '') + esc(m) + '</span></button>' +
      '<span class="web-mv"><button data-wmv="' + it.id + '" data-d="-1" aria-label="Move up"' + (k ? '' : ' disabled') + '>▲</button><button data-wmv="' + it.id + '" data-d="1" aria-label="Move down"' + (k < list.length - 1 ? '' : ' disabled') + '>▼</button></span></li>';
  }).join('') : '<li class="empty">Nothing here yet.</li>') + '</ul></div>';
  h += '<p class="small muted" style="margin:10px 4px">' + { news: 'The newest item goes first. Mark one as Featured to show it large with its photo.', gallery: 'Tick "Show on the home page" for up to three photos; the rest are on the Gallery page.', reviews: 'Copy reviews from Google as customers leave them, so the website stays honest.' }[tab] + '</p>';
  $('view').innerHTML = h;
  qa('[data-wimg]').forEach(function (el) { var it = list[+el.dataset.wimg], src = webPhotoSrc(it, el); if (src) el.src = src; });
  qa('[data-wt]').forEach(function (b) { b.onclick = function () { S.webTab = b.dataset.wt; render(); }; });
  qa('[data-wedit]').forEach(function (b) { b.onclick = function () { webEditor(tab, list.find(function (x) { return x.id === b.dataset.wedit; })); }; });
  qa('[data-wmv]').forEach(function (b) { b.onclick = function () { api('moveWebItem', { list: tab, id: b.dataset.wmv, dir: +b.dataset.d }).then(function () { render(); }).catch(function () {}); }; });
  $('wAdd').onclick = function () { webEditor(tab, null); };
  if ($('wRateGo')) $('wRateGo').onclick = function () { api('saveWebRating', { rating: $('wRate').value }, 'Saving…').then(function () { toast('Rating updated on the website.'); render(); }).catch(function () {}); };
};
function hasEmail(c) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String((c && c.email) || '').trim()); }
function clientOwes(c) { var t = today(), o = { bal: 0, over: 0, n: 0 };
  (S.data.invoices || []).forEach(function (i) { if (i.void || i.clientId !== c.id) return; var b = invBalance(i); if (b <= 0.009) return; o.bal += b; o.n++; if (i.dueDate && i.dueDate < t) o.over += b; }); return o; }
/** Who gets a statement on the 1st: an open balance, an email address, and automatic emails not turned off. */
function statementRecipients() { return (S.data.clients || []).filter(function (c) { return !c.merged; }).map(function (c) { return { c: c, o: clientOwes(c) }; }).filter(function (x) { return x.o.bal > 0.009; })
  .sort(function (a, b) { return b.o.bal - a.o.bal; }); }
function nextFirstOfMonth() { var d = parseIso(today()); return isoOf(new Date(d.getFullYear(), d.getMonth() + 1, 1)); }
function receiptsCardHtml() {
  var s = S.data.settings || {}, on = !(s.receipts && s.receipts.on === false), log = (S.data.receiptLog || []).slice().reverse();
  return '<div class="card"><h2>Payment receipts</h2><p class="small muted" style="margin-top:0">The moment an invoice is recorded as paid, the customer is emailed a branded thank-you with a receipt PDF and their account link. It happens on its own, from the business email. Customers with no email address, emails turned off, or a bounced address are skipped.</p>' +
    '<label class="check"><input type="checkbox" id="rcOn"' + (on ? ' checked' : '') + '> Email a receipt automatically when a payment is recorded</label>' +
    '<label class="f" style="margin-top:10px"><span>Send a sample receipt to</span><input id="rcTo" type="email" inputmode="email" autocomplete="email" placeholder="' + v(s.email || 'your email address') + '"></label>' +
    '<div class="btn-row"><button class="btn quiet" id="rcTest">Send me a sample</button><button class="btn gold" id="rcSave">Save</button></div>' +
    (log.length ? '<div class="st-log"><b>Recent receipts</b>' + log.slice(0, 10).map(function (x) { return '<div><span>' + esc(x.name) + ' \u00b7 #' + String(x.invoiceNo).padStart(3, '0') + '</span><span class="' + (x.status === 'sent' ? '' : 'neg') + '">' + (x.status === 'sent' ? ec(x.amount) + ' \u00b7 ' + esc(longDate(x.at.slice(0, 10))) : (x.status === 'failed' ? 'Not sent' : 'Skipped') + ': ' + esc(x.reason || '')) + '</span></div>'; }).join('') + '</div>' : '') + '</div>';
}
function mailProblemsHtml() {
  var bad = (S.data.clients || []).filter(function (c) { return !c.merged && c.emailBounce; });
  return '<div class="card"><h2>Email problems</h2><div id="mbWatch" class="st-from">Checking bounce alerts\u2026</div>' +
    (bad.length ? '<ul class="list">' + bad.map(function (c) { var b = c.emailBounce; return '<li><button class="row-btn" data-stc="' + c.id + '"><span><span class="t">' + esc(c.name) + '</span><br><span class="m neg">' + esc(b.email) + ' ' + (b.kind === 'complained' ? 'marked our email as spam' : 'bounced') + ' \u00b7 ' + esc(longDate(b.at.slice(0, 10))) + '</span></span><span class="a small">Fix \u203a</span></button></li>'; }).join('') + '</ul><p class="small muted">Automatic emails to these customers are paused. Correct the address on their profile and they resume.</p>'
      : '<p class="small muted" style="margin:0">No bounced or rejected emails. If a customer\'s address stops working, they appear here and you get a notification.</p>') + '</div>';
}
function webEmailsHtml() {
  var s = S.data.settings || {}, r = s.reviews || {}, asks = (S.data.reviewAsks || []).slice().reverse(), st = s.statements || {}, on = st.on !== false;
  var rec = statementRecipients(), will = rec.filter(function (x) { return hasEmail(x.c) && !x.c.noCustomerEmails && !x.c.emailBounce; }), skip = rec.filter(function (x) { return !hasEmail(x.c) || x.c.noCustomerEmails || x.c.emailBounce; });
  var tot = will.reduce(function (a, x) { return a + x.o.bal; }, 0), log = (S.data.statementLog || []).slice().reverse();
  return '<div class="card"><h2>Monthly statements</h2><div id="stFrom" class="st-from">Checking the business email\u2026</div>' +
    '<p class="small muted" style="margin-top:0">On the 1st of each month every customer who owes money gets a branded statement: what is open, what is overdue, the bank details, a PDF copy and their private account link. Replies go to ' + esc(s.email || 'the business email') + '.</p>' +
    '<div class="st-next"><div><span>Next run</span><b>' + longDate(nextFirstOfMonth()) + '</b></div><div><span>Customers</span><b>' + will.length + '</b></div><div><span>Outstanding</span><b>' + ec(tot) + '</b></div></div>' +
    (will.length ? '<ul class="list st-list">' + will.slice(0, 8).map(function (x) { return '<li><button class="row-btn" data-stc="' + x.c.id + '"><span><span class="t">' + esc(x.c.name) + '</span><br><span class="m">' + esc(x.c.email) + (x.c.lastStatement ? ' \u00b7 last sent ' + esc(longDate(x.c.lastStatement)) : '') + '</span></span><span class="a' + (x.o.over ? ' neg' : '') + '">' + ec(x.o.bal) + (x.o.over ? '<br><span class="m neg">' + ec(x.o.over) + ' overdue</span>' : '') + '</span></button></li>'; }).join('') + '</ul>' + (will.length > 8 ? '<p class="small muted">And ' + (will.length - 8) + ' more.</p>' : '') : '<p class="small muted">Nobody with an email address owes anything right now.</p>') +
    (skip.length ? '<p class="small st-skip"><b>Will not get one:</b> ' + skip.map(function (x) { return '<a href="#/client/' + x.c.id + '">' + esc(x.c.name) + '</a> (' + (x.c.emailBounce ? 'email bounced' : x.c.noCustomerEmails ? 'emails off' : 'no email address') + ')'; }).join(', ') + '. Add an email address on their profile to include them.</p>' : '') +
    '<label class="check"><input type="checkbox" id="stOn"' + (on ? ' checked' : '') + '> Send statements automatically on the 1st</label>' +
    '<label class="f" style="margin-top:10px"><span>Send the sample to</span><input id="stTo" type="email" inputmode="email" autocomplete="email" placeholder="' + v(s.email || 'your email address') + '"><span class="small muted">Leave blank to send it to the business inbox.</span></label>' +
    '<div class="btn-row"><button class="btn quiet" id="stTest">Send me a sample</button><button class="btn gold" id="stSave">Save</button></div>' +
    (log.length ? '<div class="st-log"><b>Sent</b>' + log.slice(0, 10).map(function (x) { return '<div><span>' + esc(x.name) + '</span><span>' + ec(x.balance) + ' \u00b7 ' + esc(longDate(x.at)) + (x.by && x.by !== 'Automatic' ? ' \u00b7 by ' + esc(x.by) : '') + '</span></div>'; }).join('') + '</div>' : '') + '</div>' +
    receiptsCardHtml() + mailProblemsHtml() +
    '<div class="card"><h2>Review requests</h2><p class="small muted" style="margin-top:0">A day after each job, the customer gets a branded thank-you email with a button to leave a Google review. Each customer is asked at most once every four months, and only if they have an email address.</p>' +
    '<label class="f"><span>Your Google review link</span><input id="rvUrl" inputmode="url" placeholder="https://g.page/r/…/review" value="' + v(r.url) + '"><span class="small muted">In Google Maps, open your business profile and tap <b>Get more reviews</b>, then copy the link.</span></label>' +
    '<label class="f"><span>When to send</span><select id="rvDelay">' + [[0, 'The evening of the job'], [1, 'The day after the job'], [2, 'Two days after the job'], [3, 'Three days after the job']].map(function (o) { return '<option value="' + o[0] + '"' + ((r.delay == null ? 1 : r.delay) == o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
    '<label class="check"><input type="checkbox" id="rvOn"' + (r.on ? ' checked' : '') + '> Send review requests automatically</label>' +
    '<div class="btn-row"><button class="btn quiet" id="rvTest">Send me a sample</button><button class="btn gold" id="rvSave">Save</button></div></div>' +
    '<div class="card"><h2>Sent recently</h2>' + (asks.length ? '<ul class="list">' + asks.map(function (a) { return '<li><span>' + esc(a.name || 'Customer') + '</span><span class="small muted">' + esc(longDate(a.at)) + '</span></li>'; }).join('') + '</ul>' : '<p class="small muted" style="margin:0">None yet.</p>') + '</div>';
}
function webEmailsWire() {
  api('emailStatus', {}).then(function (r) { var el = $('stFrom'); if (!el) return;
    el.className = 'st-from ' + (r.business ? 'ok' : 'bad');
    var mw = $('mbWatch'); if (mw) { mw.className = 'st-from ' + (r.bounceWatch ? 'ok' : 'bad'); mw.innerHTML = r.bounceWatch ? icon('checkc', 'gi-inline') + ' Bounce alerts are on' : icon('info', 'gi-inline') + ' <b>Bounce alerts are not connected yet.</b> Finish the Resend webhook set-up so bad addresses are caught.'; }
    el.innerHTML = r.business ? icon('checkc', 'gi-inline') + ' Sending from <b>' + esc(r.businessFrom) + '</b>' : icon('info', 'gi-inline') + ' <b>Business email not set up yet.</b> Statements only go out from the business address, never a personal Gmail, so none will be sent until it is.'; }).catch(function () {});
  $('stSave').onclick = function () { api('saveCustomerMail', { statements: { on: $('stOn').checked } }, 'Saving\u2026').then(function () { toast($('stOn').checked ? 'Statements will go out on the 1st.' : 'Saved. Statements are off.'); render(); }).catch(function () {}); };
  $('stTest').onclick = function () { api('sendSampleStatement', { to: $('stTo').value.trim() }, 'Sending\u2026').then(function (r) { toast('Sample statement (' + r.result.name + ') sent to ' + r.result.to); }).catch(function () {}); };
  qa('[data-stc]').forEach(function (b) { b.onclick = function () { go('client', b.dataset.stc); }; });
  $('rcSave').onclick = function () { api('saveCustomerMail', { receipts: { on: $('rcOn').checked } }, 'Saving\u2026').then(function () { toast($('rcOn').checked ? 'Receipts will be emailed automatically.' : 'Saved. Receipts are off.'); render(); }).catch(function () {}); };
  $('rcTest').onclick = function () { api('sendSampleReceipt', { to: $('rcTo').value.trim() }, 'Sending\u2026').then(function (r) { toast('Sample receipt (' + r.result.name + ') sent to ' + r.result.to); }).catch(function () {}); };
  $('rvSave').onclick = function () { api('saveCustomerMail', { reviews: { url: $('rvUrl').value.trim(), delay: +$('rvDelay').value, on: $('rvOn').checked } }, 'Saving…').then(function () { toast($('rvOn').checked ? 'Review requests are on.' : 'Saved. Review requests are off.'); render(); }).catch(function () {}); };
  $('rvTest').onclick = function () { api('sendSampleReview', {}, 'Sending…').then(function (r) { toast('Sample sent to ' + r.result.to); }).catch(function () {}); };
}
function webEditor(list, it) {
  it = it || {}; var photo = { id: it.photoId || '', data: '' };
  var f;
  if (list === 'news') f = '<label class="f"><span>Headline</span><input id="wnT" value="' + v(it.title) + '" placeholder="e.g. Now serving Canouan every week"></label>' +
    '<div class="cols"><label class="f"><span>Date shown</span><input id="wnD" value="' + v(it.date || MONTH[new Date().getMonth()] + ' ' + new Date().getFullYear()) + '"></label><label class="f"><span>Type</span><input id="wnK" value="' + v(it.kind || 'Fleet Update') + '" placeholder="Fleet Update"></label></div>' +
    '<label class="f"><span>Story</span><textarea id="wnB" rows="6" placeholder="Write it as you would tell a customer.">' + esc(it.body || '') + '</textarea><span class="small muted">Put **two stars** around words to show them in gold.</span></label>' +
    '<label class="f"><span>Highlights (comma separated)</span><input id="wnP" value="' + v((it.pills || []).join(', ')) + '" placeholder="DAF CF, 8×4 Hook Loader"></label>' +
    '<div class="cols"><label class="f"><span>Photo label</span><input id="wnL" value="' + v(it.label) + '" placeholder="🚛 NEW FLEET"></label><label class="f"><span>Button to booking form</span><input id="wnBt" value="' + v(it.button) + '" placeholder="e.g. Book now →"></label></div>' +
    '<label class="f"><span>Footnote</span><input id="wnG" value="' + v(it.tag) + '" placeholder="📍 Based in St. Vincent & The Grenadines"></label>' +
    '<label class="check"><input type="checkbox" id="wnF"' + (it.featured ? ' checked' : '') + '> Featured (shown large with its photo)</label>';
  else if (list === 'gallery') f = '<label class="f"><span>Caption</span><input id="wgC" value="' + v(it.cap) + '" placeholder="e.g. Blocks loaded for Union Island"></label>' +
    '<label class="f"><span>Category</span><select id="wgK">' + WEB_CATS.map(function (c) { return '<option value="' + c[0] + '"' + (it.cat === c[0] ? ' selected' : '') + '>' + c[1] + '</option>'; }).join('') + '</select></label>' +
    '<label class="check"><input type="checkbox" id="wgH"' + (it.home ? ' checked' : '') + '> Show on the home page</label>';
  else f = '<div class="cols"><label class="f"><span>Customer name</span><input id="wrN" value="' + v(it.name) + '"></label><label class="f"><span>Stars</span><select id="wrS">' + [5, 4, 3].map(function (n) { return '<option' + ((it.stars || 5) === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></label></div>' +
    '<label class="f"><span>What they said</span><textarea id="wrT" rows="6">' + esc(it.text || '') + '</textarea></label>' +
    '<label class="f"><span>Source</span><input id="wrM" value="' + v(it.meta || 'Google') + '" placeholder="e.g. 3 reviews · Google"></label>';
  var ph = list === 'reviews' ? '' : '<div class="web-ph"><img id="wPh" alt=""' + ((photo.id || it.img) ? '' : ' hidden') + '><label class="btn quiet"><input type="file" accept="image/*" id="wPf" hidden>' + icon('camera', 'gi-inline') + ' ' + ((photo.id || it.img) ? 'Change photo' : 'Add a photo') + '</label>' + (list === 'news' && (photo.id || it.img) ? '<button class="btn link" id="wPx">Remove photo</button>' : '') + '</div>';
  openSheet(it.id ? 'Edit ' + { news: 'news item', gallery: 'photo', reviews: 'review' }[list] : { news: 'New news item', gallery: 'New photo', reviews: 'New review' }[list],
    ph + f + '<label class="check"><input type="checkbox" id="wHid"' + (it.hidden ? ' checked' : '') + '> Hide from the website</label>' + (it.id ? '<button class="btn link block" id="wDel" style="color:var(--danger)">Delete</button>' : ''), 'Save');
  if ($('wPh') && (photo.id || it.img)) { var s0 = webPhotoSrc(it, $('wPh')); if (s0) $('wPh').src = s0; }
  var removePhoto = false;
  if ($('wPf')) $('wPf').onchange = function () { var fl = this.files[0]; if (!fl) return; shrinkImage(fl).then(function (d) { photo.data = d; $('wPh').src = d; $('wPh').hidden = false; }); };
  if ($('wPx')) $('wPx').onclick = function () { removePhoto = true; photo = { id: '', data: '' }; $('wPh').hidden = true; this.remove(); };
  if ($('wDel')) $('wDel').onclick = function () { if (!confirm('Delete this from the website? This cannot be undone.')) return; api('deleteWebItem', { list: list, id: it.id }, 'Deleting…').then(function () { closeSheet(); toast('Removed from the website.'); render(); }).catch(function () {}); };
  $('sheetGo').onclick = function () {
    var item = { id: it.id || '', hidden: $('wHid').checked };
    if (list === 'news') Object.assign(item, { title: $('wnT').value, date: $('wnD').value, kind: $('wnK').value, body: $('wnB').value, pills: $('wnP').value, label: $('wnL').value, button: $('wnBt').value, tag: $('wnG').value, featured: $('wnF').checked });
    else if (list === 'gallery') Object.assign(item, { cap: $('wgC').value, cat: $('wgK').value, home: $('wgH').checked });
    else Object.assign(item, { name: $('wrN').value, stars: +$('wrS').value, text: $('wrT').value, meta: $('wrM').value });
    if (list === 'gallery' && !photo.data && !photo.id && !it.img) return toast('Add a photo.', true);
    if (removePhoto) { item.photoId = ''; item.removePhoto = true; }
    var up = photo.data ? api('webPhoto', { photo: photo.data }, 'Uploading the photo…').then(function (r) { item.photoId = r.result.id; }) : Promise.resolve();
    up.then(function () { return api('saveWebItem', { list: list, item: item }, 'Saving…'); }).then(function () { closeSheet(); toast(item.hidden ? 'Saved and hidden from the website.' : 'Saved. It shows on the website within a minute.'); render(); }).catch(function () {});
  };
}
/** The customer's private account page on the website. */
function portalLinkSheet(c) {
  var show = function (url, fresh) {
    openSheet('Customer account link', '<p class="small muted" style="margin-top:0">' + esc(c.name) + ' can open this link to see their invoices, what has been paid, any balance and the bank details, and download each invoice. Anyone with the link can see the account, so send it only to the customer.</p>' +
      '<div class="web-link">' + esc(url) + '</div>' +
      '<div class="btn-row">' + (c.phone ? '<button class="btn gold" id="plWa">WhatsApp</button>' : '<span></span>') + '<button class="btn quiet" id="plCp">Copy link</button></div>' +
      '<div class="btn-row"><a class="btn quiet" href="' + esc(url) + '" target="_blank" rel="noopener">Open as the customer sees it</a><button class="btn link" id="plNew" style="color:var(--danger)">Make a new link</button></div>' +
      (fresh ? '<p class="small muted">The old link no longer works.</p>' : ''), 'Done');
    $('sheetGo').onclick = closeSheet;
    if ($('plWa')) $('plWa').onclick = function () { window.open(waLink(c.phone, 'Hello ' + c.name.split(' ')[0] + ', here is your account with ' + (S.data.settings.businessName || 'Trans Island Logistics') + '. It shows your invoices, payments and any balance, and you can download each invoice: ' + url), '_blank'); };
    $('plCp').onclick = function () { try { navigator.clipboard.writeText(url).then(function () { toast('Link copied.'); }); } catch (e) { toast(url); } };
    $('plNew').onclick = function () { if (!confirm('Make a new link? The link you sent before stops working.')) return; get(true); };
  };
  var get = function (reset) { api('portalLink', { clientId: c.id, reset: !!reset }, reset ? 'Making a new link…' : null).then(function (r) { show(r.result.url, reset); }).catch(function () {}); };
  if (window.PREVIEW) return show(WEB_SITE + '/account#k=preview', false);
  get(false);
}
VIEWS.autopilot = function () {
  var o = apSettings();
  var h = '<div class="card"><h2 style="margin-top:0">Autopilot</h2><p class="small muted" style="margin:0">Choose what your Chief of Staff does on its own. <b>Ask me</b> puts the work in your Inbox for one-tap approval; <b>Automatic</b> is only offered where nothing is recorded or the risk is low.</p></div>';
  h += AUTOPILOT.map(function (a) { return '<div class="card ap-row"><div><b>' + a[1] + '</b><div class="small muted">' + a[2] + '</div></div><div class="seg ap-seg">' + a[3].map(function (m) { return '<button data-ap="' + a[0] + '" data-m="' + m + '" aria-pressed="' + (o[a[0]] === m) + '">' + AP_MODE[m] + '</button>'; }).join('') + '</div>' +
    (a[0] === 'brief' ? '<label class="f" style="margin-top:10px"><span>Arrives at</span><input type="time" id="apT" value="' + o.briefTime + '"></label>' : '') +
    (a[0] === 'collect' ? '<p class="small muted" style="margin:8px 0 0">Reminders at 7, 14 and 30 days overdue. <b>Automatic</b> emails customers who have an email address; WhatsApp always waits for you.</p>' : '') + '</div>'; }).join('');
  h += '<button class="btn quiet block" id="apNow">Write today\'s brief now</button><p class="small muted" style="margin:10px 4px">Everything the Autopilot does is in the Activity Log under Chief of Staff. Drafting the brief and reading receipts use the AI key set for the chat; without it the brief is built from the figures and receipts are saved for you to fill in.</p>';
  $('view').innerHTML = h;
  var save = function (patch, msg) { var ap = Object.assign(apSettings(), patch);
    if (window.PREVIEW) { S.data.settings.autopilot = ap; toast(msg + ' (preview: not saved)'); render(); return; }
    api('saveSettings', { settings: { autopilot: ap } }, 'Saving…').then(function () { toast(msg); render(); }).catch(function () {}); };
  qa('[data-ap]').forEach(function (b) { b.onclick = function () { var p0 = {}; p0[b.dataset.ap] = b.dataset.m; save(p0, AUTOPILOT.find(function (a) { return a[0] === b.dataset.ap; })[1] + ': ' + AP_MODE[b.dataset.m]); }; });
  if ($('apT')) $('apT').onchange = function () { save({ briefTime: this.value }, 'The brief will arrive at ' + this.value); };
  if ($('apNow')) $('apNow').onclick = function () { if (window.PREVIEW) return toast('Writes today\'s brief straight away (preview: not saved).'); api('briefNow', {}, 'Writing the brief…').then(function () { toast('Today\'s brief is on Home.'); go('dashboard'); }).catch(function () {}); };
};
/** Scan a receipt: take a photo and let the Chief of Staff read it. */
function scanReceipt() {
  openSheet('Scan a receipt', '<label class="scan-drop"><input type="file" accept="image/*" capture="environment" id="scanF" hidden>' + icon('camera', 'gi-inline') + '<b>Take a photo of the receipt</b><span class="small muted">Fuel, parts, repairs, insurance, anything the business paid</span></label><div id="scanS"></div>', 'Close');
  $('sheetGo').onclick = closeSheet;
  var go0 = function () { $('scanS').innerHTML = '<div class="scan-reading"><span class="cos-msg typing"><span></span><span></span><span></span></span> Reading the receipt…</div>';
    setTimeout(function () { closeSheet(); S.inboxF = 'all'; go('inbox'); toast('Receipt read. Check the details and approve.'); }, 1400); };
  $('scanF').onchange = function () { var fl = this.files[0]; if (!fl) return; if (window.PREVIEW) return go0();
    $('scanS').innerHTML = '<div class="scan-reading"><span class="cos-msg typing"><span></span><span></span><span></span></span> Reading the receipt…</div>';
    shrinkImage(fl).then(function (data) { return api('scanReceipt', { file: { data: data } }); }).then(function () { closeSheet(); S.inboxF = 'receipt'; go('inbox'); toast('Receipt read. Check the details and approve.'); })
      .catch(function (e) { $('scanS').innerHTML = '<p class="neg small">' + esc(e.message || 'Could not read the receipt.') + '</p>'; }); };
  if (window.PREVIEW) setTimeout(function () { var l = document.querySelector('.scan-drop'); if (l) l.onclick = function (e) { e.preventDefault(); go0(); }; }, 0);
}

/* ==================== Messages: team chat, direct messages and job threads (preview with examples) ==================== */
function msgOn() { return true; }
function msgPhoto(kind) {
  var svg = kind === 'docket'
    ? '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="220"><rect width="320" height="220" fill="#d9c9a8"/><rect x="60" y="22" width="200" height="176" fill="#fbfaf5" transform="rotate(-4 160 110)"/><g transform="rotate(-4 160 110)" font-family="monospace" fill="#333"><text x="78" y="52" font-size="13" font-weight="bold">DELIVERY DOCKET</text><text x="78" y="76" font-size="10">Mayreau Inc</text><text x="78" y="94" font-size="10">40 bags cement, 2 yd sand</text><text x="78" y="112" font-size="10">DAF Truck 1</text><path d="M84 160 q20 -24 40 0 t40 0" stroke="#1d3c8f" stroke-width="2.5" fill="none"/><text x="78" y="184" font-size="9">Received: site manager</text></g></svg>'
    : '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="220"><rect width="320" height="220" fill="#8ec5e8"/><rect y="150" width="320" height="70" fill="#7a7a7a"/><rect x="40" y="88" width="150" height="70" rx="6" fill="#1f4fa3"/><rect x="190" y="104" width="70" height="54" rx="6" fill="#163a7a"/><rect x="200" y="112" width="34" height="20" rx="3" fill="#cfe6f7"/><circle cx="80" cy="160" r="16" fill="#222"/><circle cx="160" cy="160" r="16" fill="#222"/><circle cx="230" cy="160" r="16" fill="#222"/><text x="58" y="128" font-family="sans-serif" font-size="16" font-weight="bold" fill="#fff">BIG BLUE</text></svg>';
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}
/** Preview only: example conversations, in the same shape the server returns. */
function msgDemo() {
  if (S.demoMsgs) return S.demoMsgs;
  var t = today(), y = addDays(t, -1), inv = liveInvoices().slice(-1)[0];
  var ex = function (by, at, text, extra) { return Object.assign({ id: 'x' + Math.random().toString(36).slice(2), by: by, mine: by === 'Kareem', at: at + ':00', text: text, photo: '', reacts: [] }, extra || {}); };
  var th = {
    team: { id: 'team', kind: 'team', title: 'Team', sub: 'Kareem, Raydon, Charles', members: ['Kareem', 'Raydon', 'Charles'], msgs: [
      ex('Charles', y + 'T16:40', 'Big Blue is back from the workshop. Gearbox feels good.', { photo: msgPhoto('truck'), reacts: [{ e: '\ud83d\udc4d', by: 'Kareem' }, { e: '\ud83d\udc4d', by: 'Raydon' }] }),
      ex('Kareem', y + 'T17:05', 'Great news. Take it easy on the first couple of runs.', { read: 'Read by Raydon, Charles' }),
      ex('Raydon', t + 'T07:12', 'Ferry to Union moved to 2pm tomorrow. Charles, load by 12:30.', { pinned: true, reacts: [{ e: '\u2713', by: 'Charles' }] }),
      ex('Charles', t + 'T07:20', 'No problem, I\u2019ll be there.')] },
    'dm:raydon': { id: 'dm:raydon', kind: 'direct', title: 'Raydon', sub: '', msgs: [ex('Raydon', y + 'T19:02', 'Sent your share for #048 this evening, ref TRF 9921.'), ex('Kareem', y + 'T19:30', 'Received, thank you.', { read: 'Read' }), ex('Kareem', t + 'T08:05', 'On the ferry with no signal. I\u2019ll call you when I land.', { queued: true })] },
    'dm:charles': { id: 'dm:charles', kind: 'direct', title: 'Charles', sub: '', msgs: [ex('Kareem', y + 'T18:00', 'Tomorrow is the Mustique run. Sand and cement from the depot.', { read: 'Read' }), ex('Charles', y + 'T18:06', 'Got it. Loading at 6:30.'),
      ex('Charles', t + 'T06:52', 'At the jetty now, no signal here. Will confirm once loaded.', { queuedDemo: true })] }
  };
  if (inv) th['job:invoice:' + inv.id] = { id: 'job:invoice:' + inv.id, kind: 'job', title: 'Invoice ' + invNo(inv) + ' \u00b7 ' + clientOf(inv).name, sub: (inv.lines[0] || {}).route || '', link: ['invoice', inv.id], customer: { name: clientOf(inv).name, phone: clientOf(inv).phone || '+1 784 555 0101' }, msgs: [
    ex('Charles', y + 'T09:40', '', { status: 'loaded', text: 'Loaded at the depot' }),
    ex('Charles', y + 'T10:15', '', { status: 'ferry', text: 'On the ferry' }),
    ex('Kareem', y + 'T10:20', 'Your load is on the 10am ferry and should reach you by midday. Trans Island Logistics SVG', { customer: 'WhatsApp' }),
    ex('Charles', y + 'T11:15', 'Delivered. Signed by the site manager.', { photo: msgPhoto('docket'), saved: true }),
    ex('Charles', y + 'T11:15', '', { status: 'delivered', text: 'Delivered. Job marked done; invoice raised.' }),
    ex('Raydon', y + 'T11:40', 'Customer asked for proof of delivery, I\u2019ve sent them the docket.', { reacts: [{ e: '\ud83d\udc4d', by: 'Kareem' }] })] };
  S.demoMsgs = { threads: th, unread: { team: 2 }, prefs: { team: 'all', jobs: 'all', quiet: true } };
  return S.demoMsgs;
}
/**
 * "@Chief of Staff" in a conversation: it looks things up and answers there for everyone to see.
 * It never changes anything from a conversation; if something should be done, its answer offers to open the Chief of Staff chat to confirm it.
 */
function cosInThread(t, q, post) {
  q = (q || '').trim(); if (!q) return;
  S.cosThinking = t.id; render();
  var ctx = 'You are answering inside a TIL Ops team conversation' + (t.kind === 'job' ? ' about ' + t.title + (t.sub ? ' (' + t.sub + ')' : '') : '') + '. Reply briefly in plain text that the whole team can read. You cannot change anything from here: if something should be recorded or sent, say in one sentence exactly what you would do.';
  var msgs = [{ role: 'user', content: ctx + '\n\nQuestion: ' + q }], steps = 0, pending = '';
  var loop = function () {
    return api('cosChat', { messages: msgs }).then(function (r) {
      msgs.push({ role: 'assistant', content: r.content });
      var uses = (r.content || []).filter(function (b) { return b.type === 'tool_use'; }), writes = uses.filter(function (b) { return COS_LABELS[b.name]; }), reads = uses.filter(function (b) { return !COS_LABELS[b.name]; });
      if (writes.length) pending = COS_LABELS[writes[0].name];
      if (reads.length && !writes.length && steps++ < 5) return api('cosRun', { calls: reads.map(function (b) { return { id: b.id, name: b.name, input: b.input, confirmed: false }; }) }).then(function (x) { msgs.push({ role: 'user', content: x.results }); return loop(); });
      return (r.content || []).filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }).join('\n').trim();
    });
  };
  loop().then(function (text) { S.cosThinking = null; return post({ asCos: true, text: text || (pending ? 'I can do that for you.' : 'Done.'), cosAction: pending ? q : '' }); })
    .catch(function () { S.cosThinking = null; if (S.view === 'thread') render(); });
}
var MSG_STATUS = { loaded: ['Loaded', 'truck'], ferry: ['On the ferry', 'route'], delivered: ['Delivered', 'checkc'], delayed: ['Delayed', 'alarm'] };
var CUST_TEMPLATES = [['On the way', 'Hello {name}, your load is on its way. Trans Island Logistics SVG'], ['On the ferry', 'Hello {name}, your load is on the {time} ferry and should reach you this afternoon. Trans Island Logistics SVG'],
  ['Delivered', 'Hello {name}, your load has been delivered. Thank you for choosing Trans Island Logistics SVG.'], ['Delayed', 'Hello {name}, your delivery is delayed by the ferry schedule. We now expect to deliver on {date}. Sorry for the inconvenience. Trans Island Logistics SVG'],
  ['Payment reminder', 'Hello {name}, a friendly reminder that your invoice is now due. Thank you, Trans Island Logistics SVG']];
VIEWS.messages = function () {
  var d = msgListData(), f = S.msgF || 'all', q = (S.msgQ || '').trim().toLowerCase(), list = d.threads.filter(function (t) { return f === 'all' || t.kind === f; });
  if (!d.threads.some(function (t) { return t.id === 'team'; }) && (f === 'all' || f === 'team')) list = [{ id: 'team', kind: 'team', title: 'Team', unread: 0, last: { text: 'Say hello to the team', at: '' } }].concat(list);
  var h = '<div id="msgPush"></div><div class="msg-top"><label class="msg-search">' + icon('search', 'gi-inline') + '<input id="msgQ" type="search" placeholder="Search messages" value="' + esc(S.msgQ || '') + '"></label><button class="cos-mic" id="msgPrefs" aria-label="Notification settings">' + icon('bell', 'gi-inline') + '</button></div>';
  h += '<div class="ins-chips tabs-row" style="margin-bottom:10px">' + [['all', 'All'], ['team', 'Team'], ['direct', 'Direct'], ['job', 'Jobs']].map(function (o) { return '<button class="chip" data-mf="' + o[0] + '" aria-pressed="' + (f === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>';
  if (q) {
    // search across every conversation
    var hits = [];
    if (window.PREVIEW) { var dd = msgDemo(); Object.keys(dd.threads).forEach(function (k) { var tt = dd.threads[k]; tt.msgs.forEach(function (m) { if ((m.text || '').toLowerCase().indexOf(q) >= 0) hits.push({ t: tt, m: m }); }); }); }
    else if (S.msgHitsQ === q) hits = (S.msgHits || []).map(function (x) { return { t: x, m: x.msg }; });
    else { S.msgHitsQ = q; S.msgHits = []; clearTimeout(S.msgSearchT); S.msgSearchT = setTimeout(function () { apiQuiet('msgSearch', { q: q }).then(function (r) { if (r && S.msgHitsQ === q) { S.msgHits = r.hits; if (S.view === 'messages') { var el = $('msgQ'), pos = el ? el.selectionStart : 0; render(); var e2 = $('msgQ'); if (e2) { e2.focus(); try { e2.setSelectionRange(pos, pos); } catch (e) {} } } } }); }, 350); }
    h += '<div class="card flush"><ul class="list msg-list">' + (hits.length ? hits.map(function (x) { return '<li><button class="row-btn msg-row" data-thread="' + esc(x.t.id) + '">' + msgAvatar(x.t) + '<span class="msg-mid"><span class="msg-t">' + esc(x.t.title) + '</span><span class="msg-p">' + esc(x.m.by) + ': ' + esc(x.m.text) + '</span></span><span class="msg-r"><span class="msg-time">' + msgTime(x.m.at) + '</span></span></button></li>'; }).join('') : '<li class="small muted" style="padding:14px">Nothing found for \u201c' + esc(S.msgQ) + '\u201d.</li>') + '</ul></div>';
  } else h += list.length ? '<div class="card flush"><ul class="list msg-list">' + list.map(function (t) {
    var last = t.last, prev = last.at ? (last.mine ? 'You: ' : (t.kind === 'direct' ? '' : esc(String(last.by).split(' ')[0]) + ': ')) + (last.photo && !last.text ? 'Photo' : esc(last.text)) : esc(last.text);
    var muted = window.PREVIEW && t.kind === 'team' && msgDemo().prefs.team === 'mute';
    return '<li><button class="row-btn msg-row" data-thread="' + esc(t.id) + '">' + msgAvatar(t) + '<span class="msg-mid"><span class="msg-t">' + esc(t.title) + (muted ? ' <span class="small muted">\u00b7 muted</span>' : '') + '</span><span class="msg-p">' + prev + '</span></span>' +
      '<span class="msg-r"><span class="msg-time">' + (last.at ? msgTime(last.at) : '') + '</span>' + (t.unread ? '<span class="ibadge">' + t.unread + '</span>' : '') + '</span></button></li>'; }).join('') + '</ul></div>'
    : '<div class="card empty">No ' + ({ direct: 'direct messages', job: 'job conversations' }[f] || 'messages') + ' yet.</div>';
  h += '<button class="btn quiet block" id="msgNew" style="margin-top:12px">' + icon('chat', 'gi-inline') + ' New message</button>';
  h += '<p class="small muted" style="margin:10px 4px">Job conversations stay attached to the invoice or booking they are about. Drivers see the team chat, their own messages and their own jobs, never prices or profit.</p>';
  $('view').innerHTML = h;
  pushStatus().then(function (st) { var el = $('msgPush'); if (!el || st === 'on' || st === 'unsupported') return;
    el.innerHTML = '<div class="msg-push">' + icon('bell', 'gi-inline') + '<div><b>Get a notification when a message arrives</b><span>' + (st === 'install' ? 'On iPhone, open TIL Ops from its Home Screen icon (Safari \u2192 Share \u2192 Add to Home Screen), then switch them on here.' : st === 'blocked' ? 'Notifications are blocked for TIL Ops. Allow them in the phone\'s Settings \u2192 Notifications \u2192 TIL Ops.' : 'Messages, replies and job updates, straight to this phone.') + '</span></div>' + (st === 'off' ? '<button class="nl-chip" id="msgPushOn">Turn on</button>' : '') + '</div>';
    if ($('msgPushOn')) $('msgPushOn').onclick = function () { navigator.serviceWorker.ready.then(function (reg) { return enablePush(reg); }).then(function () { toast('Notifications are on for this phone.'); el.innerHTML = ''; }).catch(function (e) { toast((e && e.message) || 'Could not switch on notifications.', true); }); };
  });
  $('msgQ').oninput = function () { var v = this.value, pos = this.selectionStart; S.msgQ = v; render(); var el = $('msgQ'); el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) {} };
  $('msgPrefs').onclick = function () {
    var p = window.PREVIEW ? msgDemo().prefs : Object.assign({ team: 'all', jobs: 'all', quiet: true }, S.msgPrefs || {});
    if (!window.PREVIEW && !S.msgPrefs) apiQuiet('msgPrefs', {}).then(function (r) { if (r) { S.msgPrefs = r.prefs; } });
    var seg = function (k, o) { return '<div class="seg" style="margin:6px 0 12px">' + o.map(function (x) { return '<button data-pk="' + k + '" data-pv="' + x[0] + '" aria-pressed="' + (p[k] === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>'; };
    openSheet('Message notifications', '<p class="small muted" style="margin-top:0">These only change what pings your phone. Every message is still in the app.</p>' +
      '<b>Team chat</b>' + seg('team', [['all', 'Every message'], ['mention', 'When I\u2019m mentioned'], ['mute', 'Mute']]) +
      '<b>Job conversations</b>' + seg('jobs', [['all', 'All jobs'], ['mine', 'Jobs I\u2019m on']]) +
      '<b>Direct messages</b><p class="small muted" style="margin:4px 0 12px">Always notify.</p>' +
      '<label class="switch-row"><span><b>Quiet hours, 10pm to 6am</b><br><span class="small muted">No sound or banner overnight; messages wait until morning.</span></span><input type="checkbox" class="switch" id="mqh"' + (p.quiet ? ' checked' : '') + '></label>', 'Save');
    qa('[data-pk]').forEach(function (b) { b.onclick = function () { qa('[data-pk="' + b.dataset.pk + '"]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); }; });
    $('sheetGo').onclick = function () { qa('[data-pk][aria-pressed="true"]').forEach(function (b) { p[b.dataset.pk] = b.dataset.pv; }); p.quiet = $('mqh').checked;
      if (window.PREVIEW) { closeSheet(); toast('Notification settings saved (preview: not saved).'); render(); return; }
      api('msgPrefs', { prefs: p }, 'Saving\u2026').then(function (r) { S.msgPrefs = r.prefs; closeSheet(); toast('Notification settings saved.'); render(); }).catch(function () {}); };
  };
  qa('[data-mf]').forEach(function (b) { b.onclick = function () { S.msgF = b.dataset.mf; render(); }; });
  qa('[data-thread]').forEach(function (b) { b.onclick = function () { S.thread = null; go('thread', b.dataset.thread); }; });
  $('msgNew').onclick = function () {
    var ppl = d.people || [];
    openSheet('New message', '<p class="small muted" style="margin-top:0">Who is it for?</p><ul class="list card flush"><li><button class="row-btn" data-to="team"><span class="t">Everyone (team chat)</span><span class="chev">\u203a</span></button></li>' + ppl.map(function (p) { return '<li><button class="row-btn" data-to="dm:' + esc(p.id) + '"><span class="t">' + esc(p.name) + '</span><span class="chev">\u203a</span></button></li>'; }).join('') + '</ul>', 'Close');
    $('sheetGo').onclick = closeSheet;
    qa('[data-to]').forEach(function (b) { b.onclick = function () { closeSheet(); S.thread = null; go('thread', b.dataset.to); }; });
  };
  if (!window.PREVIEW) {
    if (!S.msgPollList) S.msgPollList = setInterval(function () { if (S.view === 'messages' && !document.hidden) msgRefresh(); }, 15000);
    if (!S.msgs || Date.now() - (S.msgsAt || 0) > 5000) { S.msgsAt = Date.now(); msgRefresh(); }
  }
};
VIEWS.thread = function () {
  var id = S.param, t;
  if (window.PREVIEW) {
    var dd = msgDemo();
    t = dd.threads[id] || Object.assign({ id: id, kind: /^job:/.test(id) ? 'job' : 'direct', title: /^job:/.test(id) ? 'This job' : 'New conversation', sub: '', msgs: [] });
    dd.threads[t.id] = t; dd.unread[t.id] = 0;
  } else {
    t = S.thread && (S.thread.id === id || S.threadAsked === id) ? S.thread : null;
    if (!t) {
      $('view').innerHTML = '<div class="card empty">Opening the conversation\u2026</div>'; S.threadAsked = id;
      apiQuiet('msgOpen', { id: id }).then(function (r) {
        if (!r) { if (S.view === 'thread') $('view').innerHTML = '<div class="card empty">This conversation could not be opened.</div>'; return; }
        S.thread = r.thread; S.threadAsked = id; if (S.view === 'thread') render(); msgRefresh();
      });
      return;
    }
  }
  var pinned = t.msgs.filter(function (m) { return m.pinned; }).slice(-1)[0];
  var h = '<div class="thr-head">' + msgAvatar(t) + '<div><b>' + esc(t.title) + '</b><div class="small muted">' + esc(t.kind === 'job' ? (t.sub || '') : t.kind === 'team' ? ((t.members || []).join(', ') || t.sub || '') : '') + '</div></div>' + (t.link && !isDriver() ? '<button class="btn quiet" id="thrOpen">Open job</button>' : '') + '</div>';
  if (t.kind === 'job' && !isDriver()) h += '<button class="btn quiet block msg-cust" id="msgCust">' + icon('send', 'gi-inline') + ' Message the customer' + (t.customer ? ' (' + esc(t.customer.name) + ')' : '') + '</button>';
  if (S.cosThinking === t.id) setTimeout(function () { var th = document.querySelector('.thr'); if (th && !document.getElementById('cosThk')) th.insertAdjacentHTML('beforeend', '<div class="bub cos" id="cosThk"><div class="bub-by">' + cosMark(16) + ' Chief of Staff</div><div class="cos-msg typing" style="border:0;padding:4px 0"><span></span><span></span><span></span></div></div>'); }, 0);
  if (pinned) h += '<button class="msg-pin" id="msgPin">' + icon('alarm', 'gi-inline') + '<span><b>Pinned</b> \u00b7 ' + esc(pinned.text) + '</span></button>';
  var lastDay = '';
  h += '<div class="thr">' + (t.msgs.length ? '' : '<div class="thr-day">No messages yet</div>') + t.msgs.map(function (m) {
    var day = isoOf(new Date(m.at)), sep = day !== lastDay ? '<div class="thr-day">' + (day === today() ? 'Today' : day === addDays(today(), -1) ? 'Yesterday' : nice(day)) + '</div>' : ''; lastDay = day;
    var tm = new Date(m.at).toTimeString().slice(0, 5);
    if (m.status) { var st = MSG_STATUS[m.status] || ['Update', 'checkc']; return sep + '<div class="msg-status ' + m.status + '" data-mid="' + m.id + '">' + icon(st[1], 'gi-inline') + '<span><b>' + esc(m.by.split(' ')[0]) + '</b> \u00b7 ' + esc(m.text || st[0]) + '</span><span class="small muted">' + tm + '</span></div>'; }
    if (m.cos) return sep + '<div class="bub cos"><div class="bub-by">' + cosMark(16) + ' Chief of Staff</div><div>' + esc(m.text) + '</div>' + (m.action && !isDriver() ? '<button class="btn gold block" style="margin-top:8px" data-cosopen="' + esc(m.action) + '">Open in Chief of Staff to do it</button>' : '') + (m.card ? '<div class="cos-confirm" style="margin-top:8px"><div class="cos-ct">' + icon('receipt', 'gi-inline') + ' ' + esc(m.card) + '</div><div class="btn-row"><button class="btn quiet" data-cosno2="' + m.id + '">Cancel</button><button class="btn gold" data-cosyes2="' + m.id + '">Confirm</button></div></div>' : '') + '<div class="bub-meta">' + tm + '</div></div>';
    var photo = m.photo ? (/^data:/.test(m.photo) ? '<img class="bub-img" src="' + m.photo + '" alt="Photo">' : '<img class="bub-img" data-fid="' + esc(m.photo) + '" alt="Photo">') : '';
    var reacts = (m.reacts || []).length ? '<div class="bub-reacts">' + Object.entries((m.reacts || []).reduce(function (a, r) { (a[r.e] = a[r.e] || []).push(r.by); return a; }, {})).map(function (kv) { return '<span title="' + esc(kv[1].join(', ')) + '">' + kv[0] + ' ' + kv[1].length + '</span>'; }).join('') + '</div>' : '';
    var meta = tm + (m.mine ? ' \u00b7 ' + esc(m.queued ? 'Waiting for signal' : m.read || 'Sent') : '') + (m.queuedDemo ? ' \u00b7 sent when signal returned' : '');
    var quote = m.reply ? '<button class="bub-q" data-jump="' + esc(m.reply.id) + '"><b>' + esc(m.reply.gone ? 'Original message' : m.reply.mine ? 'You' : String(m.reply.by).split(' ')[0]) + '</b><span>' + esc(m.reply.status ? (MSG_STATUS[m.reply.status] || ['Update'])[0] + (m.reply.text ? ': ' + m.reply.text : '') : m.reply.text || (m.reply.photo ? 'Photo' : '')) + '</span></button>' : '';
    return sep + '<div class="bub ' + (m.mine ? 'me' : '') + (m.customer ? ' cust' : '') + (m.queued ? ' queued' : '') + '" data-mid="' + m.id + '">' + quote + (m.customer ? '<div class="bub-by">To the customer by ' + esc(m.customer) + '</div>' : !m.mine && t.kind !== 'direct' ? '<div class="bub-by">' + esc(m.by) + '</div>' : '') + photo +
      (m.saved ? '<div class="bub-saved">' + icon('checkc', 'gi-inline') + ' Saved to the job\u2019s photos</div>' : '') + (m.text ? '<div>' + esc(m.text) + '</div>' : '') + '<div class="bub-meta">' + meta + '</div>' + reacts + '</div>';
  }).join('') + '</div>';
  var quick = '<div class="msg-quick">' + (t.kind === 'job' ? ['loaded', 'ferry', 'delivered', 'delayed'].map(function (k) { return '<button class="chip" data-qs="' + k + '">' + icon(MSG_STATUS[k][1], 'gi-inline') + MSG_STATUS[k][0] + '</button>'; }).join('') : '') + (isDriver() ? '' : '<button class="chip cos-chip" id="atCos">' + cosMark(16) + ' Ask Chief of Staff</button>') + '</div>';
  var rt = S.replyTo && S.replyTo.thread === t.id ? S.replyTo : null;
  if (S.replyTo && !rt) S.replyTo = null;
  h += '<div class="msg-dock">' + quick + (rt ? '<div class="msg-replying"><span><b>Replying to ' + esc(rt.mine ? 'yourself' : String(rt.by).split(' ')[0]) + '</b>' + esc(rt.text || (rt.photo ? 'Photo' : '')) + '</span><button id="rpX" aria-label="Cancel reply">\u2715</button></div>' : '') + '<div class="cos-bar msg-bar"><label class="cos-mic" aria-label="Add a photo"><input type="file" accept="image/*" id="msgPic" hidden>' + icon('camera', 'gi-inline') + '</label><textarea id="msgIn" rows="1" placeholder="Message\u2026"></textarea>' +
    '<button class="cos-mic" id="msgMic" aria-label="Speak your message">' + icon('mic', 'gi-inline') + '</button><button class="btn gold cos-send" id="msgSend" aria-label="Send">' + icon('arrowup', 'gi-inline') + '</button></div></div>';
  var draft = $('msgIn') ? $('msgIn').value : '';
  $('view').innerHTML = h; if (draft) $('msgIn').value = draft;
  if (S.thrScrolled !== t.id + ':' + t.msgs.length) { S.thrScrolled = t.id + ':' + t.msgs.length; setTimeout(function () { window.scrollTo(0, document.body.scrollHeight); }, 30); }
  if (S.jumpMsg) { var jm = S.jumpMsg; setTimeout(function () { var el = document.querySelector('.bub[data-mid="' + jm + '"]'); if (!el) return; S.jumpMsg = ''; el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(function () { el.classList.remove('flash'); }, 1600); }, 140); }
  var cache = (S.fileCache = S.fileCache || {});
  qa('[data-fid]').forEach(function (img) { if (cache[img.dataset.fid]) { img.src = cache[img.dataset.fid]; return; } apiQuiet('getFile', { id: img.dataset.fid }).then(function (r) { if (r && r.file) { cache[img.dataset.fid] = r.file.data; img.src = r.file.data; } }); });
  qa('.bub-img').forEach(function (img) { img.onclick = function (e) { e.stopPropagation(); if (img.src) photoViewer(img.src, 'Photo from Messages'); }; });
  if ($('thrOpen')) $('thrOpen').onclick = function () { if (t.link[0] === 'invoice') go('invoice', t.link[1]); else { var b0 = (S.data.bookings || []).find(function (b) { return b.id === t.link[1]; }); if (b0) bookingSheet(b0); } };
  if ($('msgPin')) $('msgPin').onclick = function () { var el = document.querySelector('[data-mid="' + pinned.id + '"]'); if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(function () { el.classList.remove('flash'); }, 1200); } };
  var now = function () { return new Date().toISOString(); };
  var push = function (m) { t.msgs.push(Object.assign({ id: 'x' + Math.random().toString(36).slice(2), by: 'Kareem', mine: true, at: now(), text: '', photo: '', reacts: [] }, m)); render(); };
  /** Live: send anything to this conversation (text, photo, job update, customer copy, Chief of Staff answer). Without signal it waits on the phone. */
  var post = function (payload, busyMsg) {
    var body = Object.assign({ id: t.id, at: now() }, payload);
    if (!navigator.onLine) { var q0 = body.replyTo ? t.msgs.find(function (x) { return x.id === body.replyTo; }) : null; t.msgs.push({ id: 'q' + Math.random(), reply: q0 ? { id: q0.id, by: q0.by, mine: q0.mine, text: q0.text, photo: !!q0.photo } : null, by: S.data.me.name, mine: true, at: body.at, text: body.status ? (MSG_STATUS[body.status] || [''])[0] + (body.text ? ': ' + body.text : '') : body.text || '', photo: body.photo || '', queued: true, reacts: [] }); render(); }
    return api('msgSend', body, busyMsg || null).then(function (r) { if (r && r.queued) return r; S.thread = r.thread; S.threadAsked = r.thread.id; render(); msgRefresh(); return r; });
  };
  var send = function (text, photo) {
    text = (text || '').trim(); if (!text && !photo) return;
    if (window.PREVIEW) {
      $('msgIn').value = '';
      if (/^@chief/i.test(text)) {   // the Chief of Staff answers in the conversation
        push({ text: text });
        setTimeout(function () { push({ by: 'Chief of Staff', mine: false, cos: true, text: t.kind === 'job' ? 'This job is invoiced at EC$1,750.00 and unpaid for 12 days. I can draft a friendly payment reminder to the customer.' : 'Charles has 2 jobs booked tomorrow: Mustique at 6:30 and Union Island on the 2pm ferry.', card: t.kind === 'job' ? 'Draft a payment reminder for the customer' : '' }); }, 900);
        return;
      }
      var off = !!S.fakeOffline, rq = rt ? { id: rt.id, by: rt.by, mine: rt.mine, text: rt.text, photo: rt.photo, status: rt.status } : null; S.replyTo = null;
      push({ text: text, photo: photo || '', saved: !!photo && t.kind === 'job', queued: off, read: 'Sent', reply: rq });
      if (off) { toast('No signal. It will send automatically when you are back online.'); setTimeout(function () { var m = t.msgs[t.msgs.length - 1]; m.queued = false; S.fakeOffline = false; if (S.view === 'thread') render(); toast('Back online. Your message was sent.'); }, 3500); return; }
      if (t.kind !== 'team') setTimeout(function () { t.msgs[t.msgs.length - 1].read = 'Read'; t.msgs.push({ id: 'x' + Math.random(), by: t.kind === 'direct' ? t.title : 'Raydon', mine: false, at: now(), text: 'Noted, thanks.', reacts: [] }); if (S.view === 'thread') render(); }, 1800);
      return;
    }
    $('msgSend').disabled = true; var asked = /^@chief/i.test(text) && !isDriver();
    var rid = rt ? rt.id : ''; S.replyTo = null;
    post({ text: text, photo: photo || '', replyTo: rid }, photo ? 'Sending photo\u2026' : null).then(function () { if ($('msgIn')) $('msgIn').value = ''; if (asked) cosInThread(t, text.replace(/^@chief of staff\s*/i, ''), post); })
      .catch(function () { if ($('msgSend')) $('msgSend').disabled = false; });
  };
  $('msgSend').onclick = function () { send($('msgIn').value); };
  if ($('atCos')) $('atCos').onclick = function () { var bx = $('msgIn'); if (!/^@Chief of Staff/.test(bx.value)) bx.value = '@Chief of Staff ' + bx.value; bx.focus(); };
  $('msgIn').onkeydown = function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(this.value); } };
  $('msgIn').oninput = function () { this.style.height = 'auto'; this.style.height = Math.min(140, this.scrollHeight) + 'px'; };
  $('msgPic').onchange = function () { var fl = this.files[0]; if (!fl) return; if (window.PREVIEW) return send('', msgPhoto('docket')); shrinkImage(fl).then(function (data) { send($('msgIn').value, data); }); };
  // voice to text, as in the Chief of Staff
  $('msgMic').onclick = function () {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition, mb = this;
    if (!SR) return toast('Voice input is not available in this browser. Tap the microphone on your keyboard instead.', true);
    if (S.msgRec) { try { S.msgRec.stop(); } catch (e) {} S.msgRec = null; mb.classList.remove('on'); return; }
    var rec = new SR(), box = $('msgIn'), base = box.value ? box.value.replace(/\s*$/, ' ') : '';
    rec.lang = navigator.language || 'en-US'; rec.interimResults = true; rec.continuous = true;
    rec.onresult = function (e) { var s0 = ''; for (var i = 0; i < e.results.length; i++) s0 += e.results[i][0].transcript; box.value = base + s0.replace(/^\s+/, ''); };
    rec.onend = function () { S.msgRec = null; mb.classList.remove('on'); };
    try { rec.start(); S.msgRec = rec; mb.classList.add('on'); } catch (e) { toast('Voice input could not start.', true); }
  };
  if ($('rpX')) $('rpX').onclick = function () { S.replyTo = null; render(); };
  qa('[data-jump]').forEach(function (q) { q.onclick = function (e) { e.stopPropagation(); var el = document.querySelector('.bub[data-mid="' + q.dataset.jump + '"]'); if (!el) return toast('That message is further back than this conversation shows.'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('flash'); setTimeout(function () { el.classList.remove('flash'); }, 1300); }; });
  // swipe a message to the right to reply
  qa('.bub[data-mid]').forEach(function (b) { var x0 = null, y0 = 0, dx = 0;
    b.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; }, { passive: true });
    b.addEventListener('touchmove', function (e) { if (x0 == null) return; dx = e.touches[0].clientX - x0; if (Math.abs(e.touches[0].clientY - y0) > 30) { x0 = null; b.style.transform = ''; return; } if (dx > 0) b.style.transform = 'translateX(' + Math.min(dx, 70) + 'px)'; }, { passive: true });
    b.addEventListener('touchend', function () { b.style.transform = ''; if (x0 != null && dx > 60) { var m = t.msgs.find(function (y) { return y.id === b.dataset.mid; }); if (m) { if (navigator.vibrate) try { navigator.vibrate(10); } catch (e) {} S.replyTo = { thread: t.id, id: m.id, by: m.by, mine: m.mine, text: (m.text || '').slice(0, 140), photo: !!m.photo }; render(); var bx = $('msgIn'); if (bx) bx.focus(); } } x0 = null; });
  });
  // reactions and pinning: tap a message
  qa('.bub[data-mid]').forEach(function (b) { b.onclick = function () {
    var m = t.msgs.find(function (x) { return x.id === b.dataset.mid; }); if (!m) return;
    var startReply = function () { closeSheet(); S.replyTo = { thread: t.id, id: m.id, by: m.by, mine: m.mine, text: (m.text || '').slice(0, 140), photo: !!m.photo }; render(); var bx = $('msgIn'); if (bx) bx.focus(); };
    openSheet('Message', '<button class="btn gold block" id="mReply" style="margin-bottom:12px">' + icon('chat', 'gi-inline') + ' Reply</button><div class="react-row">' + ['\ud83d\udc4d', '\u2713', '\ud83d\ude4f', '\u2764\ufe0f'].map(function (e) { return '<button class="react" data-re="' + e + '">' + e + '</button>'; }).join('') + '</div><ul class="list card flush"><li><button class="row-btn" id="mPinIt"><span class="t">' + (m.pinned ? 'Unpin' : 'Pin to the top of this conversation') + '</span></button></li><li><button class="row-btn" id="mCopy"><span class="t">Copy text</span></button></li></ul>', 'Close');
    $('sheetGo').onclick = closeSheet;
    qa('[data-re]').forEach(function (r) { r.onclick = function () { closeSheet();
      if (!window.PREVIEW) return api('msgReact', { id: t.id, msgId: m.id, e: r.dataset.re }).then(function (x) { S.thread = x.thread; render(); }).catch(function () {});
      m.reacts = (m.reacts || []).filter(function (x) { return x.by !== 'Kareem'; }).concat([{ e: r.dataset.re, by: 'Kareem' }]); render(); }; });
    $('mPinIt').onclick = function () { closeSheet();
      if (!window.PREVIEW) return api('msgPin', { id: t.id, msgId: m.id }).then(function (x) { S.thread = x.thread; render(); }).catch(function () {});
      t.msgs.forEach(function (x) { if (x !== m) x.pinned = false; }); m.pinned = !m.pinned; render(); };
    $('mReply').onclick = startReply;
    $('mCopy').onclick = function () { try { navigator.clipboard.writeText(m.text || ''); } catch (e) {} closeSheet(); toast('Copied.'); };
  }; });
  qa('[data-cosopen]').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); S.cosPrefill = b.dataset.cosopen; go('cos'); }; });
  qa('[data-cosyes2],[data-cosno2]').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); var yes = !!b.dataset.cosyes2, m = t.msgs.find(function (x) { return x.id === (b.dataset.cosyes2 || b.dataset.cosno2); }); m.card = ''; render();
    if (yes) setTimeout(function () { push({ by: 'Chief of Staff', mine: false, cos: true, text: 'Drafted. Tap \u201cMessage the customer\u201d to check it and send it by WhatsApp or text.' }); }, 500); }; });
  // quick job updates: each one also updates the job
  qa('[data-qs]').forEach(function (b) { b.onclick = function () {
    var k = b.dataset.qs;
    if (k === 'delivered') {
      openSheet('Mark as delivered', '<p style="margin-top:0">This posts <b>Delivered</b> here and marks the job done. If the job has no invoice yet, it is raised automatically.</p><label class="scan-drop" style="padding:16px"><input type="file" accept="image/*" id="dlvPic" hidden>' + icon('camera', 'gi-inline') + '<b>Add the signed docket</b><span class="small muted">Optional. Saved to the job\u2019s photos.</span></label>', 'Mark delivered');
      var pic = '';
      $('dlvPic').onchange = function () { var fl = this.files[0]; if (!fl) return; if (window.PREVIEW) { pic = msgPhoto('docket'); toast('Docket added.'); return; } shrinkImage(fl).then(function (d0) { pic = d0; toast('Docket added.'); }); };
      $('sheetGo').onclick = function () { closeSheet();
        if (!window.PREVIEW) { (pic ? post({ text: '', photo: pic }, 'Sending photo\u2026') : Promise.resolve()).then(function () { return post({ status: 'delivered', text: 'Delivered.' }, 'Updating the job\u2026'); }).then(function () { toast('Job marked done.'); }).catch(function () {}); return; }
        if (pic) push({ photo: pic, saved: true, text: '' }); push({ status: 'delivered', text: 'Delivered. Job marked done' + (t.kind === 'job' ? '; invoice raised.' : '.') }); toast('Job marked done (preview: not saved).'); };
      return;
    }
    if (k === 'delayed') {
      openSheet('Delayed', '<label class="f"><span>Why?</span><select id="dlyR"><option>Ferry delayed</option><option>Ferry cancelled</option><option>Truck problem</option><option>Weather</option><option>Waiting at the site</option><option>Other</option></select></label><label class="f"><span>New expected time</span><input id="dlyT" placeholder="e.g. Tomorrow on the 10am ferry"></label><label class="switch-row"><span><b>Tell the customer</b><br><span class="small muted">Opens WhatsApp with the message ready</span></span><input type="checkbox" class="switch" id="dlyC" checked></label>', 'Post update');
      $('sheetGo').onclick = function () { var why = $('dlyR').value, when = $('dlyT').value || 'to be confirmed', tell = $('dlyC').checked && t.customer; closeSheet();
        var cmsg = tell ? 'Hello ' + t.customer.name + ', your delivery is delayed (' + why.toLowerCase() + '). We now expect to deliver ' + when + '. Sorry for the inconvenience. Trans Island Logistics SVG' : '';
        if (!window.PREVIEW) { if (tell) window.open('https://wa.me/' + String(t.customer.phone || '').replace(/[^\d]/g, '') + '?text=' + encodeURIComponent(cmsg), '_blank');
          post({ status: 'delayed', text: 'Delayed: ' + why + '. Now expected ' + when + '.' }).then(function () { if (tell) return post({ customer: 'WhatsApp', text: cmsg }); }).catch(function () {}); return; }
        push({ status: 'delayed', text: 'Delayed: ' + why + '. Now expected ' + when + '.' }); if (tell) push({ customer: 'WhatsApp', text: cmsg }); };
      return;
    }
    if (!window.PREVIEW) { post({ status: k, text: MSG_STATUS[k][0] }).catch(function () {}); return; }
    push({ status: k, text: MSG_STATUS[k][0] });
  }; });
  // messaging the customer on WhatsApp or by text
  if ($('msgCust')) $('msgCust').onclick = function () {
    var c = t.customer || { name: 'the customer', phone: '' }, fill = function (s0) { return s0.replace('{name}', c.name).replace('{time}', '2pm').replace('{date}', nice(addDays(today(), 1))); };
    openSheet('Message ' + esc(c.name), '<div class="ins-chips tabs-row" style="margin:0 0 10px">' + CUST_TEMPLATES.map(function (x, i) { return '<button class="chip" data-tpl="' + i + '"' + (i ? '' : ' aria-pressed="true"') + '>' + x[0] + '</button>'; }).join('') + '</div>' +
      '<label class="f"><span>Message</span><textarea id="custMsg" rows="5">' + esc(fill(CUST_TEMPLATES[0][1])) + '</textarea></label>' +
      '<label class="f"><span>Send to</span><input id="custPh" value="' + esc(c.phone || '') + '" placeholder="Customer phone number"></label>' +
      '<div class="seg" style="margin:4px 0 6px"><button data-ch="WhatsApp" aria-pressed="true">WhatsApp</button><button data-ch="Text message" aria-pressed="false">Text message</button></div>' +
      '<p class="small muted">Opens WhatsApp or Messages on this phone with everything filled in. You tap send there, and a copy is kept in this conversation.</p>', 'Open and send');
    var ch = 'WhatsApp';
    qa('[data-tpl]').forEach(function (b) { b.onclick = function () { qa('[data-tpl]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); $('custMsg').value = fill(CUST_TEMPLATES[+b.dataset.tpl][1]); }; });
    qa('[data-ch]').forEach(function (b) { b.onclick = function () { ch = b.dataset.ch; qa('[data-ch]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); }; });
    $('sheetGo').onclick = function () {
      var msg = $('custMsg').value, ph = $('custPh').value.replace(/[^\d+]/g, '');
      if (!window.PREVIEW) window.open(ch === 'WhatsApp' ? 'https://wa.me/' + ph.replace(/^\+/, '') + '?text=' + encodeURIComponent(msg) : 'sms:' + ph + '?&body=' + encodeURIComponent(msg), '_blank');
      closeSheet(); if (!window.PREVIEW) { post({ customer: ch, text: msg }).then(function () { toast('Copy kept in this conversation.'); }).catch(function () {}); return; }
      push({ customer: ch, text: msg }); toast(ch + ' would open with the message ready (preview).');
    };
  };
  // while the conversation is open, check for new messages every few seconds
  if (!window.PREVIEW) {
    clearInterval(S.msgPoll);
    S.msgPoll = setInterval(function () {
      if (S.view !== 'thread') { clearInterval(S.msgPoll); return; }
      if (document.hidden) return;
      apiQuiet('msgOpen', { id: t.id }).then(function (r) {
        if (r && S.view === 'thread' && S.thread && r.thread.id === S.thread.id && JSON.stringify(r.thread.msgs.slice(-3)) !== JSON.stringify(S.thread.msgs.slice(-3))) { S.thread = r.thread; render(); }
      });
    }, 5000);
  }
};

function msgListData() {
  if (window.PREVIEW) {
    var d = msgDemo(), list = Object.keys(d.threads).filter(function (k) { return d.threads[k].msgs.length; }).map(function (k) { var t = d.threads[k], m = t.msgs[t.msgs.length - 1]; return { id: t.id, kind: t.kind, title: t.title, sub: t.sub, unread: d.unread[k] || 0, last: { by: m.by, mine: m.mine, text: m.text, photo: !!m.photo, at: m.at } }; })
      .sort(function (a, b) { return b.last.at.localeCompare(a.last.at); });
    return { threads: list, people: [{ id: 'raydon', name: 'Raydon' }, { id: 'charles', name: 'Charles' }], unread: list.reduce(function (a, t) { return a + t.unread; }, 0) };
  }
  return S.msgs || { threads: [], people: [], unread: 0 };
}
/** Background refresh of the conversation list (no spinners, no error messages). */
function msgRefresh() {
  return apiQuiet('msgList', {}).then(function (r) {
    if (!r) return; var before = (S.msgs || {}).unread; S.msgs = r.messages; S.msgsAt = Date.now();
    var mTab = document.querySelector('[data-tab="more"]'); if (mTab) mTab.classList.toggle('has-dot', S.msgs.unread > 0);
    if (S.view === 'messages' || (S.view === 'more' && before !== S.msgs.unread)) render();
  });
}
function msgUnread() { return msgListData().unread || 0; }
function msgTime(at) { var l = new Date(at), d = isoOf(l), tm = l.toTimeString().slice(0, 5); return d === today() ? tm : d === addDays(today(), -1) ? 'Yesterday' : nice(d); }
function msgAvatar(t) {
  if (t.kind === 'team') return '<span class="mav team">' + icon('users', 'gi-inline') + '</span>';
  if (t.kind === 'job') return '<span class="mav job">' + icon('receipt', 'gi-inline') + '</span>';
  return '<span class="mav">' + esc((t.title || '?').slice(0, 1)) + '</span>';
}
/* ==================== Chief of Staff: its own screen (Manage → Business Administration) ==================== */
function inboxOpen() { return isAdmin() ? inboxItems().filter(function (x) { return !x.done; }).length : 0; }
VIEWS.cosadmin = function () {
  if (!isAdmin()) { $('view').innerHTML = '<div class="card empty">The Chief of Staff is available to partners and admins.</div>'; return; }
  var h = '';
  {
    var ck = S.data.me.claudeKeys || [];
    var caps = [['bulb', 'Questions'], ['receipt', 'Invoices & quotes'], ['wallet', 'Payments'], ['fuel', 'Expenses & fuel'], ['calendar', 'Bookings'], ['user', 'Drivers']];
    h += '<div class="card cos-card"><div class="cos-head">' + cosMark(44) + '<div><h2>Chief of Staff</h2><span class="cos-by">Powered by AI</span></div></div>' +
      '<p class="cos-lead">Ask in plain English. It does the work for you.</p>' +
      '<div class="cos-caps">' + caps.map(function (c) { return '<div class="cos-cap">' + icon(c[0], 'gi-inline') + '<span>' + c[1] + '</span></div>'; }).join('') + '</div>' +
      '<div class="cos-trust">' + icon('shield', 'gi-inline') + '<span>Your access · Every change logged · Cannot delete</span></div>' +
      '<button class="btn gold block" data-go="cos" style="margin-top:10px">Open chat</button>' +
      '<div class="btn-row" style="margin-top:8px"><button class="btn quiet" data-go="inbox">Inbox' + (inboxOpen() ? ' · ' + inboxOpen() : '') + '</button><button class="btn quiet" data-go="autopilot">Autopilot</button></div>' +
      '<div class="btn-row" style="margin-top:8px"><button class="btn quiet" id="cosRules">House rules</button><button class="btn quiet" id="cosPerm">Chat permissions</button></div>' +
      (ck.length ? '<ul class="list">' + ck.map(function (k) { return '<li><div class="row-btn" style="cursor:default"><span class="t">' + esc(k.label) + '</span><span class="a"><button class="btn link" data-ckoff="' + k.id + '" style="color:var(--danger)">Switch off</button></span><span class="m">' + (k.lastUsed ? 'Last used ' + nice(k.lastUsed.slice(0, 10)) : 'Not used yet') + ' · ' + (k.allow || []).length + ' of ' + COS_GROUPS.length + ' areas allowed <button class="btn link" data-ckperm="' + k.id + '">Permissions</button></span><span></span></div></li>'; }).join('') + '</ul>' : '') +
      '<button class="btn quiet block" id="ckNew" style="margin-top:8px">' + (ck.length ? 'Create another connection' : 'Connect the app') + '</button></div>';
  }
  $('view').innerHTML = h; bindGo();
  if ($('ckNew')) $('ckNew').onclick = function () {
    openSheet('Connect your Chief of Staff', '<label class="f"><span>Name this connection</span><input id="ckL" value="Chief of Staff" placeholder="e.g. Chief of Staff on my Mac"></label><h3 class="rep-h">What it can do</h3>' + cosToggles(null) + '<p class="small muted">You will see the address once. Treat it like a password: anyone with it can record entries as you.</p>', 'Create');
    $('sheetGo').onclick = function () {
      if (window.PREVIEW) return toast('Connections are made by the server, so not from this preview.', true);
      api('createClaudeKey', { label: $('ckL').value, allow: cosRead() }, 'Creating…').then(function (r) {
        var url = location.origin + '/mcp/' + r.result.key;
        openSheet('Your Chief of Staff connection', '<p>Copy this address now. It will not be shown again.</p><div class="ck-url" id="ckU">' + esc(url) + '</div><button class="btn gold block" id="ckCopy">Copy address</button>' +
          '<h3 class="rep-h">Add it to Claude</h3><p class="small muted" style="margin-top:0">Your Chief of Staff runs in Claude.</p><ol class="small" style="padding-left:18px;line-height:1.6"><li>On a computer, open claude.ai, then <b>Settings → Connectors</b>.</li><li>Choose <b>Add custom connector</b>.</li><li>Name it <b>TIL Ops Chief of Staff</b> and paste the address as the server URL.</li><li>Click <b>Add</b>. Leave the OAuth fields empty.</li><li>In a chat, turn it on from the tools menu and ask, for example: "What is still owed?"</li></ol>' +
          '<p class="small muted">Your Chief of Staff reads back every invoice, quote, payment or expense before recording it. You can switch this connection off here at any time.</p>', 'Done');
        $('ckCopy').onclick = function () { (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast('Address copied.'); }).catch(function () { var r0 = document.createRange(); r0.selectNodeContents($('ckU')); var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r0); toast('Select and copy the address.'); }); };
        $('sheetGo').onclick = function () { closeSheet(); render(); };
      }).catch(function () {});
    };
  };
  if ($('cosRules')) $('cosRules').onclick = function () {
    openSheet('House rules', '<p class="small muted" style="margin-top:0">Standing instructions the Chief of Staff follows in every conversation, in the app and in the Claude app. Shared by everyone, and every change is logged.</p>' +
      '<label class="f"><textarea id="cosR" rows="9" placeholder="e.g. Charles drives the Mustique runs unless I say otherwise.&#10;Keep payment reminders short and friendly.&#10;Always email invoices to me first.">' + esc(S.data.settings.cosRules || '') + '</textarea></label>', 'Save');
    $('sheetGo').onclick = function () { if (window.PREVIEW) return toast('House rules are saved by the server, so not from this preview.', true);
      api('saveCosRules', { rules: $('cosR').value }, 'Saving…').then(function () { closeSheet(); toast('House rules saved.'); render(); }).catch(function () {}); };
  };
  if ($('cosPerm')) $('cosPerm').onclick = function () {
    openSheet('What the chat can do', '<p class="small muted" style="margin-top:0">Applies to your Chief of Staff chat in this app. Areas that are off are not offered and are refused. Every change is logged.</p>' + cosToggles(S.data.me.cosAllow), 'Save');
    $('sheetGo').onclick = function () { if (window.PREVIEW) return toast('Permissions are saved by the server, so not from this preview.', true);
      api('setCosChatAccess', { allow: cosRead() }, 'Saving…').then(function () { closeSheet(); toast('Permissions saved.'); render(); }).catch(function () {}); };
  };
  qa('[data-ckperm]').forEach(function (b) { b.onclick = function () {
    var k = (S.data.me.claudeKeys || []).find(function (x) { return x.id === b.dataset.ckperm; }); if (!k) return;
    openSheet('What ' + k.label + ' can do', '<p class="small muted" style="margin-top:0">Switch an area off and the Chief of Staff can no longer see or use it. Changes apply straight away and are recorded in the Activity Log.</p>' + cosToggles(k.allow), 'Save');
    $('sheetGo').onclick = function () { if (window.PREVIEW) return toast('Permissions are saved by the server, so not from this preview.', true);
      api('setClaudeKeyAccess', { id: k.id, allow: cosRead() }, 'Saving…').then(function () { closeSheet(); toast('Permissions saved.'); render(); }).catch(function () {}); };
  }; });
  qa('[data-ckoff]').forEach(function (b) { b.onclick = function () { if (!confirm('Switch off this connection? Your Chief of Staff will no longer be able to use it.')) return; api('revokeClaudeKey', { id: b.dataset.ckoff }, 'Switching off…').then(function () { toast('Connection switched off.'); render(); }).catch(function () {}); }; });
};

/* ==================== Chief of Staff: chat inside the app ==================== */
var COS_LABELS = { create_invoice: 'Raise invoice', edit_invoice: 'Edit invoice', create_quote: 'Create quote', edit_quote: 'Edit quote', accept_quote: 'Turn quote into invoice', decline_quote: 'Decline quote',
  invoice_finished_bookings: 'Invoice finished jobs', record_payment: 'Record payment', record_partner_transfer: 'Record partner transfer', link_invoice_funds: 'Set how invoice money was used',
  create_expense: 'Add expense', log_fuel: 'Record fuel', record_service: 'Record service or repair', report_incident: 'Report breakdown', complete_truck_admin: 'Mark renewal done',
  create_booking: 'Book a job', mark_booking_done: 'Mark job done', add_driver: 'Add driver', update_driver: 'Update driver', record_driver_payment: 'Pay driver',
  update_customer: 'Update customer', record_reminder_sent: 'Note reminder sent', send_invoice: 'Email invoice', send_report_now: 'Email report', close_month: 'Close month' };
var COS_READS = { get_reference_data: 'Checked routes, trucks and drivers', get_business_summary: 'Checked the figures', list_invoices: 'Looked through invoices', get_invoice: 'Opened an invoice', list_bookings: 'Checked bookings',
  list_quotes: 'Looked through quotes', get_report: 'Ran a report', list_expenses: 'Looked through expenses', month_end_check: 'Checked the month', list_truck_admin: 'Checked truck renewals', list_driver_pay: 'Checked driver pay', draft_reminders: 'Drafted reminders' };
function cosKey() { return 'til_cos_' + (S.data && S.data.me ? S.data.me.id : 'x'); }
function cosState() { if (!S.cos) S.cos = Object.assign({ messages: [], decide: {} }, lsGet(cosKey(), {}) || {}); return S.cos; }
function cosSave() { var c = cosState(); lsSet(cosKey(), { messages: c.messages.slice(-60), decide: c.decide }); }
function cosText(t) { // light formatting: bold, lists, paragraphs
  return esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').split(/\n{2,}/).map(function (p) {
    if (/^\s*([-*•]|\d+\.)\s/m.test(p)) return '<ul>' + p.split('\n').filter(Boolean).map(function (l) { return '<li>' + l.replace(/^\s*([-*•]|\d+\.)\s*/, '') + '</li>'; }).join('') + '</ul>';
    return '<p>' + p.replace(/\n/g, '<br>') + '</p>'; }).join('');
}
function cosArgs(input) { // the details of a proposed change, in plain words
  var rows = [], nice0 = function (k) { return k.replace(/_/g, ' ').replace(/^\w/, function (c) { return c.toUpperCase(); }); };
  Object.keys(input || {}).forEach(function (k) { var v = input[k];
    if (Array.isArray(v)) v.forEach(function (j, n) { rows.push([nice0(k).replace(/s$/, '') + ' ' + (n + 1), typeof j === 'object' ? Object.keys(j).map(function (x) { return nice0(x).toLowerCase() + ' ' + j[x]; }).join(' · ') : String(j)]); });
    else if (v !== '' && v != null) rows.push([nice0(k), typeof v === 'object' ? JSON.stringify(v) : String(v)]); });
  return '<table class="cos-args"><tbody>' + rows.map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</tbody></table>';
}
VIEWS.cos = function () {
  if (!isAdmin()) { $('view').innerHTML = '<div class="card empty">The Chief of Staff is available to partners and admins.</div>'; return; }
  var c = cosState(), nWait = inboxOpen(), h = (nWait ? '<button class="cos-wait" data-go="inbox">' + icon('receipt', 'gi-inline') + '<span><b>' + nWait + '</b> waiting for your approval in the Inbox</span><span>›</span></button>' : '') + (c.messages.length ? '<div class="cos-top"><button class="btn link" id="cosNew">' + icon('history', 'gi-inline') + ' New conversation</button></div>' : '') + '<div class="cos-chat" id="cosChat">';
  if (!c.messages.length) h += '<div class="cos-hello"><div class="cos-badge">' + cosMark(56) + '</div><h2>How can I help?</h2><p class="muted">Ask about the figures, or tell me what to record. I show you every change before it is saved.</p>' +
    '<div class="cos-sugs">' + ['Create an invoice', 'Record a payment', 'Drivers\' pay this month', 'Most profitable route this month', 'What is owed, and who is overdue?', 'Draft reminders for overdue customers', 'How did we do this month?'].map(function (q) { return '<button class="chip" data-cosq="' + esc(q) + '">' + esc(q) + '</button>'; }).join('') + '</div></div>';
  c.messages.forEach(function (m, mi) {
    if (m.role === 'user' && typeof m.content === 'string') { h += '<div class="cos-msg me">' + esc(m.content) + '</div>'; return; }
    if (m.role === 'user') { (m.content || []).forEach(function (r) { if (r.is_error) h += '<div class="cos-note err">' + icon('alarm', 'gi-inline') + ' ' + esc(String(r.content).slice(0, 300)) + '</div>'; }); return; }
    (m.content || []).forEach(function (b) {
      if (b.type === 'text' && b.text.trim()) h += '<div class="cos-msg">' + cosText(b.text) + '</div>';
      if (b.type === 'tool_use') {
        if (!COS_LABELS[b.name]) { h += '<div class="cos-note">' + icon('checkc', 'gi-inline') + ' ' + esc(COS_READS[b.name] || 'Checked the app') + '</div>'; return; }
        var d = c.decide[b.id], last = mi === c.messages.length - 1;
        h += '<div class="cos-confirm' + (d ? ' ' + d : '') + '"><div class="cos-ct">' + icon('receipt', 'gi-inline') + ' ' + esc(COS_LABELS[b.name]) + (d === 'yes' ? '<span class="pill Paid">Done</span>' : d === 'no' ? '<span class="pill muted">Not done</span>' : '') + '</div>' + cosArgs(b.input) +
          (!d && last ? '<div class="btn-row"><button class="btn quiet" data-cosno="' + b.id + '">Cancel</button><button class="btn gold" data-cosyes="' + b.id + '">Confirm</button></div>' : '') + '</div>';
      }
    });
  });
  if (c.busy) h += '<div class="cos-msg typing"><span></span><span></span><span></span></div>';
  h += '</div><div class="cos-bar"><textarea id="cosIn" rows="1" placeholder="Ask your Chief of Staff…"' + (c.busy ? ' disabled' : '') + '></textarea>' +
    '<button class="cos-mic" id="cosMic" aria-label="Speak your message" aria-pressed="false"' + (c.busy ? ' disabled' : '') + '>' + icon('mic', 'gi-inline') + '</button>' +
    '<button class="btn gold cos-send" id="cosSend" aria-label="Send"' + (c.busy ? ' disabled' : '') + '>' + icon('arrowup', 'gi-inline') + '</button></div>' +
'';
  $('view').innerHTML = h; bindGo();
  var box = $('cosChat');
  if (S.cosPrefill && $('cosIn')) { $('cosIn').value = S.cosPrefill; S.cosPrefill = null; } setTimeout(function () { window.scrollTo(0, document.body.scrollHeight); }, 30);
  var send = function (t) { t = (t || '').trim(); if (!t || c.busy) return; c.messages.push({ role: 'user', content: t }); cosStep(); };
  var micOff = function () { if (S.cosRec) { try { S.cosRec.stop(); } catch (e) {} S.cosRec = null; } var mb = $('cosMic'); if (mb) { mb.classList.remove('on'); mb.setAttribute('aria-pressed', 'false'); } if ($('cosIn')) $('cosIn').placeholder = 'Ask your Chief of Staff…'; };
  if (S.cosRec) micOff();
  $('cosMic').onclick = function () {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return toast('Voice input is not available in this browser. Tap the microphone on your keyboard instead.', true);
    if (S.cosRec) return micOff();
    var rec = new SR(), box = $('cosIn'), base = box.value ? box.value.replace(/\s*$/, ' ') : '';
    rec.lang = navigator.language || 'en-US'; rec.interimResults = true; rec.continuous = true;
    rec.onresult = function (e) { var t = ''; for (var i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      box.value = base + t.replace(/^\s+/, ''); box.style.height = 'auto'; box.style.height = Math.min(140, box.scrollHeight) + 'px'; };
    rec.onerror = function (e) { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('Allow microphone access for TIL Ops to speak your message.', true);
      else if (e.error !== 'aborted' && e.error !== 'no-speech') toast('Voice input stopped. Please try again.', true); };
    rec.onend = function () { if (S.cosRec === rec) micOff(); };
    try { rec.start(); } catch (e) { return toast('Voice input could not start. Please try again.', true); }
    S.cosRec = rec; this.classList.add('on'); this.setAttribute('aria-pressed', 'true'); box.placeholder = 'Listening… tap the microphone to stop';
  };
  $('cosSend').onclick = function () { micOff(); send($('cosIn').value); };
  $('cosIn').onkeydown = function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); micOff(); send(this.value); } };
  $('cosIn').oninput = function () { this.style.height = 'auto'; this.style.height = Math.min(140, this.scrollHeight) + 'px'; };
  qa('[data-cosq]').forEach(function (b) { b.onclick = function () { send(b.dataset.cosq); }; });
  if ($('cosNew')) $('cosNew').onclick = function () { S.cos = { messages: [], decide: {} }; cosSave(); render(); };
  qa('[data-cosyes]').forEach(function (b) { b.onclick = function () { cosDecide(b.dataset.cosyes, 'yes'); }; });
  qa('[data-cosno]').forEach(function (b) { b.onclick = function () { cosDecide(b.dataset.cosno, 'no'); }; });
};
/** Ask the Chief of Staff for its next reply; look things up automatically; stop at anything that needs a yes. */
function cosStep(depth) {
  var c = cosState(); depth = depth || 0;
  if (window.PREVIEW) { c.messages.push({ role: 'assistant', content: [{ type: 'text', text: 'The Chief of Staff answers from the live app once ANTHROPIC_API_KEY is set in Netlify. This preview cannot reach it.' }] }); cosSave(); render(); return; }
  if (depth > 8) { c.busy = false; render(); return; }
  c.busy = true; cosSave(); render();
  api('cosChat', { messages: c.messages }).then(function (r) {
    c.messages.push({ role: 'assistant', content: r.content }); cosSave();
    var uses = (r.content || []).filter(function (b) { return b.type === 'tool_use'; });
    if (!uses.length) { c.busy = false; cosSave(); render(); return; }
    if (uses.some(function (b) { return COS_LABELS[b.name]; })) { c.busy = false; cosSave(); render(); return; }   // wait for the person to confirm
    return cosRunCalls(uses, depth);
  }).catch(function (e) { c.busy = false; c.messages.push({ role: 'assistant', content: [{ type: 'text', text: e.message }] }); cosSave(); render(); });
}
function cosRunCalls(uses, depth) {
  var c = cosState(); c.busy = true; render();
  return api('cosRun', { calls: uses.map(function (b) { return { id: b.id, name: b.name, input: b.input, confirmed: c.decide[b.id] === 'yes' }; }) }).then(function (r) {
    c.messages.push({ role: 'user', content: r.results }); cosSave(); cosStep((depth || 0) + 1);
  }).catch(function (e) { c.busy = false; toast(e.message, true); render(); });
}
function cosDecide(id, d) {
  var c = cosState(); c.decide[id] = d; cosSave();
  var last = c.messages[c.messages.length - 1], uses = (last.content || []).filter(function (b) { return b.type === 'tool_use'; });
  if (uses.some(function (b) { return COS_LABELS[b.name] && !c.decide[b.id]; })) { render(); return; }  // more cards still waiting
  cosRunCalls(uses, 0);
}

/* ==================== Month-End: close and reopen months one at a time ==================== */
/** What is worth checking before a month is closed. Nothing here blocks closing. */
function monthChecks(ym) {
  var from = ym + '-01', to = isoOf(new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0)), f = facts(), x = summarise(f, from, to), out = [];
  var dupF = Calc.jobFuelDuplicates(S.data).filter(function (d) { var inv0 = S.data.invoices.find(function (i) { return i.id === d.invoiceId; }); var l = inv0 && inv0.lines[d.line]; return l && l.date >= from && l.date <= to; });
  if (dupF.length) out.push(['warn', dupF.length + (dupF.length === 1 ? ' fuel cost is' : ' fuel costs are') + ' counted twice', 'Fuel typed into an invoice job is also a logged fill-up (' + dupF.map(function (d) { return '#' + String(d.no).padStart(3, '0'); }).join(', ') + '). Open the invoice and tap Fix.']);
  var noFee = x.jobs.filter(function (j) { return !(Number(j.costs.driver) > 0); }); if (noFee.length) out.push(['warn', noFee.length + (noFee.length === 1 ? ' job has' : ' jobs have') + ' no driver fee', 'Profit is overstated until it is added.', noFee[0].inv.id]);
  var toInv = (S.data.bookings || []).filter(function (b) { return b.date >= from && b.date <= to && (b.status === 'Done' || b.status === 'Booked'); }); if (toInv.length) out.push(['warn', toInv.length + (toInv.length === 1 ? ' booking was' : ' bookings were') + ' not invoiced', 'Invoice them, or cancel any that did not happen.', 'bookings']);
  var noTruck = x.exps.filter(function (e) { return MAINT.indexOf(e.category) >= 0 && TRUCKS.indexOf(e.truck) < 0; }); if (noTruck.length) out.push(['info', noTruck.length + ' repair cost' + (noTruck.length === 1 ? ' is' : 's are') + ' not linked to a truck', 'They are left out of per-truck figures.', null]);
  var noRcpt = x.exps.filter(function (e) { return !(e.attachments || []).length; }); if (noRcpt.length) out.push(['info', noRcpt.length + (noRcpt.length === 1 ? ' expense has' : ' expenses have') + ' no receipt attached', 'Worth adding before the month is closed.', null]);
  return { x: x, checks: out, from: from, to: to };
}
VIEWS.monthend = function () {
  var owner = isAdmin(), t = today(), closed = closedList(), info = S.data.settings.closedInfo || {};
  var f = facts(), first = (f.jobs.map(function (j) { return j.date; }).concat(f.expenses.map(function (e) { return e.date; })).sort()[0] || t).slice(0, 7);
  var months = []; for (var m = first; m < t.slice(0, 7); m = addMonths(m + '-01', 1).slice(0, 7)) months.push(m); months.reverse();
  var open = months.filter(function (mm) { return closed.indexOf(mm) < 0; });
  var h = '<div class="card"><h2 style="margin-top:0">Month-End</h2><p class="small muted" style="margin:0">Closing a month locks every invoice, payment, expense and job dated in it, so nothing changes by mistake and reports for it become <b>Final</b>. Payments received later for its invoices can still be recorded. A closed month can be reopened with a reason, which is kept in the Activity Log.</p>' +
    '<div class="mgrid" style="margin-top:12px"><div class="mcard"><span class="ml">Open months</span><b class="' + (open.length ? 'neg' : 'pos') + '">' + open.length + '</b><span class="ms">' + (open.length ? 'Oldest ' + ymName(open[open.length - 1]) : 'All finished months closed') + '</span></div><div class="mcard"><span class="ml">Closed months</span><b>' + closed.length + '</b><span class="ms">' + (closed.length ? 'Latest ' + ymName(closed.slice().sort().pop()) : 'None yet') + '</span></div></div>' +
    '<p class="small muted" style="margin:8px 0 0">' + ymName(t.slice(0, 7)) + ' is still running, so it can be closed from 1 ' + MONTH[parseIso(addMonths(t.slice(0, 8) + '01', 1)).getMonth()] + '.</p></div>';
  h += months.map(function (mm) {
    var c = closed.indexOf(mm) >= 0, mc = monthChecks(mm), x = mc.x, inf = info[mm] || {};
    return '<div class="card me-row' + (c ? ' closed' : '') + '"><div class="cu-top"><div><b class="rt-name">' + ymName(mm) + '</b><div class="small muted">' + x.trips + (x.trips === 1 ? ' trip' : ' trips') + ' · revenue ' + ec(x.income) + ' · operating profit ' + ec(x.net) + '</div></div><span class="pill ' + (c ? 'Paid' : 'Unpaid') + '">' + icon(c ? 'lock' : 'calendar', 'gi-inline') + ' ' + (c ? 'Closed' : 'Open') + '</span></div>' +
      (c ? '<p class="small muted" style="margin:6px 0 0">' + (inf.closedBy ? 'Closed by ' + esc(inf.closedBy) + ' on ' + nice(inf.closedAt.slice(0, 10)) : 'Closed') + '</p>'
         : (inf.reopenedBy ? '<p class="small muted" style="margin:6px 0 0">Reopened by ' + esc(inf.reopenedBy) + ' on ' + nice(inf.reopenedAt.slice(0, 10)) + ': ' + esc(inf.reason) + '</p>' : '') + (mc.checks.length ? '<p class="small" style="margin:6px 0 0">' + icon('alarm', 'gi-inline') + ' ' + mc.checks.length + (mc.checks.length === 1 ? ' thing' : ' things') + ' to check first</p>' : '<p class="small pos" style="margin:6px 0 0">' + icon('checkc', 'gi-inline') + ' Nothing to check</p>')) +
      (owner ? '<button class="btn ' + (c ? 'quiet' : 'gold') + ' block" style="margin-top:10px" data-me="' + mm + '" data-act="' + (c ? 'reopen' : 'close') + '">' + (c ? 'Reopen ' : 'Review and close ') + MONTH[+mm.slice(5, 7) - 1] + '</button>' : '') + '</div>';
  }).join('') + (months.length ? '' : '<div class="card empty">No finished months yet.</div>');
  $('view').innerHTML = h;
  qa('[data-me]').forEach(function (b) { b.onclick = function () { b.dataset.act === 'close' ? closeMonthSheet(b.dataset.me) : reopenMonthSheet(b.dataset.me); }; });
};
function closeMonthSheet(ym) {
  var mc = monthChecks(ym), x = mc.x;
  openSheet('Close ' + ymName(ym),
    '<div class="mgrid"><div class="mcard"><span class="ml">Revenue</span><b>' + ec(x.income) + '</b></div><div class="mcard"><span class="ml">Recorded costs</span><b>' + ec(x.costs) + '</b></div><div class="mcard"><span class="ml">Operating profit</span><b>' + ec(x.net) + '</b></div><div class="mcard"><span class="ml">Trips · expenses</span><b>' + x.trips + ' · ' + x.exps.length + '</b></div></div>' +
    '<h3 class="rep-h">Before closing</h3>' + (mc.checks.length ? '<ul class="obs">' + mc.checks.map(function (c) { return '<li class="' + c[0] + '">' + icon(c[0] === 'warn' ? 'alarm' : 'info', 'gi-obs') + '<div><b>' + c[1] + '</b><p>' + c[2] + '</p>' + (c[3] ? '<button class="btn link pl-link" data-mego="' + c[3] + '">Open ›</button>' : '') + '</div></li>'; }).join('') + '</ul><p class="small muted">These are reminders, not blockers. You can still close the month.</p>'
      : '<p class="pos">' + icon('checkc', 'gi-inline') + ' Every job has its driver fee, nothing is waiting to be invoiced and every expense has its details.</p>') +
    '<p class="small muted">Once closed, nothing dated in ' + ymName(ym) + ' can be edited, cancelled or deleted until the month is reopened. Payments for its invoices can still be recorded.</p>', 'Close month');
  qa('[data-mego]').forEach(function (b) { b.onclick = function () { closeSheet(); var g = b.dataset.mego; g === 'bookings' ? go('bookings') : go('invoice', g); }; });
  $('sheetGo').onclick = function () { api('closeMonth', { month: ym }, 'Closing…').then(function () { closeSheet(); toast(ymName(ym) + ' closed.'); render(); }).catch(function () {}); };
}
function reopenMonthSheet(ym) {
  openSheet('Reopen ' + ymName(ym),
    '<p>Reopening lets records dated in ' + ymName(ym) + ' be changed again, and reports covering it go back to <b>Provisional</b> until it is closed again.</p>' +
    '<label class="f"><span>Why is it being reopened?</span><input id="roW" placeholder="e.g. correct a fuel cost on invoice #048"></label><p class="small muted">Kept in the Activity Log with your name and the date.</p>', 'Reopen month');
  $('sheetGo').onclick = function () { var w = $('roW').value.trim(); if (!w) return toast('Add a short reason.', true);
    api('reopenMonth', { month: ym, reason: w }, 'Reopening…').then(function () { closeSheet(); toast(ymName(ym) + ' reopened. Close it again once the correction is made.'); render(); }).catch(function () {}); };
}

/* ==================== Operating Costs: every cost, broken down ==================== */
S.ocKind = 'running'; S.ocCat = null;
VIEWS.opcosts = function () {
  var f = facts(), r = periodRange(S.period), pr = cmpRange(S.period), cur = summarise(f, r.from, r.to), prev = pr ? summarise(f, pr.from, pr.to) : null, kind = S.ocKind;
  // One list of cost items for the chosen view: running expenses, job costs, or both
  var items = function (x) {
    var out = [];
    if (kind !== 'job') x.exps.forEach(function (e) { out.push({ cat: e.category || 'Other', amt: e.amount, date: e.date, truck: TRUCKS.indexOf(e.truck) >= 0 ? e.truck : (e.truck === 'Both trucks' ? 'Both trucks' : 'Not linked to a truck'), payer: e.paidBy || 'Not recorded', label: e.description || e.category, exp: e }); });
    if (kind !== 'running') x.jobs.forEach(function (j) { COST_TYPES.forEach(function (c) { var v = Number(j.costs[c[0]]) || 0; if (v) out.push({ cat: c[1] + (kind === 'all' ? ' (job)' : ''), amt: v, date: j.date, truck: j.truck || 'Not linked to a truck', payer: 'Business', label: (c[0] === 'driver' && driverName(j.driverId) ? driverName(j.driverId) + ' · ' : '') + j.client + ' · ' + (j.route || ''), job: j }); }); });
    return out;
  };
  var it = items(cur), pit = prev ? items(prev) : [], tot = it.reduce(function (a, x) { return a + x.amt; }, 0), ptot = pit.reduce(function (a, x) { return a + x.amt; }, 0);
  var by = function (list, key) { var m = {}; list.forEach(function (x) { var k2 = x[key]; m[k2] = m[k2] || { k: k2, amt: 0, n: 0 }; m[k2].amt += x.amt; m[k2].n++; }); return Object.keys(m).map(function (k2) { return m[k2]; }).sort(function (a, b) { return b.amt - a.amt; }); };
  var cats = by(it, 'cat'), pcats = {}; by(pit, 'cat').forEach(function (c) { pcats[c.k] = c.amt; });
  var months = r.from && r.to ? Math.max(1, Math.round(daysBetween(r.from, r.to < today() ? r.to : today()) / 30.44)) : null;
  var bar = function (rows, color, max) { max = max || Math.max.apply(null, rows.map(function (x) { return x.amt; }).concat([1])); return rows.map(function (x) { return '<div class="rt-bar"><div class="rt-bl"><span>' + esc(x.k) + ' <span class="small muted">· ' + x.n + '</span></span><b>' + ec(x.amt) + '</b></div><div class="rt-track"><i style="width:' + Math.max(2, x.amt / max * 100) + '%;background:' + color + '"></i></div></div>'; }).join(''); };
  var h = periodControl(render) + cmpControl() +
    '<div class="seg" style="margin-bottom:12px">' + [['running', 'Running costs'], ['job', 'Job costs'], ['all', 'All costs']].map(function (o) { return '<button data-ock="' + o[0] + '" aria-pressed="' + (kind === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>' +
    '<div class="card"><div class="mgrid">' +
      '<div class="mcard"><span class="ml">' + { running: 'Operating (running) costs', job: 'Direct job costs', all: 'All recorded costs' }[kind] + '</span><b>' + ec(tot) + '</b>' + (pit.length ? chg(tot, ptot, { invert: true }) : '<span class="ms">No records in the comparison period</span>') + '</div>' +
      '<div class="mcard"><span class="ml">Share of revenue</span><b>' + (cur.income ? pct(tot / cur.income) : '–') + '</b><span class="ms">Revenue ' + ec(cur.income) + '</span></div>' +
      '<div class="mcard"><span class="ml">Records</span><b>' + it.length + '</b><span class="ms">' + cats.length + ' categories</span></div>' +
      '<div class="mcard"><span class="ml">Monthly average</span><b>' + (months ? ec(tot / months) : '–') + '</b><span class="ms">' + (months ? 'Over ' + months + (months === 1 ? ' month' : ' months') : 'Choose a period') + '</span></div></div>' +
      '<p class="small muted" style="margin:8px 0 0">' + { running: 'Running costs are expenses not tied to one job: insurance, licences, repairs, servicing, tyres and fuel bought for general running.', job: 'Job costs are the driver fee and any fuel, boat, materials, loading or other cost recorded on each job.', all: 'Every cost the business recorded, job costs and running costs together.' }[kind] + ' Start-up capital and partner transfers are never included.</p></div>';
  if (!it.length) { $('view').innerHTML = h + '<div class="card empty">No costs recorded in this period.</div>'; bindOc(); return; }
  h += '<div class="card"><h2>By Category</h2><p class="small muted" style="margin-top:0">Tap a category to see its records.</p><div class="scroll-x"><table class="clip" id="ocCats"><thead><tr><th>Category</th><th class="n">Amount</th><th class="n">Share</th>' + (pit.length ? '<th class="n">Change</th>' : '') + '</tr></thead><tbody>' +
    cats.map(function (c, k) { return '<tr class="' + (k >= 8 ? 'xrow' : '') + '"><td><button class="btn link pl-link" data-occ="' + esc(c.k) + '">' + esc(c.k) + '</button><br><span class="small muted">' + c.n + (c.n === 1 ? ' record' : ' records') + '</span></td><td class="n">' + ec(c.amt) + '</td><td class="n">' + pct(c.amt / tot) + '</td>' + (pit.length ? '<td class="n">' + chg(c.amt, pcats[c.k] || 0, { invert: true }) + '</td>' : '') + '</tr>'; }).join('') +
    '<tr class="total"><td>Total</td><td class="n">' + ec(tot) + '</td><td class="n">100%</td>' + (pit.length ? '<td class="n">' + chg(tot, ptot, { invert: true }) + '</td>' : '') + '</tr></tbody></table></div>' + moreBtn('ocCats', cats.length, 8, 'categories') +
    '<div class="chart-box" style="margin-top:10px"><canvas id="cOcCat"></canvas></div></div>';
  var trucks = by(it, 'truck'), payers = by(it, 'payer');
  h += swipe('ocSwipe', [['By Truck', bar(trucks, 'var(--navy-3)') + '<p class="small muted">Costs entered against "Both trucks" or no truck are shown on their own line.</p>'],
    ['By Who Paid', bar(payers, 'var(--gold)') + '<p class="small muted">Job costs count as paid by the business. A partner who paid personally can be repaid under Partner Transactions.</p>'],
    ['By Month', '<div class="chart-box"><canvas id="cOcMon"></canvas></div><p class="small muted">Each bar split by category.</p>']]);
  var list = it.filter(function (x) { return !S.ocCat || x.cat === S.ocCat; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  h += '<div class="card flush" id="ocList"><div class="card-head" style="padding:14px 14px 0"><h2 style="margin:0">' + (S.ocCat ? esc(S.ocCat) : 'Every Cost') + '</h2>' + (S.ocCat ? '<button class="btn link" id="ocAll">Show all categories</button>' : '<span class="kicker">' + list.length + '</span>') + '</div>' +
    '<ul class="list clip" id="ocItems">' + list.map(function (x, k) { return '<li class="' + (k >= 10 ? 'xrow' : '') + '"><button class="row-btn" ' + (x.exp ? 'data-ocexp="' + x.exp.id + '"' : 'data-ocinv="' + x.job.inv.id + '"') + '><span class="t">' + esc(x.label) + '</span><span class="a">' + ec2(x.amt) + '</span><span class="m">' + nice(x.date) + ' · ' + esc(x.cat) + ' · ' + esc(x.truck) + '</span><span class="m">' + (x.exp ? (x.payer === 'Not recorded' ? '' : 'Paid by ' + esc(x.payer)) : 'On ' + invNo(x.job.inv)) + '</span></button></li>'; }).join('') + '</ul><div style="padding:0 14px 10px">' + moreBtn('ocItems', list.length, 10, 'records') + '</div></div>';
  $('view').innerHTML = h; bindOc(); bindCmp(); bindMore(); bindSwipe('ocSwipe');
  qa('[data-occ]').forEach(function (b) { b.onclick = function () { S.ocCat = b.dataset.occ; render(); setTimeout(function () { var el = $('ocList'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30); }; });
  if ($('ocAll')) $('ocAll').onclick = function () { S.ocCat = null; render(); };
  qa('[data-ocexp]').forEach(function (b) { b.onclick = function () { var e = S.data.expenses.find(function (x) { return x.id === b.dataset.ocexp; }); if (!e) return; MAINT.indexOf(e.category) >= 0 && TRUCKS.indexOf(e.truck) >= 0 ? serviceEditor(e.truck, e) : expenseEditor(e); }; });
  qa('[data-ocinv]').forEach(function (b) { b.onclick = function () { go('invoice', b.dataset.ocinv); }; });
  var top = cats.slice(0, 10), el = $('cOcCat'); if (el) el.parentNode.style.height = Math.max(150, 30 * top.length + 40) + 'px';
  chart('cOcCat', { type: 'bar', data: { labels: top.map(function (c) { return c.k; }), datasets: [{ data: top.map(function (c) { return round2(c.amt); }), backgroundColor: top.map(function (c, k) { return COLORS.palette[k % COLORS.palette.length]; }), borderRadius: 4 }] },
    options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return ec(c.parsed.x) + ' (' + pct(c.parsed.x / tot) + ')'; } } } }, scales: { x: { ticks: moneyTicks() }, y: { grid: { display: false } } } } });
  var mb = r.from ? grainBuckets(f, 'all', null).filter(function (b0) { return b0.to >= r.from && b0.from <= (r.to || today()); }) : grainBuckets(f, 'all', null).slice(-12);
  var mcats = cats.slice(0, 6).map(function (c) { return c.k; });
  chart('cOcMon', { type: 'bar', data: { labels: mb.map(function (b0) { return b0.label; }), datasets: mcats.map(function (ck, k) { return { label: ck, data: mb.map(function (b0) { return round2(items(b0).filter(function (x) { return x.cat === ck; }).reduce(function (a, x) { return a + x.amt; }, 0)); }), backgroundColor: COLORS.palette[k % COLORS.palette.length], borderRadius: 2 }; })
      .concat(cats.length > 6 ? [{ label: 'Other categories', data: mb.map(function (b0) { return round2(items(b0).filter(function (x) { return mcats.indexOf(x.cat) < 0; }).reduce(function (a, x) { return a + x.amt; }, 0)); }), backgroundColor: COLORS.grey, borderRadius: 2 }] : []) },
    options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 10 } }, tooltip: moneyTip() }, scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, ticks: moneyTicks() } } } });
};
function bindOc() { qa('[data-ock]').forEach(function (b) { b.onclick = function () { S.ocKind = b.dataset.ock; S.ocCat = null; render(); }; }); }

/* ==================== Financial Reports (D1, D2) ==================== */
S.yeYear = null; S.repScope = 'all';
function repStatus(from, to) {
  var t = today(); if (from > t) return ['Not started', 'muted'];
  if (to >= t) return ['In progress', 'Unpaid'];
  var f0 = facts(), first = (f0.jobs.map(function (j) { return j.date; }).concat(f0.expenses.map(function (e) { return e.date; })).sort()[0] || '').slice(0, 7);
  // Months before the first job or expense have nothing in them, so they count as closed
  for (var m = from.slice(0, 7); m <= to.slice(0, 7); m = addMonths(m + '-01', 1).slice(0, 7)) if (!(first && m < first) && closedList().indexOf(m) < 0) return ['Provisional', 'Overdue'];
  return ['Final', 'Paid'];
}
function scopedFacts(scope) {
  var f = facts(); if (!scope || scope === 'all') return f;
  return { jobs: f.jobs.filter(function (j) { return j.truck === scope; }), expenses: f.expenses.filter(function (e) { return e.truck === scope; }), invoices: f.invoices };
}
function reportCsv(from, to, scope) {
  var f = scopedFacts(scope), q = function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  var head = ['Date', 'Type', 'Invoice', 'Customer or category', 'Description', 'Route', 'Truck', 'Revenue'].concat(COST_TYPES.map(function (c) { return c[1]; })).concat(['Running expense']);
  var rows = f.jobs.filter(function (j) { return within(j.date, from, to); }).map(function (j) { return [j.date, 'Job', invNo(j.inv), j.client, j.title, j.route, j.truck, round2(j.amount)].concat(COST_TYPES.map(function (c) { return round2(Number(j.costs[c[0]]) || 0); })).concat(['']); })
    .concat(f.expenses.filter(function (e) { return within(e.date, from, to); }).map(function (e) { return [e.date, 'Expense', '', e.category, e.description, '', e.truck, ''].concat(COST_TYPES.map(function () { return ''; })).concat([round2(e.amount)]); }))
    .sort(function (a, b) { return a[0] < b[0] ? -1 : 1; });
  return [head].concat(rows).map(function (r) { return r.map(q).join(','); }).join('\n');
}
function reportSheet(o) {
  var f = scopedFacts(S.repScope), x = summarise(f, o.from, o.to), st = repStatus(o.from, o.to), canSend = !isViewOnly() && !isDriver();
  var scopeTxt = S.repScope === 'all' ? 'All operations' : truckName(S.repScope);
  openSheet(o.title + ' ' + o.label,
    '<p class="small muted" style="margin-top:0">' + nice(o.from) + ' to ' + nice(o.to) + ' · ' + esc(scopeTxt) + ' · <span class="pill ' + st[1] + '">' + st[0] + '</span></p>' +
    '<div class="mgrid">' + [['Revenue', ec(x.income)], ['Recorded costs', ec(x.costs)], ['Operating profit', ec(x.net)], ['Margin', isNaN(x.margin) ? '–' : pct(x.margin)], ['Cash received', ec(x.received)], ['Completed trips', String(x.trips)]].map(function (m) { return '<div class="mcard"><span class="ml">' + m[0] + '</span><b>' + m[1] + '</b></div>'; }).join('') + '</div>' +
    '<p class="small muted">' + (st[0] === 'Final' ? 'Every month in this period is closed, so these figures are final.' : st[0] === 'Provisional' ? 'Provisional: close these months in Business Settings to make the report final. Scheduled emails say so in the subject.' : 'This period has not finished, so the report shows the figures so far.') + '</p>' +
    '<button class="btn gold block" id="rpPdf">Download PDF report</button><div class="btn-row" style="margin-top:8px"><button class="btn quiet" id="rpXls">Excel</button><button class="btn quiet" id="rpCsv">CSV</button></div>' +
    (canSend ? '<button class="btn quiet block" id="rpMail" style="margin-top:8px">Email to ' + esc(S.data.settings.reportEmails || 'report recipients') + '</button>' : '') +
    '<p class="small muted">The PDF includes charts for the period, the profit and loss, where the money went, partner split, customers and money owed. Exports use the same period and scope.</p>');
  var body = { from: o.from, to: o.to, title: o.title, label: o.label, scope: S.repScope };
  var serverOnly = function () { toast('Reports are built by the server, so they are not available in this preview.', true); };
  $('rpPdf').onclick = function () { if (window.PREVIEW) return serverOnly(); api('reportPdf', body, 'Building the report…').then(function (res) { shareFile(dataUrlToFile('data:application/pdf;base64,' + res.file.base64, res.file.name, 'application/pdf')); }).catch(function () {}); };
  $('rpXls').onclick = function () { if (window.PREVIEW) return serverOnly(); api('reportXlsx', body, 'Building the spreadsheet…').then(function (res) { shareFile(dataUrlToFile('data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,' + res.file.base64, res.file.name, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')); }).catch(function () {}); };
  $('rpCsv').onclick = function () { shareFile(new File([reportCsv(o.from, o.to, S.repScope)], ('TIL ' + o.title + ' ' + o.label).replace(/\s+/g, '-') + '.csv', { type: 'text/csv' })); };
  if ($('rpMail')) $('rpMail').onclick = function () { if (window.PREVIEW) return serverOnly(); if (!confirm('Email the ' + o.title.toLowerCase() + ' to ' + S.data.settings.reportEmails + '?')) return; api('emailReport', body, 'Sending…').then(function (r) { toast('Sent to ' + r.to + ' (' + r.status + ').'); }).catch(function () {}); };
}
VIEWS.yearend = function () {
  var years = uniq(yearsWithData().concat([today().slice(0, 4)])).sort(); if (!S.yeYear || years.indexOf(S.yeYear) < 0) S.yeYear = today().slice(0, 4);
  var y = S.yeYear, set = S.data.settings, owner = isAdmin();
  var qs = [0, 1, 2, 3].map(function (q) { var from = y + '-' + String(q * 3 + 1).padStart(2, '0') + '-01'; return { q: q + 1, from: from, to: isoOf(new Date(+y, q * 3 + 3, 0)), months: MON[q * 3] + ' – ' + MON[q * 3 + 2] }; });
  var ast = repStatus(y + '-01-01', y + '-12-31');
  var h = '<div class="card rep"><div class="fo-head"><div><h2 style="margin:0">Financial Reports</h2><p class="muted" style="margin:2px 0 0">Review and export consolidated business results</p></div>' + icon('book', 'gi-head') + '</div>' +
    '<div class="cols" style="margin-top:12px"><label class="f"><span>Reporting year</span><select id="repY">' + years.slice().reverse().map(function (yy) { return '<option' + (yy === y ? ' selected' : '') + '>' + yy + '</option>'; }).join('') + '</select></label>' +
    '<label class="f"><span>Report scope</span><select id="repS"><option value="all">All operations</option>' + TRUCKS.map(function (tr) { return '<option value="' + esc(tr) + '"' + (S.repScope === tr ? ' selected' : '') + '>' + esc(truckName(tr)) + '</option>'; }).join('') + '</select></label></div>' +
    '<h3 class="rep-h">Quarterly reports</h3><div class="q-grid">' + qs.map(function (q) { var st = repStatus(q.from, q.to), off = st[0] === 'Not started';
      return '<button class="q-tile" data-q="' + q.q + '"' + (off ? ' disabled' : '') + '><span class="q-top"><b>Q' + q.q + '</b>' + icon('file', 'gi-q') + '</span><span class="muted">' + q.months + '</span><span class="pill ' + st[1] + '">' + st[0] + '</span><span class="q-link">' + (off ? 'Not available yet' : 'View report ↗') + '</span></button>'; }).join('') + '</div>' +
    '<div class="annual"><div><h3 style="margin:0">Annual Report ' + y + '</h3><p class="muted" style="margin:4px 0 0">Full-year financial and operating performance</p><span class="pill ' + ast[1] + '" style="margin-top:6px;display:inline-block">' + ast[0] + '</span></div>' +
    '<button class="btn gold" id="repGen">Generate →</button></div></div>';
  h += '<div class="card"><h2>Delivery and Schedule</h2>' +
    '<label class="f"><span>Report recipients</span><input id="repTo" type="email" multiple value="' + esc(set.reportEmails || '') + '"' + (owner ? '' : ' disabled') + ' placeholder="name@example.com, partner@example.com"></label>' +
    '<label class="switch-row"><span><b>Quarterly reports</b><br><span class="small muted">Emailed on the 7th day after each quarter ends (7 January, April, July and October).</span></span><input type="checkbox" class="switch" id="repQ"' + (set.quarterlyReports !== false ? ' checked' : '') + (owner ? '' : ' disabled') + '></label>' +
    '<label class="switch-row"><span><b>Annual report</b><br><span class="small muted">Emailed on 1 January for the year just ended, with the full records spreadsheet.</span></span><input type="checkbox" class="switch" id="repA"' + (set.annualReports !== false ? ' checked' : '') + (owner ? '' : ' disabled') + '></label>' +
    '<label class="switch-row"><span><b>Weekly business report</b><br><span class="small muted">Emailed every Monday at 8am for the previous Monday to Sunday: key figures, money owed, routes, customers, costs and the week ahead, with the PDF report.</span></span><input type="checkbox" class="switch" id="repW"' + (set.weeklyEmail !== false ? ' checked' : '') + (owner ? '' : ' disabled') + '></label>' +
    '<label class="switch-row"><span><b>Monthly business report</b><br><span class="small muted">Emailed on the 1st at 8am for the month just ended, in the same format.</span></span><input type="checkbox" class="switch" id="repM"' + (set.monthlyEmail !== false ? ' checked' : '') + (owner ? '' : ' disabled') + '></label>' +
    '<div id="repMail" class="small muted" style="margin:6px 0 4px"></div>' +
    '<div id="repSent"></div>' +
    (isViewOnly() ? '' : '<div class="btn-row" style="margin:6px 0 10px"><button class="btn quiet" data-sumnow="weekly">Email last week now</button><button class="btn quiet" data-sumnow="monthly">Email last month now</button></div>') +
    '<p class="small muted"><b>Safeguard against preliminary reports:</b> a scheduled report is marked <b>Final</b> only when every month in it is closed under Manage → Month-End; otherwise it is sent marked <b>Provisional</b>, in the subject line and on the cover. The financial year runs January to December.</p>' +
    (owner ? '<button class="btn quiet block" id="repSave">Save delivery settings</button>' : '<p class="small muted">Only partners can change recipients and schedules.</p>') + '</div>';
  $('view').innerHTML = h;
  $('repY').onchange = function () { S.yeYear = this.value; render(); };
  if (window.PREVIEW) { if ($('repMail')) $('repMail').textContent = 'Emails are sent by the server, so not from this preview.'; }
  else api('emailStatus', {}).then(function (r) { if (!$('repMail')) return;
    $('repMail').innerHTML = r.configured ? icon('checkc', 'gi-inline') + ' <span class="pos">Email is set up</span>' + (r.from ? ', sending from ' + esc(r.from) : '') + '.'
      : '<span class="neg">' + icon('alarm', 'gi-inline') + ' <b>Email is not set up yet</b>, so scheduled and manual report emails cannot be sent.</span> Add GMAIL_ADDRESS and GMAIL_APP_PASSWORD in Netlify, then redeploy.'; }).catch(function () {});
  if (!window.PREVIEW && $('repSent')) api('sentLog', {}).then(function (r) {
    var log = r.log || []; if (!$('repSent') || !log.length) return;
    $('repSent').innerHTML = '<h3 class="rep-h">Recently sent</h3><ul class="list clip" id="sentList">' + log.map(function (x, k) {
      var t = new Date(x.at); return '<li class="' + (k >= 4 ? 'xrow' : '') + '"><div class="row-btn" style="cursor:default"><span class="t">' + esc(x.what || '') + '</span><span class="a small muted">' + nice(isoOf(t)) + ' ' + t.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + '</span><span class="m">' + esc(x.how || '') + (x.to ? ' · to ' + esc(x.to) : '') + '</span><span></span></div></li>'; }).join('') + '</ul>' + moreBtn('sentList', log.length, 4, 'emails');
    bindMore();
  }).catch(function () {});
  qa('[data-sumnow]').forEach(function (b) { b.onclick = function () { if (window.PREVIEW) return toast('Emails are sent by the server, so not from this preview.', true); var k = b.dataset.sumnow;
    if (!confirm('Email the ' + (k === 'weekly' ? 'report for last week' : 'report for last month') + ' to ' + (S.data.settings.reportEmails || 'the report recipients') + '?')) return;
    api('emailSummary', { kind: k }, 'Sending…').then(function (r) { toast('Sent: ' + r.label + '.'); }).catch(function () {}); }; });
  $('repS').onchange = function () { S.repScope = this.value; };
  qa('[data-q]').forEach(function (b) { b.onclick = function () { var q = qs[+b.dataset.q - 1]; reportSheet({ from: q.from, to: q.to, title: 'Quarterly Report', label: 'Q' + q.q + ' ' + y }); }; });
  $('repGen').onclick = function () { reportSheet({ from: y + '-01-01', to: y + '-12-31', title: 'Annual Report', label: y }); };
  if ($('repSave')) $('repSave').onclick = function () { api('saveSettings', { settings: { reportEmails: $('repTo').value, quarterlyReports: $('repQ').checked, annualReports: $('repA').checked, weeklyEmail: $('repW').checked, monthlyEmail: $('repM').checked } }, 'Saving…').then(function () { toast('Delivery settings saved.'); }).catch(function () {}); };
};

/* ==================== boot ==================== */
document.addEventListener('visibilitychange', function () {
  if (document.hidden || !S.token || !S.data) return;
  if (Date.now() - S.lastLoad > 2 * 60 * 1000 && $('sheet-wrap').classList.contains('hidden')) api('load', {}).then(render).catch(function () {});
});
S.period.anchor = today();
if ('serviceWorker' in navigator && !window.PREVIEW && location.protocol === 'https:') {
  window.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); });
}
start();
})();
