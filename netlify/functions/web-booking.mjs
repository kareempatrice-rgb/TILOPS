// Public endpoint for the booking form on tranislandlogistics.com.
// A request becomes a Tentative booking plus an Inbox item, and the partners get a notification.
// Nothing is invoiced until someone in the office confirms the job in the app.
import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';
import { emptyDb, normalise, webBooking, AppError } from '../lib/core.mjs';
import { sendToSubs } from '../lib/push.mjs';

// Only these websites may send bookings in.
const ALLOWED = ['https://tranislandlogistics.com', 'https://www.tranislandlogistics.com'];
const PER_IP_HOUR = 5, PER_DAY = 60;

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

function cors(origin) {
  const h = { 'Content-Type': 'application/json', 'Vary': 'Origin', 'Cache-Control': 'no-store' };
  if (ALLOWED.includes(origin)) Object.assign(h, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Accept', 'Access-Control-Max-Age': '86400' });
  return h;
}
const reply = (origin, status, obj) => new Response(JSON.stringify(obj), { status, headers: cors(origin) });

// Simple flood protection: a few requests per connection per hour, and a daily ceiling.
async function allowed(ip) {
  const key = 'web-rate', now = Date.now(), hour = 3600000;
  const day = new Date(now - 4 * hour).toISOString().slice(0, 10);
  const ipKey = crypto.createHash('sha256').update(String(ip || 'unknown')).digest('hex').slice(0, 16);
  const r = (await cfg().get(key, { type: 'json' })) || {};
  const rec = { day: r.day === day ? r.day : day, count: r.day === day ? r.count || 0 : 0, ips: Object.fromEntries(Object.entries(r.ips || {}).map(([k, v]) => [k, (v || []).filter(t => now - t < hour)]).filter(([, v]) => v.length)) };
  const mine = rec.ips[ipKey] || [];
  if (mine.length >= PER_IP_HOUR || rec.count >= PER_DAY) return false;
  rec.ips[ipKey] = mine.concat([now]); rec.count += 1;
  await cfg().setJSON(key, rec);
  return true;
}

async function notifyPartners(db, payload) {
  try {
    const keys = await cfg().get('vapid', { type: 'json' }); if (!keys) return;
    const ids = db.users.filter(u => ['owner', 'member', 'admin'].includes(u.role) && u.active !== false).map(u => u.id);
    await sendToSubs(db, (db.pushSubs || []).filter(s => ids.includes(s.userId)), payload, keys);
  } catch (e) { console.error('push', e.message); }
}

export default async (req, context) => {
  const origin = req.headers.get('origin') || '';
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST') return reply(origin, 405, { ok: false, error: 'Use POST.' });
  if (!ALLOWED.includes(origin)) return reply(origin, 403, { ok: false, error: 'Not allowed.' });
  let body;
  try { const text = await req.text(); if (text.length > 8000) throw new Error('big'); body = JSON.parse(text); } catch (e) { return reply(origin, 400, { ok: false, error: 'Bad request.' }); }
  // A hidden field that people never see; automated spam fills it in. Pretend it worked.
  if (body && String(body.company_website || '').trim()) return reply(origin, 200, { ok: true, ref: 'TIL-' + String(Date.now()).slice(-6) });
  const ip = (context && context.ip) || req.headers.get('x-nf-client-connection-ip') || '';
  try {
    if (!(await allowed(ip))) return reply(origin, 429, { ok: false, error: 'Too many requests. Please call or WhatsApp us.' });
    const { db, result } = await mutate(d => webBooking(d, body));
    await notifyPartners(db, { title: result.channel ? 'New booking from ' + result.channel : 'New website booking', body: result.name + ' · ' + result.label + ' · ' + result.day, url: '/#/inbox', open: 'inbox:website', kind: 'booking', tag: 'web-' + result.id });
    return reply(origin, 200, { ok: true, ref: result.ref });
  } catch (e) {
    if (e instanceof AppError) return reply(origin, 400, { ok: false, error: e.message });
    console.error('web-booking', e);
    return reply(origin, 500, { ok: false, error: 'Something went wrong.' });
  }
};

export const config = { path: '/web-booking' };
