// Autopilot, every hour: writes the morning brief at the chosen time, and once a day drafts collections
// reminders (or sends them by email when Collections is set to Automatic). Everything lands in the Inbox.
import { getStore } from '@netlify/blobs';
import { emptyDb, normalise, actions, apMode, AppError } from '../lib/core.mjs';
import { makeBrief, draftCollections, svgToday, svgHour } from '../lib/autopilot.mjs';
import { mailConfigured, businessMailConfigured, sendMail } from '../lib/mail.mjs';
import { sendToSubs } from '../lib/push.mjs';

const store = () => getStore({ name: 'til-data', consistency: 'strong' });
async function readDb() { const r = await store().getWithMetadata('db', { type: 'json' }); return r ? { db: normalise(r.data), etag: r.etag } : { db: emptyDb(), etag: null }; }
async function mutate(fn) {
  for (let a = 0; a < 5; a++) { const { db, etag } = await readDb(); const result = fn(db); const s = await store().setJSON('db', db, etag ? { onlyIfMatch: etag } : { onlyIfNew: true }); if (s && s.modified !== false) return { db, result }; await new Promise(r => setTimeout(r, 150)); }
  throw new AppError('Busy');
}
async function notifyPartners(db, payload) {
  try {
    const keys = await getStore({ name: 'til-config', consistency: 'strong' }).get('vapid', { type: 'json' }); if (!keys) return;
    const ids = db.users.filter(u => ['owner', 'member', 'admin'].includes(u.role) && u.active !== false).map(u => u.id);
    await sendToSubs(db, (db.pushSubs || []).filter(s => ids.includes(s.userId)), payload, keys);
  } catch (e) { console.error('push', e.message); }
}

export default async () => {
  // Safety net: any payment receipt that could not be emailed at the time goes out now
  try { const R = await import('../lib/receipts.mjs'); await R.flushReceipts({ readDb, mutate }); } catch (e) { console.error('receipts', e.message); }
  const { db } = await readDb(), t = svgToday(), ap = Object.assign({ briefTime: '07:00' }, db.settings.autopilot || {});
  const due = svgHour() >= parseInt(String(ap.briefTime || '07:00').slice(0, 2), 10);
  const done = [];
  // Morning brief, once a day from the chosen hour
  if (apMode(db, 'brief') === 'auto' && due && (!db.brief || db.brief.date !== t)) {
    const brief = await makeBrief(db);
    await mutate(d => { d.brief = brief; });
    await notifyPartners(db, { title: 'Morning brief: ' + brief.headline, body: brief.lines.map(l => l.replace(/<[^>]+>/g, '')).slice(0, 2).join(' '), url: '/#/dashboard', open: 'top', kind: 'summary' });
    done.push('brief');
  }
  // Collections, once a day at the same time
  if (apMode(db, 'collect') !== 'off' && due && db.settings.lastCollect !== t) {
    const { result: items } = await mutate(d => { d.settings.lastCollect = t; return draftCollections(d); });
    if (apMode(db, 'collect') === 'auto' && (mailConfigured() || businessMailConfigured())) {
      for (const it of items.filter(x => x.email)) {
        try {
          await sendMail({ to: it.email, customer: true, replyTo: db.settings.email || undefined, subject: 'Payment reminder from ' + db.settings.businessName, text: it.message });
          await mutate(d => { const owner = d.users.find(u => u.role === 'owner') || d.users[0]; actions.inboxDecide(d, Object.assign({}, owner, { name: 'Autopilot' }), { id: it.id, decision: 'approve', edits: { channel: 'email' } }); });
        } catch (e) { console.error('auto reminder', e.message); }
      }
    }
    const waiting = items.filter(x => !(apMode(db, 'collect') === 'auto' && x.email)).length;
    if (waiting) await notifyPartners(db, { title: waiting + (waiting === 1 ? ' reminder' : ' reminders') + ' ready', body: 'Your Chief of Staff drafted payment reminders. Review them in the Inbox.', url: '/#/inbox', open: 'inbox:collect', kind: 'collections' });
    done.push('collections ' + items.length);
  }
  return new Response('Autopilot: ' + (done.join(', ') || 'nothing due'));
};

export const config = { schedule: '0 * * * *' };
