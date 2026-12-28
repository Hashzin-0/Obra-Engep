import { pathToFileURL } from 'node:url'
const { PGlite } = await import(process.env.OBRA_PGLITE_MODULE ? pathToFileURL(process.env.OBRA_PGLITE_MODULE).href : '@electric-sql/pglite')
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'

const setup = (await fs.readFile('supabase/migrations/202610250001_initial_schema.sql', 'utf8'))
const table = name => setup.match(new RegExp(`create table if not exists public\\.${name} \\(.*?\\n\\);`, 's'))[0]
const migration = await fs.readFile('supabase/migrations/20261228214116_obra_shared_collection_deltas.sql', 'utf8')
const db = new PGlite()
await db.exec(`
create role anon; create role authenticated;
create schema auth; create schema private; create schema realtime;
create table auth.users (id uuid primary key);
create function auth.jwt() returns jsonb language sql stable as 'select coalesce(nullif(current_setting(''request.jwt.claims'',true),''''),''{}'')::jsonb';
create function auth.uid() returns uuid language sql stable as 'select (auth.jwt() ->> ''sub'')::uuid';
create function realtime.topic() returns text language sql stable as 'select nullif(current_setting(''realtime.topic'',true),'''')';
create table realtime.messages (topic text, extension text, payload jsonb, event text, private boolean);
create function realtime.send(jsonb,text,text,boolean) returns void language sql as 'insert into realtime.messages values ($3,''broadcast'',$1,$2,$4)';
grant usage on schema auth, private, realtime to authenticated, anon;
grant select, insert on realtime.messages to authenticated, anon;
alter table realtime.messages enable row level security;
-- Simulate a different app with permissive Realtime policies. The cache
-- namespace must remain private even on such a shared Supabase project.
create policy legacy_open on realtime.messages for all to public using (true) with check (true);
${table('favorites')}
${table('products')}
grant select, insert, update, delete on public.favorites, public.products to authenticated;
alter table public.favorites enable row level security;
alter table public.products enable row level security;
create policy favorites_scope on public.favorites for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy products_scope on public.products for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
`)
const A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
const P = 'cccccccc-cccc-cccc-cccc-cccccccccccc'
await db.query('insert into auth.users values ($1),($2)',[A,B])
// Preexisting records are not re-inserted or migrated.
await db.query("insert into public.favorites (user_id,item_type,item_id,title,module_id) select $1, 'calculadora', 'calc' || n, 'Cálculo ' || n, 'calculadoras' from generate_series(1,200) n",[A])
await db.query("insert into public.favorites (user_id,item_type,item_id,title,module_id) values ($1,'calculadora','other','Outra conta','calculadoras')",[B])
await db.exec(migration)
const asAdmin = () => db.exec('reset role')
async function uid(user, isAnonymous = false) {
  await db.exec('reset role; set role authenticated')
  await db.query("select set_config('request.jwt.claims', $1, false)",[JSON.stringify({sub:user,is_anonymous:isAnonymous})])
}
const delta = async (scope, cursor = null, type = null, module = null, ids = null) => (await db.query("select public.obra_shared_delta_v1($1,$2,$3,$4,$5) as delta",[scope,cursor,type,module,ids])).rows[0].delta
await uid(A)
const initial = await delta('favorites')
assert.equal(initial.owner,A); assert.equal(initial.cursor,'0'); assert.equal(initial.changes.length,200); assert.equal(initial.snapshot,true)
assert.deepEqual(await delta('favorites','0'),{owner:A, scope:'favorites', cursor:'0', snapshot:false, changes:[]})
const stmt = (id,title) => db.query("insert into public.favorites (item_type,item_id,title,module_id) values ('calculadora',$1,$2,'calculadoras') on conflict (user_id,item_type,item_id) do update set title = excluded.title",[id,title])
await stmt('calc1','Novo título')
const update = await delta('favorites','0')
assert.equal(update.cursor,'1'); assert.equal(update.changes.length,1); assert.equal(update.changes[0].row.title,'Novo título')
assert(!('user_id' in update.changes[0].row))
assert.equal(await delta('favorites','1','calculadora','calculadoras',['calc200']).then(r=>r.changes.length),0)
assert.equal(await delta('favorites','0','calculadora','calculadoras',['calc1']).then(r=>r.changes.length),1)
await stmt('calc1','Novo título')
assert.equal((await delta('favorites','1')).cursor,'1')
await db.exec("delete from public.favorites where item_id = 'calc1'")
const removal = await delta('favorites','1')
assert.deepEqual(removal.changes,[{kind:'calculadora',id:'calc1',row:null}])
assert.equal((await delta('products','0')).cursor,'0')
await db.query("insert into public.products (id,name) values ($1,'Produto de teste')",[P])
assert.equal((await delta('favorites')).changes.length,199)
assert.equal((await delta('products','0')).changes[0].row.name,'Produto de teste')
assert.equal((await delta('favorites','0')).changes[0].row,null)
assert.equal((await delta('favorites','0')).changes.length,1)
await db.exec("begin; update public.favorites set title='não persistir' where item_id='calc2'; rollback;")
assert.deepEqual((await delta('favorites','2')).changes,[])
await db.exec("update public.favorites set item_id='new2',module_id='outro' where item_id='calc2';")
const move = await delta('favorites','2')
assert.equal(move.changes.length,2)
assert.equal(move.changes.find(c=>c.id==='calc2').row,null)
assert.equal(move.changes.find(c=>c.id==='new2').row.module_id,'outro')
assert.deepEqual((await delta('favorites','2','calculadora','calculadoras',['new2'])).changes,[{kind:'calculadora',id:'new2',row:null}])
await db.query("select set_config('realtime.topic',$1,false)", ['obra-shared:v1:'+A])
let count = (await db.query("select count(*) as n from realtime.messages")).rows[0].n
assert(count >= 4)
await assert.rejects(db.query("insert into realtime.messages values ($1,'broadcast','{}','changed',true)",['obra-shared:v1:'+A]),/row-level security/)
await assert.rejects(db.query("insert into private.obra_shared_clock values ($1,'favorites',999)",[A]),/permission denied/)
await uid(B)
count = (await db.query("select count(*) as n from realtime.messages")).rows[0].n
assert.equal(count,0)
assert.equal((await delta('favorites')).changes[0].row.title,'Outra conta')
assert.equal((await delta('products')).changes.length,0)
await assert.rejects(db.query("update public.favorites set user_id=$1 where item_id='other'",[A]),/row-level security/)
await uid(A,true)
await assert.rejects(delta('favorites'),/Entre para sincronizar/)
await db.exec('reset role; set role anon')
await assert.rejects(delta('favorites'),/permission denied/)
await uid(A)
// 257 separate statements (not rows in one statement) expire a cursor.
await db.exec(`do $$ begin for n in 1..257 loop update public.favorites set title=n::text where item_id='new2'; end loop; end $$;`)
assert.equal((await delta('favorites','3')).snapshot,true)
assert.equal((await delta('products','1')).snapshot,false)
await asAdmin()
await db.query('delete from auth.users where id = $1',[A])
assert.equal((await db.query('select count(*) as n from private.obra_shared_dirty_key where user_id=$1',[A])).rows[0].n,0)
assert.equal((await db.query('select count(*) as n from private.obra_shared_clock where user_id=$1',[A])).rows[0].n,0)
const baselineBytes = Buffer.byteLength(JSON.stringify(initial)), deltaBytes = Buffer.byteLength(JSON.stringify(update))
console.log(JSON.stringify({tests:'migration applied to real PostgreSQL (PGlite); initial, unchanged, incremental upsert/no-op/removal, isolated product deltas, scoped favorite filter and moved key, rollback, Realtime RLS with broad neighboring policy, account+anon isolation, expired cursor, user cascade',baselineBytes,deltaBytes},null,2))
await db.close()
