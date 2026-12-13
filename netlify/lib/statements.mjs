// Monthly customer statements: build and send one, and keep a record of what went out.
import crypto from 'node:crypto';
import { sendMail } from './mail.mjs';
import { SITE, statementData, statementEmail, pickStatements, statementSettings } from './customer-mail.mjs';
import { buildStatementPdf } from './statementpdf.mjs';

export { pickStatements, statementSettings, statementData };

/** Gives a customer a private account link if they do not have one yet. Returns true if it changed the record. */
export function ensurePortalKey(c) {
  if (c.portalKey) return false;
  c.portalKey = crypto.randomBytes(18).toString('base64url'); c.portalSince = new Date().toISOString(); return true;
}
export const accountUrl = c => c.portalKey ? SITE + '/account#k=' + c.portalKey : '';

/** Sends one statement. `to` overrides the customer's address (for a sample). Always from the business email. */
export async function sendStatement(db, client, { to, sample, logo, today } = {}) {
  const data = statementData(db, client, today);
  const m = statementEmail(db, client, data, accountUrl(client));
  const pdf = buildStatementPdf(db, client, data, logo);
  const name = String(client.name || 'Customer').replace(/[^A-Za-z0-9 ._-]/g, '').trim() || 'Customer';
  await sendMail({ to: to || String(client.email).trim(), customer: true, businessOnly: true, fromName: 'Trans Island Logistics', replyTo: db.settings.email || undefined,
    subject: (sample ? '[Sample] ' : '') + m.subject, html: m.html, text: m.text,
    attachments: [{ filename: 'Statement ' + name + ' ' + data.today + '.pdf', content: pdf, contentType: 'application/pdf' }] });
  return { clientId: client.id, name: client.name, at: data.today, balance: data.balance, overdue: data.overdue, invoices: data.open.length };
}

/** Adds sent statements to the record (last 600 kept) and stamps each customer with the date. */
export function recordStatements(db, sent, by) {
  db.statementLog = (db.statementLog || []).concat(sent.map(x => Object.assign({ by: by || 'Automatic' }, x))).slice(-600);
  sent.forEach(x => { const c = db.clients.find(y => y.id === x.clientId); if (c) c.lastStatement = x.at; });
}
