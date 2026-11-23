// Migration 008: shared photo album per day. Both members can add photos; nothing is ever deleted; outsiders get nothing.
import { createDb, SQL_DIR, HUNTER_ID, CALISTA_ID, STRANGER_ID, dayId } from '../db.mjs';
import fs from 'node:fs';
let pass = 0, fail = 0;
const ok = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? '  [' + String(x).slice(0, 80) + ']' : '')); };
const sql = f => fs.readFileSync(SQL_DIR + '/' + f, 'utf8');
const H = HUNTER_ID, C = CALISTA_ID, S = STRANGER_ID, D1 = dayId(1, 1), D2 = dayId(1, 2);
async function as(db, uid, role, fn) { await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub','${uid ?? ''}',false), set_config('request.jwt.claim.role','${role}',false);`); try { return await fn(); } finally { await db.exec('reset role'); } }
const tryq = async (db, q) => { try { const r = await db.query(q); return { ok: true, rows: r.rows, n: r.affectedRows }; } catch (e) { return { ok: false, err: e.message }; } };
const orig = db => db.query(`select md5(jsonb_agg(to_jsonb(t) order by t.id)::text) m, count(*)::int n from public.devotional_days t`).then(r => r.rows[0]);

const db = await createDb({ migrate: false, stranger: true });
for (const f of ['005_additive_walk_together.sql', '006_hardening_members_only.sql', '007_expanded_content_fields.sql']) await db.exec(sql(f));
// stand-in for the photos already in the system
const before = await orig(db);
const rulesBefore = (await db.query(`select count(*)::int n from pg_policies where schemaname in ('public','storage')`)).rows[0].n;

// preflight guard on a database without 005/006
const bare = await createDb({ migrate: false, stranger: true }); let e0 = ''; try { await bare.exec(sql('008_day_photo_album.sql')); } catch (e) { e0 = e.message; } await bare.exec('rollback').catch(() => {});
ok('008 refuses to run without migrations 005/006', /Preflight failed/.test(e0));

await db.exec(sql('008_day_photo_album.sql'));
ok('008 changes no existing data (all days byte-identical) and adds only its own policies', JSON.stringify(before) === JSON.stringify(await orig(db)) && (await db.query(`select count(*)::int n from pg_policies where schemaname in ('public','storage')`)).rows[0].n === rulesBefore + 3);

const add = (uid, day, path, extra = '') => as(db, uid, 'authenticated', () => tryq(db, `insert into devotional_day_photos(day_id,storage_path,uploaded_by${extra ? ',' + extra.split('=')[0] : ''}) values ('${day}','${path}','${uid}'${extra ? ',' + extra.split('=')[1] : ''}) returning id, uploaded_by, created_at`));
let r = await add(H, D1, `${D1}/h1.jpg`); ok('Hunter can add a photo to a day', r.ok, r.err); const hid = r.rows?.[0]?.id;
r = await add(C, D1, `${D1}/c1.jpg`); ok('Calista can add a photo to the SAME day', r.ok, r.err); const cid = r.rows?.[0]?.id;
for (let i = 2; i <= 5; i++) { r = await add(H, D1, `${D1}/multi-${i}.jpg`); if (!r.ok) ok('many photos on one day', false, r.err); }
ok('a day can hold many photos (6 now)', (await as(db, H, 'authenticated', () => db.query(`select * from devotional_day_photos where day_id='${D1}'`))).rows.length === 6);
ok('both of them see the same album', (await as(db, C, 'authenticated', () => db.query(`select * from devotional_day_photos where day_id='${D1}'`))).rows.length === 6);

// impersonation / forgery
r = await as(db, H, 'authenticated', () => tryq(db, `insert into devotional_day_photos(day_id,storage_path,uploaded_by) values ('${D2}','${D2}/fake.jpg','${C}') returning uploaded_by`));
ok('trying to add a photo AS the other person records the real signed-in person instead', r.ok && r.rows[0].uploaded_by === H, r.err);
r = await as(db, H, 'authenticated', () => tryq(db, `insert into devotional_day_photos(day_id,storage_path,uploaded_by,created_at,removed_at,removed_by) values ('${D2}','${D2}/dated.jpg','${H}','2000-01-01','2000-01-02','${C}') returning created_at, removed_at, removed_by`));
ok('server sets the upload time and ignores forged removal data', r.ok && new Date(r.rows[0].created_at).getFullYear() > 2020 && r.rows[0].removed_at === null && r.rows[0].removed_by === null, r.err);
r = await as(db, H, 'authenticated', () => tryq(db, `insert into devotional_day_photos(day_id,storage_path,uploaded_by) values ('${D2}','somewhere-else/x.jpg','${H}')`));
ok('a photo file must live in its own day folder', !r.ok, r.err);
r = await as(db, H, 'authenticated', () => tryq(db, `insert into devotional_day_photos(day_id,storage_path,uploaded_by) values ('${D2}','${D2}/h1.jpg','${H}'), ('${D2}','${D2}/h1.jpg','${H}')`));
ok('the same file cannot be recorded twice', !r.ok, r.err);

// outsiders
ok('signed-in stranger sees no photos', (await as(db, S, 'authenticated', () => db.query(`select * from devotional_day_photos`))).rows.length === 0);
r = await as(db, S, 'authenticated', () => tryq(db, `insert into devotional_day_photos(day_id,storage_path,uploaded_by) values ('${D1}','${D1}/evil.jpg','${S}')`)); ok('stranger cannot add photos', !r.ok, r.err);
r = await as(db, null, 'anon', () => tryq(db, `select * from devotional_day_photos`)); ok('anonymous visitor is denied', !r.ok, r.err);

// immutability and no deleting
for (const [col, val] of [['storage_path', `'${D1}/other.jpg'`], ['day_id', `'${D2}'`], ['uploaded_by', `'${C}'`], ['created_at', `'2001-01-01'`]]) {
  r = await as(db, C, 'authenticated', () => tryq(db, `update devotional_day_photos set ${col}=${val} where id='${hid}'`)); ok(`${col} of an existing photo cannot be changed`, !r.ok, r.err);
}
r = await as(db, C, 'authenticated', () => tryq(db, `delete from devotional_day_photos where id='${hid}'`)); ok('nobody can delete album rows (no privilege)', !r.ok, r.err);
r = await as(db, C, 'authenticated', () => tryq(db, `update devotional_day_photos set caption='We were so tired and so happy' where id='${hid}'`)); ok('either of you can add a caption', r.ok && r.n === 1, r.err);
r = await as(db, C, 'authenticated', () => tryq(db, `update devotional_day_photos set caption='${'x'.repeat(501)}' where id='${hid}'`)); ok('captions over 500 characters are refused', !r.ok);

// hide / restore (soft removal: nothing is deleted)
r = await as(db, C, 'authenticated', () => tryq(db, `update devotional_day_photos set removed_at=now(), removed_by='${H}' where id='${hid}' returning removed_at, removed_by`));
ok('hiding records WHO hid it (forged removed_by ignored)', r.ok && r.rows[0].removed_at && r.rows[0].removed_by === C, r.err);
ok('the hidden photo row and its file record are still in the table', (await db.query(`select count(*)::int n from devotional_day_photos where id='${hid}'`)).rows[0].n === 1);
r = await as(db, H, 'authenticated', () => tryq(db, `update devotional_day_photos set removed_at=null where id='${hid}' returning removed_at, removed_by`));
ok('a hidden photo can be restored', r.ok && r.rows[0].removed_at === null && r.rows[0].removed_by === null, r.err);

// days with album photos are protected from deletion; flagged (temp-password) users are held out
r = await as(db, H, 'authenticated', () => tryq(db, `delete from devotional_days where id='${D1}'`)); ok('a day that has album photos cannot be deleted', !r.ok, r.err);
await db.exec(`update account_details set must_change_password=true where user_id='${C}'`);
ok('a person mid-forced-password-change cannot see or add photos until done', (await as(db, C, 'authenticated', () => db.query(`select * from devotional_day_photos`))).rows.length === 0 && !(await add(C, D2, `${D2}/c2.jpg`)).ok);
await db.exec(`update account_details set must_change_password=false where user_id='${C}'`);

// rollback
let g = ''; try { await db.exec(sql('008_rollback_day_photo_album.sql')); } catch (e) { g = e.message; } await db.exec('rollback').catch(() => {});
ok('rollback refuses while album photos are recorded', /STOP/.test(g));
const db2 = await createDb({ migrate: false, stranger: true }); for (const f of ['005_additive_walk_together.sql', '006_hardening_members_only.sql', '007_expanded_content_fields.sql']) await db2.exec(sql(f));
const b2 = await orig(db2); await db2.exec(sql('008_day_photo_album.sql')); await db2.exec(sql('008_rollback_day_photo_album.sql'));
ok('rollback of an unused 008 removes only the album table and leaves everything else identical', JSON.stringify(b2) === JSON.stringify(await orig(db2)) && (await db2.query(`select to_regclass('public.devotional_day_photos') t`)).rows[0].t === null);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
