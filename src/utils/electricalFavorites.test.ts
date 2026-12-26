import test from 'node:test';
import assert from 'node:assert/strict';
import type { FavoriteItem } from '../types';
import { localFavoriteCache, replaceSharedElectricalFavorites } from './electricalFavorites';

const shared: FavoriteItem = {
  id: 'potencia_corrente', type: 'calculadora', moduleId: 'calculadoras',
  title: 'Potência', subtitle: '', metadata: { category: 'eletrica' }, addedAt: 1,
};
const other: FavoriteItem = { ...shared, id: 'fora', metadata: { category: 'hidraulica' } };

test('remote removal does not resurrect an electrically scoped cache entry', () => {
  assert.deepEqual(localFavoriteCache([other, shared]), [other]);
  assert.deepEqual(replaceSharedElectricalFavorites([other, shared], []), [other]);
});
test('remote additions update only the shared electrical subset', () => {
  const incoming = { ...shared, addedAt: 2 };
  assert.deepEqual(replaceSharedElectricalFavorites([other], [incoming, { ...other, title: 'Do not import' }]), [incoming, other]);
});
