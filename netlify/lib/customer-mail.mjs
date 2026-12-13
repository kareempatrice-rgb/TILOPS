// Branded emails to customers (Trans Island Logistics look: navy, gold, the round badge).
// Used for review requests after a job, and for the customer account link.
import * as Calc from './calc.mjs';

export const SITE = 'https://tranislandlogistics.com';
const NAVY = '#0d1b3e', GOLD = '#f5a623', INK = '#1d2433', MUTED = '#5d6b82', PAPER = '#f4f6fa';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const longDate = d => d ? +d.slice(8, 10) + ' ' + MONTHS[+d.slice(5, 7) - 1] : '';
const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const svgDay = () => new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
function addDays(iso, n) { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }

/** A complete branded HTML email. Plain tables and inline styles, so it looks right in Gmail, Outlook and Apple Mail. */
export function brandedEmail({ preheader, kicker, title, paragraphs, extra, button, secondary, signoff, business }) {
  const b = business || {};
  const p = (paragraphs || []).map(x => '<p style="margin:0 0 16px;font:16px/1.6 Helvetica,Arial,sans-serif;color:' + INK + '">' + x + '</p>').join('');
  const btn = button ? '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 22px"><tr><td style="background:' + GOLD + ';border-radius:8px">' +
    '<a href="' + esc(button.url) + '" style="display:inline-block;padding:14px 28px;font:bold 15px Helvetica,Arial,sans-serif;letter-spacing:1px;color:' + NAVY + ';text-decoration:none;text-transform:uppercase">' + esc(button.text) + '</a></td></tr></table>' : '';
  const sec = secondary ? '<p style="margin:0 0 16px;font:15px/1.6 Helvetica,Arial,sans-serif;color:' + MUTED + '">' + secondary + '</p>' : '';
  const contact = [b.phone ? 'Call ' + esc(b.phone) : '', b.whatsapp ? 'WhatsApp ' + esc(b.whatsapp) : '', '<a href="' + SITE + '" style="color:' + NAVY + '">tranislandlogistics.com</a>'].filter(Boolean).join(' &nbsp;·&nbsp; ');
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>' + esc(title) + '</title></head>' +
    '<body style="margin:0;padding:0;background:' + PAPER + '">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0">' + esc(preheader || '') + '</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + PAPER + '"><tr><td align="center" style="padding:24px 12px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #e3e7ef">' +
    // header
    '<tr><td align="center" style="background:' + NAVY + ';padding:30px 24px 24px">' +
    '<img src="' + SITE + '/img/logo.jpg" width="96" height="96" alt="Trans Island Logistics" style="display:block;width:96px;height:96px;border-radius:48px;border:3px solid ' + GOLD + '">' +
    '<div style="margin-top:14px;font:bold 22px Helvetica,Arial,sans-serif;letter-spacing:2px;color:#ffffff">TRANS ISLAND <span style="color:' + GOLD + '">LOGISTICS</span></div>' +
    '<div style="margin-top:8px;font:12px Helvetica,Arial,sans-serif;letter-spacing:3px;color:#9ba6b8">ST. VINCENT &amp; THE GRENADINES</div></td></tr>' +
    '<tr><td style="height:5px;background:' + GOLD + ';line-height:5px;font-size:0">&nbsp;</td></tr>' +
    // body
    '<tr><td style="padding:34px 36px 12px">' +
    (kicker ? '<p style="margin:0 0 10px;font:bold 12px Helvetica,Arial,sans-serif;letter-spacing:3px;color:#b77a0f;text-transform:uppercase">' + esc(kicker) + '</p>' : '') +
    '<h1 style="margin:0 0 20px;font:bold 30px/1.2 Georgia,\'Times New Roman\',serif;color:' + NAVY + '">' + esc(title) + '</h1>' +
    p + (extra || '') + btn + sec +
    (signoff ? '<p style="margin:8px 0 0;font:16px/1.6 Helvetica,Arial,sans-serif;color:' + INK + '">' + signoff + '</p>' : '') +
    '</td></tr>' +
    // footer
    '<tr><td style="padding:22px 36px 30px"><div style="border-top:1px solid #e3e7ef;padding-top:18px;font:13px/1.7 Helvetica,Arial,sans-serif;color:' + MUTED + '">' + contact +
    '<br>Building materials out to the Grenadines, waste back to the mainland.</div></td></tr>' +
    '</table></td></tr></table></body></html>';
}

/** Google's review links hide the business's Place ID behind redirects; follow them once to find it. */
export async function placeIdFor(url) {
  let u = String(url || '');
  for (let i = 0; i < 4 && u; i++) {
    const m = u.match(/[?&]placeid=([A-Za-z0-9_-]{10,80})/i); if (m) return m[1];
    try { const r = await fetch(u, { redirect: 'manual' }); u = r.headers.get('location') || ''; } catch (e) { return ''; }
  }
  return '';
}
/** Opens the business in the Google Maps app when it is installed (Google's own Maps links do that), otherwise Google Maps in the browser. */
export function mapsReviewUrl(placeId) {
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('Trans Island Logistics SVG') + '&query_place_id=' + encodeURIComponent(placeId);
}
export function reviewSettings(s) {
  const r = (s && s.reviews) || {};
  return { on: !!r.on, url: r.url || '', delay: Number.isFinite(+r.delay) ? Math.max(0, Math.min(7, +r.delay)) : 1 };
}

/** The review request for one customer and one job. */
export function reviewEmail(db, client, job, placeId) {
  const s = db.settings, r = reviewSettings(s), first = String(client.name || '').split(' ')[0] || 'there';
  const where = job && job.route ? ' (' + job.route.replace(/\s*→\s*/, ' to ') + ')' : '';
  const what = job && job.load && job.load !== 'Other' && !/,/.test(job.load) ? job.load.toLowerCase() : 'delivery';
  const when = job && job.date ? ' on ' + longDate(job.date) : '';
  const html = brandedEmail({
    business: s,
    preheader: 'Thank you for choosing Trans Island Logistics. Could you spare a minute to tell others how we did?',
    kicker: 'Thank you',
    title: 'How did we do, ' + first + '?',
    paragraphs: [
      'Thank you for trusting us with your ' + esc(what) + esc(where) + esc(when) + '. We hope everything arrived safely and on time.',
      'We are a locally owned business, and reviews from customers like you are how people across St. Vincent and the Grenadines find us. If you have a minute, we would be grateful if you shared your experience on Google.'
    ],
    button: { text: 'Leave a Google review', url: placeId ? mapsReviewUrl(placeId) : (r.url || SITE) },
    secondary: (placeId && r.url ? 'The button opens us in Google Maps, where you tap <b>Write a review</b>. No Google Maps app? <a href="' + esc(r.url) + '" style="color:' + NAVY + ';font-weight:bold">Write your review here instead</a>.<br><br>' : '') + 'Something not right? Reply to this email and we will put it right. Need another trip? <a href="' + SITE + '/book?from=email" style="color:' + NAVY + ';font-weight:bold">Book online in two minutes</a>.',
    signoff: 'With thanks,<br><b>The Trans Island Logistics team</b>'
  });
  const text = 'How did we do, ' + first + '?\n\nThank you for trusting us with your ' + what + where + when + '. We hope everything arrived safely and on time.\n\n' +
    'We are a local business, and reviews are how people across St. Vincent and the Grenadines find us. If you have a minute, please share your experience on Google:\n' + (placeId ? mapsReviewUrl(placeId) + '\n(or ' + r.url + ')' : (r.url || SITE)) + '\n\n' +
    'Something not right? Just reply to this email. Need another trip? ' + SITE + '/book?from=email\n\nWith thanks,\nThe Trans Island Logistics team\n' + (s.phone || '');
  return { subject: 'Thank you for choosing Trans Island Logistics', html, text };
}

/**
 * Who should get a review request today: customers with an email address whose job finished `delay` days ago
 * (a three-day catch-up window in case a run is missed) and not asked in the last 120 days. Late payers are asked too.
 */
export function pickReviewAsks(db, today) {
  const r = reviewSettings(db.settings); if (!r.on || !r.url) return [];
  const t = today || svgDay(), latest = addDays(t, -r.delay), earliest = addDays(latest, -3);
  const asked = {}; (db.reviewAsks || []).forEach(a => { if (a.at >= addDays(t, -120)) asked[a.clientId] = true; });
  const out = [], seen = {};
  Calc.liveInvoices(db).forEach(inv => {
    const c = db.clients.find(x => x.id === inv.clientId);
    if (!c || seen[c.id] || asked[c.id] || c.noCustomerEmails || c.emailBounce || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(c.email || '').trim())) return;
    const job = (inv.lines || []).filter(l => l.date >= earliest && l.date <= latest).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    if (!job) return;
    seen[c.id] = true; out.push({ client: c, inv, job });
  });
  return out;
}


// ---------------- monthly statements ----------------
/** People get their first name; companies (Bequia Builders, JCK Investments Ltd) keep the full name. */
export function greetName(client) {
  const nm = String((client && client.name) || '').trim();
  if (!nm) return 'there';
  return /\b(ltd|limited|inc|co|company|builders?|construction|contractors?|investments?|enterprises?|holdings|group|services|supplies|hardware|trading|ministry|government|hotel|resort|villa|estate|association|church|school)\b/i.test(nm) || nm.split(/\s+/).length > 3 ? nm : nm.split(/\s+/)[0];
}
const f2 = n => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
export const fullDate = d => d ? longDate(d) + ' ' + d.slice(0, 4) : '';
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || '').trim());

export function statementSettings(s) { const r = (s && s.statements) || {}; return { on: r.on !== false, day: 1 }; }

/** Everything a customer owes today: each open invoice, what is overdue, and how old the debt is. */
export function statementData(db, client, today) {
  const t = today || svgDay();
  const open = Calc.liveInvoices(db).filter(i => i.clientId === client.id && Calc.invBalance(i) > 0.009)
    .sort((a, b) => (a.issueDate < b.issueDate ? -1 : a.issueDate > b.issueDate ? 1 : a.no - b.no))
    .map(i => { const late = i.dueDate && i.dueDate < t ? daysBetween(i.dueDate, t) : 0;
      return { id: i.id, no: i.no, ref: '#' + String(i.no).padStart(3, '0'), date: i.issueDate, due: i.dueDate || '', total: Calc.invTotal(i), paid: Calc.invPaid(i), balance: Calc.invBalance(i), late,
        jobs: Array.from(new Set((i.lines || []).map(l => l.route ? l.route.replace(/\s*→\s*/, ' to ') : (l.title || '')).filter(Boolean))).slice(0, 2).join('; ') }; });
  const sum = f => Math.round(open.reduce((a, r) => a + f(r), 0) * 100) / 100;
  const aging = [['Not yet due', r => !r.late], ['1 to 30 days late', r => r.late >= 1 && r.late <= 30], ['31 to 60 days late', r => r.late > 30 && r.late <= 60], ['61 to 90 days late', r => r.late > 60 && r.late <= 90], ['Over 90 days late', r => r.late > 90]]
    .map(([label, f]) => ({ label, amount: sum(r => f(r) ? r.balance : 0) }));
  const lastPay = Calc.liveInvoices(db).filter(i => i.clientId === client.id).reduce((a, i) => (i.payments || []).reduce((b, p) => (!b || p.date > b.date ? p : b), a), null);
  return { today: t, open, balance: sum(r => r.balance), overdue: sum(r => r.late ? r.balance : 0), overdueCount: open.filter(r => r.late).length, aging, lastPayment: lastPay ? { date: lastPay.date, amount: lastPay.amount } : null };
}

/** Customers who get a statement: an open balance, a valid email address, and automatic emails not turned off for them. */
export function pickStatements(db, today) {
  return (db.clients || []).filter(c => !c.merged && !c.noCustomerEmails && !c.emailBounce && validEmail(c.email))
    .map(c => ({ client: c, data: statementData(db, c, today) })).filter(x => x.data.balance > 0.009)
    .sort((a, b) => b.data.balance - a.data.balance);
}

/** The branded statement email. `accountUrl` is the customer's private account page. */
export function statementEmail(db, client, data, accountUrl) {
  const s = db.settings, t = data.today, first = greetName(client);
  const red = '#c0392b', cell = 'padding:10px 8px;border-bottom:1px solid #e3e7ef;font:14px/1.4 Helvetica,Arial,sans-serif;color:' + INK;
  const summary = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 22px;border-collapse:separate"><tr>' +
    '<td width="50%" style="background:' + PAPER + ';border-left:4px solid ' + GOLD + ';padding:14px 16px"><div style="font:bold 11px Helvetica,Arial,sans-serif;letter-spacing:2px;color:' + MUTED + ';text-transform:uppercase">Balance owed</div>' +
    '<div style="font:bold 26px Helvetica,Arial,sans-serif;color:' + NAVY + ';margin-top:4px">EC$' + f2(data.balance) + '</div></td><td width="12"></td>' +
    '<td width="50%" style="background:' + (data.overdue ? '#fdecea' : PAPER) + ';border-left:4px solid ' + (data.overdue ? red : '#3fae54') + ';padding:14px 16px"><div style="font:bold 11px Helvetica,Arial,sans-serif;letter-spacing:2px;color:' + MUTED + ';text-transform:uppercase">Overdue</div>' +
    '<div style="font:bold 26px Helvetica,Arial,sans-serif;color:' + (data.overdue ? red : '#2e7d32') + ';margin-top:4px">EC$' + f2(data.overdue) + '</div></td></tr></table>';
  const table = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;border-collapse:collapse">' +
    '<tr>' + ['Invoice', 'Issued', 'Due', 'Balance'].map((h, k) => '<td style="padding:8px;background:' + NAVY + ';font:bold 12px Helvetica,Arial,sans-serif;letter-spacing:1px;color:#fff;text-transform:uppercase' + (k === 3 ? ';text-align:right' : '') + '">' + h + '</td>').join('') + '</tr>' +
    data.open.map(r => '<tr><td style="' + cell + ';width:34%"><b>' + esc(r.ref) + '</b>' + (r.jobs ? '<div style="font-size:12px;color:' + MUTED + '">' + esc(r.jobs) + '</div>' : '') + '</td>' +
      '<td style="' + cell + ';white-space:nowrap">' + esc(longDate(r.date)) + '</td>' +
      '<td style="' + cell + ';white-space:nowrap' + (r.late ? ';color:' + red + ';font-weight:bold' : '') + '">' + esc(longDate(r.due)) + (r.late ? '<div style="font-size:12px">' + r.late + (r.late === 1 ? ' day' : ' days') + ' late</div>' : '') + '</td>' +
      '<td style="' + cell + ';text-align:right;white-space:nowrap;font-weight:bold">EC$' + f2(r.balance) + '</td></tr>').join('') +
    '<tr><td colspan="3" style="padding:12px 8px;font:bold 14px Helvetica,Arial,sans-serif;color:' + NAVY + '">Total owed</td><td style="padding:12px 8px;text-align:right;font:bold 16px Helvetica,Arial,sans-serif;color:' + NAVY + '">EC$' + f2(data.balance) + '</td></tr></table>';
  const bank = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px"><tr><td style="background:' + PAPER + ';padding:16px 18px;border-radius:6px">' +
    '<div style="font:bold 11px Helvetica,Arial,sans-serif;letter-spacing:2px;color:#b77a0f;text-transform:uppercase;margin-bottom:8px">How to pay</div>' +
    '<div style="font:14px/1.7 Helvetica,Arial,sans-serif;color:' + INK + '">Bank: <b>' + esc(s.bankName) + '</b><br>Account name: <b>' + esc(s.accountName) + '</b><br>Account number: <b>' + esc(s.accountNumber) + '</b><br>' +
    '<span style="color:' + MUTED + '">Please use the invoice number as your payment reference. Cheques are also welcome.</span></div></td></tr></table>';
  const intro = data.overdue
    ? 'Here is your statement with Trans Island Logistics as at ' + esc(fullDate(t)) + '. ' + (data.overdueCount === 1 ? 'One invoice is now past its due date' : 'You have ' + data.overdueCount + ' invoices past their due date') + ', and we would be grateful if you could arrange payment when you can.'
    : 'Here is your statement with Trans Island Logistics as at ' + esc(fullDate(t)) + '. Nothing is overdue, so this is simply to keep you up to date with what is open on your account.';
  const html = brandedEmail({
    business: s,
    preheader: 'Balance EC$' + f2(data.balance) + (data.overdue ? ', of which EC$' + f2(data.overdue) + ' is overdue' : '') + '. Your statement as at ' + fullDate(t) + '.',
    kicker: 'Statement · ' + fullDate(t),
    title: 'Your account, ' + first,
    paragraphs: [intro],
    extra: summary + table + bank,
    button: accountUrl ? { text: 'View your account', url: accountUrl } : null,
    secondary: (accountUrl ? 'Your private account page shows every invoice, lets you download copies, and tracks upcoming deliveries. ' : '') + 'A PDF copy of this statement is attached for your records. Already paid? Thank you, and please ignore this; payments can take a few days to show. If anything looks wrong, just reply to this email.',
    signoff: 'With thanks,<br><b>The Trans Island Logistics team</b>'
  });
  const text = 'Your account, ' + first + '\nStatement as at ' + fullDate(t) + '\n\n' + intro.replace(/<[^>]+>/g, '') + '\n\nBalance owed: EC$' + f2(data.balance) + '\nOverdue: EC$' + f2(data.overdue) + '\n\n' +
    data.open.map(r => r.ref + '  issued ' + longDate(r.date) + ', due ' + longDate(r.due) + (r.late ? ' (' + r.late + ' days late)' : '') + '  EC$' + f2(r.balance)).join('\n') +
    '\n\nHow to pay\nBank: ' + s.bankName + '\nAccount name: ' + s.accountName + '\nAccount number: ' + s.accountNumber + '\nPlease use the invoice number as your payment reference.\n\n' +
    (accountUrl ? 'View your account: ' + accountUrl + '\n\n' : '') + 'Already paid? Thank you, and please ignore this. If anything looks wrong, just reply to this email.\n\nThe Trans Island Logistics team\n' + (s.phone || '');
  return { subject: 'Your statement from Trans Island Logistics, ' + fullDate(t) + (data.overdue ? ' (EC$' + f2(data.overdue) + ' overdue)' : ''), html, text };
}


// ---------------- payment receipts ----------------
/** The branded "payment received" email, sent automatically when an invoice is recorded as paid. */
export function receiptEmail(db, client, inv, pay, accountUrl, today) {
  const s = db.settings, first = greetName(client), ref = '#' + String(inv.no).padStart(3, '0');
  const others = Calc.liveInvoices(db).filter(i => i.clientId === client.id && i.id !== inv.id && Calc.invBalance(i) > 0.009);
  const owe = Math.round(others.reduce((a, i) => a + Calc.invBalance(i), 0) * 100) / 100;
  const late = others.filter(i => i.dueDate && i.dueDate < (today || svgDay()));
  const jobs = Array.from(new Set((inv.lines || []).map(l => l.route ? l.route.replace(/\s*→\s*/, ' to ') : (l.title || '')).filter(Boolean))).slice(0, 3).join('; ');
  const row = (k, v, strong) => '<tr><td style="padding:9px 0;border-bottom:1px solid #e3e7ef;font:14px Helvetica,Arial,sans-serif;color:' + MUTED + '">' + k + '</td><td style="padding:9px 0;border-bottom:1px solid #e3e7ef;text-align:right;font:' + (strong ? 'bold 15px' : '14px') + ' Helvetica,Arial,sans-serif;color:' + INK + '">' + v + '</td></tr>';
  const box = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 22px"><tr><td style="background:#eaf7ec;border-left:4px solid #3fae54;padding:16px 18px">' +
    '<div style="font:bold 11px Helvetica,Arial,sans-serif;letter-spacing:2px;color:#2e7d32;text-transform:uppercase">Payment received</div>' +
    '<div style="font:bold 30px Helvetica,Arial,sans-serif;color:' + NAVY + ';margin-top:4px">EC$' + f2(pay.amount) + '</div>' +
    '<div style="font:14px Helvetica,Arial,sans-serif;color:#2e7d32;margin-top:2px">Invoice ' + esc(ref) + ' is paid in full</div></td></tr></table>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;border-collapse:collapse">' +
    row('Invoice', esc(ref), true) + (jobs ? row('For', esc(jobs)) : '') + row('Invoice date', esc(fullDate(inv.issueDate))) + row('Paid on', esc(fullDate(pay.date))) +
    row('Payment method', esc(pay.method || 'Payment')) + (pay.note ? row('Reference', esc(pay.note)) : '') + row('Balance on this invoice', 'EC$0.00', true) + '</table>';
  const acct = owe > 0.009
    ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px"><tr><td style="background:' + PAPER + ';padding:14px 16px;border-radius:6px;font:14px/1.6 Helvetica,Arial,sans-serif;color:' + INK + '">' +
      'You have ' + (others.length === 1 ? 'one other invoice' : others.length + ' other invoices') + ' open, totalling <b>EC$' + f2(owe) + '</b>' + (!late.length ? '' : late.length === others.length ? (others.length === 1 ? ', which is past the due date' : ', all past the due date') : ', of which ' + (late.length === 1 ? 'one is' : late.length + ' are') + ' past the due date') + '. Your account page shows the details.</td></tr></table>'
    : '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px"><tr><td style="background:' + PAPER + ';padding:14px 16px;border-radius:6px;font:14px/1.6 Helvetica,Arial,sans-serif;color:' + INK + '"><b>Your account is fully up to date.</b> Nothing is owed.</td></tr></table>';
  const intro = 'Thank you for your payment of EC$' + f2(pay.amount) + ' for invoice ' + esc(ref) + ', received on ' + esc(fullDate(pay.date)) + '. It has been recorded against your account and a receipt is attached for your records.';
  const html = brandedEmail({
    business: s,
    preheader: 'We have received EC$' + f2(pay.amount) + ' for invoice ' + ref + '. Thank you.',
    kicker: 'Receipt · Invoice ' + ref,
    title: 'Thank you, ' + first,
    paragraphs: [intro],
    extra: box + acct,
    button: accountUrl ? { text: 'View your account', url: accountUrl } : null,
    secondary: 'We appreciate your business and look forward to the next job. If anything here looks wrong, just reply to this email.',
    signoff: 'With thanks,<br><b>The Trans Island Logistics team</b>'
  });
  const text = 'Thank you, ' + first + '\n\n' + intro + '\n\nInvoice ' + ref + (jobs ? ' (' + jobs + ')' : '') + '\nAmount received: EC$' + f2(pay.amount) + '\nPaid on: ' + fullDate(pay.date) + '\nMethod: ' + (pay.method || '') +
    '\nBalance on this invoice: EC$0.00\n\n' + (owe > 0.009 ? 'Other open invoices: EC$' + f2(owe) + '\n\n' : 'Your account is fully up to date.\n\n') + (accountUrl ? 'View your account: ' + accountUrl + '\n\n' : '') + 'The Trans Island Logistics team\n' + (s.phone || '');
  return { subject: 'Payment received for invoice ' + ref + ', thank you', html, text };
}
