// Invoice PDF built on the server, in the same layout as the app's invoices (header with number and
// dates, From / Bill to, jobs with their details panel, totals, payment instructions, footer).
// Used when the Chief of Staff emails an invoice. Job costs are never printed.
import { jsPDF } from 'jspdf';
import * as Calc from './calc.mjs';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = d => d ? +d.slice(8, 10) + ' ' + MONTHS[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4) : '';
const f2 = n => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function buildInvoicePdf(db, inv, logo) {
  const s = db.settings, c = db.clients.find(x => x.id === inv.clientId) || { name: 'Customer' };
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = 595.28, H = 841.89, M = 48;
  const NAVY = [1, 18, 59], GOLD = [245, 166, 35], INK = [27, 35, 51], MUTED = [107, 117, 136], RULE = [221, 226, 234];
  const clean = t => String(t == null ? '' : t).replace(/→/g, 'to').replace(/[–—]/g, '-').replace(/·/g, '|').replace(/[^\x00-\xFF]/g, '');
  const fill = k => doc.setFillColor(k[0], k[1], k[2]), color = k => doc.setTextColor(k[0], k[1], k[2]);
  const T = (t, x, y, o) => doc.text(clean(t), x, y, o);
  const no = '#' + String(inv.no).padStart(3, '0'), total = Calc.invTotal(inv), paid = Calc.invPaid(inv), bal = Calc.invBalance(inv);
  const truckName = id => { const v = (s.vehicles || []).find(x => x.id === id); return v ? v.id + (v.nickname ? ', ' + v.nickname : '') : id; };
  const driverName = id => ((s.drivers || []).find(d => d.id === id) || {}).name || '';

  // Header band
  fill(NAVY); doc.rect(0, 0, W, 150, 'F'); fill(GOLD); doc.rect(0, 150, W, 4, 'F');
  if (logo && s.docShowLogo !== false) { try { doc.addImage(logo, 'PNG', M - 8, 14, 122, 122); } catch (e) {} }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(30); doc.setTextColor(255, 255, 255); T('INVOICE', W - M, 66, { align: 'right' });
  doc.setFontSize(13); color(GOLD); T(no, W - M, 88, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(201, 210, 227);
  T('Issued ' + longDate(inv.issueDate), W - M, 108, { align: 'right' }); if (s.docShowTerms !== false) T('Due ' + longDate(inv.dueDate), W - M, 122, { align: 'right' });
  if (inv.void) { doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(230, 120, 110); T('CANCELLED', W - M, 140, { align: 'right' }); }
  else if (bal <= 0.009) { doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(126, 211, 140); T('PAID', W - M, 140, { align: 'right' }); }

  // From / Bill to
  let y = 196;
  const site = s.website ? String(s.website).replace(/^https?:\/\//, '').replace(/\/$/, '') : '';
  const block = (x, label, name, lines) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); color(MUTED); T(label, x, y);
    doc.setFontSize(12.5); color(INK); T(name, x, y + 20);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); let yy = y + 38;
    lines.forEach(l => { T(l, x, yy); yy += 14; }); return yy;
  };
  const y1 = block(M, 'FROM', s.businessName, [s.phone, s.whatsapp ? s.whatsapp + ' (WhatsApp)' : '', s.email, site].concat(String(s.address || '').split('\n')).filter(Boolean));
  const y2 = block(W / 2 + 10, 'BILL TO', c.name, [c.phone, c.email].concat(String(c.address || '').split('\n')).filter(Boolean));
  y = Math.max(y1, y2) + 22;

  // Jobs table
  const cQty = W - M - 215, cPrice = W - M - 85, cAmt = W - M;
  const head = () => { fill(NAVY); doc.rect(M, y, W - 2 * M, 28, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(255, 255, 255);
    T('Description', M + 12, y + 18); T('Qty', cQty - 10, y + 18, { align: 'right' }); T('Price (XCD)', cPrice - 10, y + 18, { align: 'right' }); T('Amount (XCD)', cAmt - 12, y + 18, { align: 'right' }); y += 28; };
  head();
  inv.lines.forEach(l => {
    const det = [['Job date', longDate(l.date)], ['Route', l.route ? l.route + (l.garbage ? ' (garbage return)' : '') : ''], ['Truck', l.truck ? truckName(l.truck) : ''],
      ['Load', l.load || ''], ['Type of work', l.category || ''], ['Driver', driverName(l.driverId)]].filter(d => d[1]);
    const note = l.detail ? doc.splitTextToSize(clean(l.detail), cQty - M - 40) : [];
    const rows = Math.ceil(det.length / 3), panelH = det.length ? 14 + rows * 34 : 0, hgt = 30 + note.length * 13 + (panelH ? panelH + 12 : 0);
    if (y + hgt > H - 200) { doc.addPage(); y = 60; head(); }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); color(INK); T(doc.splitTextToSize(clean(l.title || 'Trucking'), cQty - M - 40)[0], M + 12, y + 20);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); T(String(l.qty || 1), cQty - 10, y + 20, { align: 'right' }); T('$' + f2(l.price), cPrice - 10, y + 20, { align: 'right' }); T('$' + f2(Calc.lineAmount(l)), cAmt - 12, y + 20, { align: 'right' });
    if (note.length) { doc.setFont('helvetica', 'italic'); doc.setFontSize(9); color(MUTED); doc.text(note, M + 12, y + 35); }
    if (panelH) {
      const px = M + 12, pw = W - 2 * M - 24, py = y + 30 + note.length * 13 + 4, cw = (pw - 24) / 3;
      doc.setFillColor(244, 246, 250); doc.roundedRect(px, py, pw, panelH, 5, 5, 'F');
      det.forEach((d, k) => { const cx = px + 12 + (k % 3) * cw, cy = py + 18 + Math.floor(k / 3) * 34;
        doc.setFont('helvetica', 'bold'); doc.setFontSize(7); color(MUTED); T(d[0].toUpperCase(), cx, cy, { charSpace: 0.6 });
        doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); color(INK); T(doc.splitTextToSize(clean(d[1]), cw - 10)[0], cx, cy + 13); });
    }
    y += hgt; doc.setDrawColor(RULE[0], RULE[1], RULE[2]); doc.setLineWidth(0.8); doc.line(M, y, W - M, y);
  });

  // Totals
  const tx = W - M - 215; y += 26;
  [['Subtotal', '$' + f2(total)], ['Paid', '$' + f2(paid)]].forEach(t => { doc.setFont('helvetica', 'normal'); doc.setFontSize(10); color(t[0] === 'Paid' ? MUTED : INK); T(t[0], tx, y); T(t[1], W - M - 12, y, { align: 'right' }); y += 20; });
  fill([244, 246, 250]); doc.rect(tx - 12, y - 10, 215 + 12, 30, 'F'); fill(GOLD); doc.rect(tx - 12, y - 10, 3, 30, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); color(NAVY); T('Balance due', tx, y + 10); T('EC$' + f2(inv.void ? 0 : bal), W - M - 12, y + 10, { align: 'right' }); y += 54;

  // Payment instructions and notes
  const section = (title, lines) => { if (y > H - 140) { doc.addPage(); y = 60; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); color(MUTED); T(title, M, y); y += 16;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); color(INK); lines.forEach(l => doc.splitTextToSize(clean(l), W - 2 * M).forEach(t => { doc.text(t, M, y); y += 14; })); y += 12; };
  if (s.docShowBank !== false && !inv.void && bal > 0.009) section('PAYMENT INSTRUCTIONS', ['Bank: ' + s.bankName, 'Account name: ' + s.accountName, 'Account number: ' + s.accountNumber, 'Please use invoice number ' + no + ' as the payment reference.']);
  if (inv.notes) section('NOTES', [inv.notes]);
  if (s.invoiceNote) { doc.setFontSize(8.5); color(MUTED); doc.splitTextToSize(clean(s.invoiceNote), W - 2 * M).forEach(t => { doc.text(t, M, y); y += 11; }); }

  // Footer on every page
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p); doc.setDrawColor(RULE[0], RULE[1], RULE[2]); doc.line(M, H - 58, W - M, H - 58);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); color(MUTED);
    const ref = 'Inv. ' + no + '   ' + p + ' of ' + pages, room = W - 2 * M - doc.getTextWidth(ref) - 28;
    const left = (s.tagline ? doc.splitTextToSize(clean(s.tagline), room) : []).concat(site ? [site] : []);
    T(ref, W - M, H - 44, { align: 'right' }); left.forEach((ln, k) => doc.text(ln, M, H - 44 + k * 11));
  }
  return Buffer.from(doc.output('arraybuffer'));
}
