// Emails the weekly business summary on Monday 8am St Vincent time, to the report recipients.
import { getStore } from '@netlify/blobs';
import { normalise } from '../lib/core.mjs';
import { emailSummary, summaryPeriod } from '../lib/reports.mjs';
import { mailConfigured } from '../lib/mail.mjs';
import { sendOnce } from '../lib/once.mjs';

export default async () => {
  const res = await getStore({ name: 'til-data', consistency: 'strong' }).get('db', { type: 'json' });
  if (!res) return new Response('No records.');
  const db = normalise(res);
  if (db.settings.weeklyEmail === false) return new Response('weekly email switched off.');
  if (!mailConfigured() || !db.settings.reportEmails) { console.log('weekly email skipped: email not set up.'); return new Response('Email not set up.'); }
  const P = summaryPeriod('weekly');
  const r = await sendOnce('weekly:' + P.from, 'Weekly report, ' + P.label, () => emailSummary(db, 'weekly', db.settings.reportEmails));
  return new Response(r.skipped ? 'Weekly report already sent for ' + P.label : 'weekly report emailed for ' + r.label);
};

export const config = { schedule: '0 12 * * 1' };
