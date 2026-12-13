// Customer statement PDF in the same style as the invoices: header band, customer, summary, open invoices,
// how old the debt is, and payment instructions. Attached to the monthly statement email.
import { jsPDF } from 'jspdf';
import { fullDate } from './customer-mail.mjs';
import * as Calc from './calc.mjs';

const f2 = n => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = d => d ? +d.slice(8, 10) + ' ' + MON[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4) : '';

export function buildStatementPdf(db, client, data, logo) {
  const s = db.settings, doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = 595.28, H = 841.89, M = 48;
  const NAVY = [1, 18, 59], GOLD = [245, 166, 35], INK = [27, 35, 51], MUTED = [107, 117, 136], RULE = [221, 226, 234], RED = [192, 57, 43], PAPER = [244, 246, 250];
  const clean = t => String(t == null ? '' : t).replace(/→/g, 'to').replace(/[–—]/g, '-').replace(/·/g, '|').replace(/[^\x00-\xFF]/g, '');
  const fill = k => doc.setFillColor(k[0], k[1], k[2]), color = k => doc.setTextColor(k[0], k[1], k[2]);
  const T = (t, x, y, o) => doc.text(clean(t), x, y, o);

  fill(NAVY); doc.rect(0, 0, W, 150, 'F'); fill(GOLD); doc.rect(0, 150, W, 4, 'F');
  if (logo && s.docShowLogo !== false) { try { doc.addImage(logo, 'PNG', M - 8, 14, 122, 122); } catch (e) {} }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(30); doc.setTextColor(255, 255, 255); T('STATEMENT', W - M, 66, { align: 'right' });
  doc.setFontSize(12); color(GOLD); T('As at ' + fullDate(data.today), W - M, 88, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(201, 210, 227);
  T(data.open.length + (data.open.length === 1 ? ' open invoice' : ' open invoices'), W - M, 108, { align: 'right' });

  let y = 196;
  const block = (x, label, name, lines) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(8); color(MUTED); T(label, x, y);
    doc.setFontSize(12.5); color(INK); T(name, x, y + 20); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); let yy = y + 38;
    lines.forEach(l => { T(l, x, yy); yy += 14; }); return yy; };
  const y1 = block(M, 'FROM', s.businessName, [s.phone, s.email].concat(String(s.address || '').split('\n')).filter(Boolean));
  const y2 = block(W / 2 + 10, 'ACCOUNT', client.name, [client.phone, client.email].concat(String(client.address || '').split('\n')).filter(Boolean));
  y = Math.max(y1, y2) + 18;

  // summary tiles
  const tw = (W - 2 * M - 12) / 2;
  [['BALANCE OWED', data.balance, NAVY, GOLD], ['OVERDUE', data.overdue, data.overdue ? RED : [46, 125, 50], data.overdue ? RED : [63, 174, 84]]].forEach((t, k) => {
    const x = M + k * (tw + 12); fill(PAPER); doc.rect(x, y, tw, 58, 'F'); fill(t[3]); doc.rect(x, y, 4, 58, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); color(MUTED); T(t[0], x + 16, y + 20, { charSpace: 0.8 });
    doc.setFontSize(19); color(t[2]); T('EC$' + f2(t[1]), x + 16, y + 45); });
  y += 82;

  // open invoices
  const cols = [M + 12, M + 150, M + 245, M + 335, W - M - 12];
  const head = () => { fill(NAVY); doc.rect(M, y, W - 2 * M, 26, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(255, 255, 255);
    T('Invoice', cols[0], y + 17); T('Issued', cols[1], y + 17); T('Due', cols[2], y + 17); T('Status', cols[3], y + 17); T('Balance (XCD)', cols[4], y + 17, { align: 'right' }); y += 26; };
  head();
  data.open.forEach(r => {
    const jobs = r.jobs ? doc.splitTextToSize(clean(r.jobs), 130) : [], h = 26 + Math.min(jobs.length, 2) * 11;
    if (y + h > H - 90) { doc.addPage(); y = 60; head(); }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); color(INK); T(r.ref, cols[0], y + 18);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); T(short(r.date), cols[1], y + 18); T(short(r.due), cols[2], y + 18);
    if (r.late) { color(RED); doc.setFont('helvetica', 'bold'); T(r.late + (r.late === 1 ? ' day late' : ' days late'), cols[3], y + 18); } else { color([46, 125, 50]); T(r.paid > 0 ? 'Part paid' : 'Not yet due', cols[3], y + 18); }
    doc.setFont('helvetica', 'bold'); color(INK); T('$' + f2(r.balance), cols[4], y + 18, { align: 'right' });
    if (jobs.length) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8); color(MUTED); jobs.slice(0, 2).forEach((j, k) => doc.text(j, cols[0], y + 30 + k * 11)); }
    y += h; doc.setDrawColor(RULE[0], RULE[1], RULE[2]); doc.setLineWidth(0.8); doc.line(M, y, W - M, y);
  });
  y += 8; if (y > H - 110) { doc.addPage(); y = 60; }
  fill(PAPER); doc.rect(W - M - 230, y, 230, 30, 'F'); fill(GOLD); doc.rect(W - M - 230, y, 3, 30, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); color(NAVY); T('Total owed', W - M - 216, y + 20); T('EC$' + f2(data.balance), W - M - 12, y + 20, { align: 'right' }); y += 54;

  // ageing
  if (y > H - 160) { doc.addPage(); y = 60; }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); color(MUTED); T('HOW OLD THE BALANCE IS', M, y); y += 10;
  const aw = (W - 2 * M) / data.aging.length;
  data.aging.forEach((a, k) => { const x = M + k * aw; doc.setDrawColor(RULE[0], RULE[1], RULE[2]); doc.rect(x, y, aw, 44);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); color(MUTED); T(a.label, x + 8, y + 15);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); color(k && a.amount ? RED : INK); T('$' + f2(a.amount), x + 8, y + 33); });
  y += 60;

  const section = (title, lines) => { if (y > H - 140) { doc.addPage(); y = 60; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); color(MUTED); T(title, M, y); y += 16;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); color(INK); lines.forEach(l => doc.splitTextToSize(clean(l), W - 2 * M).forEach(t => { doc.text(t, M, y); y += 14; })); y += 12; };
  section('HOW TO PAY', ['Bank: ' + s.bankName, 'Account name: ' + s.accountName, 'Account number: ' + s.accountNumber, 'Please use the invoice number as your payment reference. Cheques are also welcome.']);
  if (data.lastPayment) section('LAST PAYMENT RECEIVED', ['EC$' + f2(data.lastPayment.amount) + ' on ' + fullDate(data.lastPayment.date) + '. Thank you.']);

  const site = s.website ? String(s.website).replace(/^https?:\/\//, '').replace(/\/$/, '') : 'tranislandlogistics.com';
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) { doc.setPage(p); doc.setDrawColor(RULE[0], RULE[1], RULE[2]); doc.line(M, H - 58, W - M, H - 58);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); color(MUTED); T('Statement for ' + client.name + '   ' + p + ' of ' + pages, W - M, H - 44, { align: 'right' }); T(site, M, H - 44); }
  return Buffer.from(doc.output('arraybuffer'));
}

/** A payment receipt in the same style: what was paid, for which invoice, and that it is settled. */
export function buildReceiptPdf(db, client, inv, pay, logo) {
  const s = db.settings, doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = 595.28, H = 841.89, M = 48;
  const NAVY = [1, 18, 59], GOLD = [245, 166, 35], INK = [27, 35, 51], MUTED = [107, 117, 136], RULE = [221, 226, 234], GREEN = [46, 125, 50], PAPER = [244, 246, 250];
  const clean = t => String(t == null ? '' : t).replace(/→/g, 'to').replace(/[–—]/g, '-').replace(/[^\x00-\xFF]/g, '');
  const fill = k => doc.setFillColor(k[0], k[1], k[2]), color = k => doc.setTextColor(k[0], k[1], k[2]);
  const T = (t, x, y, o) => doc.text(clean(t), x, y, o);
  const ref = '#' + String(inv.no).padStart(3, '0');

  fill(NAVY); doc.rect(0, 0, W, 150, 'F'); fill(GOLD); doc.rect(0, 150, W, 4, 'F');
  if (logo && s.docShowLogo !== false) { try { doc.addImage(logo, 'PNG', M - 8, 14, 122, 122); } catch (e) {} }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(30); doc.setTextColor(255, 255, 255); T('RECEIPT', W - M, 66, { align: 'right' });
  doc.setFontSize(12); color(GOLD); T('Invoice ' + ref, W - M, 88, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(201, 210, 227); T('Received ' + fullDate(pay.date), W - M, 108, { align: 'right' });

  let y = 196;
  const block = (x, label, name, lines) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(8); color(MUTED); T(label, x, y);
    doc.setFontSize(12.5); color(INK); T(name, x, y + 20); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); let yy = y + 38;
    lines.forEach(l => { T(l, x, yy); yy += 14; }); return yy; };
  const y1 = block(M, 'FROM', s.businessName, [s.phone, s.email].concat(String(s.address || '').split('\n')).filter(Boolean));
  const y2 = block(W / 2 + 10, 'RECEIVED FROM', client.name, [client.phone, client.email].concat(String(client.address || '').split('\n')).filter(Boolean));
  y = Math.max(y1, y2) + 22;

  fill([234, 247, 236]); doc.rect(M, y, W - 2 * M, 74, 'F'); fill([63, 174, 84]); doc.rect(M, y, 5, 74, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); color(GREEN); T('AMOUNT RECEIVED', M + 20, y + 22, { charSpace: 0.8 });
  doc.setFontSize(26); color(NAVY); T('EC$' + f2(pay.amount), M + 20, y + 54);
  doc.setFontSize(12); color(GREEN); T('PAID IN FULL', W - M - 20, y + 44, { align: 'right' });
  y += 100;

  const rows = [['Invoice', ref], ['Invoice date', fullDate(inv.issueDate)], ['Invoice total', 'EC$' + f2(Calc.invTotal(inv))],
    ['Payment date', fullDate(pay.date)], ['Payment method', pay.method || ''], pay.note ? ['Reference', pay.note] : null, ['Balance remaining', 'EC$0.00']].filter(Boolean);
  rows.forEach((r, k) => { doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); color(MUTED); T(r[0], M, y + 16);
    doc.setFont('helvetica', k === rows.length - 1 ? 'bold' : 'normal'); color(INK); T(r[1], W - M, y + 16, { align: 'right' });
    y += 28; doc.setDrawColor(RULE[0], RULE[1], RULE[2]); doc.setLineWidth(0.8); doc.line(M, y, W - M, y); });
  y += 24;

  const lines = (inv.lines || []).map(l => [l.date ? fullDate(l.date) : '', clean(l.route ? l.route : (l.title || '')), l.load || ''].filter(Boolean).join('  |  ')).filter(Boolean);
  if (lines.length) { doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); color(MUTED); T('WORK COVERED BY THIS PAYMENT', M, y); y += 16;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); color(INK); lines.slice(0, 14).forEach(l => { T(l, M, y); y += 14; }); y += 10; }

  fill(PAPER); doc.rect(M, y, W - 2 * M, 44, 'F'); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); color(INK);
  T('Thank you for your business. Please keep this receipt for your records.', M + 16, y + 27);

  const site = s.website ? String(s.website).replace(/^https?:\/\//, '').replace(/\/$/, '') : 'tranislandlogistics.com';
  doc.setDrawColor(RULE[0], RULE[1], RULE[2]); doc.line(M, H - 58, W - M, H - 58);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); color(MUTED); T(site, M, H - 44); T('Receipt for invoice ' + ref, W - M, H - 44, { align: 'right' });
  return Buffer.from(doc.output('arraybuffer'));
}
