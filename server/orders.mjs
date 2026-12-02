import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const maxBytes = 32 * 1024 * 1024;
const dataFile = /^data:[^,]{0,160};base64,([A-Za-z0-9+/]*={0,2})$/s;
const catalogFile = /^uploads\/(?:[\p{L}\p{N}_ -]+\/)*[\p{L}\p{N}_ -]+\.[a-z0-9]+$/u;

export function openOrders(path) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, digest TEXT NOT NULL, payload TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      crm_id TEXT, creating INTEGER NOT NULL DEFAULT 0, delivered INTEGER NOT NULL DEFAULT 0,
      issue TEXT, next_try INTEGER NOT NULL DEFAULT 0, failures INTEGER NOT NULL DEFAULT 0
    )`);
  return db;
}

function validOrder(order) {
  const short = v => typeof v === 'string' && v.length <= 8192;
  return order && short(order.name) && order.name.trim() && short(order.contact) && order.contact.trim()
    && ['cart','home','constructor'].includes(order.source) && Number.isSafeInteger(order.total)
    && order.total >= 0 && typeof order.unpriced === 'boolean'
    && Array.isArray(order.items) && order.items.length > 0 && order.items.length <= 500
    && order.items.every(item => item && short(item.description) && item.description.trim()
      && Array.isArray(item.files) && item.files.length <= 8 && item.files.every(file =>
        file && short(file.name) && file.name.length <= 255 && typeof file.src === 'string'
        && (catalogFile.test(file.src) || dataFile.test(file.src))));
}

export function orderServer(db) {
  return createServer(async (req, res) => {
    const reply = (status, result = {}) => {
      res.writeHead(status, {'Content-Type':'application/json', 'Cache-Control':'no-store'});
      res.end(JSON.stringify(result));
    };
    if (req.url !== '/api/orders' || req.method !== 'POST') return reply(404);
    if (req.headers['content-type'] !== 'application/json') return reply(415);
    const id = req.headers['idempotency-key'];
    if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) return reply(400);
    if (Number(req.headers['content-length']) > maxBytes) return reply(413);
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > maxBytes) return reply(413);
        chunks.push(chunk);
      }
      const payload = Buffer.concat(chunks).toString('utf8');
      let order;
      try { order = JSON.parse(payload); } catch { return reply(400); }
      if (!validOrder(order)) return reply(422);
      const digest = createHash('sha256').update(payload).digest('hex');
      const inserted = db.prepare('INSERT OR IGNORE INTO orders(id,digest,payload) VALUES(?,?,?)').run(id,digest,payload);
      if (!inserted.changes && db.prepare('SELECT digest FROM orders WHERE id=?').get(id).digest !== digest) return reply(409);
      reply(inserted.changes ? 201 : 200, {accepted:true, id});
    } catch { reply(503); }
  });
}

export async function deliverNext(db, call, fileField, now = Date.now()) {
  const row = db.prepare('SELECT * FROM orders WHERE delivered=0 AND next_try<=? ORDER BY rowid LIMIT 1').get(now);
  if (!row) return;
  let stage = 'prepare';
  try {
    const order = JSON.parse(row.payload);
    const files = [];
    const lines = order.items.map((item,i) => {
      const links = [];
      for (const f of item.files) {
        if (catalogFile.test(f.src)) links.push(new URL(f.src,'https://custom-studio.ru/').href);
        else files.push({fileData:[(i+1)+'-'+f.name, f.src.slice(f.src.indexOf(',')+1)]});
      }
      return [(i+1)+'. '+item.description,...links].join('\n');
    });
    if (files.length && !/^UF_CRM_\w+$/.test(fileField || '')) throw Error('Configure a multiple file field');
    const source = {ORIGINATOR_ID:'CustomStudio',ORIGIN_ID:row.id};
    stage = 'lookup';
    const matches = await call('crm.lead.list',{filter:{'=ORIGINATOR_ID':source.ORIGINATOR_ID,'=ORIGIN_ID':row.id},select:['ID']});
    if (!Array.isArray(matches)) throw Error('Unexpected search response');
    let leadId = matches[0]?.ID;
    if (!leadId) {
      // An interrupted add may already have committed remotely. Only reconcile until reviewed.
      stage = 'reconcile_create';
      if (row.creating) throw Error('Awaiting reconciliation');
      const fields = {...source,TITLE:'Custom Studio · '+row.id.slice(0,12),NAME:order.name,
        COMMENTS:['Контакт: '+order.contact,...lines,'Итого: '+order.total+' ₽'+(order.unpriced?' (без позиций по запросу)':'')].join('\n\n').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')};
      if (/^[+\d\s()-]+$/.test(order.contact)) fields.PHONE = [{VALUE:order.contact,VALUE_TYPE:'WORK'}];
      if (files.length) fields[fileField] = files;
      db.prepare('UPDATE orders SET creating=1 WHERE id=?').run(row.id);
      stage = 'create';
      try {
        leadId = await call('crm.lead.add',{fields});
      } catch (error) {
        if (error.rejected) db.prepare('UPDATE orders SET creating=0 WHERE id=?').run(row.id);
        throw error;
      }
    }
    if (!/^\d+$/.test(String(leadId))) throw Error('Missing lead receipt');
    if (files.length) {
      stage = 'verify_files';
      const lead = await call('crm.lead.get',{id:leadId});
      if (lead[fileField]?.length !== files.length) throw Error('Verify CRM attachments');
    }
    db.prepare("UPDATE orders SET delivered=1,creating=0,issue=NULL,crm_id=?,payload='' WHERE id=?").run(String(leadId),row.id);
  } catch {
    const delay = Math.min(3600,30 * 2 ** Math.min(row.failures,7));
    db.prepare('UPDATE orders SET failures=failures+1,issue=?,next_try=? WHERE id=?').run(stage,now+delay*1000,row.id);
    console.error('CRM delivery needs retry or review',row.id.slice(0,12));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {ORDERS_DB, BITRIX_WEBHOOK, BITRIX_FILE_FIELD} = process.env;
  if (!ORDERS_DB) throw Error('Configure ORDERS_DB outside the web root');
  const db = openOrders(ORDERS_DB);
  orderServer(db).listen(Number(process.env.PORT || 8080),'127.0.0.1');
  if (BITRIX_WEBHOOK) {
    const call = async (method,params) => {
      const url = new URL(method+'.json', BITRIX_WEBHOOK.replace(/\/?$/,'/'));
      if (url.protocol !== 'https:') throw Error('HTTPS required');
      const response = await fetch(url,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(params),signal:AbortSignal.timeout(90000)});
      const data = await response.json();
      if (!response.ok || data.error) {
        const error = Error('CRM request failed');
        error.rejected = !!data.error && response.status < 500;
        throw error;
      }
      return data.result;
    };
    const drain = async () => {
      try { await deliverNext(db,call,BITRIX_FILE_FIELD); } finally { setTimeout(drain,2000); }
    };
    drain();
  }
}
