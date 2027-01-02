// טעינת גיבוי לפרויקט Supabase חדש וריק, אחרי שהורץ supabase-full-schema.sql.
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node tools/backup/restore.mjs _backup/db-data-<date>.json [--go]
// בלי --go רק מציג מה ייטען. הרצה חוזרת בטוחה: שורות קיימות מתעדכנות, לא מוכפלות.
// המפתח מועבר רק כמשתנה סביבה. לא לכתוב אותו בשום קובץ.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [file, ...flags] = process.argv.slice(2);
const go = flags.includes('--go');
const url = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
if (!file || (go && (!url || !key))) {
  console.error('usage: SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node tools/backup/restore.mjs <db-data.json> [--go]');
  process.exit(1);
}
const data = JSON.parse(readFileSync(file, 'utf8'));
const schema = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../supabase-full-schema.sql'), 'utf8');

// A table is loaded only after every table it points at.
const needs = {};
for (const m of schema.matchAll(/^alter table public\.(\w+) add constraint \w+ FOREIGN KEY \([^)]*\) REFERENCES (?:public\.)?(\w+)\(/gm)) {
  if (m[1] !== m[2]) (needs[m[1]] ||= new Set()).add(m[2]);
}
const order = [];
const visit = (t, path = []) => {
  if (order.includes(t) || !(t in data)) return;
  if (path.includes(t)) throw new Error(`circular: ${[...path, t].join(' > ')}`);
  for (const n of needs[t] || []) visit(n, [...path, t]);
  order.push(t);
};
Object.keys(data).sort().forEach((t) => visit(t));

const call = async (path, body, headers = {}) => {
  const res = await fetch(url + path, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...headers },
    body,
  });
  return { ok: res.ok, status: res.status, text: await res.text() };
};

console.log(`${order.length} tables, ${data.profiles.length} accounts${go ? '' : '  (dry run, add --go to load)'}`);
let failed = 0;

// 1. Login accounts with their old ids, and no password: each user gets one
//    from "ניהול משתמשים" (reset), or through Supabase Auth.
if (go) {
  for (const p of data.profiles) {
    const r = await call('/auth/v1/admin/users', JSON.stringify({ id: p.id, email: p.email, email_confirm: true }));
    if (!r.ok && !/already|exists/i.test(r.text)) { failed++; console.log(`account ${p.id}: ${r.status} ${r.text.slice(0, 160)}`); }
  }
}
// 2. Rows. A row that answers another row of the same table comes after it.
for (const t of order) {
  const rows = [...data[t]];
  if (t === 'comments') rows.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  console.log(`${t}: ${rows.length}`);
  for (let i = 0; go && i < rows.length; i += 200) {
    const r = await call(`/rest/v1/${t}`, JSON.stringify(rows.slice(i, i + 200)), { Prefer: 'resolution=merge-duplicates,return=minimal' });
    if (!r.ok) { failed++; console.log(`  FAILED ${r.status} ${r.text.slice(0, 300)}`); }
  }
}
// 3. Lesson pictures the master uploaded (the rest live in assets/).
const thumbs = join(dirname(file), 'lesson-thumbs');
if (existsSync(thumbs)) {
  const files = readdirSync(thumbs);
  console.log(`lesson-thumbs: ${files.length}`);
  for (const f of go ? files : []) {
    const r = await call(`/storage/v1/object/lesson-thumbs/${encodeURIComponent(f)}`, readFileSync(join(thumbs, f)), {
      'Content-Type': f.endsWith('.webp') ? 'image/webp' : 'image/jpeg', 'x-upsert': 'true',
    });
    if (!r.ok) { failed++; console.log(`  FAILED ${f}: ${r.status} ${r.text.slice(0, 160)}`); }
  }
  console.log('remember: thumb_url in vault_lessons holds the old project address; update it if the project changed (SYSTEM-REBUILD.md, 5).');
}
console.log(failed ? `${failed} failures` : 'done');
process.exitCode = failed ? 1 : 0;
