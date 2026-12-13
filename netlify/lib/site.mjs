// The public website's link to the app:
//  - website content (Fleet News, gallery photos, testimonials) managed in the app and shown on tranislandlogistics.com
//  - booking tracking by the reference a customer gets when booking on the website
//  - the customer account page (invoices, balance, statement) opened from a private link
import crypto from 'node:crypto';
import * as Calc from './calc.mjs';
import { actions, AppError, newId } from './core.mjs';

export const SITE = 'https://tranislandlogistics.com';
export const APP = 'https://tilops.netlify.app';
const nowIso = () => new Date().toISOString();
const svgDay = () => new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
const str = (v, max = 500) => String(v == null ? '' : v).trim().slice(0, max);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = d => d ? +d.slice(8, 10) + ' ' + MONTHS[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4) : '';
const invRef = inv => '#' + String(inv.no).padStart(3, '0');
function adminOnly(user) { if (!['owner', 'member', 'admin'].includes(user.role)) throw new AppError('Your access does not include that.', 403); }

// ---------------- website content ----------------
export const GALLERY_CATS = { materials: 'Building Materials', garbage: 'Waste Removal', islands: 'The Islands' };
const img = p => SITE + p;
// What the website showed when the app took it over, so nothing disappears on the switch.
const SEED = {
  rating: '5.0',
  news: [
    { id: 'n-dafcf', featured: true, label: '🚛 NEW FLEET', date: 'June 2026', kind: 'Fleet Update', title: 'New Addition to the Fleet — DAF CF Hook Loader',
      body: 'We are excited to announce a powerful new addition to the Trans Island Logistics SVG fleet. This blue DAF CF 8x4 Hook Loader joins our existing vehicles, expanding our capacity to serve clients across St. Vincent and the Grenadines.',
      pills: ['DAF CF', '8×4 Hook Loader', 'KXZ 8522', 'Blue'], tag: '📍 Based in St. Vincent & The Grenadines', button: '', img: img('/img/news-daf-cf.jpg') },
    { id: 'n-rate', featured: false, label: '', date: 'June 2026', kind: 'Pricing Update', title: 'Updated Trip Rate — EC$2,200 Per Trip',
      body: 'Our flat rate has been updated to **EC$2,200 per trip** for transport between St. Vincent and the Grenadines in either direction. This rate covers both building materials delivery and waste removal. Boat fare and material costs remain excluded.',
      pills: ['EC$2,200 Flat Rate', 'Both Directions', 'Boat Fare Excluded'], tag: '', button: 'Book at New Rate →', img: '' }
  ],
  gallery: [
    ['materials', 'Fleet ready at the yard', '8eac9b9d5a.jpg'], ['materials', 'Scania loading on site', '0b357bbab7.jpg'], ['islands', 'At the port — SVG coastline', 'c0caf41eaf.jpg'],
    ['islands', 'Fleet on island roads', 'ef9a04ea18.jpg', true], ['materials', 'Blocks loaded — ready to ship', 'f3a80139f7.jpg', true], ['garbage', 'Waste clearance in progress', 'c2c9404a45.jpg'],
    ['garbage', 'CAT excavator loading waste', '1761f88586.jpg'], ['materials', 'Scania flatbed — blocks loaded', '0ea5072e23.jpg'], ['islands', 'Truck at Kingstown Port', 'ecb0540b1f.jpg'],
    ['islands', 'Fleet staged in Kingstown', '2dd4f057d5.jpg'], ['islands', 'DAF truck loading onto the inter-island ferry', '0162567e65.jpg', true]
  ].map((g, i) => ({ id: 'g' + i, cat: g[0], cap: g[1], img: img('/img/' + g[2]), home: !!g[3] })),
  reviews: [
    ['Curlan Compton', '8 reviews · Google', '#3a8a8a', 'Excellent service! I used them to send some large household items and supplies from the mainland over to family in the Grenadines. The entire process was straightforward, their rates were very fair, and the communication was great from start to finish. A truly dependable inter-island freight service — will definitely be using them again.'],
    ['darol shallow', '1 review · Google', '#e8622d', 'Excellent service from Trans Island Logistics. They were professional, reliable, and easy to communicate with throughout the entire process. Our materials arrived on time and in good condition, and it was clear that care was taken with handling and transportation. I would highly recommend their services to anyone looking for a trustworthy and dependable logistics company.'],
    ['Ladifurr', '2 reviews · Google', '#9b59b6', 'I had an excellent experience with this trucking company in St. Vincent and the Grenadines. Their team was professional, responsive, and committed to top-quality service. They handled my shipment with great care and ensured everything arrived safely and on time. What stood out most was their reliability and attention to detail. It is rare to find a company that combines efficiency with such outstanding customer service.'],
    ['Pinchaz', '1 review · Google', '#c0392b', 'Very reliable even though they were called last minute. We had a deadline to meet and cement needed to be bought and transported at short notice. A friend suggested I contact this company and I\'m happy that I did. They picked up the cement from the store and dropped it off at my address the next day after being contacted the evening before. Greatly appreciated.'],
    ['Wonlyn Lewis', '2 reviews · Google', '#16a085', 'Absolutely amazing service. Courteous driver and timely operations with care for your goods! I will definitely use this service again.'],
    ['Lemuel Williams', '5 reviews · Google', '#2980b9', 'Absolute great service. Would recommend 100%!']
  ].map((r, i) => ({ id: 'r' + i, name: r[0], meta: r[1], color: r[2], text: r[3], stars: 5 }))
};
export function website(db) {
  if (!db.website) db.website = JSON.parse(JSON.stringify(SEED));
  ['news', 'gallery', 'reviews'].forEach(k => { if (!Array.isArray(db.website[k])) db.website[k] = []; });
  return db.website;
}
const photoUrl = it => it.photoId ? APP + '/site/photo/' + it.photoId : (it.img || '');
/** What the public website reads (hidden items left out). */
export function publicContent(db) {
  const w = db.website || SEED;
  return {
    updated: w.updated || '', rating: w.rating || '5.0',
    news: (w.news || []).filter(x => !x.hidden).map(x => ({ featured: !!x.featured, label: x.label || '', date: x.date || '', kind: x.kind || '', title: x.title || '', body: x.body || '', pills: x.pills || [], tag: x.tag || '', button: x.button || '', img: photoUrl(x) })),
    gallery: (w.gallery || []).filter(x => !x.hidden).map(x => ({ cat: x.cat, cap: x.cap || '', img: photoUrl(x), home: !!x.home })),
    reviews: (w.reviews || []).filter(x => !x.hidden).map(x => ({ name: x.name, meta: x.meta || '', color: x.color || '#1a6fa8', text: x.text, stars: Math.max(1, Math.min(5, Number(x.stars) || 5)) }))
  };
}
/** Is this file one of the website's photos (and so safe to show to the public)? */
export function isWebsitePhoto(db, id) {
  const w = db.website; if (!w || !id) return false;
  return ['news', 'gallery'].some(k => (w[k] || []).some(x => x.photoId === id && !x.hidden));
}
const LISTS = ['news', 'gallery', 'reviews'];
const COLORS = ['#3a8a8a', '#e8622d', '#9b59b6', '#c0392b', '#16a085', '#2980b9', '#d4a017', '#2d7a2d'];
function cleanItem(list, it, old) {
  const o = Object.assign({}, old || {});
  if (list === 'news') {
    o.title = str(it.title, 140); if (!o.title) throw new AppError('Give the news item a headline.');
    o.date = str(it.date, 40); o.kind = str(it.kind, 40); o.label = str(it.label, 40); o.body = str(it.body, 2000); o.tag = str(it.tag, 120); o.button = str(it.button, 40);
    o.pills = (Array.isArray(it.pills) ? it.pills : String(it.pills || '').split(',')).map(p => str(p, 40)).filter(Boolean).slice(0, 8);
    o.featured = !!it.featured;
  } else if (list === 'gallery') {
    o.cap = str(it.cap, 120); o.cat = GALLERY_CATS[it.cat] ? it.cat : 'materials'; o.home = !!it.home;
    if (!it.photoId && !o.photoId && !o.img) throw new AppError('Add a photo.');
  } else {
    o.name = str(it.name, 60); o.text = str(it.text, 1500); if (!o.name || !o.text) throw new AppError('Enter the customer\'s name and what they said.');
    o.meta = str(it.meta, 60); o.stars = Math.max(1, Math.min(5, Number(it.stars) || 5)); o.color = old && old.color || COLORS[Math.floor(Math.random() * COLORS.length)];
  }
  if (it.photoId !== undefined && list !== 'reviews') { const p = str(it.photoId, 40); if (p) { o.photoId = p; o.img = ''; } else if (it.removePhoto) { o.photoId = ''; o.img = ''; } }
  o.hidden = !!it.hidden;
  return o;
}

// App actions (added to the app's actions; partners and admins only).
Object.assign(actions, {
  saveWebItem(db, user, { list, item }) {
    adminOnly(user); if (!LISTS.includes(list)) throw new AppError('Unknown section.');
    const w = website(db), it = item || {}, arr = w[list];
    if (arr.length >= 80 && !it.id) throw new AppError('That section is full. Remove an old item first.');
    let x = it.id ? arr.find(z => z.id === it.id) : null;
    if (it.id && !x) throw new AppError('That item no longer exists.');
    const clean = cleanItem(list, it, x);
    if (list === 'news' && clean.featured) arr.forEach(z => { if (z !== x) z.featured = false; });
    if (x) Object.assign(x, clean); else { x = Object.assign({ id: newId(list[0]) }, clean); if (list === 'gallery') arr.push(x); else arr.unshift(x); }
    w.updated = nowIso(); w.updatedBy = user.name;
    return { id: x.id };
  },
  deleteWebItem(db, user, { list, id }) {
    adminOnly(user); if (!LISTS.includes(list)) throw new AppError('Unknown section.');
    const w = website(db), i = w[list].findIndex(z => z.id === id);
    if (i < 0) throw new AppError('That item no longer exists.');
    const [gone] = w[list].splice(i, 1); w.updated = nowIso(); w.updatedBy = user.name;
    return { fileId: gone.photoId || '' };
  },
  moveWebItem(db, user, { list, id, dir }) {
    adminOnly(user); if (!LISTS.includes(list)) throw new AppError('Unknown section.');
    const arr = website(db)[list], i = arr.findIndex(z => z.id === id), j = i + (dir < 0 ? -1 : 1);
    if (i < 0) throw new AppError('That item no longer exists.');
    if (j >= 0 && j < arr.length) { const t = arr[i]; arr[i] = arr[j]; arr[j] = t; db.website.updated = nowIso(); }
    return {};
  },
  saveWebRating(db, user, { rating }) {
    adminOnly(user); const r = str(rating, 4); if (!/^[1-5](\.\d)?$/.test(r)) throw new AppError('Enter a rating such as 4.9 or 5.0.');
    website(db).rating = r; db.website.updated = nowIso(); return {};
  },
  /** Customer emails: the review request after each job, and an optional online payment link. */
  saveCustomerMail(db, user, { reviews, payLink, statements, receipts }) {
    adminOnly(user);
    if (statements) db.settings.statements = { on: !!statements.on };
    if (receipts) db.settings.receipts = { on: !!receipts.on };
    if (reviews) {
      const url = str(reviews.url, 300);
      if (url && !/^https:\/\/[^\s]+$/.test(url)) throw new AppError('The review link should start with https://');
      if (reviews.on && !url) throw new AppError('Add your Google review link first.');
      db.settings.reviews = { on: !!reviews.on, url, delay: Math.max(0, Math.min(7, parseInt(reviews.delay, 10) || 0)) };
    }
    if (payLink !== undefined) {
      const u = str(payLink, 300);
      if (u && !/^https:\/\/[^\s]+$/.test(u)) throw new AppError('The payment link should start with https://');
      db.settings.payLink = u;
    }
    return {};
  },
  /** Stop or restart customer emails for one customer. */
  setCustomerEmails(db, user, { clientId, off }) {
    adminOnly(user);
    const c = db.clients.find(x => x.id === clientId); if (!c) throw new AppError('That customer no longer exists.');
    c.noCustomerEmails = !!off; return {};
  },
  /** The private link a customer uses to see their account on the website. */
  portalLink(db, user, { clientId, reset }) {
    adminOnly(user);
    const c = db.clients.find(x => x.id === clientId);
    if (!c) throw new AppError('That customer no longer exists.');
    if (!c.portalKey || reset) { c.portalKey = crypto.randomBytes(18).toString('base64url'); c.portalSince = nowIso(); }
    return { url: SITE + '/account#k=' + c.portalKey };
  }
});

// ---------------- booking tracking ----------------
export function trackBooking(db, ref) {
  const r = str(ref, 20).toUpperCase().replace(/\s+/g, '');
  if (!/^TIL-W[0-9A-F]{5,9}$/.test(r)) throw new AppError('Enter the reference from your booking confirmation, for example TIL-W12345AB.');
  const b = db.bookings.find(x => x.webRef === r);
  if (!b) throw new AppError('We could not find that reference. Check it and try again, or contact us on WhatsApp.', 404);
  const service = b.category || 'Transport';
  const steps = [['received', 'Request received'], ['confirmed', 'Confirmed'], ['delivered', 'Delivered']];
  const st = b.status === 'Cancelled' ? 'cancelled' : b.status === 'Tentative' ? 'received' : b.status === 'Booked' ? 'confirmed' : 'delivered';
  const msg = { received: 'Thank you. We have your request and will confirm the date with you shortly.', confirmed: 'Your job is confirmed for ' + longDate(b.date) + '.',
    delivered: 'This job has been completed. Thank you for choosing Trans Island Logistics.', cancelled: 'This request was not taken forward. Please contact us if you would like to rebook.' }[st];
  return { ref: r, name: String(b.client || '').split(' ')[0], service, date: b.date, dateText: longDate(b.date), route: b.route || '', status: st, message: msg, steps: steps.map(s => s[1]), step: st === 'cancelled' ? -1 : ['received', 'confirmed', 'delivered'].indexOf(st) };
}

// ---------------- customer account ----------------
export function clientByKey(db, key) {
  const k = str(key, 60);
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(k)) return null;
  return db.clients.find(c => c.portalKey && c.portalKey.length === k.length && crypto.timingSafeEqual(Buffer.from(c.portalKey), Buffer.from(k))) || null;
}
export function account(db, c) {
  const s = db.settings, t = svgDay();
  const invs = db.invoices.filter(i => i.clientId === c.id && !i.void).sort((a, b) => (a.issueDate < b.issueDate ? 1 : -1));
  const rows = invs.map(i => ({ id: i.id, ref: invRef(i), date: i.issueDate, due: i.dueDate || '', total: Calc.invTotal(i), paid: Calc.invPaid(i), balance: Calc.invBalance(i), status: Calc.invStatus(i, t),
    jobs: (i.lines || []).map(l => [longDate(l.date), l.route || l.title || '', l.load || ''].filter(Boolean).join(' · ')).slice(0, 6) }));
  const sum = k => Math.round(rows.reduce((a, r) => a + r[k], 0) * 100) / 100;
  const overdue = Math.round(rows.filter(r => r.status === 'Overdue').reduce((a, r) => a + r.balance, 0) * 100) / 100;
  const bookings = db.bookings.filter(b => b.client === c.name && b.status !== 'Cancelled' && b.date >= addDaysIso(t, -60)).sort((a, b) => (a.date < b.date ? -1 : 1))
    .map(b => ({ date: b.date, dateText: longDate(b.date), route: b.route || '', load: b.load || '', ref: b.webRef || '', status: b.status === 'Tentative' ? 'Request received' : b.status === 'Booked' ? 'Confirmed' : 'Completed', upcoming: b.date >= t }));
  return {
    name: c.name, today: t,
    business: { name: s.businessName, phone: s.phone, whatsapp: s.whatsapp, email: s.email, bankName: s.bankName, accountName: s.accountName, accountNumber: s.accountNumber, paymentDays: s.paymentDays, payLink: s.payLink || '' },
    totals: { invoiced: sum('total'), paid: sum('paid'), balance: sum('balance'), overdue },
    invoices: rows, bookings
  };
}
function addDaysIso(iso, n) { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }
