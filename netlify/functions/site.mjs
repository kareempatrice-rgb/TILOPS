// Public endpoints used by tranislandlogistics.com:
//   GET  /site/content            website content managed in the app (news, gallery, testimonials)
//   GET  /site/photo/<id>         a photo used on the website
//   POST /site/track   {ref}      where a website booking stands
//   POST /site/account {key}      a customer's account (from their private link)
//   GET  /site/invoice?k=&id=     one of that customer's invoices as a PDF
//   POST /site/link    {email}    email a customer their private account link
import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';
import { emptyDb, normalise, AppError } from '../lib/core.mjs';
import { publicContent, isWebsitePhoto, trackBooking, clientByKey, account, SITE } from '../lib/site.mjs';
import { buildInvoicePdf } from '../lib/invoicepdf.mjs';
import { logoDataUrl } from '../lib/reports.mjs';
import { mailConfigured, businessMailConfigured, sendMail } from '../lib/mail.mjs';
import { brandedEmail } from '../lib/customer-mail.mjs';

const ALLOWED = [SITE, 'https://www.tranislandlogistics.com'];
const store = () => getStore({ name: 'til-data', consistency: 'strong' });
const cfg = () => getStore({ name: 'til-config', consistency: 'strong' });
async function readDb() { const r = await store().getWithMetadata('db', { type: 'json' }); return r ? { db: normalise(r.data), etag: r.etag } : { db: emptyDb(), etag: null }; }
async function mutate(fn) {
  for (let a = 0; a < 5; a++) {
    const { db, etag } = await readDb(); const result = fn(db);
    const s = await store().setJSON('db', db, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
    if (s && s.modified !== false) return { db, result };
    await new Promise(r => setTimeout(r, 150 + Math.random() * 200));
  }
  throw new AppError('Busy', 503);
}
function headers(origin, extra) {
  const h = Object.assign({ 'Content-Type': 'application/json', 'Vary': 'Origin', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }, extra || {});
  if (ALLOWED.includes(origin)) Object.assign(h, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Accept', 'Access-Control-Max-Age': '86400' });
  return h;
}
const reply = (origin, status, obj, extra) => new Response(JSON.stringify(obj), { status, headers: headers(origin, extra) });

// A few lookups per connection per 10 minutes, so references and links cannot be guessed by trying many.
async function allowed(ip, kind, limit) {
  const key = 'site-rate-' + kind, now = Date.now(), win = 600000;
  const id = crypto.createHash('sha256').update(String(ip || 'unknown')).digest('hex').slice(0, 16);
  const r = (await cfg().get(key, { type: 'json' })) || {};
  const all = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, (v || []).filter(t => now - t < win)]).filter(([, v]) => v.length));
  const mine = all[id] || [];
  if (mine.length >= limit) return false;
  all[id] = mine.concat([now]); await cfg().setJSON(key, all);
  return true;
}

export default async (req, context) => {
  const url = new URL(req.url), origin = req.headers.get('origin') || '', path = url.pathname.replace(/^\/site\/?/, '');
  const ip = (context && context.ip) || req.headers.get('x-nf-client-connection-ip') || '';
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: headers(origin) });
  try {
    if (req.method === 'GET' && path === 'content') {
      const { db } = await readDb();
      return new Response(JSON.stringify(publicContent(db)), { status: 200, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=30', 'Netlify-CDN-Cache-Control': 'public, max-age=30, stale-while-revalidate=300' } });
    }
    if (req.method === 'GET' && path.startsWith('photo/')) {
      const id = path.slice(6).replace(/[^A-Za-z0-9_-]/g, '');
      const { db } = await readDb();
      if (!isWebsitePhoto(db, id)) return new Response('Not found', { status: 404 });
      const r = await getStore({ name: 'til-files', consistency: 'strong' }).get(id, { type: 'text' });
      const m = r && String(r).match(/^data:(image\/[a-z+]+);base64,(.*)$/s);
      if (!m) return new Response('Not found', { status: 404 });
      return new Response(Buffer.from(m[2], 'base64'), { status: 200, headers: { 'Content-Type': m[1], 'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*' } });
    }
    if (req.method === 'GET' && path === 'invoice') {
      if (!(await allowed(ip, 'pdf', 30))) return new Response('Too many requests. Try again in a few minutes.', { status: 429 });
      const { db } = await readDb(), c = clientByKey(db, url.searchParams.get('k'));
      const inv = c && db.invoices.find(i => i.id === url.searchParams.get('id') && i.clientId === c.id && !i.void);
      if (!inv) return new Response('Not found', { status: 404 });
      const pdf = buildInvoicePdf(db, inv, await logoDataUrl());
      return new Response(pdf, { status: 200, headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="Invoice-' + String(inv.no).padStart(3, '0') + '.pdf"', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
    }
    if (req.method !== 'POST') return reply(origin, 405, { ok: false, error: 'Not found.' });
    if (!ALLOWED.includes(origin)) return reply(origin, 403, { ok: false, error: 'Not allowed.' });
    let body = {};
    try { const t = await req.text(); if (t.length > 4000) throw new Error('big'); body = JSON.parse(t || '{}'); } catch (e) { return reply(origin, 400, { ok: false, error: 'Bad request.' }); }

    if (path === 'track') {
      if (!(await allowed(ip, 'track', 20))) return reply(origin, 429, { ok: false, error: 'Too many lookups. Please try again in a few minutes.' });
      const { db } = await readDb();
      return reply(origin, 200, { ok: true, booking: trackBooking(db, body.ref) });
    }
    if (path === 'account') {
      if (!(await allowed(ip, 'account', 30))) return reply(origin, 429, { ok: false, error: 'Too many attempts. Please try again in a few minutes.' });
      const { db } = await readDb(), c = clientByKey(db, body.key);
      if (!c) return reply(origin, 404, { ok: false, error: 'This account link is not valid any more. Ask us for a new one, or have it emailed to you below.' });
      return reply(origin, 200, { ok: true, account: account(db, c) });
    }
    if (path === 'link') {
      const email = String(body.email || '').trim().toLowerCase().slice(0, 120);
      const done = reply(origin, 200, { ok: true, message: 'If that email address is on your customer account, a link is on its way. Check your inbox in a minute or two.' });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(origin, 400, { ok: false, error: 'Enter a valid email address.' });
      if (!(await allowed(ip, 'link', 3))) return done;
      if (!(mailConfigured() || businessMailConfigured())) return done;
      const { db: d0 } = await readDb();
      if (!d0.clients.some(c => String(c.email || '').trim().toLowerCase() === email)) return done;
      const { result: c } = await mutate(d => { const c = d.clients.find(x => String(x.email || '').trim().toLowerCase() === email); if (c && !c.portalKey) { c.portalKey = crypto.randomBytes(18).toString('base64url'); c.portalSince = new Date().toISOString(); } return c ? { name: c.name, key: c.portalKey } : null; });
      if (c) {
        const s = d0.settings;
        const url = SITE + '/account#k=' + c.key;
        const html = brandedEmail({ business: s, preheader: 'Your invoices, payments and balance in one place.', kicker: 'Your account', title: 'Hello ' + String(c.name).split(' ')[0] + ', here is your account',
          paragraphs: ['This private link shows your invoices, what has been paid and any balance, and lets you download each invoice whenever you need it.', 'Keep it to yourself: anyone with the link can see your account.'],
          button: { text: 'Open my account', url }, signoff: 'With thanks,<br><b>The Trans Island Logistics team</b>' });
        await sendMail({ to: email, customer: true, fromName: 'Trans Island Logistics', replyTo: s.email || undefined, subject: 'Your account with ' + s.businessName, html,
          text: 'Hello ' + c.name + ',\n\nHere is the private link to your account with ' + s.businessName + '. It shows your invoices, what has been paid and any balance, and lets you download each invoice.\n\n' + url + '\n\nKeep this link to yourself: anyone with it can see your account.\n\nThank you,\n' + s.businessName + '\n' + (s.phone || '') });
      }
      return done;
    }
    return reply(origin, 404, { ok: false, error: 'Not found.' });
  } catch (e) {
    if (e instanceof AppError) return reply(origin, e.status && e.status < 500 ? e.status : 400, { ok: false, error: e.message });
    console.error('site', e);
    return reply(origin, 500, { ok: false, error: 'Something went wrong. Please try again.' });
  }
};

export const config = { path: ['/site/*'] };
