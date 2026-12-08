// Messages: team chat, direct messages and conversations attached to an invoice or booking.
// Kept in their own store (til-msgs), so chatting never competes with saving business records.
// Who can see what:
//   Team chat: everyone with an active account.
//   Direct: the two people in it.
//   Job conversations: partners and admins; a driver only on jobs where they are the driver; never prices.
import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';
import { AppError } from './core.mjs';
import { sendToSubs } from './push.mjs';

const store = () => getStore({ name: 'til-msgs', consistency: 'strong' });
const KEY = 'threads';
const nowIso = () => new Date().toISOString();
const newId = p => p + crypto.randomBytes(6).toString('hex');
const OFFICE = ['owner', 'member', 'admin'];

async function load() { const r = await store().getWithMetadata(KEY, { type: 'json' }); return { data: (r && r.data) || { threads: {} }, etag: r ? r.etag : null }; }
async function change(fn) {
  for (let a = 0; a < 6; a++) {
    const { data, etag } = await load(); const out = fn(data);
    const s = await store().setJSON(KEY, data, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
    if (s && s.modified !== false) return { data, out };
    await new Promise(r => setTimeout(r, 80 + Math.random() * 160));
  }
  throw new AppError('Messages are busy. Please try again.');
}

const active = db => db.users.filter(u => u.active !== false);
/** A booking that has since been invoiced: its conversation joins the invoice's, so nothing is split. Returns true if anything moved. */
function mergeInvoiced(data, db) {
  let moved = false;
  Object.keys(data.threads).forEach(k => {
    const m = k.match(/^job:booking:(.+)$/); if (!m) return;
    const b = db.bookings.find(x => x.id === m[1]); if (!b || !b.invoiceId || !db.invoices.some(i => i.id === b.invoiceId)) return;
    const from = data.threads[k], toId = 'job:invoice:' + b.invoiceId;
    const to = data.threads[toId] || (data.threads[toId] = { id: toId, kind: 'job', jobType: 'invoice', jobId: b.invoiceId, msgs: [], reads: {}, createdAt: from.createdAt });
    to.msgs = to.msgs.concat(from.msgs).sort((a, c) => a.at.localeCompare(c.at));
    Object.keys(from.reads || {}).forEach(u => { if (!to.reads[u] || from.reads[u] > to.reads[u]) to.reads[u] = from.reads[u]; });
    if (from.pinned && !to.pinned) to.pinned = from.pinned;
    delete data.threads[k]; moved = true;
  });
  return moved;
}
async function tidy(db) { const { data } = await load(); if (Object.keys(data.threads).some(k => /^job:booking:/.test(k)) && mergeInvoiced(JSON.parse(JSON.stringify(data)), db)) await change(d => { mergeInvoiced(d, db); }); }
/** The driver record that belongs to a driver's login (matched by name). */
function driverIdsFor(db, user) {
  const n = String(user.name || '').trim().toLowerCase(), first = n.split(/\s+/)[0];
  return (db.settings.drivers || []).filter(d => { const dn = String(d.name || '').toLowerCase(); return dn === n || (first && dn.split(/\s+/)[0] === first); }).map(d => d.id);
}
/** What a job conversation is about, and who drove it. */
function jobInfo(db, type, id) {
  if (type === 'invoice') {
    const inv = db.invoices.find(i => i.id === id); if (!inv) return null;
    const c = db.clients.find(x => x.id === inv.clientId) || {};
    return { title: 'Invoice #' + String(inv.no).padStart(3, '0') + ' \u00b7 ' + (c.name || 'Customer'), sub: (inv.lines[0] || {}).route || '', drivers: inv.lines.map(l => l.driverId).filter(Boolean),
      link: ['invoice', inv.id], bookingIds: db.bookings.filter(b => b.invoiceId === inv.id).map(b => b.id) };
  }
  if (type === 'booking') {
    const b = db.bookings.find(x => x.id === id); if (!b) return null;
    return { title: 'Job \u00b7 ' + (b.client || 'Customer'), sub: b.date + (b.route ? ' \u00b7 ' + b.route : ''), drivers: [b.driverId].filter(Boolean), link: ['booking', b.id], invoiceId: b.invoiceId || '' };
  }
  return null;
}
/** Can this person see this conversation? */
function canSee(db, user, t) {
  if (t.kind === 'team') return true;
  if (t.kind === 'direct') return t.members.includes(user.id);
  if (t.kind === 'job') {
    if (OFFICE.includes(user.role) || user.role === 'other') return true;
    if (user.role === 'driver') { const j = jobInfo(db, t.jobType, t.jobId); const mine = driverIdsFor(db, user); return !!j && j.drivers.some(d => mine.includes(d)); }
  }
  return false;
}
function members(db, t) {
  if (t.kind === 'team') return active(db).map(u => u.id);
  if (t.kind === 'direct') return t.members;
  const j = jobInfo(db, t.jobType, t.jobId), mine = j ? j.drivers : [];
  return active(db).filter(u => OFFICE.includes(u.role) || (u.role === 'driver' && driverIdsFor(db, u).some(d => mine.includes(d)))).map(u => u.id);
}
/** Turn a requested conversation id into its kind: "team", "dm:<userId>", "job:invoice:<id>", "job:booking:<id>". */
function resolve(db, user, ref) {
  ref = String(ref || '');
  if (ref === 'team') return { id: 'team', kind: 'team' };
  if (ref.startsWith('dm:')) {
    const ids = ref.slice(3).split('|');
    if (ids.length === 2 && !ids.includes(user.id)) throw new AppError('This conversation is not available to you.', 403);
    const other = ids.find(x => x !== user.id) || ids[0];
    if (!active(db).some(u => u.id === other) || other === user.id) throw new AppError('That person is not on the team.');
    const pair = [user.id, other].sort();
    return { id: 'dm:' + pair.join('|'), kind: 'direct', members: pair };
  }
  const m = ref.match(/^job:(invoice|booking):(.+)$/);
  if (m) {
    let type = m[1], id = m[2];
    // a booking that has been invoiced shares its invoice's conversation
    if (type === 'booking') { const b = db.bookings.find(x => x.id === id); if (b && b.invoiceId && db.invoices.some(i => i.id === b.invoiceId)) { type = 'invoice'; id = b.invoiceId; } }
    if (!jobInfo(db, type, id)) throw new AppError('That job no longer exists.');
    return { id: 'job:' + type + ':' + id, kind: 'job', jobType: type, jobId: id };
  }
  throw new AppError('That conversation was not found.');
}
function titleFor(db, user, t) {
  if (t.kind === 'team') return { title: 'Team', sub: active(db).map(u => u.name).join(', ') };
  if (t.kind === 'direct') { const o = db.users.find(u => u.id === t.members.find(x => x !== user.id)) || {}; return { title: o.name || 'Former user', sub: '' }; }
  const j = jobInfo(db, t.jobType, t.jobId) || { title: 'Job', sub: '' };
  return { title: j.title, sub: j.sub, link: j.link || null };
}
const nameOf = (db, id) => id === 'cos' ? 'Chief of Staff' : (db.users.find(u => u.id === id) || {}).name || 'Former user';
export const STATUSES = { loaded: 'Loaded', ferry: 'On the ferry', delivered: 'Delivered', delayed: 'Delayed' };

/** The conversations this person can see, newest first, with unread counts; plus who they can message. */
export async function listThreads(db, user) {
  await tidy(db);
  const { data } = await load();
  const threads = Object.values(data.threads).filter(t => t.msgs.length && canSee(db, user, t)).map(t => {
    const last = t.msgs[t.msgs.length - 1], seen = (t.reads || {})[user.id] || '';
    return Object.assign({ id: t.id, kind: t.kind, unread: t.msgs.filter(m => m.at > seen && m.by !== user.id).length,
      last: { by: nameOf(db, last.by), mine: last.by === user.id, text: last.text, photo: !!last.photo, at: last.at } }, titleFor(db, user, t));
  }).sort((a, b) => b.last.at.localeCompare(a.last.at));
  const people = active(db).filter(u => u.id !== user.id).map(u => ({ id: u.id, name: u.name, role: u.role }));
  return { threads, people, unread: threads.reduce((a, t) => a + t.unread, 0), me: user.id };
}

/** One conversation (latest 200 messages); opening it marks it read. */
export async function openThread(db, user, ref) {
  const r = resolve(db, user, ref);
  if (!canSee(db, user, Object.assign({ members: r.members || [] }, r))) throw new AppError('This conversation is not available to you.', 403);
  const { data } = await change(d => { mergeInvoiced(d, db); const t = d.threads[r.id]; if (t && t.msgs.length) { t.reads = t.reads || {}; t.reads[user.id] = t.msgs[t.msgs.length - 1].at; } });
  const t = data.threads[r.id] || Object.assign({ msgs: [], reads: {} }, r), who = members(db, t).filter(id => id !== user.id);
  const msgs = t.msgs.slice(-200).map(m => {
    const out = { id: m.id, by: nameOf(db, m.by), mine: m.by === user.id || (m.by === 'cos' ? false : false), at: m.at, text: m.text, photo: m.photo || '',
      reacts: (m.reacts || []).map(r => ({ e: r.e, by: nameOf(db, r.by).split(' ')[0], me: r.by === user.id })), pinned: t.pinned === m.id, status: m.status || '', cos: m.by === 'cos', customer: m.customer || '', saved: !!m.saved, action: m.action || '' };
    if (m.replyTo) { const o = t.msgs.find(x => x.id === m.replyTo); out.reply = o ? { id: o.id, by: nameOf(db, o.by), mine: o.by === user.id, text: String(o.text || '').slice(0, 140), photo: !!o.photo, status: o.status || '' } : { id: m.replyTo, by: '', text: 'Message no longer available', gone: true }; }
    if (m.by === user.id) { const readers = who.filter(id => ((t.reads || {})[id] || '') >= m.at).map(id => nameOf(db, id).split(' ')[0]); out.read = !readers.length ? 'Sent' : readers.length === who.length && who.length === 1 ? 'Read' : 'Read by ' + readers.join(', '); }
    return out;
  });
  const extra = {};
  if (r.kind === 'job' && OFFICE.includes(user.role)) { const j = jobInfo(db, r.jobType, r.jobId), inv = r.jobType === 'invoice' ? db.invoices.find(i => i.id === r.jobId) : null, b = r.jobType === 'booking' ? db.bookings.find(x => x.id === r.jobId) : null;
    const c = inv ? db.clients.find(x => x.id === inv.clientId) : b ? db.clients.find(x => x.name.toLowerCase() === String(b.client || '').toLowerCase()) : null;
    extra.customer = c ? { name: c.name, phone: c.whatsapp || c.phone || '' } : b ? { name: b.client, phone: b.phone || '' } : null; }
  return Object.assign({ id: r.id, kind: r.kind, msgs, members: members(db, t).map(id => nameOf(db, id)) }, titleFor(db, user, t), extra);
}

/** Send a message (text and/or a photo already saved to til-files), then notify the others. */
export async function sendMessage(db, user, ref, text, photoId, opt) {
  opt = opt || {};
  const r = resolve(db, user, ref), body = String(text || '').trim().slice(0, 4000);
  if (!body && !photoId && !opt.status) throw new AppError('Write a message first.');
  if (opt.status && (!STATUSES[opt.status] || r.kind !== 'job')) throw new AppError('Job updates are posted in a job conversation.');
  if (opt.asCos && !OFFICE.includes(user.role)) throw new AppError('Only partners and admins can use the Chief of Staff.', 403);
  if (!canSee(db, user, Object.assign({ members: r.members || [] }, r))) throw new AppError('This conversation is not available to you.', 403);
  // a message written without signal keeps the time it was written (up to two days back)
  const at = opt.at && Date.parse(opt.at) > Date.now() - 2 * 864e5 && Date.parse(opt.at) <= Date.now() + 6e4 ? new Date(opt.at).toISOString() : nowIso();
  const msg = { id: newId('m'), by: opt.asCos ? 'cos' : user.id, at, text: body, photo: photoId || '' };
  if (opt.status) msg.status = opt.status;
  if (opt.customer) msg.customer = String(opt.customer).slice(0, 20);
  if (opt.saved) msg.saved = true;
  if (opt.action) msg.action = String(opt.action).slice(0, 200);
  if (opt.replyTo) msg.replyTo = String(opt.replyTo).slice(0, 40);
  let repliedTo = null;
  await change(d => {
    mergeInvoiced(d, db);
    const t = d.threads[r.id] || (d.threads[r.id] = Object.assign({ msgs: [], reads: {}, createdAt: msg.at }, r));
    if (msg.replyTo) { const o = t.msgs.find(x => x.id === msg.replyTo); if (!o) delete msg.replyTo; else repliedTo = o; }
    t.msgs.push(msg); t.msgs.sort((a, b) => a.at.localeCompare(b.at)); if (t.msgs.length > 1000) t.msgs = t.msgs.slice(-1000);
    t.reads = t.reads || {}; t.reads[user.id] = msg.at;
  });
  // phone notification to everyone else in the conversation
  try {
    const keys = await getStore({ name: 'til-config', consistency: 'strong' }).get('vapid', { type: 'json' });
    if (keys) {
      const t = { kind: r.kind, members: r.members || [], jobType: r.jobType, jobId: r.jobId }, cur = (await load()).data, prefs = cur.prefs || {};
      const thr = cur.threads[r.id] || { msgs: [] };
      const nightFor = sub => { let h; try { h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: sub.tz || 'America/St_Vincent' }).format(new Date())); } catch (e) { h = new Date(Date.now() - 4 * 3600000).getUTCHours(); } return h >= 22 || h < 6; };
      const to = members(db, t).filter(id => id !== user.id).filter(id => {
        const p = Object.assign({ team: 'all', jobs: 'all', quiet: false }, prefs[id] || {}), u = db.users.find(x => x.id === id) || {};
        if (r.kind === 'team') return p.team === 'all' || (p.team === 'mention' && new RegExp('@' + String(u.name || '').split(' ')[0], 'i').test(body));
        if (r.kind === 'job' && p.jobs === 'mine') return u.role === 'driver' || thr.msgs.some(m => m.by === id);
        return true;
      });
      const tt = r.kind === 'team' ? 'Team' : r.kind === 'direct' ? user.name : (jobInfo(db, r.jobType, r.jobId) || {}).title || 'Job';
      const quietOn = id => Object.assign({ quiet: false }, prefs[id] || {}).quiet;
      const subs = (db.pushSubs || []).filter(s0 => to.includes(s0.userId) && (s0.prefs || {}).messages !== false && !(quietOn(s0.userId) && nightFor(s0)));
      if (!subs.length) return { id: r.id };
      await sendToSubs(db, subs, { title: r.kind === 'direct' ? user.name : tt + ' \u00b7 ' + user.name.split(' ')[0], body: (repliedTo ? 'Replied to ' + (repliedTo.by === user.id ? 'their own message' : nameOf(db, repliedTo.by).split(' ')[0]) + ': ' : '') + (body ? body.slice(0, 140) : 'Sent a photo'), url: '/#/thread/' + encodeURIComponent(r.id), kind: 'message', tag: 'msg-' + msg.id, msg: msg.id }, keys);
    }
  } catch (e) { console.error('message push', e.message); }
  return { id: r.id };
}

/** React to a message (one reaction each; the same again removes it). */
export async function react(db, user, ref, msgId, e) {
  const r = resolve(db, user, ref);
  if (!canSee(db, user, Object.assign({ members: r.members || [] }, r))) throw new AppError('This conversation is not available to you.', 403);
  if (!['\ud83d\udc4d', '\u2713', '\ud83d\ude4f', '\u2764\ufe0f'].includes(e)) throw new AppError('That reaction is not available.');
  await change(d => { const t = d.threads[r.id], m = t && t.msgs.find(x => x.id === msgId); if (!m) throw new AppError('That message no longer exists.');
    const had = (m.reacts || []).find(x => x.by === user.id); m.reacts = (m.reacts || []).filter(x => x.by !== user.id); if (!had || had.e !== e) m.reacts.push({ e, by: user.id }); });
  return { id: r.id };
}
/** Pin one message to the top of a conversation (pinning it again unpins it). */
export async function pin(db, user, ref, msgId) {
  const r = resolve(db, user, ref);
  if (!canSee(db, user, Object.assign({ members: r.members || [] }, r))) throw new AppError('This conversation is not available to you.', 403);
  await change(d => { const t = d.threads[r.id]; if (!t || !t.msgs.some(m => m.id === msgId)) throw new AppError('That message no longer exists.'); t.pinned = t.pinned === msgId ? '' : msgId; });
  return { id: r.id };
}
/** Search every conversation this person can see. */
export async function search(db, user, q) {
  q = String(q || '').trim().toLowerCase(); if (q.length < 2) return [];
  await tidy(db);
  const { data } = await load(), out = [];
  Object.values(data.threads).filter(t => canSee(db, user, t)).forEach(t => t.msgs.forEach(m => { if ((m.text || '').toLowerCase().includes(q)) out.push(Object.assign({ id: t.id, kind: t.kind, msg: { by: nameOf(db, m.by), text: m.text, at: m.at } }, titleFor(db, user, t))); }));
  return out.sort((a, b) => b.msg.at.localeCompare(a.msg.at)).slice(0, 50);
}
/** Each person's message notification settings. */
export async function getPrefs(user) { const { data } = await load(); return Object.assign({ team: 'all', jobs: 'all', quiet: false }, (data.prefs || {})[user.id] || {}); }
export async function setPrefs(user, p) {
  const clean = { team: ['all', 'mention', 'mute'].includes(p.team) ? p.team : 'all', jobs: ['all', 'mine'].includes(p.jobs) ? p.jobs : 'all', quiet: p.quiet === true };
  await change(d => { d.prefs = d.prefs || {}; d.prefs[user.id] = clean; }); return clean;
}
/** Which booking(s) a job conversation is about. */
export function jobBookings(db, ref) {
  const m = String(ref || '').match(/^job:(invoice|booking):(.+)$/); if (!m) return { bookings: [], target: null };
  if (m[1] === 'booking') { const b = db.bookings.find(x => x.id === m[2]); if (b && b.invoiceId) return { bookings: db.bookings.filter(x => x.invoiceId === b.invoiceId), target: { kind: 'invoice', id: b.invoiceId } }; return { bookings: b ? [b] : [], target: b ? { kind: 'booking', id: b.id } : null }; }
  return { bookings: db.bookings.filter(x => x.invoiceId === m[2]), target: { kind: 'invoice', id: m[2] } };
}
