// Every day at 10am St Vincent time: email a branded thank-you with a Google review link to customers
// whose job finished recently. Each customer is asked at most once every 120 days, and never if the office
// has turned customer emails off for them.
import { getStore } from '@netlify/blobs';
import { normalise } from '../lib/core.mjs';
import { mailConfigured, businessMailConfigured, sendMail } from '../lib/mail.mjs';
import { pickReviewAsks, reviewEmail, placeIdFor, reviewSettings } from '../lib/customer-mail.mjs';

const store = () => getStore({ name: 'til-data', consistency: 'strong' });

export default async () => {
  if (!(mailConfigured() || businessMailConfigured())) return new Response('Email is not set up.');
  const res = await store().getWithMetadata('db', { type: 'json' });
  if (!res) return new Response('No data.');
  const db = normalise(res.data);
  const today = new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
  const asks = pickReviewAsks(db, today).slice(0, 20);
  const sent = [];
  const placeId = asks.length ? await placeIdFor(reviewSettings(db.settings).url) : '';
  for (const a of asks) {
    try {
      const m = reviewEmail(db, a.client, a.job, placeId);
      await sendMail({ to: String(a.client.email).trim(), customer: true, fromName: 'Trans Island Logistics', replyTo: db.settings.email || undefined, subject: m.subject, html: m.html, text: m.text });
      sent.push({ clientId: a.client.id, name: a.client.name, invoiceId: a.inv.id, date: a.job.date, at: today });
    } catch (e) { console.error('review email', a.client.name, e.message); }
  }
  if (sent.length) {
    // Record who was asked, so nobody is emailed twice.
    for (let tries = 0; tries < 5; tries++) {
      const r = await store().getWithMetadata('db', { type: 'json' });
      const d = normalise(r.data);
      d.reviewAsks = (d.reviewAsks || []).concat(sent).slice(-400);
      const ok = await store().setJSON('db', d, { onlyIfMatch: r.etag });
      if (ok && ok.modified !== false) break;
      await new Promise(x => setTimeout(x, 200));
    }
  }
  return new Response('Review requests sent: ' + sent.length);
};

export const config = { schedule: '0 14 * * *' };
