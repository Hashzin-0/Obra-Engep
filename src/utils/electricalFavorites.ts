import type { FavoriteItem } from '../types';

export function isSharedElectricalFavorite(item: FavoriteItem) {
  return item.type === 'calculadora' && item.moduleId === 'calculadoras' && item.metadata?.category === 'eletrica';
}

// Account favorites are server-owned. Never persist them in the old global
// browser cache, which used to upload a stale entry after remote deletion.
export function localFavoriteCache(items: FavoriteItem[]) {
  return items.filter((item) => !isSharedElectricalFavorite(item));
}

export function replaceSharedElectricalFavorites(current: FavoriteItem[], incoming: FavoriteItem[]) {
  return [...localFavoriteCache(current), ...incoming.filter(isSharedElectricalFavorite)]
    .sort((a, b) => b.addedAt - a.addedAt);
}
