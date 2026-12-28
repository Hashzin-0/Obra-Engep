export type CollectionScope = 'favorites' | 'products';
export type CollectionRow = Record<string, unknown>;

export type CollectionChange = { kind: string; id: string; row: CollectionRow | null };
export type CollectionDelta = {
  owner: string;
  scope: CollectionScope;
  cursor: string | null;
  snapshot: boolean;
  changes: CollectionChange[];
};

type CollectionCache = Pick<CollectionDelta, 'owner' | 'scope' | 'cursor' | 'changes'> & { filter: string };
type ScopedStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const validRevision = (value: unknown): value is string => typeof value === 'string' && /^(0|[1-9][0-9]{0,18})$/.test(value);
const compareRevision = (a: string, b: string) => a.length - b.length || a.localeCompare(b);
const keyOf = (kind: string, id: string) => JSON.stringify([kind, id]);

function isRecord(input: unknown): input is CollectionRow {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}

function validChange(scope: CollectionScope, value: unknown): value is CollectionChange {
  if (!isRecord(value) || typeof value.kind !== 'string' || typeof value.id !== 'string' || !value.id) return false;
  if (scope === 'products' && value.kind !== 'produto') return false;
  if (value.row === null) return true;
  const row = value.row;
  return isRecord(row) && typeof row.created_at === 'string' && Number.isFinite(Date.parse(row.created_at))
    && (scope === 'favorites'
      ? row.item_type === value.kind && row.item_id === value.id && typeof row.title === 'string' && typeof row.module_id === 'string'
      : row.id === value.id && typeof row.name === 'string');
}

export function decodeCollectionDelta(input: unknown, owner: string, scope: CollectionScope): CollectionDelta {
  if (!isRecord(input) || input.owner !== owner || input.scope !== scope || !validRevision(input.cursor)
    || typeof input.snapshot !== 'boolean' || !Array.isArray(input.changes)
    || !input.changes.every((change: unknown) => validChange(scope, change))) {
    throw new Error('Resposta de sincronização inválida.');
  }
  return { owner, scope, cursor: input.cursor, snapshot: input.snapshot, changes: input.changes };
}

export function clearForeignCollectionCache(
  storage: ScopedStorage | undefined,
  namespace: string,
  owner: string | null,
): void {
  for (const scope of ['favorites', 'products'] as const) {
    const key = `${namespace}:${scope}`;
    try {
      const raw = storage?.getItem(key);
      if (raw && (!owner || JSON.parse(raw)?.owner !== owner)) storage?.removeItem(key);
    } catch {
      try { storage?.removeItem(key); } catch { /* Storage unavailable. */ }
    }
  }
}

/**
 * One authenticated collection in one tab. Network/cache boundaries are passed
 * separately so an uncooperative request after sign-out cannot populate another
 * account, nor can a write be mistaken for an acknowledged catch-up cursor.
 */
export function createSharedCollection<T>(options: {
  owner: string;
  scope: CollectionScope;
  filter?: string;
  namespace: string;
  storage?: ScopedStorage;
  current: () => boolean;
  visible: () => boolean;
  read: (cursor: string | null, signal: AbortSignal) => Promise<CollectionDelta>;
  map: (row: CollectionRow) => T;
  onChange: (items: T[]) => void;
  onError?: (error: unknown) => void;
}) {
  const { owner, scope, namespace, storage, read, map, onChange, onError, current, visible, filter = '' } = options;
  const cacheKey = `${namespace}:${scope}`;
  let entries = new Map<string, { change: CollectionChange; item: T }>();
  let cursor: string | null = null;
  let active = false;
  let hydrated = false;
  let disposed = false;
  let writing = false;
  let verified = false;
  let repeat = false;
  let request: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function publish() {
    onChange([...entries.entries()]
      .sort(([aKey, a], [bKey, b]) =>
        Date.parse(b.change.row!.created_at as string) - Date.parse(a.change.row!.created_at as string)
        || aKey.localeCompare(bKey))
      .map(([, entry]) => entry.item));
  }

  function apply(changes: CollectionChange[], reset: boolean): boolean {
    // Do not modify live state before the entire packet is decoded and mapped.
    const next = reset ? new Map<string, { change: CollectionChange; item: T }>() : new Map(entries);
    let changed = reset && (entries.size > 0 || changes.length > 0);
    for (const change of changes) {
      if (!validChange(scope, change)) throw new Error('Registro de sincronização inválido.');
      const key = keyOf(change.kind, change.id);
      if (change.row === null) {
        changed = next.delete(key) || changed;
      } else if (JSON.stringify(next.get(key)?.change.row) !== JSON.stringify(change.row)) {
        next.set(key, { change, item: map(change.row) });
        changed = true;
      }
    }
    entries = next;
    return changed;
  }

  function store() {
    if (!storage || !current() || disposed) return;
    try {
      if (cursor === null) { storage.removeItem(cacheKey); return; }
      const entry: CollectionCache = {
        owner, scope, filter, cursor, changes: [...entries.values()].map(({ change }) => change),
      };
      const serialized = JSON.stringify(entry);
      // An oversized collection remains an in-memory cache; do not fill up
      // browser storage or pair a newer cursor with an older saved snapshot.
      if (serialized.length <= 192_000) storage.setItem(cacheKey, serialized);
      else storage.removeItem(cacheKey);
    } catch { /* Cache is optional; the server remains authoritative. */ }
  }

  function hydrate() {
    try {
      const raw = storage?.getItem(cacheKey);
      if (!raw || raw.length > 192_000) return;
      const cached = JSON.parse(raw) as unknown;
      if (!isRecord(cached) || cached.owner !== owner || cached.scope !== scope || cached.filter !== filter
        || !validRevision(cached.cursor) || !Array.isArray(cached.changes)
        || !cached.changes.every((change: unknown) => validChange(scope, change) && change.row !== null)) return;
      apply(cached.changes, true);
      cursor = cached.cursor;
      publish();
    } catch { /* Ignore the cached copy, not the subsequent server read. */ }
  }

  function wake(revision?: string) {
    if (!active || disposed || !current() || !visible()) return;
    if (revision !== undefined
      && (!validRevision(revision) || (cursor !== null && compareRevision(revision, cursor) <= 0))) return;
    if (request || writing) {
      repeat = true;
      return;
    }
    if (timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      void refresh();
    }, 45);
  }

  async function refresh() {
    if (!active || disposed || !current() || !visible() || request || writing) return;
    const running = new AbortController();
    request = running;
    const previousCursor = cursor;
    try {
      const result = await read(previousCursor, running.signal);
      if (running.signal.aborted || disposed || !current()) return;
      if (result.owner !== owner || result.scope !== scope
        || (!result.snapshot && (previousCursor === null || result.cursor === null
          || compareRevision(result.cursor, previousCursor) < 0))) {
        throw new Error('Cursor de sincronização inválido.');
      }
      const changed = apply(result.changes, result.snapshot);
      cursor = result.cursor;
      verified = true;
      if (changed) publish();
      if (changed || cursor !== previousCursor) store();
    } catch (error) {
      if (!running.signal.aborted && !disposed && current()) onError?.(error);
    } finally {
      if (request === running) request = null;
      if (repeat && !request && !writing) {
        repeat = false;
        wake();
      }
    }
  }

  async function mutate(write: () => Promise<CollectionChange[]>): Promise<boolean> {
    if (!verified || !active || !current() || disposed || writing) return false;
    writing = true;
    if (request) {
      request.abort();
      repeat = true;
    }
    try {
      const changes = await write();
      if (!current() || disposed) return false;
      if (apply(changes, false)) {
        publish();
        // Keep the last acknowledged cursor. A just-completed write may be
        // newer than that cursor, and the next delta will still catch any gaps.
        store();
      }
      return true;
    } catch (error) {
      if (current() && !disposed) {
        // A failed response does not prove the writer rolled back.
        repeat = cursor !== null || repeat;
        onError?.(error);
      }
      return false;
    } finally {
      writing = false;
      if (repeat && !request) {
        repeat = false;
        wake();
      }
    }
  }

  return {
    start() {
      if (!active && current() && !disposed) {
        active = true;
        if (!hydrated) { hydrate(); hydrated = true; }
        wake();
      }
    },
    pause() {
      active = false;
      clearTimeout(timer);
      timer = undefined;
      request?.abort();
    },
    wake,
    mutate,
    has: (kind: string, id: string) => entries.has(keyOf(kind, id)),
    ready: () => verified && !disposed && current(),
    dispose() {
      disposed = true;
      active = false;
      request?.abort();
      clearTimeout(timer);
      entries.clear();
    },
  };
}
