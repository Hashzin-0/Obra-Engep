import type { SupabaseClient } from '@supabase/supabase-js';
import type { AutomotiveProductItem, FavoriteItem } from '../types';
import { clearForeignCollectionCache, createSharedCollection } from '../utils/sharedCollection';
import { mapFavorite, mapProduct } from './remoteRepository';
import { createCollectionReader, watchAccountCollections } from './sharedCollectionTransport';

const namespace = 'obra_engep_account_collections_v1';

function getSessionStorage() {
  try { return window.sessionStorage; } catch { return undefined; }
}

export function clearForeignAccountCollections(user: string | null) {
  clearForeignCollectionCache(getSessionStorage(), namespace, user);
}

export function createAccountCollections(
  db: SupabaseClient,
  owner: string,
  current: () => boolean,
  present: {
    favorites: (items: FavoriteItem[]) => void;
    products: (items: AutomotiveProductItem[]) => void;
    error: (error: unknown) => void;
  },
) {
  const common = {
    namespace, owner, current, storage: getSessionStorage(),
    visible: () => document.visibilityState === 'visible',
    onError: present.error,
  };
  let watcher: ReturnType<typeof watchAccountCollections> | undefined;
  const reader = (scope: 'favorites' | 'products') => {
    const load = createCollectionReader(db, owner, scope);
    return async (cursor: string | null, signal: AbortSignal) => {
      const packet = await load(cursor, signal);
      if (!signal.aborted && packet.cursor !== null) watcher?.connect();
      return packet;
    };
  };
  const favorites = createSharedCollection({
    ...common, scope: 'favorites', read: reader('favorites'), map: mapFavorite, onChange: present.favorites,
  });
  const products = createSharedCollection({
    ...common, scope: 'products', read: reader('products'), map: mapProduct, onChange: present.products,
  });
  watcher = watchAccountCollections(db, owner, { favorites, products }, current);
  favorites.start();
  return {
    owner, favorites, products,
    dispose() { favorites.dispose(); products.dispose(); watcher?.dispose(); },
  };
}
