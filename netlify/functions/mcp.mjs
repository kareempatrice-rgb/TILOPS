// Chief of Staff connector for TIL Ops: lets Claude work in the app (remote MCP over HTTP).
// Address: https://<your-site>/mcp/<connection key>. Each key belongs to one partner or admin, who
// creates it under Account & Security and can switch it off at any time.
// Every change goes through the same server actions as the app, so the same rules, permissions,
// closed months and Activity Log apply. Claude is given no tools to delete, cancel or restore.
import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';
import { emptyDb, normalise, actions, AppError } from '../lib/core.mjs';
import { TOOLS, GROUPS, runTool } from '../lib/cos-tools.mjs';
const KEY = 'db';
const store = () => getStore({ name: 'til-data', consistency: 'strong' });
async function readDb() {
  const res = await store().getWithMetadata(KEY, { type: 'json' });
  return res ? { db: normalise(res.data), etag: res.etag } : { db: emptyDb(), etag: null };
}
async function mutate(fn) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { db, etag } = await readDb();
    const result = fn(db);
    const saved = await store().setJSON(KEY, db, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
    if (saved && saved.modified !== false) return { db, result };
    await new Promise(r => setTimeout(r, 120 + Math.random() * 200));
  }
  throw new AppError('Someone else is saving at the same moment. Please try again.', 409);
}

// ---------- MCP over HTTP (JSON-RPC 2.0) ----------
const reply = (id, result) => ({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

async function userForKey(key) {
  if (!/^tilc_[0-9a-f]{48}$/.test(key || '')) return null;
  const hash = crypto.createHash('sha256').update(key).digest('hex');
  const { db } = await readDb();
  for (const u of db.users) {
    const k = (u.claudeKeys || []).find(x => x.hash === hash);
    if (k && u.active !== false && ['owner', 'member', 'admin'].includes(u.role)) return { user: u, keyId: k.id, rules: String(db.settings.cosRules || ''), allow: Array.isArray(k.allow) ? k.allow : Object.keys(GROUPS).filter(g => g !== 'send' && g !== 'monthend') };
  }
  return null;
}

async function handle(msg, who) {
  const { id, method, params } = msg || {};
  if (method === 'initialize') return reply(id, { protocolVersion: (params && params.protocolVersion) || '2025-06-18', capabilities: { tools: {} },
    serverInfo: { name: 'TIL Ops Chief of Staff', version: '1.1.0' },
    instructions: 'You are acting as Chief of Staff for Trans Island Logistics SVG, working in its operations app (TIL Ops). Amounts are East Caribbean dollars (EC$). Dates are YYYY-MM-DD in St Vincent time. Use get_reference_data for exact route, truck, driver and customer names. Before any tool that records something, read every detail back to the user and wait for a clear yes. Deleting, cancelling and restoring are only done in the app itself.' + (who.rules ? ' House rules set by the partners in the app: ' + who.rules : '') });
  if (method === 'ping') return reply(id, {});
  if (method === 'tools/list') return reply(id, { tools: TOOLS.filter(t => who.allow.includes(t.group)).map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: { readOnlyHint: !t.write, destructiveHint: false } })) });
  if (method === 'tools/call') {
    const tool = TOOLS.find(t => t.name === (params && params.name));
    if (!tool) return fail(id, -32602, 'Unknown tool');
    if (!who.allow.includes(tool.group)) return reply(id, { content: [{ type: 'text', text: 'This connection is not allowed to use ' + tool.name + ' (' + GROUPS[tool.group] + '). It can be switched on in the app under Account & Security, Chief of Staff.' }], isError: true });
    const args = (params && params.arguments) || {};
    try {
      // The connection must still be switched on; each use is noted on it
      const check = (db, u) => { const k = (u.claudeKeys || []).find(x => x.id === who.keyId); if (!k) throw new AppError('This connection key has been switched off.'); k.lastUsed = new Date().toISOString(); };
      const out = await runTool(tool.name, args, who, { readDb, mutate, check: tool.write ? check : null });
      if (tool.write) { try { const R = await import('../lib/receipts.mjs'); await R.flushReceipts({ readDb, mutate }); } catch (e) { console.error('receipts', e.message); } }
      return reply(id, { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] });
    } catch (e) {
      const m = e instanceof AppError ? e.message : 'The app could not complete that. ' + (e && e.message ? e.message : '');
      if (!(e instanceof AppError)) console.error(e);
      return reply(id, { content: [{ type: 'text', text: m }], isError: true });
    }
  }
  if (id === undefined || id === null) return null; // notifications need no reply
  return fail(id, -32601, 'Method not found');
}

export default async (req) => {
  const key = new URL(req.url).pathname.split('/').filter(Boolean)[1] || '';
  if (req.method !== 'POST') return new Response('TIL Ops connector. Add this address to Claude as a custom connector.', { status: 405, headers: { Allow: 'POST' } });
  const who = await userForKey(key);
  if (!who) return new Response(JSON.stringify(fail(null, -32001, 'This connection key is not valid or has been switched off.')), { status: 401, headers: { 'content-type': 'application/json' } });
  let body;
  try { body = await req.json(); } catch (e) { return new Response(JSON.stringify(fail(null, -32700, 'Parse error')), { status: 400, headers: { 'content-type': 'application/json' } }); }
  const msgs = Array.isArray(body) ? body : [body];
  const out = (await Promise.all(msgs.map(m => handle(m, who)))).filter(Boolean);
  if (!out.length) return new Response(null, { status: 202 });
  return new Response(JSON.stringify(Array.isArray(body) ? out : out[0]), { status: 200, headers: { 'content-type': 'application/json' } });
};

export const config = { path: ['/mcp/*'] };
