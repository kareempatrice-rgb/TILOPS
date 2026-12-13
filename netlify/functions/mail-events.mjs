// Resend tells the app here when a customer email bounces (the address does not exist or the mailbox
// refused it) or is marked as spam. The customer is flagged, automatic emails to them stop until the
// address is changed, and the partners get a phone notification so the address can be fixed.
// Set-up: in Resend, Webhooks, add https://tilops.netlify.app/mail-events for email.bounced and
// email.complained, then put its signing secret in Netlify as RESEND_WEBHOOK_SECRET.
import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { normalise } from '../lib/core.mjs';
import { sendToSubs } from '../lib/push.mjs';

const data = () => getStore({ name: 'til-data', consistency: 'strong' });
const cfg = () => getStore({ name: 'til-config', consistency: 'strong' });
function env(name) {
  try { const v = globalThis.Netlify && globalThis.Netlify.env && globalThis.Netlify.env.get(name); if (v) return String(v).trim(); } catch (e) {}
  return process.env[name] ? String(process.env[name]).trim() : '';
}

/** Svix signature check (the scheme Resend uses): HMAC-SHA256 of "id.timestamp.body" with the base64 secret. */
export function verifySignature(secret, id, ts, sigHeader, body) {
  if (!secret || !id || !ts || !sigHeader) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false; // older than five minutes: refuse replays
  const key = Buffer.from(String(secret).replace(/^whsec_/, ''), 'base64');
  const expected = crypto.createHmac('sha256', key).update(id + '.' + ts + '.' + body).digest('base64');
  return String(sigHeader).split(' ').some(part => { const sig = part.split(',')[1] || ''; const a = Buffer.from(sig), b = Buffer.from(expected); return a.length === b.length && crypto.timingSafeEqual(a, b); });
}

async function save(change) {
  for (let i = 0; i < 6; i++) {
    const r = await data().getWithMetadata('db', { type: 'json' }); if (!r) return null; const d = normalise(r.data); const out = change(d);
    const ok = await data().setJSON('db', d, { onlyIfMatch: r.etag }); if (ok && ok.modified !== false) return { db: d, out };
    await new Promise(x => setTimeout(x, 150 + Math.random() * 250));
  }
  throw new Error('Could not save after several tries.');
}

export default async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const body = await req.text();
  const secret = env('RESEND_WEBHOOK_SECRET');
  if (!secret) return new Response('Not set up', { status: 503 });
  if (!verifySignature(secret, req.headers.get('svix-id'), req.headers.get('svix-timestamp'), req.headers.get('svix-signature'), body)) return new Response('Invalid signature', { status: 401 });
  let ev; try { ev = JSON.parse(body); } catch (e) { return new Response('Bad JSON', { status: 400 }); }
  const kind = ev.type === 'email.bounced' ? 'bounced' : ev.type === 'email.complained' ? 'complained' : '';
  if (!kind) return new Response('Ignored');
  const d0 = ev.data || {}, to = [].concat(d0.to || []).map(x => String(x).toLowerCase().trim()).filter(Boolean);
  const reason = kind === 'complained' ? 'Marked as spam by the recipient' : ((d0.bounce && (d0.bounce.message || d0.bounce.subType || d0.bounce.type)) || 'The address could not receive email');
  const svixId = req.headers.get('svix-id');
  const res = await save(d => {
    if ((d.mailEvents || []).some(e => e.eventId === svixId)) return { dup: true }; // Resend may send the same event twice
    const hit = (d.clients || []).filter(c => !c.merged && to.includes(String(c.email || '').toLowerCase().trim()));
    const at = new Date().toISOString();
    hit.forEach(c => { c.emailBounce = { kind, at, email: c.email, reason: String(reason).slice(0, 200), subject: String(d0.subject || '').slice(0, 140) }; });
    d.mailEvents = (d.mailEvents || []).concat([{ eventId: svixId, kind, at, to, subject: String(d0.subject || '').slice(0, 140), reason: String(reason).slice(0, 200), clients: hit.map(c => ({ id: c.id, name: c.name })) }]).slice(-200);
    return { hit };
  });
  if (!res || res.out.dup) return new Response('OK');
  try {
    const keys = await cfg().get('vapid', { type: 'json' });
    if (keys) {
      const db = res.db, owners = db.users.filter(u => u.active !== false && ['owner', 'member', 'admin'].includes(u.role)).map(u => u.id), hit = res.out.hit;
      const who = hit.length ? hit.map(c => c.name).join(', ') : to.join(', ');
      await sendToSubs(db, (db.pushSubs || []).filter(s => owners.includes(s.userId)), {
        kind: 'collections', title: kind === 'bounced' ? 'Email bounced: ' + who : 'Email marked as spam: ' + who,
        body: kind === 'bounced' ? 'The address ' + to.join(', ') + ' could not receive "' + (d0.subject || 'an email') + '". Automatic emails to them are paused until the address is corrected.' : 'They marked "' + (d0.subject || 'an email') + '" as spam. Automatic emails to them are paused.',
        url: hit.length === 1 ? '/#/client/' + hit[0].id : '/#/website', open: hit.length === 1 ? '' : 'website:emails' }, keys);
    }
  } catch (e) { console.error('notify', e.message); }
  return new Response('OK');
};

export const config = { path: '/mail-events' };
