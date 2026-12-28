import type { SupabaseClient } from '@supabase/supabase-js';
import {
  decodeCollectionDelta,
  type CollectionChange,
  type CollectionDelta,
  type CollectionRow,
  type CollectionScope,
} from '../utils/sharedCollection';

export const favoriteProjection = 'item_id,item_type,title,subtitle,module_id,metadata,created_at';
export const productProjection = 'id,name,manufacturer,ph_type,target_surfaces,dilution_ratio,dilution_number,action_time_minutes,yield_info,instructions,cautions,source_label,verified_date,label_photo_path,created_at';

const rowAsChange = (scope: CollectionScope, row: CollectionRow): CollectionChange => scope === 'favorites'
  ? { kind: String(row.item_type), id: String(row.item_id), row }
  : { kind: 'produto', id: String(row.id), row };

export const changedFavorite = (row: CollectionRow) => rowAsChange('favorites', row);
export const changedProduct = (row: CollectionRow) => rowAsChange('products', row);

export function createCollectionReader(
  db: SupabaseClient,
  owner: string,
  scope: CollectionScope,
  filter?: { type: string; module: string; ids?: string[] },
) {
  let missingRpc = false;
  return async (cursor: string | null, signal: AbortSignal): Promise<CollectionDelta> => {
    if (!missingRpc) {
      const { data, error } = await db.rpc('obra_shared_delta_v1', {
        p_scope: scope,
        p_after: cursor,
        ...(filter ? { p_item_type: filter.type, p_module_id: filter.module, p_item_ids: filter.ids ?? null } : {}),
      }).abortSignal(signal);
      if (!error) return decodeCollectionDelta(data, owner, scope);
      // A code-only rollout remains compatible with the old schema. Never
      // fall back on a permission, transport, or unexpected database error.
      if (error.code !== 'PGRST202' || !error.message.includes('obra_shared_delta_v1')) throw error;
      missingRpc = true;
    }
    // The old schema is only read at setup/focus/reconnect, never by interval.
    // RLS and the unique account predicate still govern each request.
    let query = db.from(scope).select<string, CollectionRow>(scope === 'favorites' ? favoriteProjection : productProjection).eq('user_id', owner);
    if (scope === 'favorites' && filter) {
      query = query.eq('item_type', filter.type).eq('module_id', filter.module);
      if (filter.ids) {
        if (!filter.ids.length) return { owner, scope, cursor: null, snapshot: true, changes: [] };
        query = query.in('item_id', filter.ids);
      }
    }
    const { data, error } = await query.order('created_at', { ascending: false }).abortSignal(signal);
    if (error) throw error;
    return { owner, scope, cursor: null, snapshot: true, changes: (data ?? []).map((row) => rowAsChange(scope, row)) };
  };
}

type SubscribedScope = { wake: (revision?: string) => void };
const draining = new WeakMap<SupabaseClient, Map<string, Promise<unknown>>>();

export function watchAccountCollections(
  db: SupabaseClient,
  owner: string,
  scopes: Partial<Record<CollectionScope, SubscribedScope>>,
  current: () => boolean,
) {
  let closed = false;
  const visible = () => !closed && current() && document.visibilityState === 'visible';
  const refresh = () => {
    if (visible()) {
      scopes.favorites?.wake();
      scopes.products?.wake();
    }
  };
  const topic = `obra-shared:v1:${owner}`;
  let channel: ReturnType<SupabaseClient['channel']> | null = null;
  let connecting = false;
  const pending = draining.get(db) ?? new Map<string, Promise<unknown>>();
  draining.set(db, pending);
  window.addEventListener('focus', refresh);
  window.addEventListener('online', refresh);
  document.addEventListener('visibilitychange', refresh);
  return {
    connect() {
      // Open only when the delta RPC is available, after the first scoped
      // read. Wait for a previous same-account effect's cleanup on fast swaps.
      if (closed || connecting || channel || !current()) return;
      connecting = true;
      void Promise.resolve(pending.get(topic)).then(() => {
        if (closed || !current()) return;
        channel = db.channel(topic, { config: { private: true } })
          .on('broadcast', { event: 'changed' }, ({ payload }) => {
            if (!visible() || !payload || typeof payload.revision !== 'string') return;
            if (payload.scope === 'favorites') scopes.favorites?.wake(payload.revision);
            if (payload.scope === 'products') scopes.products?.wake(payload.revision);
          });
        channel.subscribe((status) => {
          if (status === 'SUBSCRIBED') refresh(); // Includes reconnect/catch-up.
        });
      }).catch(() => { /* Focus/reconnect remains available without a socket. */ })
        .finally(() => { connecting = false; });
    },
    dispose() {
      closed = true;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
      if (!channel) return;
      const retired = db.removeChannel(channel).catch(() => {});
      pending.set(topic, retired);
      void retired.finally(() => { if (pending.get(topic) === retired) pending.delete(topic); });
    },
  };
}
