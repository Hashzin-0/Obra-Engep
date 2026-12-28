import assert from 'node:assert/strict';
import test from 'node:test';
import type { FloorPlanProject } from '../types';
import { buildBackup, patchProjectSnapshot, projectStorageKeys, pruneProjectSnapshots, restoreBackup, writeStored } from '../services/persistence';

const project = (id: string, name = id): FloorPlanProject => ({
  id, name, type: 'arquitetonica', stage: 'estudo_preliminar', scale: '1:50',
  updatedAt: '', walls: [], openings: [], electrical: [], hydraulic: [],
});

function simulatedStorage() {
  const rows = new Map<string, string>();
  const writes: string[] = [];
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    get length() { return rows.size; },
    key: (i: number) => [...rows.keys()][i] ?? null,
    getItem: (key: string) => rows.get(key) ?? null,
    setItem: (key: string, value: string) => { writes.push(key); rows.set(key, value); },
    removeItem: (key: string) => { writes.push(key); rows.delete(key); },
  } });
  return { rows, writes, restore() {
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  } };
}

test('patch and prune never rewrite an unrelated project or account', () => {
  const store = simulatedStorage();
  try {
    const a = projectStorageKeys('a'), b = projectStorageKeys('b');
    patchProjectSnapshot(a.snapshot, '1', project('1'));
    patchProjectSnapshot(a.snapshot, '2', project('2'));
    patchProjectSnapshot(b.snapshot, '1', project('1', 'private'));
    store.writes.length = 0;
    patchProjectSnapshot(a.snapshot, '2', project('2', 'updated'));
    pruneProjectSnapshots(a.snapshot, new Set(['2']));
    assert.deepEqual(store.writes, [a.snapshot + ':2', a.snapshot + ':1']);
    assert.ok(store.rows.has(b.snapshot + ':1'));
  } finally { store.restore(); }
});

test('backup includes cloud version and local conflict as a separate copy', () => {
  const store = simulatedStorage();
  try {
    const a = projectStorageKeys('a');
    patchProjectSnapshot(a.snapshot, 'deleted', project('deleted'));
    writeStored(a.drafts, [project('1', 'unpublished')]);
    writeStored(projectStorageKeys('b').drafts, [project('private')]);
    const { projects } = buildBackup('a', [project('1', 'cloud')]).data;
    assert.deepEqual(projects.map(row => row.name), ['cloud', 'unpublished (cópia local)']);
    assert.equal(new Set(projects.map(row => row.id)).size, 2);
  } finally { store.restore(); }
});

test('import writes only to the account recovery drafts', () => {
  const store = simulatedStorage();
  try {
    const a = projectStorageKeys('a');
    writeStored(a.drafts, [project('previous')]);
    const raw = JSON.stringify({ app: 'OBra ENGEP', data: { projects: [project('imported')] } });
    assert.equal(restoreBackup(raw, 'a').ok, true);
    assert.deepEqual(buildBackup('a', []).data.projects.map(row => row.id), ['previous', 'imported']);
    assert.equal(store.rows.has(a.snapshot + ':imported'), false);
    assert.deepEqual(buildBackup('b', []).data.projects, []);
  } finally { store.restore(); }
});
