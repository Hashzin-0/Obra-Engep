import assert from 'node:assert/strict';
import test from 'node:test';
import type { FloorPlanProject } from '../types';
import { createProjectSync, replaceProject, summarizeProject, type ProjectSummary } from './projectSync';

const plant = (id: string, name = id): FloorPlanProject => ({
  id, name, type: 'arquitetonica', stage: 'estudo_preliminar', scale: '1:50',
  updatedAt: '', walls: [], openings: [], electrical: [], hydraulic: [],
});

function fixture(cloud: Map<string, FloorPlanProject>, old: FloorPlanProject[] = []) {
  let readCount = 0;
  const detailReads: string[] = [];
  const writes: string[] = [];
  const errors: unknown[] = [];
  let legacy = old;
  let drafts: FloorPlanProject[] = [];
  let snapshot: FloorPlanProject[] = [];
  let visible: ProjectSummary[] = [];
  const session = () => createProjectSync({
    readCloud: async () => { readCount++; return [...cloud.values()].map(summarizeProject); },
    readProject: async id => { detailReads.push(id); return cloud.get(id) ?? null; },
    saveCloud: async (row, mode) => {
      writes.push(`${mode}:${row.id}`);
      if (mode === 'update' && !cloud.has(row.id)) throw new Error('not found');
      if (mode === 'create' && cloud.has(row.id)) throw new Error('duplicate');
      cloud.set(row.id, row);
      return row.remoteRevision;
    },
    deleteCloud: async id => { writes.push(`delete:${id}`); cloud.delete(id); },
    readSnapshot: id => snapshot.find(row => row.id === id) ?? null,
    readLegacy: () => legacy,
    readDrafts: () => drafts,
    writeDrafts: rows => { drafts = rows; },
    pruneSnapshot: ids => { snapshot = snapshot.filter(row => ids.has(row.id)); },
    patchSnapshot: (id, row) => { snapshot = row ? replaceProject(snapshot, row) : snapshot.filter(p => p.id !== id); },
    retireLegacy: () => { legacy = []; },
    changed: rows => { visible = rows; },
    synced: () => {},
    error: error => { errors.push(error); },
  });
  return { session, writes, errors, detailReads, readCount: () => readCount, drafts: () => drafts, snapshot: () => snapshot, visible: () => visible };
}

test('an older device opens after deletion and never re-creates the deleted ID', async () => {
  const removed = plant('removed');
  const cloud = new Map([[removed.id, removed], ['kept', plant('kept')]]);
  const a = fixture(cloud);
  const b = fixture(cloud, [removed]);
  const openA = a.session();
  await openA.start();
  await openA.remove(removed.id);
  await b.session().start();
  assert.deepEqual(b.writes, []);
  assert.equal(b.readCount(), 1);
  assert.deepEqual(b.visible().map(p => p.id), ['kept']);
  assert.deepEqual(b.drafts(), [removed]);
  assert.equal(cloud.has(removed.id), false);
});

test('stale active editor cannot recreate an ID; failed edit survives restart and is only recovered with a fresh ID', async () => {
  const row = plant('existing');
  const cloud = new Map([[row.id, row]]);
  const a = fixture(cloud);
  const b = fixture(cloud);
  const openA = a.session();
  const openB = b.session();
  await Promise.all([openA.start(), openB.start()]);
  await openA.remove(row.id);
  const changed = { ...row, name: 'edit not sent' };
  assert.equal(await openB.save(changed), false);
  assert.equal(cloud.has(row.id), false);
  assert.deepEqual(b.writes, ['update:existing']);
  openB.stop();
  const restart = b.session();
  await restart.start();
  assert.deepEqual(b.drafts(), [changed]);
  assert.deepEqual(b.writes, ['update:existing']);
  assert.equal(await restart.save({ ...changed, id: 'new-copy' }), true);
  restart.discardDraft(row.id);
  assert.deepEqual(b.drafts(), []);
  assert.equal(cloud.get('new-copy')?.name, changed.name);
});

test('account sessions have separate drafts and a late old-account callback does not publish', async () => {
  const first = fixture(new Map(), [plant('private')]);
  const second = fixture(new Map());
  const old = first.session();
  void old.start();
  old.stop();
  await second.session().start();
  assert.deepEqual(second.visible(), []);
  assert.deepEqual(second.drafts(), []);
  assert.equal(await old.save(plant('late')), false);
  assert.deepEqual(first.writes, []);
});

test('normal edits update one row without rereading; older unknown copies require explicit recovery', async () => {
  const row = plant('original');
  const cloud = new Map([[row.id, row]]);
  const f = fixture(cloud, [{ ...row, updatedAt: 'different display date' }]);
  const s = f.session();
  await s.start();
  assert.equal(f.drafts().length, 1);
  assert.equal(await s.save({ ...row, name: 'alterado' }), true);
  assert.equal(f.readCount(), 1);
  assert.deepEqual(f.writes, ['update:original']);
  assert.equal(f.snapshot()[0]?.name, 'alterado');
});

test('edits superseded before send cannot undo a local deletion', async () => {
  const cloud = new Map<string, FloorPlanProject>();
  const f = fixture(cloud);
  const s = f.session();
  await s.start();
  const saved = s.save(plant('new'));
  await s.remove('new');
  assert.equal(await saved, false);
  assert.deepEqual(f.writes, ['delete:new']);
  assert.equal(cloud.has('new'), false);
  assert.deepEqual(f.drafts(), []);
});

test('list loads only summaries; simultaneous opens fetch a single scene by ID', async () => {
  const one = plant('one'), two = plant('two');
  const f = fixture(new Map([[one.id, one], [two.id, two]]));
  const s = f.session();
  await s.start();
  assert.deepEqual(f.detailReads, []);
  assert.ok(f.visible().every(row => !('walls' in row)));
  const [a, b] = await Promise.all([s.open(two.id), s.open(two.id)]);
  assert.deepEqual([a, b], [two, two]);
  assert.deepEqual(f.detailReads, ['two']);
  assert.equal(f.readCount(), 1);
  assert.deepEqual(f.snapshot(), [two]);
});


test('warm open reuses only a scene validated by the fresh cloud index', async () => {
  const row = { ...plant('one'), remoteRevision: '2026-12-28T18:00:00.002Z' };
  const cloud = new Map([[row.id, row]]);
  const f = fixture(cloud);
  const cold = f.session();
  await cold.start();
  await cold.open(row.id);
  cold.stop();
  const warm = f.session();
  await warm.start();
  assert.deepEqual(await warm.open(row.id), row);
  assert.deepEqual(f.detailReads, ['one']);
  warm.stop();
  const newer = { ...row, name: 'changed', remoteRevision: '2026-12-28T18:00:00.003Z' };
  cloud.set(row.id, newer);
  const changed = f.session();
  await changed.start();
  assert.deepEqual(await changed.open(row.id), newer);
  assert.deepEqual(f.detailReads, ['one', 'one']);
});
