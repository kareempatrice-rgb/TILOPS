// Sends email from a Gmail account using an app password (no extra services needed).
import nodemailer from 'nodemailer';

function env(name) {
  try { const v = globalThis.Netlify && globalThis.Netlify.env && globalThis.Netlify.env.get(name); if (v) return String(v).trim(); } catch (e) {}
  return process.env[name] ? String(process.env[name]).trim() : '';
}
export function mailConfigured() { return !!(env('GMAIL_ADDRESS') && env('GMAIL_APP_PASSWORD')); }
export function mailFrom() { return env('GMAIL_ADDRESS'); }

/**
 * The business sender for customer emails (statements, review requests, invoices, reminders, account links):
 * an address on the business's own domain, sent through Resend. Internal reports and backups keep using Gmail.
 *   RESEND_API_KEY  the API key from resend.com
 *   MAIL_FROM       e.g. accounts@tranislandlogistics.com (the domain must be verified in Resend)
 */
export function businessMailConfigured() { return !!(env('RESEND_API_KEY') && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env('MAIL_FROM'))); }
export function businessFrom() { return businessMailConfigured() ? env('MAIL_FROM') : ''; }
/** The address customers see emails come from. */
export function customerFrom() { return businessFrom() || mailFrom(); }

async function sendViaResend({ to, subject, text, html, attachments, fromName, replyTo }) {
  const body = { from: '"' + String(fromName || 'Trans Island Logistics').replace(/["<>\r\n]/g, '') + '" <' + env('MAIL_FROM') + '>', to: String(to).split(/[,;]\s*/).filter(Boolean), subject, text, html };
  if (replyTo) body.reply_to = replyTo;
  if (attachments && attachments.length) body.attachments = attachments.map(a => ({ filename: a.filename, content: Buffer.from(a.content).toString('base64') }));
  const f = globalThis.__testResend || fetch;
  const r = await f('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env('RESEND_API_KEY'), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) { let m = ''; try { m = (await r.json()).message || ''; } catch (e) {} const e = new Error('The business email could not send this: ' + (m || 'error ' + r.status)); e.status = 502; throw e; }
  return r.json();
}

export async function sendMail({ to, subject, text, html, attachments, fromName, replyTo, customer, businessOnly }) {
  if (customer && businessMailConfigured()) return sendViaResend({ to, subject, text, html, attachments, fromName: fromName || 'Trans Island Logistics', replyTo });
  if (businessOnly) { const e = new Error('The business email (accounts@ on your website domain) is not set up yet, so this was not sent.'); e.status = 400; throw e; }
  if (!mailConfigured()) {
    const e = new Error('Email is not set up yet. Add GMAIL_ADDRESS and GMAIL_APP_PASSWORD in Netlify, then redeploy.');
    e.status = 400; throw e;
  }
  const transport = globalThis.__testTransport || nodemailer.createTransport({ service: 'gmail', auth: { user: env('GMAIL_ADDRESS'), pass: env('GMAIL_APP_PASSWORD').replace(/\s+/g, '') } });
  return transport.sendMail({ from: '"' + String(fromName || 'TIL Ops').replace(/["<>\r\n]/g, '') + '" <' + env('GMAIL_ADDRESS') + '>', to, subject, text, html, attachments, replyTo: replyTo || undefined });
}
