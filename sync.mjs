// 11-dic-2026 · Lista de inscritas del reto Brilla (solo huellas, nunca correos).
// Lee de Shopify (app «Puente retos (solo lectura)») las clientas con la etiqueta del reto,
// guarda los 12 primeros caracteres del SHA-256 de 'pf-brilla-24|'+correo, repartidos en l/00.txt … l/ff.txt.
import { createHash } from 'node:crypto';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';

const SHOP = 'm1b3ru-8d.myshopify.com', V = '2026-10';
const TAG = 'Brilla en 24 días - Lead gratuito';
const id = process.env.SHOPIFY_CLIENT_ID || '5f203fdba19d3331ceec899eeeba59ad', secret = process.env.SHOPIFY_CLIENT_SECRET;
if (!id || !secret) { console.error('Faltan las credenciales'); process.exit(1); }

const tok = await fetch(`https://${SHOP}/admin/oauth/access_token`, {
  method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret })
}).then(r => r.json());
if (!tok.access_token) { console.error('Shopify no dio acceso:', tok.error || tok.errors || 'sin token'); process.exit(1); }

async function gql(query, variables) {
  const r = await fetch(`https://${SHOP}/admin/api/${V}/graphql.json`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': tok.access_token },
    body: JSON.stringify({ query, variables })
  }).then(r => r.json());
  if (r.errors) throw new Error(JSON.stringify(r.errors));
  return r.data;
}

const q = `{ customers(query: ${JSON.stringify(`tag:'${TAG}'`)}) { edges { node { defaultEmailAddress { emailAddress } } } } }`;
const start = await gql(`mutation($q:String!){ bulkOperationRunQuery(query:$q, groupObjects:false){ bulkOperation{ id } userErrors{ field message } } }`, { q });
const ue = start.bulkOperationRunQuery.userErrors;
if (ue.length) throw new Error(JSON.stringify(ue));
const bid = start.bulkOperationRunQuery.bulkOperation.id;

let op;
for (let i = 0; i < 120; i++) {
  await new Promise(r => setTimeout(r, 4000));
  op = (await gql(`query($id:ID!){ node(id:$id){ ... on BulkOperation { status errorCode objectCount url } } }`, { id: bid })).node;
  if (['COMPLETED', 'FAILED', 'CANCELED', 'EXPIRED'].includes(op.status)) break;
}
if (op.status !== 'COMPLETED') throw new Error('Exportación no terminada: ' + op.status + ' ' + (op.errorCode || ''));

const text = op.url ? await fetch(op.url).then(r => r.text()) : '';
const shards = {};
for (let i = 0; i < 256; i++) shards[i.toString(16).padStart(2, '0')] = new Set();
let n = 0;
for (const line of text.split('\n')) {
  if (!line) continue;
  const e = JSON.parse(line)?.defaultEmailAddress?.emailAddress;
  if (!e) continue;
  const h = createHash('sha256').update('pf-brilla-24|' + e.trim().toLowerCase()).digest('hex').slice(0, 12);
  shards[h.slice(0, 2)].add(h); n++;
}
if (n < 100) throw new Error('Lista sospechosamente corta (' + n + '): no se publica');
let cambios = 0;
for (const [k, s] of Object.entries(shards)) {
  const f = `l/${k}.txt`, body = ',' + [...s].sort().join(',') + ',';
  if (!existsSync(f) || readFileSync(f, 'utf8') !== body) { writeFileSync(f, body); cambios++; }
}
writeFileSync('estado.json', JSON.stringify({ inscritas: n, actualizado: new Date().toISOString() }) + '\n');
console.log(`Inscritas: ${n} · archivos cambiados: ${cambios}`);
