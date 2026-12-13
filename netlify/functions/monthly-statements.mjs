// On the 1st of every month at 9am St Vincent time: email a branded statement (with a PDF copy and their account link)
// to every customer who owes money, from the business email address. Customers with automatic emails turned off,
// or without an email address, are skipped. The partners get a phone notification with the result.
import { getStore } from '@netlify/blobs';
import { normalise } from '../lib/core.mjs';
import { businessMailConfigured } from '../lib/mail.mjs';
import { claimOnce, markSent, releaseClaim } from '../lib/once.mjs';
import { logoDataUrl } from '../lib/reports.mjs';
import { sendToSubs } from '../lib/push.mjs';
import { pickStatements, statementSettings, ensurePortalKey, sendStatement, recordStatements } from '../lib/statements.mjs';

const data = () => getStore({ name: 'til-data', consistency: 'strong' });
const cfg = () => getStore({ name: 'til-config', consistency: 'strong' });
const svgDay = () => new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);

async function save(change) {
  for (let i = 0; i < 6; i++) {
    const r = await data().getWithMetadata('db', { type: 'json' }); const d = normalise(r.data); change(d);
    const ok = await data().setJSON('db', d, { onlyIfMatch: r.etag }); if (ok && ok.modified !== false) return d;
    await new Promise(x => setTimeout(x, 150 + Math.random() * 250));
  }
  throw new Error('Could not save after several tries.');
}
async function notify(db, title, body) {
  try { const keys = await cfg().get('vapid', { type: 'json' }); if (!keys) return;
    const owners = db.users.filter(u => u.active !== false && ['owner', 'member', 'admin'].includes(u.role)).map(u => u.id);
    await sendToSubs(db, (db.pushSubs || []).filter(s => owners.includes(s.userId)), { kind: 'collections', title, body, url: '/#/website', open: 'website:emails' }, keys);
  } catch (e) { console.error('notify', e.message); }
}

export default async () => {
  const today = svgDay(), month = today.slice(0, 7);
  const res = await data().getWithMetadata('db', { type: 'json' }); if (!res) return new Response('No data.');
  let db = normalise(res.data);
  if (!statementSettings(db.settings).on) return new Response('Statements are turned off.');
  if (!businessMailConfigured()) { await notify(db, 'Statements not sent', 'The business email is not set up yet, so this month\'s statements did not go out. Open TIL Ops to finish the set-up.'); return new Response('Business email not set up.'); }
  if (!(await claimOnce('statements:' + month))) return new Response('Already sent this month.');
  try {
    const picks = pickStatements(db, today).slice(0, 90); // Resend's free plan allows 100 emails a day
    if (picks.some(p => !p.client.portalKey)) db = await save(d => picks.forEach(p => { const c = d.clients.find(x => x.id === p.client.id); if (c) ensurePortalKey(c); }));
    const logo = await logoDataUrl(), sent = [], failed = [];
    for (const p of picks) {
      const c = db.clients.find(x => x.id === p.client.id);
      try { sent.push(await sendStatement(db, c, { logo, today })); } catch (e) { failed.push(c.name); console.error('statement', c.name, e.message); }
    }
    if (sent.length) db = await save(d => recordStatements(d, sent, 'Automatic'));
    await markSent('statements:' + month, { what: 'Customer statements, ' + month, how: 'Automatic', to: sent.length + ' customers' });
    const total = sent.reduce((a, x) => a + x.balance, 0);
    if (sent.length || failed.length) await notify(db, sent.length + (sent.length === 1 ? ' statement sent' : ' statements sent'),
      (sent.length ? 'EC$' + Math.round(total).toLocaleString('en-US') + ' outstanding across ' + sent.length + (sent.length === 1 ? ' customer.' : ' customers.') : '') + (failed.length ? ' Could not send to: ' + failed.join(', ') + '.' : ''));
    return new Response('Statements sent: ' + sent.length + (failed.length ? ', failed: ' + failed.length : ''));
  } catch (e) { await releaseClaim('statements:' + month); throw e; }
};

export const config = { schedule: '0 13 1 * *' };
