// Autopilot: the morning brief, collections reminders and reading receipt photos.
// Used by the hourly scheduled job (functions/cos-autopilot.mjs) and by the app (functions/api.mjs).
import * as Calc from './calc.mjs';
import { inboxAdd, apMode, collectMessage, liveInbox } from './core.mjs';

const env = n => { try { const v = globalThis.Netlify && globalThis.Netlify.env && globalThis.Netlify.env.get(n); if (v) return String(v).trim(); } catch (e) {} return process.env[n] ? String(process.env[n]).trim() : ''; };
export const svgToday = () => new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
export const svgHour = () => new Date(Date.now() - 4 * 3600000).getUTCHours();
const money = n => 'EC$' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const nice = d => d ? +d.slice(8, 10) + ' ' + M[+d.slice(5, 7) - 1] : '';
const invNo = i => '#' + String(i.no).padStart(3, '0');
const cname = (db, id) => (db.clients.find(c => c.id === id) || {}).name || 'customer';
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** One call to Claude; returns the text, or throws. */
export async function askClaude({ system, content, maxTokens }) {
  const key = env('ANTHROPIC_API_KEY'); if (!key) throw new Error('NO_KEY');
  const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: env('ANTHROPIC_MODEL') || 'claude-sonnet-5-5', max_tokens: maxTokens || 700, system, messages: [{ role: 'user', content }] }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Anthropic ' + r.status + ' ' + JSON.stringify(j.error || ''));
  return (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
}

/** The facts behind the morning brief. */
export function briefFacts(db, t) {
  const live = Calc.liveInvoices(db), open = live.filter(i => Calc.invBalance(i) > 0.009), od = open.filter(i => i.dueDate && i.dueDate < t).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const in14 = new Date(Date.parse(t) + 14 * 864e5).toISOString().slice(0, 10), yest = new Date(Date.parse(t) - 864e5).toISOString().slice(0, 10);
  const f = Calc.facts(db), mStart = t.slice(0, 8) + '01', sm = Calc.summarise(f, mStart, t);
  return {
    today: t, owed: money(open.reduce((a, i) => a + Calc.invBalance(i), 0)), overdue_total: money(od.reduce((a, i) => a + Calc.invBalance(i), 0)), overdue_count: od.length,
    oldest_overdue: od[0] ? invNo(od[0]) + ' ' + cname(db, od[0].clientId) + ', ' + days(od[0].dueDate, t) + ' days late, ' + money(Calc.invBalance(od[0])) : null,
    jobs_today: (db.bookings || []).filter(b => b.date === t && b.status !== 'Cancelled').map(b => (b.route || '') + ' for ' + (b.client || '') + (b.status === 'Tentative' ? ' (tentative)' : '')),
    jobs_done_yesterday_not_invoiced: (db.bookings || []).filter(b => b.status === 'Done' && b.date <= yest).length,
    paid_yesterday: live.filter(i => (i.payments || []).some(p => p.date === yest)).map(i => invNo(i) + ' ' + cname(db, i.clientId) + ' ' + money(Calc.invTotal(i))),
    renewals_due_14_days: (db.reminders || []).filter(r => r.due && r.due <= in14 && !r.archived).map(r => r.type + ' for ' + r.truck + ' due ' + nice(r.due) + (r.due < t ? ' (overdue)' : '')),
    trucks_off_road: (db.incidents || []).filter(i => i.offFrom && i.offFrom <= t && (!i.offTo || i.offTo >= t) && i.status !== 'Resolved').map(i => i.truck + ': ' + i.description),
    month_to_date: { revenue: money(sm.revenue), operating_profit: money(sm.operatingProfit), trips: sm.trips },
    inbox_waiting: liveInbox(db).length
  };
}
function templateBrief(F) {
  const lines = [];
  lines.push(F.overdue_count ? '<b>' + F.overdue_total + '</b> overdue on ' + F.overdue_count + (F.overdue_count === 1 ? ' invoice' : ' invoices') + (F.oldest_overdue ? '; oldest ' + F.oldest_overdue + '.' : '.') : 'Nothing is overdue.');
  lines.push(F.jobs_today.length ? '<b>' + F.jobs_today.length + (F.jobs_today.length === 1 ? ' job' : ' jobs') + '</b> today: ' + F.jobs_today.join(', ') + '.' : 'No jobs booked for today.');
  if (F.paid_yesterday.length) lines.push('Paid yesterday: ' + F.paid_yesterday.join(', ') + '.');
  lines.push(F.renewals_due_14_days.length ? F.renewals_due_14_days.join('; ') + '.' : 'No truck renewals due in the next two weeks.');
  if (F.trucks_off_road.length) lines.push('Off the road: ' + F.trucks_off_road.join('; ') + '.');
  return { headline: F.overdue_count ? 'Collections need attention today' : F.jobs_today.length ? 'A working day ahead' : 'A quiet day', lines };
}
const escHtml = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** Write today's brief: by Claude when the key is set, otherwise from the same facts. */
export async function makeBrief(db) {
  const t = svgToday(), F = briefFacts(db, t);
  let b = null;
  try {
    const txt = await askClaude({ maxTokens: 500, system: 'You are the Chief of Staff for ' + db.settings.businessName + ', a two-truck haulage business in St Vincent. Write the partners\' morning brief from the facts given. Reply ONLY with JSON: {"headline": "6 words or fewer", "lines": ["3 to 5 short points, most important first; plain English; amounts in EC$; you may wrap key figures in **double asterisks**"]}.' + (db.settings.cosRules ? ' House rules: ' + db.settings.cosRules : ''),
      content: JSON.stringify(F) });
    const j = JSON.parse(txt.replace(/^[^{]*/, '').replace(/[^}]*$/, ''));
    if (j && j.headline && Array.isArray(j.lines)) b = { headline: String(j.headline).slice(0, 80), lines: j.lines.slice(0, 6).map(l => escHtml(String(l).slice(0, 300)).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')), by: 'ai' };
  } catch (e) { if (e.message !== 'NO_KEY') console.error('brief', e.message); }
  if (!b) b = Object.assign(templateBrief(F), { by: 'template' });
  return Object.assign({ date: t, at: new Date().toISOString() }, b);
}

/** Collections: draft reminders at 7, 14 and 30 days overdue (once per stage). Returns the new items. */
export function draftCollections(db) {
  const t = svgToday(), out = [], s = db.settings;
  Calc.liveInvoices(db).filter(i => Calc.invBalance(i) > 0.009 && i.dueDate && i.dueDate < t).forEach(inv => {
    const late = days(inv.dueDate, t), stage = late >= 30 ? 3 : late >= 14 ? 2 : late >= 7 ? 1 : 0;
    if (!stage) return;
    const c = db.clients.find(x => x.id === inv.clientId) || {}, bal = money(Calc.invBalance(inv)), ref = invNo(inv);
    const msg = collectMessage(db, inv, stage, late);
    const it = inboxAdd(db, { kind: 'collect', key: 'col:' + inv.id + ':' + stage, invoiceId: inv.id, stage, email: c.email || '', phone: c.whatsapp || c.phone || '', message: msg,
      title: 'Reminder for ' + (c.name || 'customer'), sub: ref + ' · ' + bal + ' · ' + late + ' days late · ' + ['first', 'second', 'final'][stage - 1] + ' reminder' });
    if (it) out.push(it);
  });
  return out;
}

/** Read a receipt photo with Claude. Returns the fields it found (empty when it cannot read it). */
export async function readReceipt(base64, mediaType) {
  try {
    const txt = await askClaude({ maxTokens: 400, system: 'You read receipts for a trucking business in St Vincent (currency EC$). Reply ONLY with JSON: {"type": "fuel" or "expense", "supplier": string, "date": "YYYY-MM-DD" or null, "amount": number or null, "litres": number or null, "category": one of "Fuel","Maintenance","Repairs","Tyres","Insurance","Licensing","Port Fees","Other", "description": short string}. Use null for anything you cannot read.',
      content: [{ type: 'image', source: { type: 'base64', media_type: mediaType || 'image/jpeg', data: base64 } }, { type: 'text', text: 'Read this receipt.' }] });
    return JSON.parse(txt.replace(/^[^{]*/, '').replace(/[^}]*$/, ''));
  } catch (e) { if (e.message !== 'NO_KEY') console.error('receipt', e.message); return { unread: e.message === 'NO_KEY' ? 'nokey' : 'error' }; }
}
