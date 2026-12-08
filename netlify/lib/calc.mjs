// TIL Ops: the single calculation layer.
// Every figure in the app, the PDFs, the emails and the exports comes from these functions,
// so the same filters always give the same totals everywhere. Definitions: see CALCULATIONS.md.
// public/calc.js is generated from this file (do not edit that copy by hand).

/** Direct job cost categories. Only the driver fee is required on a job; the rest are recorded only when the business pays them. */
export const COST_TYPES = [
  ['driver', 'Driver fee'],
  ['fuel', 'Fuel'],
  ['boat', 'Boat transport'],
  ['material', 'Materials'],
  ['loading', 'Loading'],
  ['other', 'Other direct cost']
];
export const COST_KEYS = COST_TYPES.map(c => c[0]);

export const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
export const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : 0; };
export const within = (d, a, b) => (!a || d >= a) && (!b || d <= b);

/** Revenue on one job line: quantity x price. */
export const lineAmount = l => round2((l.qty || 1) * (l.price || 0));
/** Direct costs on one job line: every recorded category. */
export const lineCosts = l => { const c = l.costs || {}; return COST_KEYS.reduce((t, k) => t + (Number(c[k]) || 0), 0); };

export const invTotal = inv => round2((inv.lines || []).reduce((t, l) => t + lineAmount(l), 0));
export const invPaid = inv => round2((inv.payments || []).reduce((t, p) => t + p.amount, 0));
export const invBalance = inv => inv.void ? 0 : round2(invTotal(inv) - invPaid(inv));
export const invCosts = inv => round2((inv.lines || []).reduce((t, l) => t + lineCosts(l), 0));
/** Paid, Overdue, Unpaid or Cancelled. Part-paid only appears on old records made before part-payments were removed. */
export function invStatus(inv, today) {
  if (inv.void) return 'Cancelled';
  const bal = invBalance(inv), paid = invPaid(inv);
  if (bal <= 0.009) return 'Paid';
  if (inv.dueDate && inv.dueDate < today) return 'Overdue';
  return paid > 0 ? 'Part-paid' : 'Unpaid';
}
export const liveInvoices = db => (db.invoices || []).filter(i => !i.void);

/** Job profit on one invoice: revenue less that invoice's own direct job costs. */
export const invJobProfit = inv => round2(invTotal(inv) - invCosts(inv));
/** One partner's share of a paid invoice's job profit (the amount transferred when the customer pays). */
export const partnerShare = (inv, sharePct) => round2(invJobProfit(inv) * (Number(sharePct) || 0) / 100);

/**
 * Every job line and every running expense, as dated entries.
 * decorate(job, line, invoice) may add display-only fields (the app adds normalised load names).
 */
/**
 * Fuel entered twice: as a fuel cost on an invoice's job AND as a fill-up or fuel expense (same truck,
 * same amount, within three days). Fill-ups are running costs, so the job entry is the duplicate.
 * Returns the matches; nothing is changed here.
 */
export function jobFuelDuplicates(db) {
  const exps = (db.expenses || []).filter(e => !e.void && /fuel/i.test(e.category || '')), used = {}, out = [];
  const days = (a, b) => Math.abs((Date.parse(a) - Date.parse(b)) / 864e5);
  liveInvoices(db).forEach(inv => (inv.lines || []).forEach((l, k) => {
    const f = num((l.costs || {}).fuel); if (!(f > 0)) return;
    const hit = exps.filter(e => !used[e.id] && Math.abs(num(e.amount) - f) < 0.01 && (!l.truck || !e.truck || e.truck === l.truck) && l.date && e.date && days(l.date, e.date) <= 3)
      .sort((a, b) => days(l.date, a.date) - days(l.date, b.date))[0];
    if (hit) { used[hit.id] = 1; out.push({ invoiceId: inv.id, no: inv.no, line: k, amount: f, expenseId: hit.id, expenseDate: hit.date, truck: hit.truck }); }
  }));
  return out;
}
/**
 * Every payment to drivers. Drivers are paid when the customer pays: once an invoice is paid in full,
 * each job's driver fee counts as paid to that job's driver on the date the invoice was settled.
 * Worked out from the invoices each time, so editing, cancelling or un-paying an invoice updates it.
 * Payments recorded by hand (advances, extras) are added on top. Switch off with settings.autoDriverPay = false.
 */
export function driverPayments(db) {
  const out = (db.driverPay || []).map(p => Object.assign({}, p));
  if ((db.settings || {}).autoDriverPay === false) return out;
  liveInvoices(db).forEach(inv => {
    if (invBalance(inv) > 0.009 || !(inv.payments || []).length) return;
    const last = inv.payments.slice().sort((a, b) => String(a.date).localeCompare(String(b.date))).pop();
    (inv.lines || []).forEach((l, k) => {
      const fee = num((l.costs || {}).driver);
      if (fee > 0 && l.driverId) out.push({ id: 'auto-' + inv.id + '-' + k, driverId: l.driverId, amount: fee, date: last.date, method: last.method || '', auto: true, invoiceId: inv.id, invoiceNo: inv.no,
        note: 'Paid with invoice #' + String(inv.no).padStart(3, '0') });
    });
  });
  return out;
}
export function facts(db, decorate) {
  const jobs = [], expenses = [], clients = {};
  (db.clients || []).forEach(c => { clients[c.id] = c; });
  const invoices = liveInvoices(db);
  invoices.forEach(inv => {
    const client = (clients[inv.clientId] || { name: 'Unknown customer' }).name;
    (inv.lines || []).forEach(l => {
      const j = { date: l.date, amount: lineAmount(l), price: num(l.price), qty: l.qty || 1, costs: l.costs || {}, cost: lineCosts(l),
        truck: l.truck, route: l.route, category: l.category, load: l.load, title: l.title, driverId: l.driverId || '',
        client, clientId: inv.clientId, inv };
      if (decorate) decorate(j, l, inv);
      jobs.push(j);
    });
  });
  (db.expenses || []).forEach(e => { if (!e.void) expenses.push(e); });
  return { jobs, expenses, invoices };
}

/**
 * Totals for a period (inclusive dates; blank means open-ended).
 *   revenue            = sum of job line amounts dated in the period
 *   directCosts        = sum of all direct job costs on those lines
 *   grossContribution  = revenue - directCosts
 *   operatingExpenses  = running expenses dated in the period (not start-up capital, not partner transfers)
 *   operatingProfit    = grossContribution - operatingExpenses
 *   cashCollected      = customer payments dated in the period
 * The older names (income, jobCosts, overheads, net, received) are kept as aliases so nothing that relies on them changes.
 */
export function summarise(f, a, b) {
  const jobs = f.jobs.filter(j => within(j.date, a, b));
  const exps = f.expenses.filter(e => within(e.date, a, b));
  const income = jobs.reduce((t, j) => t + j.amount, 0);
  const jobCosts = jobs.reduce((t, j) => t + j.cost, 0);
  const overheads = exps.reduce((t, e) => t + e.amount, 0);
  let received = 0;
  (f.invoices || []).forEach(inv => (inv.payments || []).forEach(p => { if (within(p.date, a, b)) received += p.amount; }));
  const costs = jobCosts + overheads, net = income - costs;
  const split = costSplit(jobs);
  return {
    jobs, exps, income, jobCosts, overheads, costs, net, received,
    margin: income ? net / income : NaN, trips: jobs.length, perTrip: jobs.length ? income / jobs.length : NaN,
    revenue: income, directCosts: jobCosts, directSplit: split, grossContribution: income - jobCosts,
    operatingExpenses: overheads, operatingProfit: net, cashCollected: received
  };
}

/** Direct costs by category for a list of jobs. */
export function costSplit(jobs) {
  const c = {}; COST_KEYS.forEach(k => { c[k] = 0; });
  jobs.forEach(j => { COST_KEYS.forEach(k => { c[k] += Number((j.costs || {})[k]) || 0; }); });
  return c;
}

/** Running expenses by category. */
export function expenseSplit(exps) {
  const out = {};
  exps.forEach(e => { const k = e.category || 'Other'; out[k] = (out[k] || 0) + e.amount; });
  return out;
}

export const startupTotal = db => (db.startup || []).reduce((t, s) => t + s.amount, 0);

/** Money owed now, across all live invoices. */
export function receivables(db, today) {
  let total = 0, overdue = 0, count = 0, overdueCount = 0;
  liveInvoices(db).forEach(i => { const b = invBalance(i); if (b <= 0.009) return; total += b; count++; if (i.dueDate && i.dueDate < today) { overdue += b; overdueCount++; } });
  return { total: round2(total), overdue: round2(overdue), count, overdueCount };
}

/**
 * How a paid invoice's money was used (agreed rule):
 *   'full' = shared as normal; 'part' = linked business expenses come off the job profit first;
 *   'all'  = kept in the business, no transfer.
 * Links to expenses that are cancelled or deleted are ignored.
 */
export function fundsUse(inv, db) {
  const u = inv.useOfFunds || {}, mode = ['part', 'all'].includes(u.mode) ? u.mode : 'full';
  const live = {}; (db.expenses || []).forEach(e => { if (!e.void) live[e.id] = e; });
  const links = (u.links || []).filter(l => live[l.expenseId] && l.amount > 0);
  const linked = round2(links.reduce((t, l) => t + l.amount, 0)), profit = invJobProfit(inv);
  const used = mode === 'full' ? 0 : mode === 'all' ? Math.max(0, profit) : Math.min(linked, Math.max(0, profit));
  return { mode, links, linked, used: round2(used), left: round2(Math.max(0, profit - used)), profit };
}
/** One partner's transfer for a paid invoice after any business costs paid from it. */
export const transferDue = (inv, db, sharePct) => round2(fundsUse(inv, db).left * (Number(sharePct) || 0) / 100);
/** How much of an expense has been paid from invoices, and from which. */
export function expenseFunding(db, expenseId, exceptInvoiceId) {
  let total = 0; const from = [];
  liveInvoices(db).forEach(inv => { if (inv.id === exceptInvoiceId) return; ((inv.useOfFunds || {}).links || []).forEach(l => { if (l.expenseId === expenseId && l.amount > 0 && (inv.useOfFunds.mode === 'part' || inv.useOfFunds.mode === 'all')) { total += l.amount; from.push({ inv, amount: l.amount }); } }); });
  return { total: round2(total), from };
}
