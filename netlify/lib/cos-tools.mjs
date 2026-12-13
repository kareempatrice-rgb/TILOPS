// Chief of Staff abilities, shared by the Claude connector (functions/mcp.mjs) and the chat inside the app.
// Every ability goes through the same server actions as the app, so the same rules and permissions apply.
import { actions, AppError } from './core.mjs';
import * as Calc from './calc.mjs';
import { buildInvoicePdf } from './invoicepdf.mjs';
import { logoDataUrl, emailSummary } from './reports.mjs';
import { mailConfigured, sendMail } from './mail.mjs';
import { logSent } from './once.mjs';

/** What each permission group allows. Each connection has its own set, chosen in the app. */
export const GROUPS = {
  read: 'Questions and reports', invoices: 'Invoices and quotes', payments: 'Payments and transfers', costs: 'Expenses, fuel and trucks',
  bookings: 'Bookings', drivers: 'Drivers and driver pay', customers: 'Customers and collections', send: 'Send emails', monthend: 'Close months'
};

// ---------- helpers ----------
const SVG_TODAY = () => new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
const money = n => ((Number(n) || 0) < 0 ? '-' : '') + 'EC$' + Math.abs(Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const invNo = inv => '#' + String(inv.no).padStart(3, '0');
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const clientName = (db, id) => (db.clients.find(c => c.id === id) || {}).name || 'Unknown customer';

function findInvoiceByNo(db, n) {
  const no = parseInt(String(n || '').replace(/\D/g, ''), 10);
  const inv = db.invoices.find(i => i.no === no);
  if (!inv) throw new AppError('There is no invoice ' + (no ? '#' + String(no).padStart(3, '0') : String(n)) + '.');
  return inv;
}
/** Match a name to one item, exactly or by a unique partial match; otherwise explain the choices. */
function pick(list, wanted, nameOf, what) {
  const w = norm(wanted); if (!w) return null;
  const exact = list.filter(x => norm(nameOf(x)) === w);
  if (exact.length === 1) return exact[0];
  const part = list.filter(x => norm(nameOf(x)).includes(w) || w.includes(norm(nameOf(x))));
  if (part.length === 1) return part[0];
  if (part.length > 1) throw new AppError('More than one ' + what + ' matches "' + wanted + '": ' + part.map(nameOf).join(', ') + '. Say which one.');
  return null;
}
function truckId(db, t) {
  if (!t) return '';
  const v = pick(db.settings.vehicles || [], t, x => x.id + ' ' + (x.nickname || ''), 'truck') || pick(db.settings.vehicles || [], t, x => x.nickname || x.id, 'truck');
  if (!v) throw new AppError('Unknown truck "' + t + '". Trucks: ' + (db.settings.vehicles || []).map(x => x.id + (x.nickname ? ' (' + x.nickname + ')' : '')).join(', ') + '.');
  return v.id;
}
function driverId(db, d) {
  if (!d) return '';
  const x = pick((db.settings.drivers || []).filter(y => y.active !== false), d, y => y.name, 'driver');
  if (!x) throw new AppError('Unknown driver "' + d + '". Drivers: ' + ((db.settings.drivers || []).map(y => y.name).join(', ') || 'none added yet (add them in Business Settings, Drivers)') + '.');
  return x.id;
}
function routeRate(db, r) {
  if (!r) return null;
  const rates = db.settings.routeRates || [];
  const hit = pick(rates, r, x => x.route, 'route') || pick(rates, r, x => x.route.replace(/^SVG\s*→\s*/, ''), 'route');
  if (!hit) throw new AppError('Unknown route "' + r + '". Routes: ' + rates.map(x => x.route).join(', ') + '.');
  return hit;
}
function customer(db, name, allowNew) {
  const c = pick(db.clients, name, x => x.name, 'customer');
  if (c) return { id: c.id, name: c.name };
  if (allowNew) return { name: String(name).trim() };
  throw new AppError('No customer called "' + name + '".');
}
const dateOr = d => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : SVG_TODAY());
const COSTMAP = { driver_fee: 'driver', fuel: 'fuel', boat: 'boat', materials: 'material', loading: 'loading', other: 'other' };
/** Turn a job description from Claude into an app job line; `base` is the existing line when changing one. */
function buildLine(db, j, base) {
  const b = base ? JSON.parse(JSON.stringify(base)) : { qty: 1, costs: {}, category: 'Building Materials', truck: 'DAF Truck 1', title: 'Trucking' };
  let r = null;
  if (j.route !== undefined) { r = routeRate(db, j.route); b.route = r ? r.route : j.route; b.title = 'Trucking to ' + (r ? r.route.replace(/^SVG\s*→\s*/, '') : j.route); }
  if (j.garbage_return !== undefined) b.garbage = !!j.garbage_return;
  if (j.price !== undefined) b.price = j.price;
  else if (!base || j.route !== undefined || j.garbage_return !== undefined) { const rr = r || routeRate(db, b.route); if (rr) b.price = b.garbage && rr.garbagePrice ? rr.garbagePrice : rr.price; }
  if (j.date !== undefined) b.date = j.date;
  if (j.truck !== undefined) b.truck = truckId(db, j.truck);
  if (j.driver !== undefined) b.driverId = driverId(db, j.driver);
  if (j.load !== undefined) b.load = j.load;
  if (j.type_of_work !== undefined) b.category = j.type_of_work;
  if (j.detail !== undefined) b.detail = j.detail;
  if (j.description !== undefined) b.title = j.description;
  b.costs = Object.assign({ driver: 0, fuel: 0, boat: 0, material: 0, loading: 0, other: 0 }, b.costs || {});
  Object.keys(COSTMAP).forEach(k => { if (j[k] !== undefined) b.costs[COSTMAP[k]] = j[k]; });
  if (!base && j.driver_fee === undefined) { const rr = r || routeRate(db, b.route); if (rr) b.costs.driver = rr.driver; }
  return b;
}
/** Apply Claude's changes to an invoice or quote's jobs: update by number, remove, and add. */
function applyJobChanges(db, lines, a) {
  let out = lines.map(l => JSON.parse(JSON.stringify(l)));
  (a.job_updates || []).forEach(u => {
    const k = (u.job || 1) - 1; if (!out[k]) throw new AppError('There is no job ' + (k + 1) + ' on this ' + (a.__what || 'invoice') + '.');
    out[k] = u.remove ? null : buildLine(db, u, out[k]);
  });
  out = out.filter(Boolean).concat((a.add_jobs || []).map(j => buildLine(db, j)));
  if (!out.length) throw new AppError('At least one job must remain.');
  return out;
}
function quoteSummary(db, q) {
  return 'Q' + q.no + ' · ' + clientName(db, q.clientId) + ' · ' + q.status + ' · issued ' + q.issueDate + ' · valid until ' + q.validUntil + ' · total ' + money(Calc.invTotal(q));
}
function invoiceSummary(db, inv) {
  const bal = Calc.invBalance(inv), st = Calc.invStatus(inv, SVG_TODAY());
  return invNo(inv) + ' · ' + clientName(db, inv.clientId) + ' · issued ' + inv.issueDate + ' · due ' + inv.dueDate + ' · total ' + money(Calc.invTotal(inv)) + ' · ' + st + (bal > 0.009 ? ' · owed ' + money(bal) : '');
}

// ---------- tools ----------
const S = (props, req) => ({ type: 'object', properties: props, required: req || [], additionalProperties: false });
const str = d => ({ type: 'string', description: d });
const numb = d => ({ type: 'number', description: d });
const CONFIRM = ' Before calling this, read the details back to the user in full and only call it once they have clearly confirmed.';

const JOB_FIELDS = { date: str('Job date YYYY-MM-DD'), route: str('Route, e.g. PSV or SVG → Mustique'), price: numb('Price in EC$ (default: standard price)'), driver_fee: numb('Driver fee in EC$ (default: standard fee)'),
  driver: str('Driver name'), truck: str('Truck, e.g. DAF Truck 1 or Big Blue'), load: str('Load, e.g. Stone, Sand'), type_of_work: str('e.g. Building Materials'), detail: str('Extra description printed under the job'), garbage_return: { type: 'boolean' },
  fuel: numb('Fuel paid by the business'), boat: numb('Boat transport paid by the business'), materials: numb('Materials paid by the business'), loading: numb('Loading paid by the business'), other: numb('Other direct cost paid by the business') };
const NEW_JOBS = { type: 'array', minItems: 1, items: S(JOB_FIELDS, ['date', 'route']) };
const JOB_UPDATES = { type: 'array', description: 'Changes to existing jobs, by job number (1 = first job). Only include the fields that change. Set remove: true to take a job off.', items: S(Object.assign({ job: numb('Job number, 1 for the first'), remove: { type: 'boolean' }, description: str('Job title, e.g. Trucking to PSV') }, JOB_FIELDS), ['job']) };
const ADD_JOBS = { type: 'array', description: 'New jobs to add', items: S(JOB_FIELDS, ['date', 'route']) };
export const TOOLS = [
  { name: 'get_reference_data', group: 'read', write: false, description: 'Lists the routes with standard prices and driver fees, trucks, drivers, partners and customers. Call this first when you need exact names.',
    inputSchema: S({}), run: (db) => ({
      routes: (db.settings.routeRates || []).map(r => ({ route: r.route, price: r.price, garbage_price: r.garbagePrice || null, driver_fee: r.driver })),
      trucks: (db.settings.vehicles || []).filter(v => v.active !== false).map(v => ({ id: v.id, nickname: v.nickname })),
      drivers: (db.settings.drivers || []).filter(d => d.active !== false).map(d => d.name),
      partners: (db.settings.partners || []).map(p => p.name + ' ' + p.share + '%'), account_holder: db.settings.accountHolder,
      customers: db.clients.map(c => c.name).sort(), payment_days: db.settings.paymentDays, today: SVG_TODAY() }) },
  { name: 'get_business_summary', group: 'read', write: false, description: 'Revenue, costs, operating profit, collected profit, trips and money owed for a period (dates YYYY-MM-DD; leave blank for all time).',
    inputSchema: S({ from: str('Start date, YYYY-MM-DD'), to: str('End date, YYYY-MM-DD') }), run: (db, a) => {
      const f = Calc.facts(db), s = Calc.summarise(f, a.from || null, a.to || null);
      let held = 0; s.jobs.forEach(j => { const t = Calc.invTotal(j.inv), b = Calc.invBalance(j.inv); if (b > 0.009 && t) held += (j.amount - j.cost) * Math.min(1, b / t); });
      const live = Calc.liveInvoices(db), owed = live.reduce((t, i) => t + Calc.invBalance(i), 0), od = live.filter(i => Calc.invStatus(i, SVG_TODAY()) === 'Overdue');
      return { period: (a.from || 'start') + ' to ' + (a.to || 'today'), revenue: money(s.revenue), job_costs: money(s.directCosts), running_costs: money(s.operatingExpenses), operating_profit: money(s.operatingProfit),
        collected_profit: money(s.operatingProfit - held), profit_awaiting_payment: money(held), completed_trips: s.trips, cash_received: money(s.cashCollected),
        owed_today: money(owed), overdue_today: money(od.reduce((t, i) => t + Calc.invBalance(i), 0)) + ' on ' + od.length + ' invoices' };
    } },
  { name: 'list_invoices', group: 'read', write: false, description: 'Lists invoices, newest first. status: owed, overdue, paid, cancelled or all. Optionally filter by customer.',
    inputSchema: S({ status: { type: 'string', enum: ['owed', 'overdue', 'paid', 'cancelled', 'all'] }, customer: str('Customer name (optional)'), limit: numb('How many (default 20)') }), run: (db, a) => {
      const t = SVG_TODAY(), c = a.customer ? customer(db, a.customer) : null;
      let list = db.invoices.slice().sort((x, y) => y.no - x.no).filter(i => !c || i.clientId === c.id);
      const st = a.status || 'owed';
      list = list.filter(i => { const s0 = Calc.invStatus(i, t); return st === 'all' || (st === 'owed' && ['Unpaid', 'Overdue', 'Part-paid'].includes(s0)) || (st === 'overdue' && s0 === 'Overdue') || (st === 'paid' && s0 === 'Paid') || (st === 'cancelled' && s0 === 'Cancelled'); });
      return { count: list.length, invoices: list.slice(0, Math.min(100, a.limit || 20)).map(i => invoiceSummary(db, i)) };
    } },
  { name: 'get_invoice', group: 'read', write: false, description: 'Full detail of one invoice by number (e.g. 56 or #056): jobs, private job costs, payments and partner share.',
    inputSchema: S({ invoice_number: str('Invoice number, e.g. 56 or #056') }, ['invoice_number']), run: (db, a) => {
      const inv = findInvoiceByNo(db, a.invoice_number), dn = id => ((db.settings.drivers || []).find(d => d.id === id) || {}).name || '';
      return { summary: invoiceSummary(db, inv), notes: inv.notes || '', private_notes: inv.internalNotes || '',
        jobs: inv.lines.map(l => ({ date: l.date, route: l.route, description: l.title, load: l.load, truck: l.truck, driver: dn(l.driverId), price: money(Calc.lineAmount(l)), job_costs: Object.fromEntries(Object.entries(l.costs || {}).filter(([, v]) => v > 0).map(([k, v]) => [k, money(v)])) })),
        payments: inv.payments.map(p => p.date + ' · ' + money(p.amount) + ' · ' + p.method + (p.note ? ' · ' + p.note : '') + ' · recorded by ' + p.by),
        job_profit: money(Calc.invJobProfit(inv)), cancelled: inv.void ? inv.void.reason || 'yes' : null };
    } },
  { name: 'list_bookings', group: 'read', write: false, description: 'Bookings between two dates (default: the next 14 days).',
    inputSchema: S({ from: str('YYYY-MM-DD'), to: str('YYYY-MM-DD') }), run: (db, a) => {
      const from = a.from || SVG_TODAY(), to = a.to || new Date(Date.parse(from) + 14 * 864e5).toISOString().slice(0, 10), dn = id => ((db.settings.drivers || []).find(d => d.id === id) || {}).name || '';
      return { bookings: (db.bookings || []).filter(b => b.date >= from && b.date <= to).sort((x, y) => (x.date + (x.time || '')).localeCompare(y.date + (y.time || ''))).map(b => '[' + b.id + '] ' + b.date + (b.time ? ' ' + b.time : '') + ' · ' + b.status + ' · ' + (b.client || '') + ' · ' + (b.route || '') + ' · ' + (b.truck || '') + (dn(b.driverId) ? ' · driver ' + dn(b.driverId) : '') + (b.load ? ' · ' + b.load : '')) };
    } },

  { name: 'create_invoice', group: 'invoices', write: true, description: 'Raises a new invoice. Each job needs a date, route and driver fee; the price and driver fee default to the route\'s standard rates if not given. Only include fuel, boat, materials, loading or other costs if the business paid them.' + CONFIRM,
    inputSchema: S({ customer: str('Customer name; an existing customer is matched, a new name creates a customer'), issue_date: str('YYYY-MM-DD, default today'), notes: str('Notes printed on the invoice (optional)'),
      jobs: NEW_JOBS }, ['customer', 'jobs']),
    run: (db, a, user) => {
      const lines = a.jobs.map(j => buildLine(db, j));
      const r = actions.saveInvoice(db, user, { invoice: { client: customer(db, a.customer, true), issueDate: dateOr(a.issue_date), notes: a.notes || '', lines } });
      return { created: invoiceSummary(db, db.invoices.find(i => i.id === r.id)) };
    } },
  { name: 'record_payment', group: 'payments', write: true, description: 'Records that an invoice has been paid in full (part-payments are not used).' + CONFIRM,
    inputSchema: S({ invoice_number: str('e.g. 56 or #056'), date: str('Date the money arrived, YYYY-MM-DD (default today)'), method: { type: 'string', enum: ['Cash', 'Cheque', 'Bank transfer', 'Card', 'Other'] }, reference: str('Bank or cheque reference (optional)') }, ['invoice_number', 'method']),
    run: (db, a, user) => {
      const inv = findInvoiceByNo(db, a.invoice_number), bal = Calc.invBalance(inv);
      actions.addPayment(db, user, { invoiceId: inv.id, payment: { date: dateOr(a.date), amount: bal, method: a.method, note: a.reference || '' } });
      const holder = db.settings.accountHolder, others = (db.settings.partners || []).filter(p => p.name !== holder);
      return { recorded: money(bal) + ' on ' + invNo(inv) + ' (' + clientName(db, inv.clientId) + ')', now: invoiceSummary(db, inv), partner_share_to_transfer: others.map(p => p.name + ': ' + money(Calc.transferDue(inv, db, p.share))).join(', ') };
    } },
  { name: 'record_partner_transfer', group: 'payments', write: true, description: 'Records the transfer of a partner\'s share for a paid invoice (amount defaults to the share due).' + CONFIRM,
    inputSchema: S({ invoice_number: str('e.g. 56'), amount: numb('EC$ (default: the share due)'), date: str('YYYY-MM-DD (default today)'), reference: str('Bank reference (optional)'), method: str('Default: Bank transfer') }, ['invoice_number']),
    run: (db, a, user) => {
      const inv = findInvoiceByNo(db, a.invoice_number), from = db.settings.accountHolder, to = (db.settings.partners || []).find(p => p.name !== from);
      if (!to) throw new AppError('No other partner is set up.');
      const amt = a.amount != null ? a.amount : Calc.transferDue(inv, db, to.share);
      actions.savePartnerTx(db, user, { tx: { date: dateOr(a.date), from, to: to.name, amount: amt, type: 'Profit share', invoiceId: inv.id, method: a.method || 'Bank transfer', reference: a.reference || '' } });
      return { recorded: money(amt) + ' from ' + from + ' to ' + to.name + ' for ' + invNo(inv) };
    } },
  { name: 'create_expense', group: 'costs', write: true, description: 'Records a running expense (insurance, licence, repair, tyres, fuel for general running and so on).' + CONFIRM,
    inputSchema: S({ date: str('YYYY-MM-DD (default today)'), truck: str('Truck, or "Both trucks"'), category: str('e.g. Insurance, Licensing, Maintenance, Repairs, Tyres, Fuel, Port Fees, Other'), description: str('What it was for'), amount: numb('EC$'),
      paid_by: str('Business, or the partner who paid personally'), method: str('Cash, Bank transfer, Card, Cheque') }, ['category', 'description', 'amount']),
    run: (db, a, user) => {
      const tr = a.truck && !/both/i.test(a.truck) ? truckId(db, a.truck) : 'Both trucks';
      actions.saveExpense(db, user, { expense: { date: dateOr(a.date), truck: tr, category: a.category, description: a.description, amount: a.amount, paidBy: a.paid_by || 'Business', method: a.method || 'Cash' } });
      return { recorded: a.category + ' · ' + a.description + ' · ' + money(a.amount) + ' · ' + tr + ' · ' + dateOr(a.date) };
    } },
  { name: 'log_fuel', group: 'costs', write: true, description: 'Records fuel the business paid for. With litres and an odometer reading it goes in the truck\'s fuel log (which tracks fuel use per km); without them it is recorded as a fuel expense. Fuel for one specific job belongs on that job\'s invoice instead.' + CONFIRM,
    inputSchema: S({ date: str('YYYY-MM-DD (default today)'), truck: str('Truck, or "Both trucks"'), litres: numb('Litres (optional)'), cost: numb('EC$'), odometer: numb('Odometer reading, km (optional)'), full_tank: { type: 'boolean' }, station: str('Station (optional)'), driver: str('Driver (optional)'), paid_by: str('Business, or the partner who paid (fuel expense only)') }, ['truck', 'cost']),
    run: (db, a, user) => {
      if (!(a.odometer > 0) || !(a.litres > 0)) {
        const tr = /both/i.test(a.truck || '') ? 'Both trucks' : truckId(db, a.truck);
        actions.saveExpense(db, user, { expense: { date: dateOr(a.date), truck: tr, category: 'Fuel', description: 'Fuel' + (a.litres ? ', ' + a.litres + ' litres' : '') + (a.station ? ' at ' + a.station : ''), amount: a.cost, paidBy: a.paid_by || 'Business', method: 'Cash' } });
        return { recorded: 'Fuel expense · ' + money(a.cost) + ' · ' + tr + ' · ' + dateOr(a.date), note: 'No odometer reading, so it was recorded as an expense rather than in the fuel log.' };
      }
      actions.saveFuel(db, user, { entry: { date: dateOr(a.date), truck: truckId(db, a.truck), litres: a.litres, cost: a.cost, odometer: a.odometer, full: a.full_tank !== false, station: a.station || '', driverId: driverId(db, a.driver) } });
      return { recorded: a.litres + ' litres · ' + money(a.cost) + ' · ' + truckId(db, a.truck) + ' · odometer ' + a.odometer };
    } },
  { name: 'create_booking', group: 'bookings', write: true, description: 'Books a job ahead. status: Booked (confirmed) or Tentative.' + CONFIRM,
    inputSchema: S({ date: str('YYYY-MM-DD'), time: str('HH:MM (optional)'), customer: str('Customer name'), route: str('Route'), truck: str('Truck'), driver: str('Driver'), load: str('Load'), notes: str('Notes'), status: { type: 'string', enum: ['Booked', 'Tentative'] } }, ['date', 'customer', 'route']),
    run: (db, a, user) => {
      const r = routeRate(db, a.route);
      const res = actions.saveBooking(db, user, { booking: { date: a.date, time: a.time || '', client: customer(db, a.customer, true).name, route: r ? r.route : a.route, truck: truckId(db, a.truck) || 'DAF Truck 1', driverId: driverId(db, a.driver), load: a.load || '', notes: a.notes || '', title: 'Trucking', status: a.status === 'Tentative' ? 'Tentative' : 'Booked', price: r ? r.price : 0, costs: { driver: r ? r.driver : 0 } } });
      return { booked: a.date + ' · ' + a.customer + ' · ' + (r ? r.route : a.route) + ' · ' + (a.status || 'Booked'), invoice: (res && res.linked) || (a.status === 'Tentative' ? 'An invoice is raised automatically once the booking is confirmed.' : '') };
    } },
  { name: 'edit_invoice', group: 'invoices', write: true, description: 'Changes an existing invoice: customer, dates, notes, any job\'s details or costs, and adding or removing jobs. Use get_invoice first. Invoices in closed months cannot be changed.' + CONFIRM,
    inputSchema: S({ invoice_number: str('e.g. 56'), customer: str('New customer (optional)'), issue_date: str('YYYY-MM-DD'), due_date: str('YYYY-MM-DD'), notes: str('Notes printed on the invoice'), job_updates: JOB_UPDATES, add_jobs: ADD_JOBS }, ['invoice_number']),
    run: (db, a, user) => {
      const inv = findInvoiceByNo(db, a.invoice_number);
      const lines = applyJobChanges(db, inv.lines, a);
      actions.saveInvoice(db, user, { invoice: { id: inv.id, client: a.customer ? customer(db, a.customer, true) : { id: inv.clientId, name: clientName(db, inv.clientId) }, issueDate: a.issue_date || inv.issueDate,
        dueDate: a.due_date || (a.issue_date ? '' : inv.dueDate), notes: a.notes !== undefined ? a.notes : inv.notes, internalNotes: inv.internalNotes, lines } });
      const last = db.audit[0];
      return { updated: invoiceSummary(db, inv), changes: (last && last.details) || [] };
    } },
  { name: 'list_quotes', group: 'read', write: false, description: 'Lists quotes, newest first. status: open, accepted, declined or all.',
    inputSchema: S({ status: { type: 'string', enum: ['open', 'accepted', 'declined', 'all'] }, limit: numb('How many (default 20)') }), run: (db, a) => {
      const st = (a.status || 'open').toLowerCase();
      const list = (db.quotes || []).slice().sort((x, y) => y.no - x.no).filter(q => st === 'all' || String(q.status || '').toLowerCase() === st);
      return { count: list.length, quotes: list.slice(0, Math.min(100, a.limit || 20)).map(q => quoteSummary(db, q)) };
    } },
  { name: 'create_quote', group: 'invoices', write: true, description: 'Creates a quote. Jobs work as for invoices (standard route price and driver fee if not given).' + CONFIRM,
    inputSchema: S({ customer: str('Customer name'), issue_date: str('YYYY-MM-DD, default today'), valid_until: str('YYYY-MM-DD (default: the usual quote validity)'), notes: str('Notes printed on the quote'), jobs: NEW_JOBS }, ['customer', 'jobs']),
    run: (db, a, user) => {
      const r = actions.saveQuote(db, user, { quote: { client: customer(db, a.customer, true), issueDate: dateOr(a.issue_date), validUntil: a.valid_until || '', notes: a.notes || '', lines: a.jobs.map(j => buildLine(db, j)) } });
      return { created: quoteSummary(db, db.quotes.find(q => q.id === r.id)) };
    } },
  { name: 'edit_quote', group: 'invoices', write: true, description: 'Changes an open quote: customer, dates, notes, jobs. A quote that has become an invoice cannot be changed.' + CONFIRM,
    inputSchema: S({ quote_number: str('e.g. 12 or Q12'), customer: str('New customer (optional)'), issue_date: str('YYYY-MM-DD'), valid_until: str('YYYY-MM-DD'), notes: str('Notes'), job_updates: JOB_UPDATES, add_jobs: ADD_JOBS }, ['quote_number']),
    run: (db, a, user) => {
      const no = parseInt(String(a.quote_number).replace(/\D/g, ''), 10), q = (db.quotes || []).find(x => x.no === no);
      if (!q) throw new AppError('There is no quote Q' + (no || a.quote_number) + '.');
      const lines = applyJobChanges(db, q.lines, Object.assign({ __what: 'quote' }, a));
      actions.saveQuote(db, user, { quote: { id: q.id, client: a.customer ? customer(db, a.customer, true) : { id: q.clientId, name: clientName(db, q.clientId) }, issueDate: a.issue_date || q.issueDate, validUntil: a.valid_until || q.validUntil,
        notes: a.notes !== undefined ? a.notes : q.notes, internalNotes: q.internalNotes, lines } });
      return { updated: quoteSummary(db, q) };
    } },
  { name: 'mark_booking_done', group: 'bookings', write: true, description: 'Marks a booked job as done, ready to invoice. Identify it by the id from list_bookings, or by date and customer.' + CONFIRM,
    inputSchema: S({ booking_id: str('Id shown in square brackets by list_bookings'), date: str('YYYY-MM-DD'), customer: str('Customer name'), note: str('Note to add (optional)') }),
    run: (db, a, user) => {
      let b = a.booking_id ? (db.bookings || []).find(x => x.id === a.booking_id) : null;
      if (!b) {
        const c = a.customer ? norm(a.customer) : '';
        const hits = (db.bookings || []).filter(x => (!a.date || x.date === a.date) && (!c || norm(x.client).includes(c)) && ['Booked', 'Tentative'].includes(x.status));
        if (hits.length !== 1) throw new AppError(hits.length ? 'More than one booking matches. Use list_bookings and give the booking id.' : 'No open booking matches. Use list_bookings to find it.');
        b = hits[0];
      }
      actions.setBookingStatus(db, user, { id: b.id, status: 'Done', note: a.note || '' });
      return { done: b.date + ' · ' + b.client + ' · ' + (b.route || '') + ' · now ready to invoice' };
    } },
  { name: 'add_driver', group: 'drivers', write: true, description: 'Adds a driver to Business Settings so they can be chosen on jobs, bookings and fuel.' + CONFIRM,
    inputSchema: S({ name: str('Full name'), phone: str('Phone (optional)') }, ['name']),
    run: (db, a, user) => {
      const cur = db.settings.drivers || [];
      if (cur.some(d => norm(d.name) === norm(a.name))) throw new AppError(a.name + ' is already a driver.');
      actions.saveSettings(db, user, { settings: { drivers: cur.concat([{ name: a.name, phone: a.phone || '', active: true }]) } });
      return { added: a.name + (a.phone ? ' · ' + a.phone : ''), drivers: (db.settings.drivers || []).filter(d => d.active !== false).map(d => d.name) };
    } },
  { name: 'update_driver', group: 'drivers', write: true, description: 'Changes a driver\'s name or phone, or retires them (retired drivers stay on past jobs but are not offered for new ones).' + CONFIRM,
    inputSchema: S({ driver: str('Current name'), new_name: str('New name (optional)'), phone: str('New phone (optional)'), active: { type: 'boolean', description: 'false to retire, true to bring back' } }, ['driver']),
    run: (db, a, user) => {
      const cur = (db.settings.drivers || []).map(d => Object.assign({}, d));
      const d = pick(cur, a.driver, x => x.name, 'driver'); if (!d) throw new AppError('Unknown driver "' + a.driver + '".');
      if (a.new_name) d.name = a.new_name; if (a.phone !== undefined) d.phone = a.phone; if (a.active !== undefined) d.active = !!a.active;
      actions.saveSettings(db, user, { settings: { drivers: cur } });
      return { updated: d.name + (d.phone ? ' · ' + d.phone : '') + (d.active === false ? ' · retired' : ' · active') };
    } },
  // ---------- reports (read-only) ----------
  { name: 'get_report', group: 'read', write: false, description: 'Analysis for a period: routes (revenue, profit, per trip), customers (revenue, owed, days to pay), operating_costs (by category and truck), payment_speed (who pays fast or slow), trucks (earnings and costs), cash_flow (money expected in over the next days).',
    inputSchema: S({ kind: { type: 'string', enum: ['routes', 'customers', 'operating_costs', 'payment_speed', 'trucks', 'cash_flow'] }, from: str('YYYY-MM-DD'), to: str('YYYY-MM-DD'), days: numb('cash_flow only: days ahead (default 60)') }, ['kind']),
    run: (db, a) => {
      const f = Calc.facts(db), sm = Calc.summarise(f, a.from || null, a.to || null), t = SVG_TODAY(), per = (x, n) => n ? money(x / n) : '-';
      const group = key => { const m = {}; sm.jobs.forEach(j => { const k = j[key] || 'Not set'; m[k] = m[k] || { name: k, trips: 0, revenue: 0, profit: 0 }; m[k].trips++; m[k].revenue += j.amount; m[k].profit += j.amount - j.cost; }); return Object.values(m).sort((x, y) => y.profit - x.profit); };
      const timing = inv => { if (inv.void || Calc.invBalance(inv) > 0.009 || !inv.payments.length || inv.payments.some(p => /Imported as paid/.test(p.note || ''))) return null; const pd = inv.payments.map(p => p.date).sort().pop(); return { days: Math.round((Date.parse(pd) - Date.parse(inv.issueDate)) / 864e5), late: inv.dueDate ? Math.round((Date.parse(pd) - Date.parse(inv.dueDate)) / 864e5) : 0 }; };
      if (a.kind === 'routes') return { period: (a.from || 'start') + ' to ' + (a.to || 'today'), routes: group('route').map(r => ({ route: r.name, trips: r.trips, revenue: money(r.revenue), direct_profit: money(r.profit), profit_per_trip: per(r.profit, r.trips), margin: r.revenue ? Math.round(r.profit / r.revenue * 100) + '%' : '-' })) };
      if (a.kind === 'trucks') return { trucks: group('truck').map(r => { const ex = sm.exps.filter(e => e.truck === r.name).reduce((x, e) => x + e.amount, 0); return { truck: r.name, trips: r.trips, revenue: money(r.revenue), direct_profit: money(r.profit), running_costs: money(ex), after_running_costs: money(r.profit - ex) }; }) };
      if (a.kind === 'operating_costs') { const m = {}, tr = {}; sm.exps.forEach(e => { m[e.category] = (m[e.category] || 0) + e.amount; tr[e.truck || 'Not linked'] = (tr[e.truck || 'Not linked'] || 0) + e.amount; });
        return { total_running_costs: money(sm.operatingExpenses), job_costs: money(sm.directCosts), by_category: Object.entries(m).sort((x, y) => y[1] - x[1]).map(([k, v]) => k + ': ' + money(v)), by_truck: Object.entries(tr).map(([k, v]) => k + ': ' + money(v)) }; }
      if (a.kind === 'customers' || a.kind === 'payment_speed') {
        const rows = db.clients.map(c => { const invs = Calc.liveInvoices(db).filter(i => i.clientId === c.id), ts = invs.map(timing).filter(Boolean), jobs = sm.jobs.filter(j => j.clientId === c.id);
          return { customer: c.name, trips: jobs.length, revenue: money(jobs.reduce((x, j) => x + j.amount, 0)), owed: money(invs.reduce((x, i) => x + Calc.invBalance(i), 0)),
            avg_days_to_pay: ts.length ? Math.round(ts.reduce((x, y) => x + y.days, 0) / ts.length) : null, usually: ts.length ? (v => v > 0.5 ? Math.round(v) + ' days late' : v < -0.5 ? Math.round(-v) + ' days early' : 'on time')(ts.reduce((x, y) => x + y.late, 0) / ts.length) : 'no payments recorded in the app yet', payments_counted: ts.length }; });
        return a.kind === 'payment_speed' ? { note: 'Imported invoices with assumed payment dates are not counted.', customers: rows.filter(r => r.payments_counted).sort((x, y) => x.avg_days_to_pay - y.avg_days_to_pay) } : { customers: rows.filter(r => r.trips || r.owed !== money(0)) };
      }
      if (a.kind === 'cash_flow') { const end = new Date(Date.parse(t) + (a.days || 60) * 864e5).toISOString().slice(0, 10);
        const due = Calc.liveInvoices(db).filter(i => Calc.invBalance(i) > 0.009).map(i => ({ invoice: invNo(i), customer: clientName(db, i.clientId), owed: Calc.invBalance(i), due: i.dueDate }));
        return { note: 'Expected receipts by due date. Overdue invoices are listed separately; the bank balance is not known to the app.', overdue: due.filter(d => d.due < t).map(d => d.invoice + ' ' + d.customer + ' ' + money(d.owed) + ' (was due ' + d.due + ')'),
          expected_in_period: due.filter(d => d.due >= t && d.due <= end).map(d => d.due + ' ' + d.invoice + ' ' + d.customer + ' ' + money(d.owed)), total_expected: money(due.filter(d => d.due >= t && d.due <= end).reduce((x, d) => x + d.owed, 0)) }; }
      throw new AppError('Unknown report.');
    } },
  { name: 'list_expenses', group: 'read', write: false, description: 'Running expenses, newest first, with their ids (needed to link an expense to an invoice).',
    inputSchema: S({ from: str('YYYY-MM-DD'), to: str('YYYY-MM-DD'), category: str('Optional'), limit: numb('Default 25') }), run: (db, a) => ({
      expenses: db.expenses.filter(e => !e.void && (!a.from || e.date >= a.from) && (!a.to || e.date <= a.to) && (!a.category || norm(e.category) === norm(a.category))).sort((x, y) => y.date.localeCompare(x.date)).slice(0, a.limit || 25)
        .map(e => '[' + e.id + '] ' + e.date + ' · ' + e.category + ' · ' + (e.description || '') + ' · ' + money(e.amount) + ' · ' + (e.truck || '') + (e.paidBy ? ' · paid by ' + e.paidBy : '')) }) },
  { name: 'month_end_check', group: 'read', write: false, description: 'Checks a finished month before it is closed: figures, jobs without a driver fee, bookings not invoiced, expenses without receipts, and whether it is already closed.',
    inputSchema: S({ month: str('YYYY-MM') }, ['month']), run: (db, a) => {
      const from = a.month + '-01', to = new Date(Date.UTC(+a.month.slice(0, 4), +a.month.slice(5, 7), 0)).toISOString().slice(0, 10), sm = Calc.summarise(Calc.facts(db), from, to);
      const noFee = sm.jobs.filter(j => !(Number(j.costs.driver) > 0)).map(j => invNo(j.inv)), open = (db.bookings || []).filter(b => b.date >= from && b.date <= to && ['Booked', 'Done', 'Tentative'].includes(b.status));
      return { month: a.month, closed: (db.settings.closedMonths || []).includes(a.month), revenue: money(sm.revenue), operating_profit: money(sm.operatingProfit), trips: sm.trips,
        checks: [Calc.jobFuelDuplicates(db).filter(d => { const l = (db.invoices.find(i => i.id === d.invoiceId) || { lines: [] }).lines[d.line]; return l && l.date >= from && l.date <= to; }).map(d => 'Fuel of ' + money(d.amount) + ' on #' + String(d.no).padStart(3, '0') + ' is also a logged fill-up, so it is counted twice (fix it on the invoice)').join('; '), noFee.length ? noFee.length + ' job(s) with no driver fee: ' + noFee.join(', ') : '', open.length ? open.length + ' booking(s) not invoiced' : '', sm.exps.filter(e => !(e.attachments || []).length).length ? sm.exps.filter(e => !(e.attachments || []).length).length + ' expense(s) without a receipt' : ''].filter(Boolean) };
    } },
  { name: 'list_truck_admin', group: 'read', write: false, description: 'Truck renewals and servicing due (insurance, licence, inspections, mileage services), with ids.',
    inputSchema: S({}), run: (db) => ({ due: (db.reminders || []).filter(r => !r.archived).sort((x, y) => String(x.due || '9').localeCompare(String(y.due || '9')))
      .map(r => '[' + r.id + '] ' + r.truck + ' · ' + r.type + (r.due ? ' · due ' + r.due : '') + (r.dueKm ? ' · at ' + r.dueKm + ' km' : '') + (r.due && r.due < SVG_TODAY() ? ' · OVERDUE' : '')) }) },
  { name: 'list_driver_pay', group: 'read', write: false, description: 'Driver pay. With month (YYYY-MM) or from/to: driver fees earned on jobs in that period and money paid to drivers in it, per driver, including fees on jobs with no driver chosen. Without a period: all-time fees, payments and what is still owed.',
    inputSchema: S({ month: str('YYYY-MM, e.g. 2026-10'), from: str('YYYY-MM-DD'), to: str('YYYY-MM-DD') }), run: (db, a) => {
      const ds = db.settings.drivers || [], jobs = Calc.facts(db).jobs.filter(j => (Number(j.costs.driver) || 0) > 0), pays = Calc.driverPayments(db);
      let from = a.from || null, to = a.to || null;
      if (a.month && /^\d{4}-\d{2}$/.test(a.month)) { from = a.month + '-01'; to = new Date(Date.UTC(+a.month.slice(0, 4), +a.month.slice(5, 7), 0)).toISOString().slice(0, 10); }
      const inP = d => (!from || d >= from) && (!to || d <= to), J = jobs.filter(j => inP(j.date)), P = pays.filter(p => inP(p.date)), fee = js => js.reduce((x, j) => x + (Number(j.costs.driver) || 0), 0);
      const rows = ds.map(d => { const js = J.filter(j => j.driverId === d.id), ps = P.filter(p => p.driverId === d.id), f0 = fee(js), p0 = ps.reduce((x, p) => x + p.amount, 0);
        return Object.assign({ driver: d.name, jobs: js.length, fees_earned: money(f0), paid: money(p0) }, from || to ? {} : { still_owed: money(f0 - p0) }); }).filter(r => r.jobs || r.paid !== money(0));
      const none = J.filter(j => !j.driverId || !ds.some(d => d.id === j.driverId));
      return { period: from || to ? (from || 'start') + ' to ' + (to || 'today') : 'all time', total_driver_fees: money(fee(J)), total_paid_to_drivers: money(P.reduce((x, p) => x + p.amount, 0)), jobs_with_driver_fee: J.length,
        drivers: rows, fees_with_no_driver_chosen: none.length ? money(fee(none)) + ' on ' + none.length + ' jobs' : 'none',
        note: 'Fees are what drivers earned on jobs dated in the period. Drivers are paid when the customer pays, so paid counts the driver fees on invoices settled in the period, plus any payments recorded by hand.' };
    } },

  // ---------- invoices and quotes ----------
  { name: 'invoice_finished_bookings', group: 'invoices', write: true, description: 'Turns bookings marked done (not yet invoiced) into invoices: one invoice per customer, with the booked price, driver fee and driver. Narrow it by booking ids, a date range or a customer.' + CONFIRM,
    inputSchema: S({ booking_ids: { type: 'array', items: { type: 'string' } }, from: str('YYYY-MM-DD'), to: str('YYYY-MM-DD'), customer: str('Customer name') }),
    run: (db, a, user) => {
      const c = a.customer ? norm(a.customer) : '';
      const done = (db.bookings || []).filter(b => b.status === 'Done' && (!a.booking_ids || a.booking_ids.includes(b.id)) && (!a.from || b.date >= a.from) && (!a.to || b.date <= a.to) && (!c || norm(b.client).includes(c)));
      if (!done.length) throw new AppError('No finished bookings waiting to be invoiced match that.');
      const byClient = {}; done.forEach(b => { (byClient[b.client] = byClient[b.client] || []).push(b); });
      return { created: Object.entries(byClient).map(([name, bs]) => {
        const lines = bs.map(b => { const r = (db.settings.routeRates || []).find(x => x.route === b.route); const costs = Object.assign({}, b.costs || {}); if (!(Number(costs.driver) > 0) && r) costs.driver = r.driver;
          return { date: b.date, route: b.route, title: 'Trucking to ' + String(b.route || '').replace(/^SVG\s*→\s*/, ''), truck: b.truck, load: b.load, category: b.category || 'Building Materials', qty: b.qty || 1, price: Number(b.price) > 0 ? b.price : (r ? r.price : 0), costs, driverId: b.driverId || '' }; });
        const r = actions.saveInvoice(db, user, { invoice: { client: customer(db, name, true), issueDate: SVG_TODAY(), lines } });
        bs.forEach(b => { b.status = 'Invoiced'; b.invoiceId = r.id; });
        return invoiceSummary(db, db.invoices.find(i => i.id === r.id)) + ' (from ' + bs.length + ' booking' + (bs.length > 1 ? 's' : '') + ')'; }) };
    } },
  { name: 'accept_quote', group: 'invoices', write: true, description: 'The customer accepted a quote: turns it into an invoice.' + CONFIRM,
    inputSchema: S({ quote_number: str('e.g. Q12'), job_date: str('Date the job was or will be done, YYYY-MM-DD (default today)') }, ['quote_number']),
    run: (db, a, user) => { const no = parseInt(String(a.quote_number).replace(/\D/g, ''), 10), q = (db.quotes || []).find(x => x.no === no); if (!q) throw new AppError('There is no quote Q' + no + '.');
      const r = actions.convertQuote(db, user, { quoteId: q.id, jobDate: a.job_date || '' }); const inv = db.invoices.find(i => i.id === (r && r.id)) || db.invoices[db.invoices.length - 1];
      return { accepted: 'Q' + q.no, invoice: invoiceSummary(db, inv) }; } },
  { name: 'decline_quote', group: 'invoices', write: true, description: 'Marks a quote as declined.' + CONFIRM,
    inputSchema: S({ quote_number: str('e.g. Q12') }, ['quote_number']),
    run: (db, a, user) => { const no = parseInt(String(a.quote_number).replace(/\D/g, ''), 10), q = (db.quotes || []).find(x => x.no === no); if (!q) throw new AppError('There is no quote Q' + no + '.');
      actions.setQuoteStatus(db, user, { quoteId: q.id, status: 'Declined' }); return { declined: quoteSummary(db, q) }; } },

  // ---------- payments ----------
  { name: 'link_invoice_funds', group: 'payments', write: true, description: 'Says how a paid invoice\'s money was used: "full" (shared as normal), "part" (some paid business costs: link the expenses by id with the amount used) or "all" (kept for business costs). The partner share is recalculated.' + CONFIRM,
    inputSchema: S({ invoice_number: str('e.g. 56'), mode: { type: 'string', enum: ['full', 'part', 'all'] }, links: { type: 'array', items: S({ expense_id: str('Id from list_expenses'), amount: numb('EC$ of that expense paid from this invoice') }, ['expense_id', 'amount']) } }, ['invoice_number', 'mode']),
    run: (db, a, user) => { const inv = findInvoiceByNo(db, a.invoice_number);
      actions.setInvoiceFunds(db, user, { invoiceId: inv.id, mode: a.mode, links: (a.links || []).map(l => ({ expenseId: l.expense_id, amount: l.amount })) });
      const others = (db.settings.partners || []).filter(p => p.name !== db.settings.accountHolder);
      return { saved: invNo(inv) + ' · ' + a.mode, partner_share_now: others.map(p => p.name + ': ' + money(Calc.transferDue(inv, db, p.share))).join(', ') }; } },

  // ---------- trucks ----------
  { name: 'record_service', group: 'costs', write: true, description: 'Records a service or repair on a truck (saved once as a vehicle expense): workshop, parts, labour, other costs and the dates it was off the road.' + CONFIRM,
    inputSchema: S({ truck: str('Truck'), date: str('YYYY-MM-DD'), type_of_work: { type: 'string', enum: ['Service', 'Repair', 'Tyres', 'Inspection', 'Other work'] }, workshop: str('Workshop'), description: str('What was done'),
      parts: numb('EC$'), labour: numb('EC$'), other: numb('EC$, e.g. towing'), total: numb('EC$ if there is no split'), off_road_from: str('YYYY-MM-DDTHH:MM (optional)'), back_on_road: str('YYYY-MM-DDTHH:MM (optional)'), paid_by: str('Business or a partner') }, ['truck', 'type_of_work', 'description']),
    run: (db, a, user) => { const total = a.total || (a.parts || 0) + (a.labour || 0) + (a.other || 0); if (!(total > 0)) throw new AppError('Give the cost (parts, labour and other, or a total).');
      const cat = a.type_of_work === 'Repair' ? 'Repairs' : a.type_of_work === 'Tyres' ? 'Tyres' : 'Maintenance';
      actions.saveExpense(db, user, { expense: { date: dateOr(a.date), truck: truckId(db, a.truck), category: cat, description: a.description, amount: total, paidBy: a.paid_by || 'Business', method: 'Cash',
        workshop: a.workshop || '', jobType: a.type_of_work, parts: a.parts || 0, labour: a.labour || 0, other: a.other || 0, offFrom: a.off_road_from || '', offTo: a.back_on_road || '' } });
      const e = db.expenses[db.expenses.length - 1];
      return { recorded: truckId(db, a.truck) + ' · ' + a.type_of_work + ' · ' + a.description + ' · ' + money(total) + (e.downtimeHours ? ' · ' + e.downtimeHours + ' hours off the road' : '') }; } },
  { name: 'report_incident', group: 'costs', write: true, description: 'Reports a breakdown or accident; while it is off the road the truck shows as unavailable for bookings.' + CONFIRM,
    inputSchema: S({ truck: str('Truck'), date: str('YYYY-MM-DD'), type: { type: 'string', enum: ['Breakdown', 'Accident', 'Damage', 'Other'] }, location: str('Where'), description: str('What happened'), estimate: numb('Repair estimate EC$'), off_road_from: str('YYYY-MM-DD'), back_on_road: str('YYYY-MM-DD') }, ['truck', 'description']),
    run: (db, a, user) => { actions.saveIncident(db, user, { incident: { truck: truckId(db, a.truck), date: dateOr(a.date), type: a.type || 'Breakdown', location: a.location || '', description: a.description, estimate: a.estimate || 0, offFrom: a.off_road_from || '', offTo: a.back_on_road || '' } });
      return { reported: truckId(db, a.truck) + ' · ' + (a.type || 'Breakdown') + ' · ' + a.description }; } },
  { name: 'complete_truck_admin', group: 'costs', write: true, description: 'Marks a renewal or service from list_truck_admin as done (it rolls on to the next due date if it repeats).' + CONFIRM,
    inputSchema: S({ reminder_id: str('Id from list_truck_admin'), done_date: str('YYYY-MM-DD (default today)'), cost: numb('EC$ (optional; recorded as an expense)'), odometer: numb('km (optional)') }, ['reminder_id']),
    run: (db, a, user) => { const r = (db.reminders || []).find(x => x.id === a.reminder_id); if (!r) throw new AppError('No reminder with that id. Use list_truck_admin.');
      actions.completeReminder(db, user, { id: r.id, doneDate: a.done_date || '', cost: a.cost || 0, odometer: a.odometer || 0, method: 'Cash' });
      return { done: r.truck + ' · ' + r.type, next: r.due ? 'next due ' + r.due : r.dueKm ? 'next at ' + r.dueKm + ' km' : 'no repeat' }; } },

  // ---------- drivers ----------
  { name: 'record_driver_payment', group: 'drivers', write: true, description: 'Records money paid to a driver.' + CONFIRM,
    inputSchema: S({ driver: str('Driver'), amount: numb('EC$'), date: str('YYYY-MM-DD (default today)'), method: str('Cash, Bank transfer...'), paid_by: str('Who paid, e.g. Raydon or Business'), note: str('Optional') }, ['driver', 'amount']),
    run: (db, a, user) => { actions.saveDriverPay(db, user, { pay: { driverId: driverId(db, a.driver), amount: a.amount, date: dateOr(a.date), method: a.method || 'Cash', paidBy: a.paid_by || '', note: a.note || '' } });
      return { recorded: money(a.amount) + ' paid to ' + a.driver + ' on ' + dateOr(a.date) }; } },

  // ---------- customers and collections ----------
  { name: 'update_customer', group: 'customers', write: true, description: 'Updates a customer\'s name, phone, email or address.' + CONFIRM,
    inputSchema: S({ customer: str('Current name'), new_name: str('Optional'), phone: str('Optional'), email: str('Optional'), address: str('Optional') }, ['customer']),
    run: (db, a, user) => { const c = customer(db, a.customer); const rec = db.clients.find(x => x.id === c.id);
      actions.saveClient(db, user, { client: { id: c.id, name: a.new_name || rec.name, phone: a.phone !== undefined ? a.phone : rec.phone, email: a.email !== undefined ? a.email : rec.email, address: a.address !== undefined ? a.address : rec.address } });
      const u = db.clients.find(x => x.id === c.id); return { updated: [u.name, u.phone, u.email, u.address].filter(Boolean).join(' · ') }; } },
  { name: 'draft_reminders', group: 'customers', write: false, description: 'Drafts a polite payment reminder for each customer with overdue invoices (or one customer), with their phone and email. Nothing is sent.',
    inputSchema: S({ customer: str('Optional') }), run: (db, a) => {
      const t = SVG_TODAY(), s0 = db.settings, c0 = a.customer ? customer(db, a.customer) : null, by = {};
      Calc.liveInvoices(db).filter(i => Calc.invBalance(i) > 0.009 && i.dueDate && i.dueDate < t && (!c0 || i.clientId === c0.id)).forEach(i => { (by[i.clientId] = by[i.clientId] || []).push(i); });
      return { reminders: Object.entries(by).map(([cid, invs]) => { const c = db.clients.find(x => x.id === cid) || {}, tot = invs.reduce((x, i) => x + Calc.invBalance(i), 0);
        const list = invs.map(i => invNo(i) + ' (' + money(Calc.invBalance(i)) + ', due ' + i.dueDate + ')').join(', ');
        return { customer: c.name, phone: c.phone || '', email: c.email || '', overdue: money(tot),
          message: 'Hello ' + (c.name || '') + ', this is a friendly reminder from ' + s0.businessName + ' that ' + (invs.length > 1 ? 'invoices ' : 'invoice ') + list + (invs.length > 1 ? ' are' : ' is') + ' now overdue, ' + money(tot) + ' in total. Payment can be made to ' + s0.bankName + ', account name ' + s0.accountName + ', account number ' + s0.accountNumber + ', quoting the invoice number. If you have already paid, thank you, and please let us know. Kind regards, ' + s0.businessName + ', ' + s0.phone }; }) };
    } },
  { name: 'record_reminder_sent', group: 'customers', write: true, description: 'Notes on an invoice that a payment reminder was sent (by WhatsApp or email), so it shows on the invoice and in the Activity Log.',
    inputSchema: S({ invoice_number: str('e.g. 56'), channel: { type: 'string', enum: ['WhatsApp', 'Email', 'Phone'] } }, ['invoice_number', 'channel']),
    run: (db, a, user) => { const inv = findInvoiceByNo(db, a.invoice_number); actions.markSent(db, user, { invoiceId: inv.id, via: 'Reminder prepared (' + a.channel + ')' }); return { noted: invNo(inv) + ' · reminder by ' + a.channel }; } },

  // ---------- sending emails ----------
  { name: 'send_invoice', group: 'send', write: true, async: true, description: 'Emails an invoice PDF. Send it to "me" first to check it (it goes to the report recipients), then to "customer" (their email on record) only when the user says so.' + CONFIRM,
    inputSchema: S({ invoice_number: str('e.g. 56'), to: { type: 'string', enum: ['me', 'customer'] }, message: str('Short covering message (optional)') }, ['invoice_number', 'to']),
    run: async (db, a, user, ctx) => {
      if (!mailConfigured()) throw new AppError('Email is not set up in the app yet.');
      const inv = findInvoiceByNo(db, a.invoice_number), c = db.clients.find(x => x.id === inv.clientId) || {};
      const to = a.to === 'customer' ? c.email : db.settings.reportEmails;
      if (!to) throw new AppError(a.to === 'customer' ? c.name + ' has no email address on record. Add it with update_customer first.' : 'No report recipients are set in the app.');
      const pdf = buildInvoicePdf(db, inv, await logoDataUrl()), s0 = db.settings, bal = Calc.invBalance(inv);
      const text = (a.message ? a.message + '\n\n' : 'Dear ' + c.name + ',\n\n') + 'Please find attached invoice ' + invNo(inv) + ' for ' + money(Calc.invTotal(inv)) + (bal > 0.009 ? ', due by ' + inv.dueDate + '. Payment can be made to ' + s0.bankName + ', account name ' + s0.accountName + ', account number ' + s0.accountNumber + ', quoting ' + invNo(inv) + '.' : '. It has been paid in full; thank you.') + '\n\nKind regards,\n' + s0.businessName + '\n' + s0.phone;
      await sendMail({ to, customer: a.to !== 'me', fromName: 'Trans Island Logistics', replyTo: s0.email || undefined, subject: (a.to === 'me' ? '[Check before sending] ' : '') + 'Invoice ' + invNo(inv) + ' from ' + s0.businessName, text, attachments: [{ filename: 'Invoice-' + String(inv.no).padStart(3, '0') + '.pdf', content: pdf }] });
      if (a.to === 'customer') await ctx.commit(d => actions.markSent(d, ctx.user(d), { invoiceId: inv.id, via: 'Emailed to ' + to }));
      return { sent: invNo(inv) + ' to ' + to + (a.to === 'me' ? ' for checking. Nothing went to the customer.' : '') };
    } },
  { name: 'send_report_now', group: 'send', write: true, async: true, description: 'Emails the weekly or monthly business report now to the report recipients.' + CONFIRM,
    inputSchema: S({ kind: { type: 'string', enum: ['weekly', 'monthly'] } }, ['kind']),
    run: async (db, a, user) => { if (!mailConfigured() || !db.settings.reportEmails) throw new AppError('Email or report recipients are not set up in the app yet.');
      const r = await emailSummary(db, a.kind, db.settings.reportEmails); await logSent({ what: (a.kind === 'monthly' ? 'Monthly' : 'Weekly') + ' report, ' + r.label, how: 'Sent by ' + user.name, to: r.to });
      return { sent: a.kind + ' report for ' + r.label + ' to ' + r.to }; } },

  // ---------- month end ----------
  { name: 'close_month', group: 'monthend', write: true, description: 'Closes a finished month so nothing in it can change. Run month_end_check first and show the results. Reopening a month is only done in the app.' + CONFIRM,
    inputSchema: S({ month: str('YYYY-MM') }, ['month']),
    run: (db, a, user) => { actions.closeMonth(db, user, { month: a.month }); return { closed: a.month }; } }
];


/**
 * Run one ability for a person. who = { user, allow }. io = { readDb, mutate, check? } where check(db, user) may refuse.
 * Changes are recorded under the person's name, marked "(via Chief of Staff)".
 */
export async function runTool(name, args, who, io) {
  const tool = TOOLS.find(t => t.name === name);
  if (!tool) throw new AppError('Unknown ability: ' + name);
  if (!who.allow.includes(tool.group)) throw new AppError('This is not allowed: ' + tool.name + ' (' + GROUPS[tool.group] + '). It can be switched on under Account & Security, Chief of Staff.');
  const tag = u => Object.assign({}, u, { name: u.name + ' (via Chief of Staff)' });
  const withUser = fn => io.mutate(db => { const u = db.users.find(x => x.id === who.user.id); if (!u) throw new AppError('Your account was not found.'); if (io.check) io.check(db, u); return fn(db, tag(u)); });
  if (tool.async) {
    const { db } = await io.readDb();
    const out = await tool.run(db, args || {}, tag(who.user), { commit: fn => withUser(d => fn(d)), user: d => tag(d.users.find(x => x.id === who.user.id)) });
    if (io.check) await withUser(() => null);
    return out;
  }
  if (tool.write) return (await withUser((db, u) => tool.run(db, args || {}, u))).result;
  const { db } = await io.readDb();
  return tool.run(db, args || {}, tag(who.user));
}
export const toolSpecs = allow => TOOLS.filter(t => allow.includes(t.group)).map(t => ({ name: t.name, description: t.description, input_schema: t.inputSchema }));
export const isWrite = name => { const t = TOOLS.find(x => x.name === name); return !!(t && t.write); };
