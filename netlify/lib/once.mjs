// Scheduled emails: send each report once per period, and keep a short record of what went out.
// If Netlify ever starts the same scheduled job twice, the second run sees the first one's claim and stops.
import { getStore } from '@netlify/blobs';

const cfg = () => getStore({ name: 'til-config', consistency: 'strong' });
const wait = ms => new Promise(r => setTimeout(r, ms));

/** Claim the right to send `key` (e.g. "weekly:2026-10-19"). Returns false if it was already sent or is being sent. */
export async function claimOnce(key) {
  const store = cfg(), k = 'sent:' + key;
  const prev = await store.get(k, { type: 'json' });
  if (prev && prev.done) return false;
  if (prev && Date.now() - Date.parse(prev.at) < 15 * 60 * 1000) return false; // another run started in the last 15 minutes
  const token = Math.random().toString(36).slice(2) + Date.now();
  await store.setJSON(k, { at: new Date().toISOString(), token });
  await wait(2000);
  const again = await store.get(k, { type: 'json' });
  return !!(again && again.token === token);
}
/** Mark `key` as sent, and add it to the record of sent reports. */
export async function markSent(key, entry) {
  const store = cfg();
  await store.setJSON('sent:' + key, { done: true, at: new Date().toISOString() });
  await logSent(Object.assign({ key }, entry));
}
/** Let a failed send be tried again. */
export async function releaseClaim(key) { await cfg().delete('sent:' + key); }
/** Record of the last 60 report emails (scheduled or sent from the app). */
export async function logSent(entry) {
  const store = cfg();
  const log = (await store.get('sent-log', { type: 'json' })) || [];
  log.unshift(Object.assign({ at: new Date().toISOString() }, entry));
  await store.setJSON('sent-log', log.slice(0, 60));
}
export async function sentLog() { return (await cfg().get('sent-log', { type: 'json' })) || []; }

/** Run one scheduled send safely: claim, send, record; release the claim if sending fails. */
export async function sendOnce(key, label, send) {
  if (!(await claimOnce(key))) { console.log('Skipped ' + key + ': already sent or being sent.'); return { skipped: true }; }
  try {
    const r = await send();
    await markSent(key, { what: label, how: 'Scheduled', to: (r && r.to) || '' });
    return r || {};
  } catch (e) { await releaseClaim(key); throw e; }
}
