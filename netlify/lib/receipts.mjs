// Automatic payment receipts: when an invoice is recorded as paid, the customer is emailed a branded
// "payment received" message with a receipt PDF, from the business email. Payments wait in db.receiptQueue
// (added by addPayment) and are sent straight after the save. The hourly Chief of Staff run sends any
// that could not go at the time, so none are lost.
import { sendMail, businessMailConfigured } from './mail.mjs';
import { receiptEmail } from './customer-mail.mjs';
import { buildReceiptPdf } from './statementpdf.mjs';
import { ensurePortalKey, accountUrl } from './statements.mjs';
import { logoDataUrl } from './reports.mjs';

const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || '').trim());
const MAX_TRIES = 4;

/** Who a queued receipt is for, or why it will not be sent. */
function resolve(db, q) {
  const inv = (db.invoices || []).find(i => i.id === q.invoiceId), p = inv && (inv.payments || []).find(x => x.id === q.paymentId);
  if (!inv || !p || inv.void) return { skip: 'payment removed' };
  const c = (db.clients || []).find(x => x.id === inv.clientId);
  if (!c) return { skip: 'customer missing' };
  if (c.noCustomerEmails) return { skip: 'automatic emails off', c, inv, p };
  if (!validEmail(c.email)) return { skip: 'no email address', c, inv, p };
  if (c.emailBounce) return { skip: 'email address bounced', c, inv, p };
  return { c, inv, p };
}

/** Sends every queued receipt. `readDb` and `mutate` are the caller's own store helpers. */
export async function flushReceipts({ readDb, mutate }) {
  if (!businessMailConfigured()) return { sent: 0, waiting: true };
  const { db } = await readDb();
  const queue = db.receiptQueue || [];
  if (!queue.length) return { sent: 0 };
  const logo = await logoDataUrl().catch(() => null);
  const done = [], failed = [];
  const needKey = queue.map(q => resolve(db, q)).filter(r => r.c && !r.skip && !r.c.portalKey).map(r => r.c.id);
  let cur = db;
  if (needKey.length) ({ db: cur } = await mutate(d => needKey.forEach(id => { const c = d.clients.find(x => x.id === id); if (c) ensurePortalKey(c); })));
  for (const q of queue) {
    const r = resolve(cur, q);
    if (r.skip) { done.push({ q, log: r.c ? { clientId: r.c.id, name: r.c.name, invoiceNo: r.inv.no, amount: r.p.amount, status: 'skipped', reason: r.skip } : null }); continue; }
    try {
      const m = receiptEmail(cur, r.c, r.inv, r.p, accountUrl(r.c));
      const pdf = buildReceiptPdf(cur, r.c, r.inv, r.p, logo);
      const res = await sendMail({ to: String(r.c.email).trim(), customer: true, businessOnly: true, fromName: 'Trans Island Logistics', replyTo: cur.settings.email || undefined,
        subject: m.subject, html: m.html, text: m.text, attachments: [{ filename: 'Receipt ' + String(r.inv.no).padStart(3, '0') + '.pdf', content: pdf, contentType: 'application/pdf' }] });
      done.push({ q, log: { clientId: r.c.id, name: r.c.name, email: r.c.email, invoiceNo: r.inv.no, amount: r.p.amount, status: 'sent', mailId: (res && res.id) || '' } });
    } catch (e) { console.error('receipt', r.c.name, e.message); failed.push({ q, error: e.message, c: r.c, inv: r.inv, p: r.p }); }
  }
  const now = new Date().toISOString();
  await mutate(d => {
    const gone = new Set(done.map(x => x.q.paymentId));
    const tried = {}; failed.forEach(f => { tried[f.q.paymentId] = f; });
    d.receiptQueue = (d.receiptQueue || []).filter(q => !gone.has(q.paymentId)).map(q => tried[q.paymentId] ? Object.assign({}, q, { tries: (q.tries || 0) + 1, lastError: tried[q.paymentId].error }) : q);
    // give up after a few tries and say so in the log, so a broken address does not retry forever
    const dead = d.receiptQueue.filter(q => q.tries >= MAX_TRIES);
    d.receiptQueue = d.receiptQueue.filter(q => q.tries < MAX_TRIES);
    const logs = done.map(x => x.log).filter(Boolean).concat(dead.map(q => { const f = tried[q.paymentId] || {}; return f.c ? { clientId: f.c.id, name: f.c.name, invoiceNo: f.inv.no, amount: f.p.amount, status: 'failed', reason: q.lastError } : null; }).filter(Boolean));
    d.receiptLog = (d.receiptLog || []).concat(logs.map(l => Object.assign({ at: now }, l))).slice(-400);
    done.forEach(x => { if (x.log && x.log.status === 'sent') { const inv = d.invoices.find(i => i.id === x.q.invoiceId), p = inv && inv.payments.find(y => y.id === x.q.paymentId); if (p) p.receiptSent = now; } });
  });
  return { sent: done.filter(x => x.log && x.log.status === 'sent').length, failed: failed.length };
}
