import test from 'node:test';
import assert from 'node:assert/strict';
import type { FavoriteItem } from '../types';
import { isSharedFavorite, favoriteKey, legacyMissing, legacySnapshot, localFavoriteCache, replaceSharedFavorites } from './electricalFavorites';

const item = (id: string, type: FavoriteItem['type']='calculadora', moduleId: FavoriteItem['moduleId']='calculadoras'): FavoriteItem =>
  ({ id, type, moduleId, title: id, subtitle: '', addedAt: 1 });
const electric = item('potencia_corrente');
const hydraulic = item('reservatorio');
const unrelated = item('material');
const automotive = item('abc','produto','estetica');
const project = item('abc','projeto','projetos');
test('shared identities include exact catalog IDs even without metadata', () => {
  for (const row of [electric, hydraulic, automotive, project,item('ref_awg_mm2'),item('calc_voltage')]) assert.ok(isSharedFavorite(row), row.id);
  for (const row of [unrelated,item('ref_fake'),item('potencia_corrente','nota','calculadoras')]) assert.ok(!isSharedFavorite(row), row.id);
  assert.notEqual(favoriteKey(automotive), favoriteKey(project));
});
test('remote removal replaces all shared records but preserves other modules', () => {
  const full = [electric,hydraulic,unrelated,automotive,project];
  assert.deepEqual(localFavoriteCache(full),[unrelated]);
  assert.deepEqual(replaceSharedFavorites(full,[]),[unrelated]);
  assert.deepEqual(replaceSharedFavorites(full,[hydraulic]),[unrelated,hydraulic]);
});
test('legacy data is retained, and opt-in import does not offer existing rows', () => {
  const old = legacySnapshot([electric,automotive],[electric,hydraulic,project,unrelated]);
  assert.deepEqual(old,[electric,automotive,hydraulic,project]);
  assert.deepEqual(legacyMissing(old,[hydraulic,project]),[electric,automotive]);
});
