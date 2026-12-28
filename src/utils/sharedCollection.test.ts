import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import test from 'node:test';
import { clearForeignCollectionCache, createSharedCollection, decodeCollectionDelta, type CollectionChange, type CollectionDelta } from './sharedCollection';

const owner = 'conta-a';
const stamp = '2026-12-28T21:00:00.000Z';
const favorite = (id:string, title = id): CollectionChange => ({
  kind: 'calculadora', id,
  row: { item_type: 'calculadora', item_id: id, title, module_id: 'calculadoras', created_at: stamp },
});
const packet = (cursor: string, snapshot: boolean, changes: CollectionChange[] = [], account = owner): CollectionDelta => ({
  owner: account, scope: 'favorites', cursor, snapshot, changes,
});
function fixture(initial: CollectionDelta, current = { active: true, visible: true }, map = new Map<string,string>()) {
  const reads: Array<string | null> = [];
  const errors: unknown[] = [];
  const items: string[][] = [];
  let next: (after: string | null) => Promise<CollectionDelta> = async () => initial;
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
    removeItem: (key: string) => { map.delete(key); },
  };
  const cache = createSharedCollection({
    owner, scope:'favorites', namespace:'test', map: row => String(row.title), storage,
    onChange: list => { items.push(list); }, onError: error => { errors.push(error); },
    current: () => current.active, visible: () => current.visible,
    read: async (cursor) => { reads.push(cursor); return next(cursor); },
  });
  return { cache, storage, reads, errors, last: () => items.at(-1), events: items, respond: (reply: typeof next) => { next = reply; } };
}
const flush = () => wait(75);

test('replays only changed keys; deletion does not disturb other records', async () => {
  const f = fixture(packet('10', true, [favorite('A'),favorite('B')]));
  f.cache.start();
  await flush();
  assert.deepEqual(f.reads,[null]);
  f.respond(async () => packet('11',false,[favorite('B','Editado'), {kind:'calculadora',id:'A',row:null}]));
  f.cache.wake('11');
  f.cache.wake('11');
  await flush();
  assert.deepEqual(f.reads,[null,'10']);
  assert.deepEqual(f.last(),['Editado']);
  f.cache.wake('10');
  await flush();
  assert.equal(f.events.length,2);
  assert.equal(f.reads.length,2);
  f.cache.dispose();
});

test('warm reload uses stored account cursor; catch-up without changes does not replace view', async () => {
  const shared = new Map<string,string>();
  const a = fixture(packet('1',true,[favorite('A')]),undefined,shared);
  a.cache.start();
  await flush();
  a.cache.dispose();
  const b = fixture(packet('1',false),undefined,shared);
  b.cache.start();
  assert.deepEqual(b.last(),['A']);
  await flush();
  assert.deepEqual(b.reads,['1']);
  assert.equal(b.events.length,1);
  b.cache.dispose();
});

test('mutation response patches only its row and leaves the acknowledged cursor unchanged', async () => {
  const f = fixture(packet('3',true,[favorite('A'),favorite('B')]));
  f.cache.start();
  await flush();
  assert.equal(await f.cache.mutate(async () => [favorite('A','Novo')]),true);
  assert.deepEqual(f.last(),['Novo','B']);
  assert.deepEqual(f.reads,[null]);
  assert.equal(JSON.parse(f.storage.getItem('test:favorites')!).cursor,'3');
  f.respond(async (after) => {
    assert.equal(after,'3');
    return packet('5',false,[favorite('A','Novo'),favorite('C')]);
  });
  f.cache.wake('5');
  await flush();
  assert.deepEqual(f.last(),['Novo','B','C']);
  f.cache.dispose();
});

test('aborted slow read cannot overwrite a completed mutation; gaps are retried', async () => {
  const f = fixture(packet('2',true,[favorite('A')]));
  f.cache.start();
  await flush();
  let resolve: ((content: CollectionDelta) => void) | undefined;
  const paused = new Promise<CollectionDelta>((done) => { resolve = done; });
  f.respond(() => paused);
  f.cache.wake();
  await flush();
  await f.cache.mutate(async () => [favorite('A','Novo')]);
  f.respond(async (after) => {
    assert.equal(after,'2');
    return packet('4',false,[favorite('A','Novo'),favorite('B')]);
  });
  resolve?.(packet('3',false,[favorite('A','Passado')]));
  await flush();
  assert.deepEqual(f.last(),['Novo','B']);
  assert(!f.events.flat().includes('Passado'));
  f.cache.dispose();
});

test('out-of-order, other owner and malformed responses never advance cursor', async () => {
  const f = fixture(packet('3',true,[favorite('A')]));
  f.cache.start();
  await flush();
  for (const invalid of [
    packet('2',false,[favorite('leak')]),
    packet('4',false,[favorite('leak')],'outra'),
    packet('4',false,[{ ...favorite('leak'), row: {} }]),
  ]) {
    f.respond(async () => invalid);
    f.cache.wake();
    await flush();
  }
  assert.deepEqual(f.last(),['A']);
  assert.equal(f.errors.length,3);
  assert.deepEqual(f.reads,[null,'3','3','3']);
  assert.throws(() => decodeCollectionDelta(packet('bad',false),owner,'favorites'));
  f.cache.dispose();
});

test('late account switch results cannot repopulate memory or browser storage', async () => {
  const current = { active:true, visible:true };
  const f = fixture(packet('3',true,[favorite('A')]),current);
  f.cache.start();
  await flush();
  let release: ((content: CollectionDelta) => void) | undefined;
  f.respond(() => new Promise(resolve => { release = resolve; }));
  f.cache.wake();
  await flush();
  current.active = false;
  clearForeignCollectionCache(f.storage,'test','outra');
  release?.(packet('4',false,[favorite('leak')]));
  await flush();
  assert.deepEqual(f.last(),['A']);
  assert.equal(f.storage.getItem('test:favorites'),null);
  assert.equal(await f.cache.mutate(async () => { throw new Error('must never call'); }),false);
  f.cache.dispose();
});

test('hidden collection does no background read; reactivation and expired history replace only this scope', async () => {
  const current = { active:true, visible:false };
  const f = fixture(packet('10',true,[favorite('A')]),current);
  f.cache.start();
  f.cache.wake('12');
  await flush();
  assert.deepEqual(f.reads,[]);
  current.visible = true;
  f.cache.wake();
  await flush();
  f.cache.pause();
  f.cache.wake('500');
  await flush();
  assert.deepEqual(f.reads,[null]);
  f.respond(async () => packet('500',true,[favorite('B')]));
  f.cache.start();
  await flush();
  assert.deepEqual(f.reads,[null,'10']);
  assert.deepEqual(f.last(),['B']);
  f.cache.dispose();
});

test('a connection without the new schema never creates a persistent cursor', async () => {
  const f = fixture({ ...packet('0',true,[favorite('A')]), cursor:null });
  f.cache.start();
  await flush();
  assert.deepEqual(f.last(),['A']);
  assert.equal(f.storage.getItem('test:favorites'),null);
  assert.equal(await f.cache.mutate(async () => [favorite('B')]),true);
  assert.equal(f.storage.getItem('test:favorites'),null);
  assert.deepEqual(f.reads,[null]); // No whole-collection read after a write.
  f.cache.dispose();
});
