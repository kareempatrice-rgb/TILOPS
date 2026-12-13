// The app's single server endpoint: /api
import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from '@simplewebauthn/server';
import { mailConfigured, mailFrom, sendMail } from '../lib/mail.mjs';
import { logSent, sentLog } from '../lib/once.mjs';
import { emailSummary, emailYearEnd, monthlyBackup, buildYearPdf, buildPeriodPdf, buildWorkbook, scopeDb, emailReport, logoDataUrl, monthLabel } from '../lib/reports.mjs';
import { driveConfigured } from '../lib/drive.mjs';
import { toolSpecs, runTool, isWrite } from '../lib/cos-tools.mjs';
import { listThreads, openThread, sendMessage, react, pin, search, getPrefs, setPrefs, jobBookings, STATUSES } from '../lib/messages.mjs';
import { makeBrief, readReceipt } from '../lib/autopilot.mjs';
import { website as siteSeed } from '../lib/site.mjs';
import { emptyDb, normalise, DRIVER_ACTIONS, OTHER_ACTIONS, actions, clientView, inboxAdd, assignPastDrivers, setupOwner, login, makeToken, readToken, publicUser, AppError, addSession, deviceName, inviteByCode, acceptInvite } from '../lib/core.mjs';

const KEY = 'db';
const store = () => getStore({ name: 'til-data', consistency: 'strong' });

async function readDb() {
  const res = await store().getWithMetadata(KEY, { type: 'json' });
  return res ? { db: normalise(res.data), etag: res.etag } : { db: emptyDb(), etag: null };
}

// Read, change, and save with a version check, retrying if someone else saved first.
async function mutate(fn) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { db, etag } = await readDb();
    const result = fn(db);
    const opts = etag ? { onlyIfMatch: etag } : { onlyIfNew: true };
    const saved = await store().setJSON(KEY, db, opts);
    if (saved && saved.modified !== false) return { db, result };
    await new Promise(r => setTimeout(r, 120 + Math.random() * 200));
  }
  throw new AppError('Someone else is saving at the same moment. Please try again.', 409);
}

// Reads a setting from Netlify, trying both ways Netlify exposes it to functions.
function env(name) {
  try { const v = globalThis.Netlify && globalThis.Netlify.env && globalThis.Netlify.env.get(name); if (v) return String(v).trim(); } catch (e) {}
  return process.env[name] ? String(process.env[name]).trim() : '';
}

// The key that signs people's sign-ins. Uses SESSION_SECRET if it is set properly;
// otherwise the app creates its own random key once and keeps it in private storage.
let cachedSecret = null;
async function sessionSecret() {
  const fromEnv = env('SESSION_SECRET');
  if (fromEnv.length >= 32) return fromEnv;
  if (cachedSecret) return cachedSecret;
  const cfg = getStore({ name: 'til-config', consistency: 'strong' });
  let s = await cfg.get('session-secret', { type: 'text' });
  if (!s) {
    s = crypto.randomBytes(48).toString('hex');
    const res = await cfg.set('session-secret', s, { onlyIfNew: true });
    if (res && res.modified === false) s = await cfg.get('session-secret', { type: 'text' });
  }
  cachedSecret = s;
  return s;
}

// Short-lived signed notes (used to remember a Face ID challenge between two requests).
function signNote(obj, secret) {
  const body = Buffer.from(JSON.stringify(obj)).toString('base64url');
  return body + '.' + crypto.createHmac('sha256', secret).update(body).digest('base64url');
}
function readNote(tok, secret) {
  const [body, sig] = String(tok || '').split('.');
  if (!body || !sig) return null;
  const expect = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  if (sig.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
  const o = JSON.parse(Buffer.from(body, 'base64url').toString());
  return o && o.e > Date.now() ? o : null;
}

// Keys that let the server send notifications to phones. Created once, kept privately.
let cachedVapid = null;
async function vapidKeys() {
  if (cachedVapid) return cachedVapid;
  const cfg = getStore({ name: 'til-config', consistency: 'strong' });
  let k = await cfg.get('vapid', { type: 'json' });
  if (!k) {
    const webpush = (await import('web-push')).default;
    k = webpush.generateVAPIDKeys();
    const res = await cfg.setJSON('vapid', k, { onlyIfNew: true });
    if (res && res.modified === false) k = await cfg.get('vapid', { type: 'json' });
  }
  cachedVapid = k;
  return k;
}

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
});

/** Plain-English reasons for email failures, instead of a general server error. */
function mailProblem(err) {
  if (!err || err instanceof AppError) return '';
  const m = String(err.message || ''), code = err.code || '', rc = err.responseCode || 0;
  if (/Email is not set up yet/.test(m)) return 'Email is not set up yet. Add GMAIL_ADDRESS and GMAIL_APP_PASSWORD in Netlify (Site configuration, Environment variables), then redeploy.';
  if (code === 'EAUTH' || rc === 535 || rc === 534) return 'Gmail refused to sign in. In Netlify, check GMAIL_ADDRESS and that GMAIL_APP_PASSWORD is the 16-letter app password (not your normal Gmail password), then redeploy.';
  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ECONNRESET'].includes(code)) return 'Could not reach Gmail just now. Please try again in a minute.';
  if (rc === 552 || /size/i.test(m) && rc >= 500) return 'Gmail would not accept the email because the attachment is too large.';
  if (code === 'EENVELOPE' || rc === 553 || rc === 550) return 'Gmail would not send to one of the report addresses. Check them under Reports, Financial Reports.';
  return '';
}

export default async (req) => {
  if (req.method !== 'POST') return json({ ok: false, error: 'Use POST.' }, 405);
  const secret = await sessionSecret();

  let body;
  try { body = await req.json(); } catch { return json({ ok: false, error: 'Bad request.' }, 400); }
  const action = String(body.action || '');

  try {
    if (action === 'status') {
      const { db } = await readDb();
      return json({ ok: true, setUp: db.users.length > 0 });
    }

    if (action === 'setup') {
      const code = env('SETUP_CODE');
      if (!code) throw new AppError('The server cannot see SETUP_CODE. In Netlify, check the variable is on this project with the Functions scope and a Production value, then redeploy.');
      if (String(body.setupCode || '').trim() !== code) throw new AppError('That setup code is not right.', 401);
      let sid = '';
      const { result: user } = await mutate(db => { const u = setupOwner(db, body); sid = addSession(db, u.id, deviceName(req.headers.get('user-agent'))); return u; });
      return json({ ok: true, token: makeToken(user, secret, 60, sid) });
    }

    if (action === 'login') {
      let outcome;
      let sid = '';
      await mutate(db => { outcome = login(db, body); if (outcome.ok) sid = addSession(db, outcome.user.id, deviceName(req.headers.get('user-agent'))); });
      if (!outcome.ok) throw outcome.error;
      return json({ ok: true, token: makeToken(outcome.user, secret, 60, sid), mustChange: !!outcome.user.mustChange });
    }

    // ---- invitations: open without signing in, using the single-use code ----
    if (action === 'inviteInfo') {
      const { db: cur } = await readDb(); const inv = inviteByCode(cur, body.code);
      return json({ ok: true, valid: !!inv, name: inv ? inv.name : '', role: inv ? inv.role : '', business: cur.settings.businessName });
    }
    if (action === 'acceptInvite') {
      let sid = '';
      const { result: u } = await mutate(db => { const nu = acceptInvite(db, body); sid = addSession(db, nu.id, deviceName(req.headers.get('user-agent'))); return nu; });
      return json({ ok: true, token: makeToken(u, secret, 60, sid) });
    }

    // ---- Face ID / fingerprint sign-in (passkeys) ----
    const site = new URL(req.url); const rpID = site.hostname, origin = site.origin;
    if (action === 'passkeyLoginStart') {
      const opts = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
      return json({ ok: true, options: opts, note: signNote({ c: opts.challenge, e: Date.now() + 5 * 60000 }, secret) });
    }
    if (action === 'passkeyLoginFinish') {
      const n = readNote(body.note, secret);
      if (!n) throw new AppError('That took too long. Try again.', 401);
      const resp = body.response || {};
      let outUser = null;
      // verification is asynchronous, so it runs outside the save loop
      const { db: cur } = await readDb();
      const user = cur.users.find(u => u.active !== false && (u.passkeys || []).some(k => k.id === resp.id));
      if (!user) throw new AppError('This device is not set up for Face ID sign-in. Sign in with your password.', 401);
      const key = user.passkeys.find(k => k.id === resp.id);
      let v;
      try {
        v = await verifyAuthenticationResponse({ response: resp, expectedChallenge: n.c, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
          credential: { id: key.id, publicKey: Buffer.from(key.publicKey, 'base64url'), counter: key.counter || 0, transports: key.transports } });
      } catch (e) { throw new AppError('Face ID sign-in could not be checked. Sign in with your password.', 401); }
      if (!v.verified) throw new AppError('Face ID sign-in failed.', 401);
      await mutate(db => { const u = db.users.find(x => x.id === user.id); const k = u.passkeys.find(x => x.id === key.id); k.counter = v.authenticationInfo.newCounter; k.lastUsed = new Date().toISOString(); u.lastLogin = k.lastUsed; outUser = u; });
      let sid = '';
      await mutate(db => { sid = addSession(db, outUser.id, deviceName(req.headers.get('user-agent')) + ' (Face ID)'); });
      return json({ ok: true, token: makeToken(outUser, secret, 60, sid), mustChange: !!outUser.mustChange });
    }

    // Everything below needs a signed-in user.
    const { db: current } = await readDb();
    const user = readToken(current, body.token, secret);
    if (!user) return json({ ok: false, error: 'SIGNED_OUT' }, 401);

    if (action === 'load') {
      if (['owner', 'member', 'admin'].includes(user.role) && !((current.settings.migrations || {}).charles001to060)) {
        const { db } = await mutate(d => { assignPastDrivers(d, d.users.find(u => u.id === user.id) || user); });
        return json({ ok: true, data: clientView(db, db.users.find(u => u.id === user.id) || user) });
      }
      return json({ ok: true, data: clientView(current, user) });
    }

    // Files (photos, receipts, dockets) are kept in their own store.
    if (user.role === 'driver' && ['uploadFile', 'deleteFile'].includes(action) && !(body.target && ['booking', 'fuel', 'incident'].includes(body.target.kind))) throw new AppError('Drivers can attach files to jobs only.', 403);
    if (user.role === 'other' && ['uploadFile', 'deleteFile', 'restoreBackup', 'sendBackupNow', 'sendYearEnd'].includes(action)) throw new AppError('Your access is view only.', 403);
    if (user.role === 'driver' && ['listBackups', 'restoreBackup'].includes(action)) throw new AppError('Your access does not include that.', 403);
    if (action === 'uploadFile') {
      const f = body.file || {};
      const data = String(f.data || '');
      if (!data) throw new AppError('No file received.');
      if (data.length > 5_500_000) throw new AppError('That file is too large. Keep files under 4 MB.');
      const id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      await getStore({ name: 'til-files', consistency: 'strong' }).set(id, data, { metadata: { type: String(f.type || ''), name: String(f.name || '') } });
      const { db } = await mutate(db => { const me = db.users.find(u => u.id === user.id); return actions.addAttachment(db, me, { target: body.target, file: { id, name: f.name, type: f.type, docType: f.docType, expires: f.expires, size: Math.round(data.length * 0.75) } }); });
      return json({ ok: true, result: { id }, data: clientView(db, db.users.find(u => u.id === user.id)) });
    }
    // ---- Messages (every role; what each person can see is decided in lib/messages.mjs) ----
    if (action === 'msgList') return json({ ok: true, messages: await listThreads(current, user) });
    if (action === 'msgOpen') return json({ ok: true, thread: await openThread(current, user, body.id) });
    if (action === 'msgSend') {
      let photoId = '', saved = false, note = '';
      const isJob = /^job:/.test(String(body.id || '')), jb = isJob ? jobBookings(current, body.id) : { bookings: [], target: null };
      if (body.photo) {
        const data = String(body.photo);
        if (!/^data:image\//.test(data) || data.length > 5_500_000) throw new AppError('That photo could not be sent. Try a smaller one.');
        photoId = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        const type = (data.match(/^data:([^;]+);/) || [])[1] || 'image/jpeg';
        await getStore({ name: 'til-files', consistency: 'strong' }).set(photoId, data, { metadata: { type, name: 'Photo from Messages' } });
        // a photo in a job conversation is also kept with the job (invoice for the office; the booking for drivers)
        if (isJob && jb.target) {
          const tg = user.role === 'driver' ? (jb.bookings[0] ? { kind: 'booking', id: jb.bookings[0].id } : null) : jb.target;
          if (tg) { try { await mutate(d => { const me = d.users.find(u => u.id === user.id); actions.addAttachment(d, me, { target: tg, file: { id: photoId, name: 'Photo from Messages ' + new Date().toISOString().slice(0, 10) + '.jpg', type, size: data.length, docType: 'Delivery photo' } }); }); saved = true; } catch (e) { console.error('attach', e.message); } }
        }
      }
      // job updates also update the job itself
      if (body.status && isJob) {
        if (!STATUSES[body.status]) throw new AppError('That update is not available.');
        if (body.status === 'delivered') {
          const open = jb.bookings.filter(b => ['Booked', 'Tentative'].includes(b.status));
          if (open.length) { const { db: d2 } = await mutate(d => { const me = d.users.find(u => u.id === user.id); const out = []; open.forEach(b => { const r0 = actions.setBookingStatus(d, me, { id: b.id, status: 'Done', note: 'Delivered (from Messages)' }); if (r0 && r0.linked) out.push(r0.linked); }); return out; });
            const inv = d2.invoices.find(i => jb.bookings.some(b => d2.bookings.find(x => x.id === b.id && x.invoiceId === i.id)));
            note = 'Job marked done' + (inv ? '; invoice #' + String(inv.no).padStart(3, '0') + (open.some(b => !b.invoiceId) ? ' raised' : ' already raised') : '') + '.';
          } else note = jb.bookings.length ? 'Job already marked done.' : '';
        }
        if (body.status === 'delayed' && jb.bookings.length) await mutate(d => { jb.bookings.forEach(b0 => { const b = d.bookings.find(x => x.id === b0.id); if (b) b.notes = (b.notes ? b.notes + '\n' : '') + user.name + ': ' + String(body.text || 'Delayed').slice(0, 300); }); });
      }
      const text = body.status ? (String(body.text || STATUSES[body.status]) + (note ? ' ' + note : '')) : body.text;
      const r = await sendMessage(current, user, body.id, text, photoId, { status: body.status || '', asCos: !!body.asCos, customer: body.customer || '', at: body.at || '', saved, action: body.cosAction || '', replyTo: body.replyTo || '' });
      const fresh = (await readDb()).db;
      return json({ ok: true, thread: await openThread(fresh, user, body.id), data: clientView(fresh, fresh.users.find(u => u.id === user.id) || user) });
    }
    if (action === 'msgReact') { const r = await react(current, user, body.id, body.msgId, body.e); return json({ ok: true, thread: await openThread(current, user, r.id) }); }
    if (action === 'msgPin') { const r = await pin(current, user, body.id, body.msgId); return json({ ok: true, thread: await openThread(current, user, r.id) }); }
    if (action === 'msgSearch') return json({ ok: true, hits: await search(current, user, body.q) });
    if (action === 'msgPrefs') return json({ ok: true, prefs: body.prefs ? await setPrefs(user, body.prefs) : await getPrefs(user) });
    // ---- Website content: photos for Fleet News and the gallery ----
    if (action === 'webInit') {
      if (!['owner', 'member', 'admin'].includes(user.role)) throw new AppError('Your access does not include that.', 403);
      const { db } = await mutate(d => { siteSeed(d); });
      return json({ ok: true, data: clientView(db, db.users.find(u => u.id === user.id)) });
    }
    if (action === 'sendSampleReview') {
      if (!['owner', 'member', 'admin'].includes(user.role)) throw new AppError('Your access does not include that.', 403);
      const { db } = await readDb();
      const { reviewEmail, placeIdFor, reviewSettings } = await import('../lib/customer-mail.mjs');
      const job = { date: new Date(Date.now() - 4 * 3600000 - 86400000).toISOString().slice(0, 10), route: 'SVG → Union Island', load: 'Blocks' };
      const m = reviewEmail(db, { name: user.name || 'Kareem' }, job, await placeIdFor(reviewSettings(db.settings).url));
      await sendMail({ to: db.settings.email || mailFrom(), customer: true, fromName: 'Trans Island Logistics', replyTo: db.settings.email || undefined, subject: '[Sample] ' + m.subject, html: m.html, text: m.text });
      return json({ ok: true, result: { to: db.settings.email || mailFrom() } });
    }
    if (action === 'sendSampleReceipt') {
      if (!['owner', 'member', 'admin'].includes(user.role)) throw new AppError('Your access does not include that.', 403);
      const M = await import('../lib/mail.mjs');
      if (!M.businessMailConfigured()) throw new AppError('The business email is not set up yet.');
      const want = String(body.to || '').trim();
      if (want && !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(want)) throw new AppError('That email address does not look right.');
      const { db } = await readDb();
      // the most recent paid invoice makes the most realistic sample
      let best = null; (db.invoices || []).filter(i => !i.void && i.payments && i.payments.length).forEach(i => i.payments.forEach(p => { if (!best || p.date > best.p.date) best = { inv: i, p }; }));
      if (!best) throw new AppError('No invoice has been paid yet, so there is nothing to show in a sample.');
      const c = db.clients.find(x => x.id === best.inv.clientId) || { name: 'Customer' };
      const CM = await import('../lib/customer-mail.mjs'), SP = await import('../lib/statementpdf.mjs'), ST = await import('../lib/statements.mjs');
      const m = CM.receiptEmail(db, c, best.inv, best.p, ST.accountUrl(c));
      const pdf = SP.buildReceiptPdf(db, c, best.inv, best.p, await logoDataUrl());
      const to = want || db.settings.email || mailFrom();
      await M.sendMail({ to, customer: true, businessOnly: true, fromName: 'Trans Island Logistics', replyTo: db.settings.email || undefined, subject: '[Sample] ' + m.subject, html: m.html, text: m.text,
        attachments: [{ filename: 'Receipt ' + String(best.inv.no).padStart(3, '0') + '.pdf', content: pdf, contentType: 'application/pdf' }] });
      return json({ ok: true, result: { to, name: c.name } });
    }
    if (action === 'sendStatementNow' || action === 'sendSampleStatement') {
      if (!['owner', 'member', 'admin'].includes(user.role)) throw new AppError('Your access does not include that.', 403);
      const M = await import('../lib/mail.mjs');
      if (!M.businessMailConfigured()) throw new AppError('The business email is not set up yet. Statements only go out from the business address, never a personal Gmail.');
      const S = await import('../lib/statements.mjs');
      let { db } = await readDb();
      const sample = action === 'sendSampleStatement';
      const pick = sample ? (body.clientId ? db.clients.find(c => c.id === body.clientId) : (S.pickStatements(db)[0] || {}).client) : db.clients.find(c => c.id === body.clientId);
      if (!pick) throw new AppError(sample ? 'No customer owes anything right now, so there is nothing to show in a sample.' : 'That customer no longer exists.');
      if (S.statementData(db, pick).balance <= 0.009) throw new AppError(pick.name + ' has nothing outstanding, so there is no statement to send.');
      if (!sample && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(pick.email || '').trim())) throw new AppError('Add an email address for ' + pick.name + ' first.');
      if (!pick.portalKey) ({ db } = await mutate(d => { const c = d.clients.find(x => x.id === pick.id); if (c) S.ensurePortalKey(c); }));
      const want = String(body.to || '').trim();
      if (sample && want && !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(want)) throw new AppError('That email address does not look right.');
      const c = db.clients.find(x => x.id === pick.id), to = sample ? (want || db.settings.email || mailFrom()) : '';
      const r = await S.sendStatement(db, c, { to, sample, logo: await logoDataUrl() });
      if (!sample) ({ db } = await mutate(d => S.recordStatements(d, [r], user.name)));
      return json({ ok: true, result: { to: to || c.email, name: c.name }, data: clientView(db, db.users.find(u => u.id === user.id)) });
    }
    if (action === 'webPhoto') {
      if (!['owner', 'member', 'admin'].includes(user.role)) throw new AppError('Your access does not include that.', 403);
      const data = String(body.photo || '');
      if (!/^data:image\/(jpeg|png|webp);base64,/.test(data) || data.length > 5_500_000) throw new AppError('That photo could not be used. Try a smaller one.');
      const id = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      await getStore({ name: 'til-files', consistency: 'strong' }).set(id, data, { metadata: { type: (data.match(/^data:([^;]+);/) || [])[1], name: 'Website photo' } });
      return json({ ok: true, result: { id } });
    }
    if (action === 'getFile') {
      const r = await getStore({ name: 'til-files', consistency: 'strong' }).getWithMetadata(String(body.id || ''), { type: 'text' });
      if (!r) throw new AppError('That file was not found.');
      return json({ ok: true, file: { data: r.data, type: r.metadata && r.metadata.type, name: r.metadata && r.metadata.name } });
    }
    if (action === 'deleteFile') {
      const { db } = await mutate(db => { const me = db.users.find(u => u.id === user.id); return actions.removeAttachment(db, me, { target: body.target, fileId: body.id }); });
      await getStore({ name: 'til-files', consistency: 'strong' }).delete(String(body.id || ''));
      return json({ ok: true, data: clientView(db, db.users.find(u => u.id === user.id)) });
    }

    if (action === 'listBackups' || action === 'restoreBackup') {
      if (!['owner', 'member', 'admin'].includes(user.role)) throw new AppError('Your access does not include that.', 403);
      if (action === 'restoreBackup' && user.role === 'admin') throw new AppError('Only a partner can restore a backup.', 403);
      const backups = getStore({ name: 'til-backups', consistency: 'strong' });
      if (action === 'listBackups') {
        const { blobs } = await backups.list();
        return json({ ok: true, backups: blobs.map(b => b.key).sort().reverse() });
      }
      const snap = await backups.get(String(body.key || ''), { type: 'json' });
      if (!snap) throw new AppError('That backup was not found.');
      const { db } = await mutate(db => {
        const keepUsers = db.users; // never roll back passwords and access
        Object.keys(db).forEach(k => delete db[k]);
        Object.assign(db, snap, { users: keepUsers });
        db.audit.unshift({ at: new Date().toISOString(), by: user.name, action: 'Restored backup', ref: body.key });
      });
      return json({ ok: true, data: clientView(db, user) });
    }

    if (action === 'passkeyRegStart') {
      const opts = await generateRegistrationOptions({ rpName: 'TIL Ops', rpID, userName: user.username, userDisplayName: user.name,
        userID: new TextEncoder().encode(user.id), attestationType: 'none',
        excludeCredentials: (user.passkeys || []).map(k => ({ id: k.id, transports: k.transports })),
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' } });
      return json({ ok: true, options: opts, note: signNote({ c: opts.challenge, u: user.id, e: Date.now() + 5 * 60000 }, secret) });
    }
    if (action === 'passkeyRegFinish') {
      const n = readNote(body.note, secret);
      if (!n || n.u !== user.id) throw new AppError('That took too long. Try again.');
      let v;
      try { v = await verifyRegistrationResponse({ response: body.response, expectedChallenge: n.c, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true }); }
      catch (e) { throw new AppError('This device could not be set up: ' + (e.message || 'unknown error')); }
      if (!v.verified) throw new AppError('This device could not be set up.');
      const c = v.registrationInfo.credential;
      const { db } = await mutate(db => {
        const u = db.users.find(x => x.id === user.id);
        u.passkeys = (u.passkeys || []).filter(k => k.id !== c.id);
        u.passkeys.push({ id: c.id, publicKey: Buffer.from(c.publicKey).toString('base64url'), counter: c.counter || 0, transports: c.transports || [],
          name: String(body.name || 'This device').slice(0, 60), at: new Date().toISOString() });
      });
      return json({ ok: true, data: clientView(db, db.users.find(u => u.id === user.id)) });
    }
    if (action === 'passkeyList') {
      return json({ ok: true, passkeys: (user.passkeys || []).map(k => ({ id: k.id, name: k.name, at: k.at, lastUsed: k.lastUsed || '' })) });
    }
    if (action === 'passkeyRemove') {
      await mutate(db => { const u = db.users.find(x => x.id === user.id); u.passkeys = (u.passkeys || []).filter(k => k.id !== body.id); });
      const { db } = await readDb(); const me = db.users.find(u => u.id === user.id);
      return json({ ok: true, passkeys: (me.passkeys || []).map(k => ({ id: k.id, name: k.name, at: k.at, lastUsed: k.lastUsed || '' })) });
    }

    // ---- email: backups and year-end pack (Developer only, except downloading the pack) ----
    if (action === 'emailStatus') { const M = await import('../lib/mail.mjs'), staff = ['owner', 'member', 'admin'].includes(user.role);
      return json({ ok: true, configured: mailConfigured(), from: staff ? mailFrom() : '', business: M.businessMailConfigured(), businessFrom: staff ? M.businessFrom() : '', bounceWatch: !!env('RESEND_WEBHOOK_SECRET') }); }
    if (action === 'backupStatus') { if (!['owner', 'member', 'admin'].includes(user.role)) throw new AppError('Your access does not include that.', 403); return json({ ok: true, drive: driveConfigured(), email: mailConfigured() }); }
    if (['sendTestEmail', 'sendYearEnd', 'sendBackupNow'].includes(action)) {
      if (!['owner', 'member', 'admin'].includes(user.role)) throw new AppError('Your access does not include that.', 403);
      if (action === 'sendTestEmail') {
        await sendMail({ to: current.settings.backupEmails, subject: 'TIL Ops test email', text: 'Email from TIL Ops is working. Weekly backups and the year-end pack will arrive from this address.' });
        return json({ ok: true, to: current.settings.backupEmails });
      }
      if (action === 'sendBackupNow') { const r = await monthlyBackup(current, monthLabel(new Date())); return json({ ok: true, ...r }); }
      const year = parseInt(body.year, 10) || new Date().getFullYear() - 1;
      await emailYearEnd(current, year, current.settings.reportEmails);
      return json({ ok: true, to: current.settings.reportEmails, year });
    }
    // ---- Autopilot: scan a receipt, email a reminder, refresh the brief ----
    if (action === 'scanReceipt' || action === 'inboxEmail' || action === 'briefNow') {
      if (!['owner', 'member', 'admin'].includes(user.role)) throw new AppError('Your access does not include that.', 403);
      if (action === 'briefNow') { const b = await makeBrief(current); const { db } = await mutate(d => { d.brief = b; }); return json({ ok: true, data: clientView(db, db.users.find(u => u.id === user.id)) }); }
      if (action === 'scanReceipt') {
        const f = body.file || {}, data = String(f.data || '');
        if (!data) throw new AppError('No photo received.');
        if (data.length > 5_500_000) throw new AppError('That photo is too large.');
        const id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        await getStore({ name: 'til-files', consistency: 'strong' }).set(id, data, { metadata: { type: 'image/jpeg', name: 'Receipt photo.jpg' } });
        const raw = data.replace(/^data:[^,]+,/, ''), r = await readReceipt(raw, (data.match(/^data:([^;]+);/) || [])[1] || 'image/jpeg');
        const fields = { type: r.type === 'fuel' ? 'fuel' : 'expense', supplier: r.supplier || '', date: r.date || '', amount: r.amount || '', litres: r.litres || '', category: r.category || (r.type === 'fuel' ? 'Fuel' : 'Other'), description: r.description || r.supplier || '', truck: '', odometer: '' };
        const { db } = await mutate(d => { const me = d.users.find(u => u.id === user.id);
          return inboxAdd(d, { kind: 'receipt', key: 'rc:' + id, photoId: id, fields, title: 'Receipt' + (fields.supplier ? ': ' + fields.supplier : ''),
            sub: r.unread === 'nokey' ? 'Photo saved. Add the details below (reading receipts needs the AI key).' : r.unread ? 'Could not read it clearly. Check the details below.' : 'Read from a photo by ' + me.name + '. Add the truck' + (fields.type === 'fuel' ? ' and odometer' : '') + ', then approve.' }); });
        return json({ ok: true, data: clientView(db, db.users.find(u => u.id === user.id)) });
      }
      if (action === 'inboxEmail') {
        const it = (current.inbox || []).find(x => x.id === body.id);
        if (!it || it.kind !== 'collect') throw new AppError('That reminder is no longer in the Inbox.');
        if (!mailConfigured() && !(await import('../lib/mail.mjs')).businessMailConfigured()) throw new AppError('Email is not set up yet.');
        const to = String(body.to || it.email || '').trim();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) throw new AppError('Add the customer\'s email address first.');
        await sendMail({ to, customer: true, replyTo: current.settings.email || undefined, subject: 'Payment reminder from ' + current.settings.businessName, text: String(body.message || it.message).slice(0, 4000) });
        const { db } = await mutate(d => { const me = d.users.find(u => u.id === user.id); const i2 = (d.inbox || []).find(x => x.id === it.id); if (i2) i2.message = String(body.message || it.message).slice(0, 4000); return actions.inboxDecide(d, me, { id: it.id, decision: 'approve', edits: { channel: 'email' } }); });
        return json({ ok: true, data: clientView(db, db.users.find(u => u.id === user.id)) });
      }
    }
    // ---- Chief of Staff chat inside the app (Anthropic API; the key stays on the server) ----
    if (action === 'cosChat' || action === 'cosRun') {
      if (!['owner', 'member', 'admin'].includes(user.role)) throw new AppError('Your access does not include the Chief of Staff.', 403);
      const allow = Array.isArray(user.cosAllow) ? user.cosAllow : ['read', 'invoices', 'payments', 'costs', 'bookings', 'drivers', 'customers'];
      if (action === 'cosRun') {
        // Runs what the Chief of Staff asked for. Anything that records something must have been confirmed by the person on screen.
        const calls = Array.isArray(body.calls) ? body.calls.slice(0, 8) : [];
        const results = [];
        for (const c of calls) {
          if (isWrite(c.name) && c.confirmed !== true) { results.push({ type: 'tool_result', tool_use_id: c.id, content: 'The user chose not to do this.' }); continue; }
          try { const out = await runTool(c.name, c.input || {}, { user, allow }, { readDb, mutate }); results.push({ type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(out) }); }
          catch (e) { if (!(e instanceof AppError)) console.error(e); results.push({ type: 'tool_result', tool_use_id: c.id, is_error: true, content: e instanceof AppError ? e.message : 'The app could not complete that: ' + (e && e.message || 'error') }); }
        }
        try { const R = await import('../lib/receipts.mjs'); await R.flushReceipts({ readDb, mutate }); } catch (e) { console.error('receipts', e.message); }
        const fresh = await readDb(), me = fresh.db.users.find(u => u.id === user.id) || user;
        return json({ ok: true, results, data: clientView(fresh.db, me) });
      }
      const apiKey = env('ANTHROPIC_API_KEY');
      if (!apiKey) throw new AppError('The Chief of Staff chat is not switched on yet. Add ANTHROPIC_API_KEY in Netlify (Project configuration, Environment variables), then redeploy.');
      // A daily ceiling on chat turns keeps the running cost predictable
      const cfg = getStore({ name: 'til-config', consistency: 'strong' }), day = new Date().toISOString().slice(0, 10), ukey = 'cos-usage:' + day;
      const used = (await cfg.get(ukey, { type: 'json' })) || { n: 0 }, limit = parseInt(env('COS_DAILY_LIMIT') || '300', 10);
      if (used.n >= limit) throw new AppError('The Chief of Staff has reached today\'s limit of ' + limit + ' replies. It resets at midnight (UTC).');
      const msgs = (Array.isArray(body.messages) ? body.messages : []).slice(-40);
      if (!msgs.length || msgs[0].role !== 'user') throw new AppError('Start with a question.');
      const today = new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
      const system = 'You are the Chief of Staff for ' + current.settings.businessName + ', a two-truck inter-island haulage business in St Vincent and the Grenadines, working inside its operations app (TIL Ops) for ' + user.name + '. ' +
        'Today is ' + today + ' (St Vincent time). Amounts are East Caribbean dollars, written EC$. Use the tools to look things up rather than guessing; use get_reference_data for exact route, truck, driver and customer names. ' +
        'When you call a tool that records or sends something, the app shows the person a confirmation card with the details and only runs it if they confirm, so state clearly what you are about to do in one or two sentences before calling it. ' +
        'Be brief and direct, like a capable assistant on a phone screen: short paragraphs, simple lists where useful, no filler. If something cannot be done with the tools (deleting, cancelling, restoring, reopening months, team access, partner shares), say it is done in the app and where.' +
        (current.settings.cosRules ? '\n\nHouse rules set by the partners (follow these):\n' + current.settings.cosRules : '');
      let r;
      try {
        r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
          body: JSON.stringify({ model: env('ANTHROPIC_MODEL') || 'claude-sonnet-5-5', max_tokens: 1500, system, tools: toolSpecs(allow), messages: msgs }) });
      } catch (e) { throw new AppError('Could not reach the Chief of Staff just now. Please try again.'); }
      const out = await r.json().catch(() => ({}));
      if (!r.ok) {
        console.error('Anthropic API', r.status, out && out.error);
        throw new AppError(r.status === 401 ? 'The Anthropic API key was not accepted. Check ANTHROPIC_API_KEY in Netlify.' : r.status === 429 || r.status === 529 ? 'The Chief of Staff is busy. Please try again in a moment.' : r.status === 400 && /credit|billing/i.test(JSON.stringify(out)) ? 'The Anthropic account has no credit. Add credit in the Anthropic Console.' : 'The Chief of Staff could not reply (' + r.status + ').');
      }
      used.n++; await cfg.setJSON(ukey, used);
      return json({ ok: true, content: out.content || [], stop: out.stop_reason, usedToday: used.n, limit });
    }
    if (action === 'sentLog') {
      if (!['owner', 'member', 'admin'].includes(user.role)) throw new AppError('Your access does not include that.', 403);
      return json({ ok: true, log: (await sentLog()).slice(0, 20) });
    }
    if (action === 'emailSummary') {
      if (user.role === 'driver' || user.role === 'other') throw new AppError('Your access does not include that.', 403);
      if (!current.settings.reportEmails) throw new AppError('Add report email addresses first.');
      if (!mailConfigured()) throw new AppError('Email is not set up yet. Add GMAIL_ADDRESS and GMAIL_APP_PASSWORD in Netlify (Site configuration, Environment variables), then redeploy.');
      const r = await emailSummary(current, body.kind === 'monthly' ? 'monthly' : 'weekly', current.settings.reportEmails);
      await logSent({ what: (body.kind === 'monthly' ? 'Monthly' : 'Weekly') + ' report, ' + r.label, how: 'Sent from the app by ' + user.name, to: r.to });
      return json({ ok: true, to: r.to, label: r.label });
    }
    if (action === 'verifyBackup') {
      if (!['owner', 'member', 'admin'].includes(user.role)) throw new AppError('Your access does not include that.', 403);
      const store = getStore({ name: 'til-backups', consistency: 'strong' });
      const { blobs } = await store.list(); const key = blobs.map(b => b.key).sort().pop();
      if (!key) throw new AppError('No backups found yet.');
      const copy = await store.get(key, { type: 'json' });
      const counts = {}; ['invoices', 'clients', 'expenses', 'startup', 'capital', 'bookings', 'fuel', 'reminders', 'users'].forEach(k => { counts[k] = Array.isArray(copy && copy[k]) ? copy[k].length : -1; });
      const okAll = Object.values(counts).every(n => n >= 0) && counts.users > 0;
      const result = { at: new Date().toISOString(), key, ok: okAll, counts };
      await mutate(db => { db.settings.lastBackupCheck = result; });
      return json({ ok: true, result });
    }
    if (action === 'reportPdf' || action === 'reportXlsx' || action === 'emailReport') {
      if (user.role === 'driver') throw new AppError('Your access does not include that.', 403);
      const opt = { from: String(body.from || '').slice(0, 10), to: String(body.to || '').slice(0, 10), title: String(body.title || 'Financial Report').slice(0, 60), label: String(body.label || '').slice(0, 40), scope: String(body.scope || 'all').slice(0, 40) };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(opt.from) || !/^\d{4}-\d{2}-\d{2}$/.test(opt.to)) throw new AppError('Choose the reporting period.');
      const fname = 'TIL-' + (opt.title + ' ' + opt.label).trim().replace(/\s+/g, '-');
      if (action === 'reportPdf') return json({ ok: true, file: { name: fname + '.pdf', base64: buildPeriodPdf(current, opt, await logoDataUrl()).toString('base64') } });
      if (action === 'reportXlsx') return json({ ok: true, file: { name: fname + '.xlsx', base64: buildWorkbook(scopeDb(current, opt.scope), null, opt.from, opt.to).toString('base64') } });
      if (user.role === 'other') throw new AppError('Your access is view only.', 403);
      if (!current.settings.reportEmails) throw new AppError('Add report email addresses first.');
      const r = await emailReport(current, opt, current.settings.reportEmails);
      return json({ ok: true, to: current.settings.reportEmails, status: r.status });
    }
    if (action === 'yearEndPdf') {
      if (user.role === 'driver') throw new AppError('Your access does not include that.', 403);
      const year = parseInt(body.year, 10) || new Date().getFullYear();
      const pdf = buildYearPdf(current, year, await logoDataUrl());
      return json({ ok: true, file: { name: 'TIL-Year-End-' + year + '.pdf', base64: pdf.toString('base64') } });
    }

    if (action === 'pushKey') return json({ ok: true, key: (await vapidKeys()).publicKey });
    if (action === 'testPush') {
      const { sendToUser } = await import('../lib/push.mjs');
      const n = await sendToUser(current, user.id, { title: 'TIL Ops', body: 'Notifications are working on this device. Tap to open your notification settings.', url: '/#/notify' }, await vapidKeys());
      return json({ ok: true, sent: n });
    }

    const handler = actions[action];
    if (!handler) throw new AppError('Unknown action.');
    if (user.role === 'driver' && DRIVER_ACTIONS.indexOf(action) < 0) throw new AppError('Your access does not include that. Ask the office.', 403);
    if (user.role === 'other' && OTHER_ACTIONS.indexOf(action) < 0) throw new AppError('Your access is view only.', 403);
    if (action === 'revokeSession') body.current = user._sid || '';
    let { db, result } = await mutate(db => {
      const me = db.users.find(u => u.id === user.id);
      return handler(db, me, body);
    });
    // A payment was recorded: email the customer their receipt now (never blocks the save)
    if ((db.receiptQueue || []).length) { try { const R = await import('../lib/receipts.mjs'); await R.flushReceipts({ readDb, mutate }); ({ db } = await readDb()); } catch (e) { console.error('receipts', e.message); } }
    const me = db.users.find(u => u.id === user.id);
    Object.defineProperty(me, '_sid', { value: user._sid || '', enumerable: false, configurable: true });
    if (action === 'deleteWebItem' && result && result.fileId) { try { await getStore({ name: 'til-files', consistency: 'strong' }).delete(result.fileId); } catch (e) {} }
    if (action === 'deleteInvoice' && result && result.fileIds && result.fileIds.length) {
      const files = getStore({ name: 'til-files', consistency: 'strong' });
      for (const id of result.fileIds) { try { await files.delete(id); } catch (e) { console.error('file delete failed', id); } }
    }
    return json({ ok: true, result, data: clientView(db, me) });
  } catch (err) {
    if (err && err.driveError) { console.error('Drive problem:', err.message); return json({ ok: false, error: err.message }, 400); }
    const mail = mailProblem(err);
    if (mail) { console.error('Email problem:', err.code || '', err.message); return json({ ok: false, error: mail }, 400); }
    const status = err instanceof AppError ? err.status : 500;
    if (!(err instanceof AppError)) console.error(err);
    return json({ ok: false, error: err instanceof AppError ? err.message : 'Something went wrong on the server.' }, status);
  }
};

export const config = { path: '/api' };
